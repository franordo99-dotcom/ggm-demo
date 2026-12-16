// Herencia casa → empresa de los mapeos de concepto (ADR-006): la fila de la empresa reemplaza
// entera a la de la casa para ese concepto; si la empresa no tiene fila, rige la de la casa.
// Una fila de otra empresa nunca cuenta. TypeScript puro, sin acceso a datos.
import type { MapeoConcepto } from '../destinos/tipos'

export type FuenteMapeo = 'empresa' | 'casa'

export interface MapeoEfectivo {
  mapeo: MapeoConcepto
  fuente: FuenteMapeo
  /** Fila de la casa que la empresa pisa (null si no hay fila de casa o si el efectivo ya es el de la casa). */
  pisa: MapeoConcepto | null
}

/** Un mapeo efectivo por concepto, en el orden en que aparece cada concepto por primera vez. */
export function resolverHerencia(mapeos: MapeoConcepto[], empresaCuit: string): MapeoEfectivo[] {
  const orden: string[] = []
  const casa = new Map<string, MapeoConcepto>()
  const empresa = new Map<string, MapeoConcepto>()
  for (const m of mapeos) {
    if (m.empresaCuit !== null && m.empresaCuit !== empresaCuit) continue // mapeo de otra empresa
    if (!casa.has(m.concepto) && !empresa.has(m.concepto)) orden.push(m.concepto)
    const destino = m.empresaCuit === null ? casa : empresa
    if (!destino.has(m.concepto)) destino.set(m.concepto, m)
  }
  return orden.map((c): MapeoEfectivo => {
    const e = empresa.get(c)
    const k = casa.get(c) ?? null
    return e ? { mapeo: e, fuente: 'empresa', pisa: k } : { mapeo: k!, fuente: 'casa', pisa: null }
  })
}

export function mapeosEfectivos(mapeos: MapeoConcepto[], empresaCuit: string): MapeoConcepto[] {
  return resolverHerencia(mapeos, empresaCuit).map((x) => x.mapeo)
}
