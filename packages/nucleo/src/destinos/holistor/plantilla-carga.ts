// Plantilla de carga por cliente: el Excel que el estudio completa con las novedades del mes.
// Las columnas salen de la configuración del estudio (plantillaEntrada: etiqueta y orden por concepto),
// no del código. Completa, o por sucursal con solo los empleados de esa sucursal. Sin CUIL.
import type { ArchivoGenerado, ColumnaPlantilla, MapeoConcepto, TablaPlana } from '../tipos'
import type { ConceptoCanonico, Empleado, FilaNovedadCanonica } from '../../puertos/tipos'
import type { Celda } from '../comun/tabla'
import { sha256Hex } from '../comun/sha256'
import { escribirTablas } from '../comun/xlsx-io'
import { MIME_XLSX } from './generar'
import { mapeosPorConcepto } from './mapeos'

export interface ContextoPlantillaCarga {
  periodo: string // AAAA-MM
  empresaCuit: string
  mapeos: MapeoConcepto[]
  conceptos: ConceptoCanonico[]
  empleados: Empleado[]
}

export interface OpcionesPlantillaCarga {
  /** Vacío o ausente = plantilla completa. */
  sucursales?: string[]
  /** Si viene, la plantilla sale prellenada con los valores cargados. */
  novedades?: FilaNovedadCanonica[]
}

export const HOJA_NOVEDADES = 'Novedades'
export const HOJA_COLUMNAS = 'Columnas'
export const ENCABEZADOS_FIJOS = ['Legajo', 'Apellido y Nombre', 'Sucursal'] as const

const mesDe = (fecha: string) => fecha.slice(0, 7)
const activoEn = (e: Empleado, periodo: string) => mesDe(e.ingreso) <= periodo && (e.egreso === null || mesDe(e.egreso) >= periodo)

export function columnasPlantilla(ctx: Pick<ContextoPlantillaCarga, 'empresaCuit' | 'mapeos'>): ColumnaPlantilla[] {
  return [...mapeosPorConcepto(ctx.mapeos, ctx.empresaCuit).values()]
    .filter((m) => m.orden !== null)
    .sort((a, b) => a.orden! - b.orden!)
    .map((m) => ({ concepto: m.concepto, etiqueta: m.etiquetaEstudio ?? m.concepto, orden: m.orden!, rol: m.rol }))
}

export function empleadosDePlantilla(ctx: ContextoPlantillaCarga, sucursales?: string[]): Empleado[] {
  const filtro = sucursales && sucursales.length > 0 ? new Set(sucursales) : null
  return ctx.empleados
    .filter((e) => activoEn(e, ctx.periodo) && (!filtro || filtro.has(e.sucursal)))
    .sort((a, b) => a.legajoInterno.localeCompare(b.legajoInterno))
}

export function construirPlantillaCarga(ctx: ContextoPlantillaCarga, op: OpcionesPlantillaCarga = {}): { tabla: TablaPlana; columnas: ColumnaPlantilla[] } {
  const columnas = columnasPlantilla(ctx)
  const valores = new Map<string, number>()
  for (const n of op.novedades ?? []) valores.set(`${n.employeeId}|${n.concepto}`, n.valor)
  const filas = empleadosDePlantilla(ctx, op.sucursales).map((e): Celda[] => [
    e.legajoDestino, e.apellidoNombre, e.sucursal,
    ...columnas.map((c): Celda => valores.get(`${e.id}|${c.concepto}`) ?? null),
  ])
  return { tabla: { encabezados: [...ENCABEZADOS_FIJOS, ...columnas.map((c) => c.etiqueta)], filas }, columnas }
}

const limpio = (s: string) => s.replace(/[^A-Za-z0-9-]/g, '')

export function nombrePlantillaCarga(ctx: Pick<ContextoPlantillaCarga, 'empresaCuit' | 'periodo'>, sucursales?: string[]): string {
  const suc = sucursales && sucursales.length > 0 ? `_suc${sucursales.map(limpio).join('-')}` : ''
  return `PLANTILLA_${ctx.empresaCuit.replace(/\D/g, '')}_${ctx.periodo}${suc}.xlsx`
}

/** xlsx: hoja `Novedades` (lo que se completa) y hoja `Columnas` (qué es cada columna). */
export function generarPlantillaCarga(ctx: ContextoPlantillaCarga, op: OpcionesPlantillaCarga = {}): ArchivoGenerado {
  const { tabla, columnas } = construirPlantillaCarga(ctx, op)
  const unidad = new Map(ctx.conceptos.map((c) => [c.codigo, c.unidad]))
  const ayuda: TablaPlana = {
    encabezados: ['Columna', 'Concepto', 'Unidad', 'Uso'],
    filas: columnas.map((c): Celda[] => [c.etiqueta, c.concepto, unidad.get(c.concepto) ?? null, c.rol === 'destino' ? 'Va a Holistor' : 'Alimenta reglas de cálculo']),
  }
  const bytes = escribirTablas([{ nombre: HOJA_NOVEDADES, tabla }, { nombre: HOJA_COLUMNAS, tabla: ayuda }])
  return { nombre: nombrePlantillaCarga(ctx, op.sucursales), mime: MIME_XLSX, bytes, sha256: sha256Hex(bytes) }
}
