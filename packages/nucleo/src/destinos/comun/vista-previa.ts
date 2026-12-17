// Vista previa de un esquema (D7): el archivo que saldría con unas filas de muestra, armado con los mismos
// generadores que usa la emisión (`generarXlsxDestino`, `generarAnchoFijo`). Lo que se ve es lo que se escribe.
import type { CampoDestino, DefAnchoFijo, EsquemaDestino, Hallazgo } from '../tipos'
import { generarAnchoFijo } from './ancho-fijo'
import { validarEsquema } from './esquema'
import type { FilaDestino } from './filas'
import { sha256Hex } from './sha256'
import { generarXlsxDestino } from './xlsx-destino'
import { leerXlsx, type CeldaLeida } from './xlsx-io'

export interface CeldaVista {
  texto: string
  tipo: 'texto' | 'numero'
}

export interface VistaXlsx {
  ok: true
  tipo: 'xlsx'
  hoja: string
  filaEncabezado: number
  encabezados: string[]
  filas: Array<Array<CeldaVista | null>>
  totalFilas: number
  sha256: string
}

export interface VistaAnchoFijo {
  ok: true
  tipo: 'ancho_fijo'
  largoRenglon: number
  campos: Array<{ campo: CampoDestino; desde: number; hasta: number; largo: number }>
  renglones: string[]
  totalFilas: number
  sha256: string
}

export type VistaPrevia = VistaXlsx | VistaAnchoFijo | { ok: false; hallazgos: Hallazgo[] }

export interface OpcionesVista {
  /** Cuántas filas se muestran (el archivo real lleva todas). Por defecto 8. */
  maxFilas?: number
}

const bloqueante = (mensaje: string): Hallazgo => ({ severidad: 'bloqueante', codigo: 'VISTA_PREVIA', mensaje })

/** Lo que se ve en la celda: el formato numérico (`0.00`, `00000000`) manda sobre el valor crudo. */
function textoDe(c: CeldaLeida): CeldaVista {
  if (c.tipo === 's') return { texto: String(c.valor), tipo: 'texto' }
  const v = c.valor as number
  const z = c.formato
  if (z && /^0+$/.test(z)) return { texto: String(v).padStart(z.length, '0'), tipo: 'numero' }
  const dec = z ? /\.(0+)$/.exec(z)?.[1].length : undefined
  return { texto: dec !== undefined ? v.toFixed(dec) : String(v), tipo: 'numero' }
}

/**
 * Archivo de muestra de `esquema` con las primeras filas de `filas`. Las filas ya vienen en el formato del
 * destino (legajo y concepto sin relleno). Un esquema inválido o un valor que no entra devuelven hallazgos.
 */
export function vistaPreviaEsquema(esquema: EsquemaDestino | null | undefined, filas: FilaDestino[], opciones: OpcionesVista = {}): VistaPrevia {
  const invalidos = validarEsquema(esquema)
  if (invalidos.length > 0 || !esquema) return { ok: false, hallazgos: invalidos }
  const muestra = filas.slice(0, opciones.maxFilas ?? 8)
  try {
    if (esquema.tipo === 'xlsx') {
      const def = esquema.definicion
      const bytes = generarXlsxDestino(muestra, def)
      const hoja = leerXlsx(bytes)[0]
      const cab = hoja.celdas[def.fila_encabezado - 1] ?? []
      return {
        ok: true, tipo: 'xlsx', hoja: def.hoja, filaEncabezado: def.fila_encabezado,
        encabezados: cab.map((c) => (c ? String(c.valor) : '')),
        filas: hoja.celdas.slice(def.fila_encabezado).map((f) => f.map((c) => (c ? textoDe(c) : null))),
        totalFilas: filas.length, sha256: sha256Hex(bytes),
      }
    }
    const def: DefAnchoFijo = esquema.definicion
    const { texto, bytes } = generarAnchoFijo(muestra, def)
    return {
      ok: true, tipo: 'ancho_fijo', largoRenglon: def.largo_renglon,
      campos: [...def.campos].sort((a, b) => a.desde - b.desde).map((c) => ({ campo: c.campo, desde: c.desde, hasta: c.hasta, largo: c.largo })),
      renglones: texto.split('\r\n').filter((r) => r.length > 0), totalFilas: filas.length, sha256: sha256Hex(bytes),
    }
  } catch (e) {
    if (e instanceof RangeError) return { ok: false, hallazgos: [bloqueante(`Con este esquema un valor de muestra no entra: ${e.message}.`)] }
    throw e
  }
}
