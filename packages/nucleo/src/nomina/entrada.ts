// Parser del Excel de entrada por encabezado (DEMO_SPEC D4). Reconoce las columnas por su texto,
// no por su posición: etiqueta del estudio, código canónico, nombre del concepto o alias configurados.
import type { TablaPlana } from '../destinos/comun/tabla'
import { ErrorLectura, hojaATabla, leerXlsxAcotado } from '../destinos/comun/xlsx-io'
import type { ColumnaPlantilla } from '../destinos/tipos'
import type { ConceptoCanonico } from '../puertos/tipos'
import { normalizarCuil, normalizarLegajo, normalizarTexto } from './normalizar'

export type CampoIdentidad = 'legajo' | 'nombre' | 'cuil' | 'sucursal'

/** Alias extra, por campo de identidad o por concepto canónico. Se suman a los de fábrica. */
export interface AliasEntrada {
  legajo?: string[]
  nombre?: string[]
  cuil?: string[]
  sucursal?: string[]
  conceptos?: Record<string, string[]>
}

export interface ContextoEntrada {
  /** Columnas de novedades de la plantilla (las que tienen orden). */
  columnas: ColumnaPlantilla[]
  conceptos: ConceptoCanonico[]
  alias?: AliasEntrada
}

export interface AvisoCarga {
  severidad: 'error' | 'aviso' | 'info'
  codigo: string
  mensaje: string
  fila?: number
}

export interface FilaEntrada {
  numeroFila: number // en la hoja: la 1 es el encabezado
  legajo: string | null
  nombre: string | null
  cuil: string | null
  sucursal: string | null
  valores: Array<{ concepto: string; valor: number }>
  origen: Record<string, string | number | null> // celdas tal cual, por encabezado
}

export type ResultadoEntrada =
  | { ok: true; filas: FilaEntrada[]; columnas: Array<{ encabezado: string; campo: string }>; avisos: AvisoCarga[] }
  | { ok: false; errores: AvisoCarga[] }

const ALIAS_BASE: Record<CampoIdentidad, string[]> = {
  legajo: ['legajo', 'leg', 'nro legajo', 'n legajo', 'numero de legajo', 'legajo holistor'],
  nombre: ['apellido y nombre', 'apellido y nombres', 'apellido nombre', 'nombre y apellido', 'empleado', 'nombre', 'apellidos y nombres'],
  cuil: ['cuil', 'cuil cuit', 'cuil/cuit'],
  sucursal: ['sucursal', 'suc', 'sucursal codigo'],
}

const error = (codigo: string, mensaje: string): AvisoCarga => ({ severidad: 'error', codigo, mensaje })

function numeroDe(c: string | number): { ok: true; valor: number } | { ok: false } {
  if (typeof c === 'number') return Number.isFinite(c) ? { ok: true, valor: c } : { ok: false }
  const t = c.trim().replace(/\s/g, '')
  if (!/^-?[\d.,]+$/.test(t) || !/\d/.test(t)) return { ok: false }
  let limpio = t
  if (t.includes(',') && t.includes('.')) limpio = t.replace(/\./g, '').replace(',', '.') // 1.234,50
  else if (t.includes(',')) limpio = t.replace(',', '.') // 2,5
  else if ((t.match(/\./g) ?? []).length > 1) return { ok: false }
  const n = Number(limpio)
  return Number.isFinite(n) ? { ok: true, valor: n } : { ok: false }
}

const texto = (c: string | number | null): string | null => {
  if (c === null) return null
  const t = String(c).trim()
  return t === '' ? null : t
}

export function leerEntrada(tabla: TablaPlana, ctx: ContextoEntrada): ResultadoEntrada {
  const errores: AvisoCarga[] = []
  const avisos: AvisoCarga[] = []

  // Texto normalizado del encabezado → campo ('legajo' | ... | 'concepto:HE_50'). Primero los conceptos.
  const mapa = new Map<string, string>()
  const poner = (alias: string, campo: string) => {
    const k = normalizarTexto(alias)
    if (k !== '' && !mapa.has(k)) mapa.set(k, campo)
  }
  const nombreDe = new Map(ctx.conceptos.map((c) => [c.codigo, c.nombre]))
  for (const col of ctx.columnas) {
    const campo = `concepto:${col.concepto}`
    for (const a of ctx.alias?.conceptos?.[col.concepto] ?? []) poner(a, campo)
    poner(col.etiqueta, campo)
    poner(col.concepto, campo)
    const nombre = nombreDe.get(col.concepto)
    if (nombre) poner(nombre, campo)
  }
  for (const campo of ['legajo', 'nombre', 'cuil', 'sucursal'] as const) {
    for (const a of [...(ctx.alias?.[campo] ?? []), ...ALIAS_BASE[campo]]) poner(a, campo)
  }

  const campoDeColumna: Array<string | null> = []
  const reconocidas: Array<{ encabezado: string; campo: string }> = []
  const vistos = new Map<string, string>()
  tabla.encabezados.forEach((h) => {
    if (h.trim() === '') {
      campoDeColumna.push(null)
      return
    }
    const campo = mapa.get(normalizarTexto(h)) ?? null
    if (campo === null) {
      campoDeColumna.push(null)
      avisos.push({ severidad: 'aviso', codigo: 'COLUMNA_NO_RECONOCIDA', mensaje: `La columna "${h}" no se reconoce y se ignora.` })
      return
    }
    const previo = vistos.get(campo)
    if (previo !== undefined) {
      errores.push(error('COLUMNA_REPETIDA', `Las columnas "${previo}" y "${h}" son la misma (${campo.replace('concepto:', '')}).`))
      campoDeColumna.push(null)
      return
    }
    vistos.set(campo, h)
    campoDeColumna.push(campo)
    reconocidas.push({ encabezado: h, campo })
  })

  if (!vistos.has('legajo') && !vistos.has('nombre') && !vistos.has('cuil')) {
    errores.push(error('SIN_COLUMNA_IDENTIFICACION', 'Hace falta al menos una columna para identificar al empleado: Legajo, Apellido y Nombre o CUIL.'))
  }
  if (errores.length > 0) return { ok: false, errores }
  for (const col of ctx.columnas) {
    if (!vistos.has(`concepto:${col.concepto}`)) avisos.push({ severidad: 'info', codigo: 'COLUMNA_AUSENTE', mensaje: `El archivo no trae la columna "${col.etiqueta}": no se cambia ese concepto.` })
  }

  const orden = new Map(ctx.columnas.map((c, i) => [c.concepto, i]))
  const filas: FilaEntrada[] = []
  tabla.filas.forEach((celdas, i) => {
    const numeroFila = i + 2
    if (celdas.every((c) => c === null || String(c).trim() === '')) return
    const fila: FilaEntrada = { numeroFila, legajo: null, nombre: null, cuil: null, sucursal: null, valores: [], origen: {} }
    celdas.forEach((c, j) => {
      const campo = campoDeColumna[j]
      const h = tabla.encabezados[j]
      if (h !== undefined && h.trim() !== '') fila.origen[h] = c
      if (campo === undefined || campo === null) return
      if (campo === 'legajo') fila.legajo = normalizarLegajo(c)
      else if (campo === 'nombre') fila.nombre = texto(c)
      else if (campo === 'cuil') fila.cuil = normalizarCuil(c) ?? texto(c)
      else if (campo === 'sucursal') fila.sucursal = typeof c === 'number' ? String(c).padStart(2, '0') : texto(c)
      else {
        if (c === null || (typeof c === 'string' && c.trim() === '')) return
        const concepto = campo.slice('concepto:'.length)
        const n = numeroDe(c)
        if (!n.ok) {
          avisos.push({ severidad: 'aviso', codigo: 'CELDA_INVALIDA', fila: numeroFila, mensaje: `Fila ${numeroFila}, "${h}": "${String(c)}" no es un número; se ignora.` })
        } else if (n.valor < 0) {
          avisos.push({ severidad: 'aviso', codigo: 'CELDA_NEGATIVA', fila: numeroFila, mensaje: `Fila ${numeroFila}, "${h}": ${n.valor} es negativo; se ignora.` })
        } else {
          fila.valores.push({ concepto, valor: Math.round(n.valor * 100) / 100 })
        }
      }
    })
    fila.valores.sort((a, b) => orden.get(a.concepto)! - orden.get(b.concepto)!) // no depende del orden de las columnas del archivo
    filas.push(fila)
  })
  return { ok: true, filas, columnas: reconocidas, avisos }
}

/** Lee el xlsx (con límites) y toma la hoja "Novedades", o la primera. */
export function leerEntradaXlsx(bytes: Uint8Array, ctx: ContextoEntrada): ResultadoEntrada {
  try {
    const hojas = leerXlsxAcotado(bytes)
    const hoja = hojas.find((h) => h.nombre.trim().toLowerCase() === 'novedades') ?? hojas[0]
    if (!hoja) return { ok: false, errores: [error('ARCHIVO_VACIO', 'El archivo no tiene hojas.')] }
    return leerEntrada(hojaATabla(hoja), ctx)
  } catch (e) {
    if (e instanceof ErrorLectura) return { ok: false, errores: [error(e.codigo, e.message)] }
    throw e
  }
}
