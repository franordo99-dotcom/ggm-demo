// Política de nómina (ARCH §4.6, ADR-015): `company_modulos('entrada').config.nomina`.
// El boceto implementa solo la de GGM; Kaspar ("actual") no cambia y no se toca acá.
import type { ConfigDestinoResuelta } from '../destinos/tipos'

export type PoliticaNomina = ConfigDestinoResuelta['politicas']['nomina']

/** GGM: una baja solo se registra cuando alguien la carga; un desconocido se pregunta. */
export const POLITICA_GGM: PoliticaNomina = { bajas: 'explicitas', desconocidos: 'preguntar' }
