// Una alta pendiente bloquea la emisión (ARCH §4.6, ADR-015). D6 junta estos hallazgos con los del destino.
import type { Hallazgo } from '../destinos/tipos'
import type { AltaPendiente } from '../puertos/tipos'

export function hallazgosAltasPendientes(altas: AltaPendiente[]): Hallazgo[] {
  return altas
    .filter((a) => a.estado === 'pendiente')
    .map((a) => {
      const quien = [a.nombre, a.legajo].filter((x) => x !== null && x !== '').join(' · ') || `fila ${a.numeroFila}`
      return {
        severidad: 'bloqueante' as const,
        codigo: 'ALTA_PENDIENTE',
        mensaje: `Hay un alta pendiente (${quien}, fila ${a.numeroFila} del Excel): resolvela en Altas antes de emitir.`,
      }
    })
}
