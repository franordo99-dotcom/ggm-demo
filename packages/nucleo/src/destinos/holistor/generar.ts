// `generar` del contrato: valida con las mismas reglas que `validar` y despacha por `esquema.tipo` (ADR-005).
// Si hay algún bloqueante no escribe nada: lanza ErrorGeneracion con los hallazgos.
import type { ArchivoGenerado, ConfigDestinoResuelta, Hallazgo, LoteCanonico } from '../tipos'
import { generarAnchoFijo } from '../comun/ancho-fijo'
import { sha256Hex } from '../comun/sha256'
import { generarXlsxDestino } from '../comun/xlsx-destino'
import { construirFilas } from './filas'

export const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
export const MIME_TXT = 'text/plain'

export class ErrorGeneracion extends Error {
  constructor(public readonly hallazgos: Hallazgo[]) {
    const b = hallazgos.filter((h) => h.severidad === 'bloqueante')
    super(`No se puede generar el archivo: ${b.length} bloqueante(s). ${b.map((h) => `${h.codigo}: ${h.mensaje}`).join(' | ')}`)
    this.name = 'ErrorGeneracion'
  }
}

const limpio = (s: string) => s.replace(/[^A-Za-z0-9-]/g, '')

/** `HOLISTOR_<cuit>_<AAAA-MM>_<tipo><orden>[_suc<cod>]_v<n>.<ext>` (ARCH §4.1.A). Sin nombres ni CUIL de personas. */
export function nombreArchivo(lote: LoteCanonico, cfg: ConfigDestinoResuelta, versionEmision = 1): string {
  const u = lote.unidad
  const suc = u.filtro.sucursales && u.filtro.sucursales.length > 0 ? `_suc${u.filtro.sucursales.map(limpio).join('-')}` : ''
  const ext = cfg.esquema?.tipo === 'xlsx' ? 'xlsx' : 'txt'
  return `HOLISTOR_${cfg.empresaCuit.replace(/\D/g, '')}_${u.periodo}_${limpio(u.liquidacion.tipo)}${u.liquidacion.orden}${suc}_v${versionEmision}.${ext}`
}

export interface OpcionesGenerar {
  /** Número de la emisión de esta unidad (reemisión = 2, 3...). Lo lleva `emision/` en D6. Por defecto 1. */
  versionEmision?: number
}

export function generarHolistor(lote: LoteCanonico, cfg: ConfigDestinoResuelta, opciones: OpcionesGenerar = {}): ArchivoGenerado {
  const { filas, hallazgos } = construirFilas(lote, cfg)
  if (hallazgos.some((h) => h.severidad === 'bloqueante') || !cfg.esquema) throw new ErrorGeneracion(hallazgos)
  const nombre = nombreArchivo(lote, cfg, opciones.versionEmision ?? 1)
  const e = cfg.esquema
  const bytes = e.tipo === 'xlsx' ? generarXlsxDestino(filas, e.definicion) : generarAnchoFijo(filas, e.definicion).bytes
  return { nombre, mime: e.tipo === 'xlsx' ? MIME_XLSX : MIME_TXT, bytes, sha256: sha256Hex(bytes) }
}
