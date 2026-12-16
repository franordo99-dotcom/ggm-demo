// Lector de S360_NOMINA (ADR-016): el listado de legajos que sale de Holistor ("Listados del Usuario").
// Límites que respeta (ADR-015/016): solo trae los legajos de UNA liquidación, así que
//   - NO da bajas: que un legajo falte, o traiga egreso, no cambia a nadie;
//   - NO confirma altas: un ingreso nuevo puede no estar todavía, y uno que sí está igual se pregunta.
// Sirve para precargar los datos del alta y para mostrar diferencias, nada más.
import type { TablaPlana } from '../destinos/comun/tabla'
import { ErrorLectura, hojaATabla, leerXlsxAcotado } from '../destinos/comun/xlsx-io'
import type { AltaPendiente, Empleado } from '../puertos/tipos'
import { activoEn } from './carga'
import type { AvisoCarga } from './entrada'
import { normalizarLegajo, normalizarNombre, normalizarTexto } from './normalizar'

export interface FilaNominaLeida {
  legajo: string
  apellidoNombre: string
  cuil: string | null
  sucursal: string | null
  gremio: string | null
  categoria: string | null
  ingreso: string | null // AAAA-MM-DD
  egreso: string | null
}

export type ResultadoS360Nomina = { ok: true; filas: FilaNominaLeida[]; avisos: AvisoCarga[] } | { ok: false; errores: AvisoCarga[] }

type Campo = keyof FilaNominaLeida
const ALIAS: Record<Campo, string[]> = {
  legajo: ['legajo', 'leg', 'nro legajo'],
  apellidoNombre: ['apellido y nombre', 'apellido y nombres', 'apellido nombre', 'nombre y apellido', 'empleado', 'nombre'],
  cuil: ['cuil', 'cuil cuit'],
  sucursal: ['sucursal', 'suc'],
  gremio: ['gremio', 'convenio'],
  categoria: ['categoria', 'cat'],
  ingreso: ['ingreso', 'fecha de ingreso', 'fecha ingreso', 'f ingreso'],
  egreso: ['egreso', 'fecha de egreso', 'fecha egreso', 'f egreso'],
}
const ETIQUETA: Record<Campo, string> = { legajo: 'Legajo', apellidoNombre: 'Apellido y Nombre', cuil: 'CUIL', sucursal: 'Sucursal', gremio: 'Gremio', categoria: 'Categoría', ingreso: 'Ingreso', egreso: 'Egreso' }

const txt = (c: string | number | null): string | null => {
  if (c === null) return null
  const t = String(c).trim()
  return t === '' ? null : t
}

/** Fecha como texto AAAA-MM-DD, o un número de serie de Excel (días desde 1899-12-30). */
function fechaDe(c: string | number | null): string | null {
  if (c === null) return null
  if (typeof c === 'number') {
    if (c < 20000 || c > 80000) return null
    const d = new Date(Date.UTC(1899, 11, 30 + Math.floor(c)))
    return d.toISOString().slice(0, 10)
  }
  const t = c.trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10)
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t)
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null
}

export function leerS360Nomina(tabla: TablaPlana): ResultadoS360Nomina {
  const mapa = new Map<string, Campo>()
  for (const [campo, alias] of Object.entries(ALIAS) as Array<[Campo, string[]]>) for (const a of alias) mapa.set(normalizarTexto(a), campo)
  const columnaDe = new Map<Campo, number>()
  const avisos: AvisoCarga[] = []
  tabla.encabezados.forEach((h, i) => {
    if (h.trim() === '') return
    const campo = mapa.get(normalizarTexto(h))
    if (campo === undefined) avisos.push({ severidad: 'info', codigo: 'COLUMNA_NO_RECONOCIDA', mensaje: `La columna "${h}" no se usa.` })
    else if (columnaDe.has(campo)) avisos.push({ severidad: 'aviso', codigo: 'COLUMNA_REPETIDA', mensaje: `"${h}" repite ${ETIQUETA[campo]}; se usa la primera.` })
    else columnaDe.set(campo, i)
  })
  const faltan = (['legajo', 'apellidoNombre'] as const).filter((c) => !columnaDe.has(c))
  if (faltan.length > 0) {
    return { ok: false, errores: faltan.map((c) => ({ severidad: 'error', codigo: 'COLUMNA_FALTANTE', mensaje: `Falta la columna ${ETIQUETA[c]} en S360_NOMINA.` })) }
  }
  const val = (fila: Array<string | number | null>, c: Campo) => (columnaDe.has(c) ? fila[columnaDe.get(c)!] ?? null : null)
  const filas: FilaNominaLeida[] = []
  tabla.filas.forEach((f, i) => {
    const legajo = normalizarLegajo(val(f, 'legajo'))
    const nombre = txt(val(f, 'apellidoNombre'))
    if (legajo === null && nombre === null) return
    if (legajo === null || nombre === null) {
      avisos.push({ severidad: 'aviso', codigo: 'FILA_INCOMPLETA', fila: i + 2, mensaje: `Fila ${i + 2}: falta el legajo o el nombre; se ignora.` })
      return
    }
    filas.push({
      legajo, apellidoNombre: nombre, cuil: txt(val(f, 'cuil')), sucursal: txt(val(f, 'sucursal')), gremio: txt(val(f, 'gremio')),
      categoria: txt(val(f, 'categoria')), ingreso: fechaDe(val(f, 'ingreso')), egreso: fechaDe(val(f, 'egreso')),
    })
  })
  return { ok: true, filas, avisos }
}

export function leerS360NominaXlsx(bytes: Uint8Array): ResultadoS360Nomina {
  try {
    const hojas = leerXlsxAcotado(bytes)
    if (hojas.length === 0) return { ok: false, errores: [{ severidad: 'error', codigo: 'ARCHIVO_VACIO', mensaje: 'El archivo no tiene hojas.' }] }
    return leerS360Nomina(hojaATabla(hojas[0]))
  } catch (e) {
    if (e instanceof ErrorLectura) return { ok: false, errores: [{ severidad: 'error', codigo: e.codigo, mensaje: e.message }] }
    throw e
  }
}

export interface Cotejo {
  /** altaId → datos del listado para precargar el alta. Es una sugerencia: no confirma nada. */
  sugerencias: Record<string, FilaNominaLeida>
  /** Altas que siguen esperando a una persona: todas, estén o no en el listado. */
  sinConfirmar: string[]
  /** Informativo: figuran en Holistor y no en Studio 360. */
  enListadoNoEnStudio: FilaNominaLeida[]
  /** Informativo: activos en Studio 360 que el listado no trae (el listado es de UNA liquidación). No son bajas. */
  enStudioNoEnListado: Empleado[]
  /** Informativo: el listado trae un egreso distinto del de Studio 360. No se aplica. */
  egresosDistintos: Array<{ fila: FilaNominaLeida; empleado: Empleado }>
}

export function cotejarNomina(leida: { filas: FilaNominaLeida[] }, ctx: { empleados: Empleado[]; altas: AltaPendiente[]; periodo?: string }): Cotejo {
  const porLegajo = new Map(leida.filas.map((f) => [f.legajo, f]))
  const porNombre = new Map(leida.filas.map((f) => [normalizarNombre(f.apellidoNombre), f]))
  const empLegajo = new Set(ctx.empleados.flatMap((e) => [normalizarLegajo(e.legajoDestino), normalizarLegajo(e.legajoInterno)]).filter((x): x is string => x !== null))
  const empNombre = new Set(ctx.empleados.map((e) => normalizarNombre(e.apellidoNombre)))
  const estaEnStudio = (f: FilaNominaLeida) => empLegajo.has(f.legajo) || empNombre.has(normalizarNombre(f.apellidoNombre))

  const sugerencias: Cotejo['sugerencias'] = {}
  const pendientes = ctx.altas.filter((a) => a.estado === 'pendiente')
  for (const a of pendientes) {
    const f = (a.legajo ? porLegajo.get(a.legajo) : undefined) ?? (a.nombre ? porNombre.get(normalizarNombre(a.nombre)) : undefined)
    if (f) sugerencias[a.id] = f
  }

  const enListado = new Set(leida.filas.flatMap((f) => [`L:${f.legajo}`, `N:${normalizarNombre(f.apellidoNombre)}`]))
  const periodo = ctx.periodo
  const enStudioNoEnListado = ctx.empleados.filter((e) => (periodo ? activoEn(e, periodo) : e.egreso === null) && !enListado.has(`L:${normalizarLegajo(e.legajoDestino)}`) && !enListado.has(`N:${normalizarNombre(e.apellidoNombre)}`))
  const egresosDistintos = leida.filas.flatMap((fila) => {
    const empleado = ctx.empleados.find((e) => normalizarLegajo(e.legajoDestino) === fila.legajo)
    return empleado && fila.egreso !== null && fila.egreso !== empleado.egreso ? [{ fila, empleado }] : []
  })

  return {
    sugerencias,
    sinConfirmar: pendientes.map((a) => a.id),
    enListadoNoEnStudio: leida.filas.filter((f) => !estaEnStudio(f)),
    enStudioNoEnListado,
    egresosDistintos,
  }
}
