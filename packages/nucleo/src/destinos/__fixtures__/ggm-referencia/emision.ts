// Armado de un lote y de una configuración de destino a partir del fixture, para tests y pantallas.
// `emision/` (D6) trae el armado de verdad (liquidaciones y asignaciones); este es el de una sola
// liquidación Mensual con todas las novedades, que es lo que necesita D2.
import type { ConfigDestinoResuelta, EsquemaDestino, LoteCanonico, MapeoConcepto } from '../../tipos'
import type { FixtureGgm } from './generar'

export interface OpcionesLote {
  sucursales?: string[] // filtra empleados (y sus items)
  liquidacion?: { id: string; tipo: string; orden: number; descripcion: string }
}

export function armarLoteReferencia(fx: FixtureGgm, opciones: OpcionesLote = {}, novedades = fx.novedades): LoteCanonico {
  const filtro = opciones.sucursales && opciones.sucursales.length > 0 ? new Set(opciones.sucursales) : null
  const empleados = fx.empleados.filter((e) => !filtro || filtro.has(e.sucursal))
  const ids = new Set(empleados.map((e) => e.id))
  return {
    estudioId: fx.casa.id,
    unidad: {
      companyId: fx.empresa.id,
      periodo: fx.periodo,
      liquidacion: opciones.liquidacion ?? { id: fx.liquidaciones[0].id, tipo: fx.liquidaciones[0].tipo, orden: fx.liquidaciones[0].orden, descripcion: fx.liquidaciones[0].descripcion },
      filtro: filtro ? { sucursales: [...filtro].sort() } : {},
    },
    empleados: empleados.map((e) => ({ employeeId: e.id, legajoDestino: e.legajoDestino, sucursal: e.sucursal })),
    items: novedades.filter((n) => ids.has(n.employeeId)).map((n) => ({ employeeId: n.employeeId, concepto: n.concepto, valor: n.valor, origen: n.origen })),
  }
}

export function configReferencia(fx: FixtureGgm, esquema: EsquemaDestino | null, mapeos: MapeoConcepto[] = fx.mapeos): ConfigDestinoResuelta {
  return {
    companyId: fx.empresa.id,
    empresaCuit: fx.empresa.cuit,
    destinoKey: 'holistor',
    esquema,
    mapeos,
    legajos: Object.fromEntries(fx.empleados.map((e) => [e.id, e.legajoDestino])),
    politicas: { nomina: { bajas: 'explicitas', desconocidos: 'preguntar' }, reproceso: 'avisar' },
  }
}

/** Códigos de 4 dígitos (ficticios) para la variante escritorio HOLISTOR_WIN_TXT38: "el mapeo de esa empresa tiene que tener códigos de 4 dígitos" (ARCH §4.1.C). */
const CODIGOS_4: Record<string, string> = { '002000': '2000', '002100': '2100', '007000': '7000', '010000': '1000', '019000': '1900', '900001': '9001', '900002': '9002', '900003': '9003' }
export function mapeosDe4Digitos(mapeos: MapeoConcepto[]): MapeoConcepto[] {
  return mapeos.map((m) => (m.codigoHolistor && CODIGOS_4[m.codigoHolistor] ? { ...m, codigoHolistor: CODIGOS_4[m.codigoHolistor], ficticio: true } : m))
}
