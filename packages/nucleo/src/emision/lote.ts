// Lote canónico de una unidad de emisión: (empresa, período, liquidación, filtro de sucursales) — ARCH §4.5.
import type { LoteCanonico, UnidadEmision } from '../destinos/tipos'
import { activoEn } from '../nomina/carga'
import type { Empleado, FilaNovedadCanonica, Liquidacion } from '../puertos'

export interface EntradaLote {
  estudioId: string
  companyId: string
  periodo: string
  liquidacion: Liquidacion
  /** Es la Mensual del período: lleva a todos los empleados activos, tengan o no novedades. */
  esMensual: boolean
  /** Filtro de sucursales; vacío = todas. */
  sucursales: string[]
  empleados: Empleado[]
  /** Las novedades que le tocaron a ESTA liquidación en el reparto. */
  novedades: FilaNovedadCanonica[]
  /** `employeeId|concepto` → id de la traza de cálculo que lo escribió. */
  trazas?: Map<string, string>
}

export const claveUnidad = (u: Pick<UnidadEmision, 'companyId' | 'periodo' | 'liquidacion' | 'filtro'>): string =>
  [u.companyId, u.periodo, u.liquidacion.id, [...(u.filtro.sucursales ?? [])].sort().join(',')].join('|')

export function armarLoteEmision(e: EntradaLote): LoteCanonico {
  const filtro = new Set(e.sucursales)
  const conItems = new Set(e.novedades.map((n) => n.employeeId))
  const empleados = e.empleados
    .filter((x) => (filtro.size === 0 || filtro.has(x.sucursal)) && (conItems.has(x.id) || (e.esMensual && activoEn(x, e.periodo))))
    .sort((a, b) => a.legajoInterno.localeCompare(b.legajoInterno, 'es', { numeric: true }))
  const ids = new Set(empleados.map((x) => x.id))
  return {
    estudioId: e.estudioId,
    unidad: {
      companyId: e.companyId,
      periodo: e.periodo,
      liquidacion: { id: e.liquidacion.id, tipo: e.liquidacion.tipo, orden: e.liquidacion.orden, descripcion: e.liquidacion.descripcion },
      filtro: filtro.size > 0 ? { sucursales: [...filtro].sort() } : {},
    },
    empleados: empleados.map((x) => ({ employeeId: x.id, legajoDestino: x.legajoDestino, sucursal: x.sucursal })),
    items: e.novedades.filter((n) => ids.has(n.employeeId)).map((n) => {
      const trazaId = n.origen === 'calculo' ? e.trazas?.get(`${n.employeeId}|${n.concepto}`) : undefined
      return { employeeId: n.employeeId, concepto: n.concepto, valor: n.valor, origen: n.origen, ...(trazaId ? { trazaId } : {}) }
    }),
  }
}
