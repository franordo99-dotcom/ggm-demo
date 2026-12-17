// emision/: liquidaciones, reparto e invariante, lote por unidad, diff y reproceso, resumen de control (→ M5).
export { mensualDe, liquidacionesConMensual, repartirNovedades, verificarInvariante, type Reparto, type VueltaAMensual, type ConflictoLiquidacion } from './reparto'
export { armarLoteEmision, claveUnidad, type EntradaLote } from './lote'
export { diffEmision, aplicarPoliticaReproceso, type DiffEmision, type FilaDiff, type PoliticaReproceso, type ResultadoPolitica } from './diff'
export { armarResumenControl, trazasDeLaEmision, HOJAS_RESUMEN, type MetaResumen } from './resumen'
export {
  asegurarMensual, leerContexto, prepararUnidad, sucursalesConFilas, emitir, emitirPorSucursal, hallazgosDeCalculo, ErrorEmision,
  type ArgsUnidad, type ContextoEmision, type EmisionGenerada, type Preparacion, type PuertosEmision, type ResultadoEmitir, type ResultadoPorSucursal,
} from './servicio'
