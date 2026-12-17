// Vista previa de un esquema de Holistor con los datos del lote: las filas salen de `construirFilas`
// (mismos mapeos, legajos y reglas que la emisión) y el archivo de muestra, de los generadores del esquema.
import type { ConfigDestinoResuelta, EsquemaDestino, Hallazgo, LoteCanonico } from '../tipos'
import { vistaPreviaEsquema, type OpcionesVista, type VistaPrevia } from '../comun/vista-previa'
import { construirFilas } from './filas'

export interface VistaPreviaHolistor {
  vista: VistaPrevia
  /** Bloqueantes y avisos de las filas con ESTE esquema (p. ej. un valor que ya no entra). */
  hallazgos: Hallazgo[]
}

export function vistaPreviaHolistor(lote: LoteCanonico, cfg: ConfigDestinoResuelta, esquema: EsquemaDestino | null, opciones: OpcionesVista = {}): VistaPreviaHolistor {
  const { filas, hallazgos } = construirFilas(lote, { ...cfg, esquema })
  return { vista: vistaPreviaEsquema(esquema, filas, opciones), hallazgos }
}
