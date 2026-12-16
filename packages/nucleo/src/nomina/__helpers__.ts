// Apoyo de los tests de nómina: contexto armado con el fixture ggm-referencia.
import { generarGgmReferencia, type FixtureGgm } from '../destinos/__fixtures__/ggm-referencia/generar'
import { columnasPlantilla } from '../destinos/holistor/plantilla-carga'
import type { ContextoEntrada } from './entrada'
import { POLITICA_GGM } from './politica'
import type { ContextoCarga } from './carga'

export const fx: FixtureGgm = generarGgmReferencia()

export const ctxEntrada = (alias?: ContextoEntrada['alias']): ContextoEntrada => ({
  columnas: columnasPlantilla({ empresaCuit: fx.empresa.cuit, mapeos: fx.mapeos }),
  conceptos: fx.conceptos,
  alias,
})

export const ctxCarga = (extra: Partial<ContextoCarga> = {}): ContextoCarga => ({
  companyId: fx.empresa.id,
  periodo: fx.periodo,
  empleados: fx.empleados,
  cruces: [],
  altas: [],
  novedadesActuales: [],
  politica: POLITICA_GGM,
  ...extra,
})
