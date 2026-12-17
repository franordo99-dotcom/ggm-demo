// Puertos del núcleo (DEMO_SPEC §2.2). Los tipos de dominio están en ./tipos.
export type { Reloj } from './reloj'
export { relojFijo } from './reloj'
export type { Azar } from './azar'
export { azarSemilla } from './azar'
export type {
  Casa, Empresa, Sucursal, ConceptoCanonico, Empleado, AtributoEmpleado, FilaNovedadCanonica,
  CambioNovedad, ResultadoGuardado, Liquidacion, Asignacion, TablaValor, BaseEmpleadoPeriodo,
  EmisionRegistrada, FilaEmitida, RepoLiquidaciones, AltaPendiente, AliasCruce, ResolucionAlta, RepoConfig, RepoNovedades, RepoNomina, RepoEmisiones, RepoCalculo, RepoPlanilla,
  RepoEsquemas, RegistroVersionEsquema, ResultadoEsquema, RepoExplicaciones,
} from './tipos'
