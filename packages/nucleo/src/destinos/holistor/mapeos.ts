// Resolución mínima de mapeos para emitir: dentro de `ConfigDestinoResuelta.mapeos` la empresa pisa a la
// casa por concepto (ADR-006). La herencia completa y la planilla de mapeos llegan en D3 (casa/herencia.ts).
import type { MapeoConcepto } from '../tipos'

export function mapeosPorConcepto(mapeos: MapeoConcepto[], empresaCuit: string): Map<string, MapeoConcepto> {
  const m = new Map<string, MapeoConcepto>()
  for (const x of mapeos) {
    if (x.empresaCuit !== null && x.empresaCuit !== empresaCuit) continue // mapeo de otra empresa
    const previo = m.get(x.concepto)
    if (!previo || (previo.empresaCuit === null && x.empresaCuit !== null)) m.set(x.concepto, x)
  }
  return m
}
