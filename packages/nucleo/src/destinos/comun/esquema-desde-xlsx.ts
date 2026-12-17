// Propuesta de esquema a partir de un xlsx observado (D7, ARCH R2 / P-01 a P-05): lee un archivo "estilo
// Holistor" que bajó alguien y propone la `definicion` xlsx (hoja, fila de encabezado, orden, tipo de
// celda, largos y decimales). Es solo una propuesta: se revisa y se guarda como versión nueva.
import type { CampoDestino, DefXlsx, DefXlsxColumna, EsquemaDestino, Hallazgo } from '../tipos'
import { validarEsquema } from './esquema'
import { diffEsquemas } from './esquema-version'
import { LIMITES_CAMPO } from './numeros'
import { ErrorLectura, leerXlsxAcotado, type CeldaLeida, type HojaLeida } from './xlsx-io'

const ALIAS: Record<CampoDestino, string[]> = {
  legajo: ['legajo', 'leg', 'nlegajo', 'nrolegajo', 'nrodelegajo'],
  concepto: ['conc', 'concepto', 'codconcepto', 'codigoconcepto', 'codigodeconcepto', 'codigo', 'cod'],
  porcentaje: ['porcen', 'porcentaje', 'porc', '%', 'pct', 'porcentual'],
  cantidad: ['cantidad', 'cant', 'cantidades'],
  importe: ['importe', 'monto', 'imp', 'importes'],
}
const CAMPOS_VALOR: CampoDestino[] = ['porcentaje', 'cantidad', 'importe']
const MAX_FILAS_ENCABEZADO = 15
const MAX_DECIMALES = 4

const normalizar = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9%]/g, '')

function campoDe(encabezado: string): CampoDestino | null {
  const n = normalizar(encabezado)
  if (n === '') return null
  return (Object.keys(ALIAS) as CampoDestino[]).find((c) => ALIAS[c].includes(n)) ?? null
}

export interface OpcionesPropuesta {
  /** Esquema del que se parte: la propuesta es su versión siguiente y se compara contra él. */
  base?: EsquemaDestino | null
  /** Hoja a leer. Por defecto, la primera donde se reconozcan encabezados. */
  hoja?: string
}

export type ResultadoPropuesta =
  | { ok: true; esquema: { tipo: 'xlsx'; version: number; definicion: DefXlsx }; hallazgos: Hallazgo[]; avisos: string[]; cambios: string[] }
  | { ok: false; hallazgos: Hallazgo[]; avisos: string[]; definicionParcial: DefXlsx | null }

const bloqueante = (codigo: string, mensaje: string): Hallazgo => ({ severidad: 'bloqueante', codigo, mensaje })

interface Encabezados {
  fila: number
  columnas: Array<{ indice: number; texto: string; campo: CampoDestino | null }>
}

function buscarEncabezados(h: HojaLeida): Encabezados | null {
  for (let r = 0; r < Math.min(h.celdas.length, MAX_FILAS_ENCABEZADO); r++) {
    const columnas = h.celdas[r]
      .map((c, indice) => (c && c.tipo === 's' ? { indice, texto: String(c.valor).trim(), campo: campoDe(String(c.valor)) } : null))
      .filter((c): c is Encabezados['columnas'][number] => c !== null && c.texto !== '')
    if (columnas.filter((c) => c.campo !== null).length >= 2) return { fila: r, columnas }
  }
  return null
}

const decimalesDeFormato = (z: string | null): number | undefined => {
  if (!z) return undefined
  const m = /^[#,]*0+(?:\.(0+))?$/.exec(z)
  return m ? (m[1]?.length ?? 0) : undefined
}
const decimalesDeTexto = (t: string) => /[.,](\d+)\s*$/.exec(t.trim())?.[1].length ?? 0
const decimalesDeNumero = (v: number) => (String(v).split('.')[1] ?? '').length

function columnaDeValor(campo: CampoDestino, encabezado: string, datos: Array<CeldaLeida | null>, avisos: string[]): DefXlsxColumna {
  const llenas = datos.filter((c): c is CeldaLeida => c !== null && !(c.tipo === 's' && String(c.valor).trim() === ''))
  const hayTexto = llenas.some((c) => c.tipo === 's')
  const hayNumero = llenas.some((c) => c.tipo === 'n')
  if (hayTexto && hayNumero) avisos.push(`La columna "${encabezado}" mezcla texto y números: se propone texto.`)
  if (llenas.length === 0) avisos.push(`La columna "${encabezado}" no tiene datos de muestra: se propone número con 2 decimales.`)
  const celda: DefXlsxColumna['celda'] = hayTexto ? 'texto' : 'numero'
  // El formato de la celda manda; sin formato, los decimales vistos, y si son enteros, el 2 de Holistor.
  const o = (x: number) => (x > 0 ? x : 2)
  const vistos = llenas.map((c) => (c.tipo === 's' ? o(decimalesDeTexto(String(c.valor))) : decimalesDeFormato(c.formato) ?? o(decimalesDeNumero(c.valor as number))))
  const dec = Math.min(MAX_DECIMALES, Math.max(0, ...vistos))
  return { campo, encabezado, celda, decimales: llenas.length === 0 ? 2 : dec }
}

function columnaDeCodigo(campo: 'legajo' | 'concepto', encabezado: string, datos: Array<CeldaLeida | null>, avisos: string[]): DefXlsxColumna {
  const llenas = datos.filter((c): c is CeldaLeida => c !== null && String(c.valor).trim() !== '')
  const celda: DefXlsxColumna['celda'] = llenas.some((c) => c.tipo === 's') || llenas.length === 0 ? 'texto' : 'numero'
  if (llenas.length === 0) {
    avisos.push(`La columna "${encabezado}" no tiene datos de muestra: se propone texto de ${LIMITES_CAMPO[campo]} caracteres.`)
    return { campo, encabezado, celda, largo: LIMITES_CAMPO[campo], relleno: '0' }
  }
  if (celda === 'numero') {
    const z = llenas.find((c) => c.formato && /^0+$/.test(c.formato))?.formato
    if (z) return { campo, encabezado, celda, largo: z.length, relleno: '0' }
    avisos.push(`La columna "${encabezado}" es numérica y sin formato de ceros a la izquierda: se propone sin largo.`)
    return { campo, encabezado, celda }
  }
  const textos = llenas.map((c) => String(c.valor).trim())
  const largos = new Set(textos.map((t) => t.length))
  if (largos.size === 1) return { campo, encabezado, celda, largo: textos[0].length, relleno: textos.every((t) => /^\d+$/.test(t)) ? '0' : ' ' }
  avisos.push(`La columna "${encabezado}" tiene valores de distinto largo: se propone sin largo ni relleno.`)
  return { campo, encabezado, celda }
}

/**
 * Propone un esquema xlsx a partir de los bytes de un archivo observado. No lanza: un archivo ilegible o sin
 * encabezados reconocibles vuelve como `ok: false` con el motivo. `ok: true` solo si la propuesta pasa `validarEsquema`.
 */
export function proponerEsquemaDesdeXlsx(bytes: Uint8Array, opciones: OpcionesPropuesta = {}): ResultadoPropuesta {
  const avisos: string[] = []
  let hojas: HojaLeida[]
  try {
    hojas = leerXlsxAcotado(bytes)
  } catch (e) {
    if (e instanceof ErrorLectura) return { ok: false, hallazgos: [bloqueante('ARCHIVO_ILEGIBLE', e.message)], avisos, definicionParcial: null }
    throw e
  }
  const candidatas = opciones.hoja ? hojas.filter((h) => h.nombre === opciones.hoja) : hojas
  let hoja: HojaLeida | null = null
  let enc: Encabezados | null = null
  for (const h of candidatas) {
    enc = buscarEncabezados(h)
    if (enc) { hoja = h; break }
  }
  if (!hoja || !enc) {
    return { ok: false, hallazgos: [bloqueante('SIN_ENCABEZADOS', 'No se reconocieron encabezados (Legajo, Conc, Porcen, Cantidad, Importe o equivalentes) en las primeras filas.')], avisos, definicionParcial: null }
  }

  const filasDatos = hoja.celdas.slice(enc.fila + 1).filter((f) => f.some((c) => c !== null))
  const columnas: DefXlsxColumna[] = []
  const vistos = new Set<CampoDestino>()
  for (const c of enc.columnas) {
    if (c.campo === null) { avisos.push(`La columna "${c.texto}" no se reconoce y se ignora.`); continue }
    if (vistos.has(c.campo)) { avisos.push(`La columna "${c.texto}" repite el campo ${c.campo}: se usa la primera.`); continue }
    vistos.add(c.campo)
    const datos = filasDatos.map((f) => f[c.indice] ?? null)
    columnas.push(c.campo === 'legajo' || c.campo === 'concepto' ? columnaDeCodigo(c.campo, c.texto, datos, avisos) : columnaDeValor(c.campo, c.texto, datos, avisos))
  }

  const posiciones = columnas.map((c) => enc.columnas.find((k) => k.campo === c.campo)!.indice)
  const hayVacios = filasDatos.some((f) => posiciones.some((p, i) => CAMPOS_VALOR.includes(columnas[i].campo) && (f[p] ?? null) === null))
  const hayCeros = filasDatos.some((f) => posiciones.some((p, i) => CAMPOS_VALOR.includes(columnas[i].campo) && f[p]?.tipo === 'n' && f[p]?.valor === 0))
  const definicion: DefXlsx = { hoja: hoja.nombre, fila_encabezado: enc.fila + 1, columnas, vacio: !hayVacios && hayCeros ? 'cero' : 'celda_vacia' }

  const version = (opciones.base?.version ?? 0) + 1
  const esquema = { tipo: 'xlsx' as const, version, definicion }
  const hallazgos = validarEsquema(esquema)
  if (hallazgos.length > 0) return { ok: false, hallazgos, avisos, definicionParcial: definicion }
  return { ok: true, esquema, hallazgos, avisos, cambios: opciones.base ? diffEsquemas(opciones.base, esquema) : [] }
}
