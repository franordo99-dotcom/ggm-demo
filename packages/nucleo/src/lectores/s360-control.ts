// Lector de S360_CONTROL (ARCH §4.8, ADR-016): el Listado del Usuario de Holistor con legajo + conceptos de
// novedad (importe, cantidad, porcentaje) + NETO. Alimenta el histórico de bases (D5) y el comparador (D8).
// Las columnas se ubican por encabezado: "007000 Importe" = código de Holistor + campo.
import type { Celda, TablaPlana } from '../destinos/comun/tabla'
import { ErrorLectura, hojaATabla, leerXlsxAcotado } from '../destinos/comun/xlsx-io'
import type { LectorSalidaDestino } from '../destinos/tipos'
import { normalizarLegajo } from '../nomina/normalizar'
import { numeroDeCelda, ubicarColumnas, type ColumnaEsperada, type ErrorLector } from './generico'

export type CampoControl = 'cantidad' | 'importe' | 'porcentaje'

export interface ColumnaControl {
  encabezado: string
  indice: number
  codigoHolistor: string // 6 dígitos
  campo: CampoControl
}

export interface FilaControl {
  legajo: string
  apellidoNombre: string | null
  /** encabezado de la columna → valor (null = celda vacía). */
  valores: Record<string, number | null>
  neto: number | null
  fila: number // fila de la hoja (la 1 es el encabezado)
}

export interface AvisoControl {
  codigo: 'COLUMNA_IGNORADA' | 'VALOR_INVALIDO' | 'LEGAJO_REPETIDO' | 'FILA_SIN_LEGAJO'
  mensaje: string
}

export type ResultadoS360Control =
  | { ok: true; columnas: ColumnaControl[]; tieneNeto: boolean; filas: FilaControl[]; avisos: AvisoControl[] }
  | { ok: false; errores: ErrorLector[] }

const ESPERADAS: ColumnaEsperada[] = [
  { clave: 'legajo', alias: ['legajo', 'leg', 'nro legajo', 'numero de legajo'], obligatoria: true },
  { clave: 'nombre', alias: ['apellido y nombre', 'apellido y nombres', 'apellidos y nombres', 'nombre y apellido', 'empleado', 'nombre'], obligatoria: false },
  { clave: 'neto', alias: ['neto', 'neto a cobrar', 'neto cobrar', 'total neto'], obligatoria: false },
]

const PATRON_CONCEPTO = /^(\d{3,6}) (cantidad|importe|porcen\w*|porcentaje)$/

function campoDe(palabra: string): CampoControl {
  if (palabra === 'cantidad') return 'cantidad'
  if (palabra === 'importe') return 'importe'
  return 'porcentaje'
}

/** `mapaEncabezados`: clave ('legajo' | 'nombre' | 'neto') → cómo se llama la columna en esa casa (P-16). */
export function leerS360Control(tabla: TablaPlana, mapaEncabezados: Record<string, string> = {}): ResultadoS360Control {
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const esConcepto = (n: string) => PATRON_CONCEPTO.test(n)
  const u = ubicarColumnas(tabla.encabezados, ESPERADAS, mapaEncabezados, esConcepto)
  if (!u.ok) return u

  const columnas: ColumnaControl[] = []
  tabla.encabezados.forEach((h, indice) => {
    const m = PATRON_CONCEPTO.exec(norm(h))
    if (m) columnas.push({ encabezado: h, indice, codigoHolistor: m[1].padStart(6, '0'), campo: campoDe(m[2]) })
  })
  const avisos: AvisoControl[] = u.sobrantes.map((h) => ({ codigo: 'COLUMNA_IGNORADA', mensaje: `La columna «${h}» no se reconoce y se ignora.` }))
  if (columnas.length === 0) {
    return { ok: false, errores: [{ codigo: 'COLUMNA_FALTANTE', mensaje: 'No hay columnas de conceptos: se esperan encabezados como «007000 Importe» (código de Holistor + Cantidad, Importe o Porcen).' }] }
  }

  const filas: FilaControl[] = []
  const vistos = new Set<string>()
  tabla.filas.forEach((f, i) => {
    const fila = i + 2
    const legajo = normalizarLegajo(f[u.indices.legajo] as Celda)
    if (legajo === null) {
      if (f.some((c) => c !== null && String(c).trim() !== '')) avisos.push({ codigo: 'FILA_SIN_LEGAJO', mensaje: `Fila ${fila}: no tiene legajo, se ignora.` })
      return
    }
    if (vistos.has(legajo)) avisos.push({ codigo: 'LEGAJO_REPETIDO', mensaje: `Fila ${fila}: el legajo ${legajo} ya apareció; vale la última fila.` })
    vistos.add(legajo)
    const leer = (c: Celda, donde: string): number | null => {
      const n = numeroDeCelda(c)
      if (n.tipo === 'numero') return n.valor
      if (n.tipo === 'invalido') avisos.push({ codigo: 'VALOR_INVALIDO', mensaje: `Fila ${fila}, ${donde}: «${n.texto}» no es un número, se ignora.` })
      return null
    }
    const valores: Record<string, number | null> = {}
    for (const c of columnas) valores[c.encabezado] = leer(f[c.indice] ?? null, c.encabezado)
    const nombre = u.indices.nombre !== undefined ? f[u.indices.nombre] : null
    const entrada: FilaControl = {
      legajo,
      apellidoNombre: nombre === null || nombre === undefined || String(nombre).trim() === '' ? null : String(nombre).trim(),
      valores,
      neto: u.indices.neto !== undefined ? leer(f[u.indices.neto] ?? null, 'NETO') : null,
      fila,
    }
    const previa = filas.findIndex((x) => x.legajo === legajo)
    if (previa >= 0) filas[previa] = entrada
    else filas.push(entrada)
  })
  return { ok: true, columnas, tieneNeto: u.indices.neto !== undefined, filas, avisos }
}

export function leerS360ControlXlsx(bytes: Uint8Array, mapaEncabezados: Record<string, string> = {}): ResultadoS360Control {
  try {
    const hojas = leerXlsxAcotado(bytes)
    if (hojas.length === 0) return { ok: false, errores: [{ codigo: 'SIN_ENCABEZADOS', mensaje: 'El archivo no tiene hojas.' }] }
    return leerS360Control(hojaATabla(hojas[0]), mapaEncabezados)
  } catch (e) {
    if (e instanceof ErrorLectura) return { ok: false, errores: [{ codigo: 'SIN_ENCABEZADOS', mensaje: e.message }] }
    throw e
  }
}

/** Forma del contrato `LectorSalidaDestino.leerControl` (ARCH §3.1): celdas legajo × columna. */
export function leerControlComoCeldas(tabla: TablaPlana, mapa?: Record<string, string>): ReturnType<LectorSalidaDestino['leerControl']> {
  const r = leerS360Control(tabla, mapa)
  if (!r.ok) return []
  return r.filas.flatMap((f) => [
    ...r.columnas.map((c) => ({ legajo: f.legajo, columna: c.encabezado, valor: f.valores[c.encabezado] })),
    ...(r.tieneNeto ? [{ legajo: f.legajo, columna: 'NETO', valor: f.neto }] : []),
  ])
}
