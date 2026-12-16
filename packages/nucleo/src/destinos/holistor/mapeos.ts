// Resolución de mapeos para emitir: la empresa pisa a la casa por concepto (ADR-006). La regla vive
// en casa/herencia.ts; esto solo la deja indexada por concepto para los generadores.
import type { MapeoConcepto } from '../tipos'
import { mapeosEfectivos } from '../../casa/herencia'

export function mapeosPorConcepto(mapeos: MapeoConcepto[], empresaCuit: string): Map<string, MapeoConcepto> {
  return new Map(mapeosEfectivos(mapeos, empresaCuit).map((m) => [m.concepto, m]))
}
