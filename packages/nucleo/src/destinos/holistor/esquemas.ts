// Esquemas semilla de Holistor (ADR-005, ARCH §4.1): son datos, no código. En estudio360 viven en
// `esquemas_destino`; acá se exportan como constantes con el `nombre` que lleva la fila de la base.
import type { EsquemaDestino } from '../tipos'

export type EsquemaNombrado = EsquemaDestino & { nombre: string }

export const HOLISTOR_WEB_XLSX_V1: EsquemaNombrado = {
  nombre: 'HOLISTOR_WEB_XLSX',
  tipo: 'xlsx',
  version: 1,
  definicion: {
    hoja: 'Novedades',
    fila_encabezado: 1,
    columnas: [
      { campo: 'legajo', encabezado: 'Legajo', celda: 'texto', largo: 8, relleno: '0' },
      { campo: 'concepto', encabezado: 'Conc', celda: 'texto', largo: 6, relleno: '0' },
      { campo: 'porcentaje', encabezado: 'Porcen', celda: 'numero', decimales: 2 },
      { campo: 'cantidad', encabezado: 'Cantidad', celda: 'numero', decimales: 2 },
      { campo: 'importe', encabezado: 'Importe', celda: 'numero', decimales: 2 },
    ],
    vacio: 'celda_vacia',
  },
}

export const HOLISTOR_WEB_TXT40_V1: EsquemaNombrado = {
  nombre: 'HOLISTOR_WEB_TXT40',
  tipo: 'ancho_fijo',
  version: 1,
  definicion: {
    largo_renglon: 40,
    codificacion: 'windows-1252',
    fin_de_linea: 'CRLF',
    campos: [
      { campo: 'legajo', desde: 1, hasta: 8, largo: 8, relleno: '0', obligatorio: true },
      { campo: 'concepto', desde: 9, hasta: 14, largo: 6, relleno: '0', obligatorio: true },
      { campo: 'cantidad', desde: 15, hasta: 24, largo: 10, decimales: 2, relleno: '0', obligatorio: false },
      { campo: 'porcentaje', desde: 25, hasta: 30, largo: 6, decimales: 2, relleno: '0', obligatorio: false },
      { campo: 'importe', desde: 31, hasta: 40, largo: 10, decimales: 2, relleno: '0', obligatorio: false },
    ],
  },
}

/** Variante escritorio (§4.1.C): el mismo ancho fijo con Concepto de 4 (9–12) y renglón de 38. Solo es una fila de datos. */
export const HOLISTOR_WIN_TXT38_V1: EsquemaNombrado = {
  nombre: 'HOLISTOR_WIN_TXT38',
  tipo: 'ancho_fijo',
  version: 1,
  definicion: {
    largo_renglon: 38,
    codificacion: 'windows-1252',
    fin_de_linea: 'CRLF',
    concepto_largo: 4,
    campos: [
      { campo: 'legajo', desde: 1, hasta: 8, largo: 8, relleno: '0', obligatorio: true },
      { campo: 'concepto', desde: 9, hasta: 12, largo: 4, relleno: '0', obligatorio: true },
      { campo: 'cantidad', desde: 13, hasta: 22, largo: 10, decimales: 2, relleno: '0', obligatorio: false },
      { campo: 'porcentaje', desde: 23, hasta: 28, largo: 6, decimales: 2, relleno: '0', obligatorio: false },
      { campo: 'importe', desde: 29, hasta: 38, largo: 10, decimales: 2, relleno: '0', obligatorio: false },
    ],
  },
}

export const ESQUEMAS_SEMILLA: EsquemaNombrado[] = [HOLISTOR_WEB_XLSX_V1, HOLISTOR_WEB_TXT40_V1, HOLISTOR_WIN_TXT38_V1]
