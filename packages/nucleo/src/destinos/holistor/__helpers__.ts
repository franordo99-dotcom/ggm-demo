// Apoyo de los tests de Holistor: el ejemplo sintético de ARCH §4.1 (dos empleados, cinco conceptos).
import type { ConfigDestinoResuelta, EsquemaDestino, ItemCanonico, LoteCanonico, MapeoConcepto } from '../tipos'

export const CUIT = '30-00000000-0'

const m = (concepto: string, codigo: string | null, campo: MapeoConcepto['campoDestino'], rol: MapeoConcepto['rol'] = 'destino', empresaCuit: string | null = null): MapeoConcepto => ({
  empresaCuit, concepto, rol, etiquetaEstudio: concepto, orden: 1, codigoHolistor: codigo, campoDestino: campo, transformacion: rol === 'destino' ? 'ninguna' : null,
})

/** Mapeos del ejemplo de ARCH §4.1: códigos del wiki. */
export const MAPEOS_EJEMPLO: MapeoConcepto[] = [
  m('HE_50', '002000', 'cantidad'),
  m('HE_100', '002100', 'cantidad'),
  m('GRATIFICACION', '007000', 'importe'),
  m('FALTAS_INJ', '010000', 'cantidad'),
  m('PRESENTISMO', '019000', 'porcentaje'),
  m('MIN_TARDE', null, null, 'entrada_calculo', CUIT),
]
export const MAPEOS_EJEMPLO_4: MapeoConcepto[] = MAPEOS_EJEMPLO.map((x) => (x.codigoHolistor ? { ...x, codigoHolistor: ({ '002000': '2000', '002100': '2100', '007000': '7000', '010000': '1000', '019000': '1900' } as Record<string, string>)[x.codigoHolistor] } : x))

export const ITEMS_EJEMPLO: ItemCanonico[] = [
  { employeeId: 'e123', concepto: 'HE_50', valor: 12.5, origen: 'excel' },
  { employeeId: 'e123', concepto: 'GRATIFICACION', valor: 45000, origen: 'grilla' },
  { employeeId: 'e123', concepto: 'FALTAS_INJ', valor: 2, origen: 'excel' },
  { employeeId: 'e45', concepto: 'HE_100', valor: 3, origen: 'excel' },
  { employeeId: 'e45', concepto: 'PRESENTISMO', valor: 10, origen: 'excel' },
]

export function lote(items: ItemCanonico[] = ITEMS_EJEMPLO, extra: Partial<LoteCanonico> = {}): LoteCanonico {
  return {
    estudioId: 'casa-x',
    unidad: { companyId: 'emp-x', periodo: '2026-12', liquidacion: { id: 'liq-1', tipo: 'mensual', orden: 1, descripcion: 'Mensual' }, filtro: {} },
    empleados: [
      { employeeId: 'e123', legajoDestino: '123', sucursal: '01' },
      { employeeId: 'e45', legajoDestino: '45', sucursal: '02' },
    ],
    items,
    ...extra,
  }
}

export function config(esquema: EsquemaDestino | null, mapeos: MapeoConcepto[] = MAPEOS_EJEMPLO): ConfigDestinoResuelta {
  return {
    companyId: 'emp-x', empresaCuit: CUIT, destinoKey: 'holistor', esquema, mapeos,
    legajos: { e123: '123', e45: '45' },
    politicas: { nomina: { bajas: 'explicitas', desconocidos: 'preguntar' }, reproceso: 'avisar' },
  }
}
