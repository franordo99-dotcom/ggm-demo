// lectores/: lector genérico por encabezado y S360_CONTROL (→ M6, M8).
export { ubicarColumnas, leerPorEncabezado, numeroDeCelda, letraDeColumna, normalizarEncabezado, type ColumnaEsperada, type ErrorLector, type Ubicacion } from './generico'
export {
  leerS360Control, leerS360ControlXlsx, leerControlComoCeldas,
  type AvisoControl, type CampoControl, type ColumnaControl, type FilaControl, type ResultadoS360Control,
} from './s360-control'
