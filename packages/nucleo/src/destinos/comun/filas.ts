import type Decimal from 'decimal.js'

/**
 * Fila ya resuelta para el destino: legajo y concepto en el formato del archivo (sin relleno todavía),
 * valores exactos en Decimal. Regla de redondeo (X5): cada generador redondea UNA vez, al final, a los
 * `decimales` de su columna con ROUND_HALF_UP (la mitad se aleja del cero).
 */
export interface FilaDestino {
  legajo: string
  concepto: string
  porcentaje: Decimal | null
  cantidad: Decimal | null
  importe: Decimal | null
}
