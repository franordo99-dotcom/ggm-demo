// calculo/: parser, evaluador, motor, traza, histórico e importar_resultado (→ M6).
export { parsear, dependencias, aTexto, FUNCIONES_PERMITIDAS, ESPACIOS_PERMITIDOS, ATRIBUTOS_EMP, AGREGACIONES, type Nodo, type ErrorSintaxis, type ResultadoParseo } from './parser'
export { D, evaluar, redondear, decimalATexto, ErrorEvaluacion, type Dec, type Resolutor, type Resuelto } from './evaluador'
export { validarRegla, validarEnConjunto, reglasVigentes, ordenarReglas, sinVersion, dependenciasDeRegla, type CatalogoValidacion, type ErrorRegla } from './reglas'
export { REGLAS_GGM } from './reglas-ggm'
export { calcularCorrida, hashDeEntradas, politicaDe, type EntradaCorrida, type SalidaCorrida } from './motor'
export { detectarConflictos, planificarAplicacion, claveConflicto, type PlanAplicacion } from './conflictos'
export { periodosAnteriores, diasDelMes, resolverBase } from './historia'
export { leerResultadosImportados, leerImportacionXlsx, calculadoraEjemplo } from './importar-resultado'
export { detectarPeriodo, basesDeControl, coberturaHistorico, type CoberturaHistorico, type EstadoCelda, type FilaCobertura } from './historico'
export {
  calcularBorrador, decidirConflicto, aplicarBorrador, descartarBorrador, cargarNovedadAMano, guardarReglaNueva, importarResultadoExcel,
  previsualizarControl, reemplazarPeriodo, grabarHistorico, quitarHistorico, guardarPoliticaHistoria,
  type PuertosCalculo, type PrevisualizacionControl,
} from './servicio'
export { describirFuente, describirTraza, expresionConValores } from './traza-texto'
export type * from './tipos'
