// Generador xlsx por definición (ARCH §4.1.A): las columnas salen de `definicion.columnas`, en ese orden y
// con esos encabezados; cambiar de formato es una versión nueva del esquema, no código (ADR-005).
import type { CampoDestino, DefXlsx, DefXlsxColumna } from '../tipos'
import type { FilaDestino } from './filas'
import { decimal, formatoNumeroXlsx, redondear, textoConComa } from './numeros'
import { escribirXlsx, type CeldaXlsx } from './xlsx-io'

const DECIMALES_POR_DEFECTO = 2

export const decimalesDe = (c: Pick<DefXlsxColumna, 'decimales'>) => c.decimales ?? DECIMALES_POR_DEFECTO

/** Celda de texto con relleno a la izquierda hasta `largo` (si lo hay). Más largo que `largo` es un error de quien llama. */
export function textoRelleno(valor: string, c: Pick<DefXlsxColumna, 'largo' | 'relleno'>): string {
  if (c.largo === undefined) return valor
  if (valor.length > c.largo) throw new RangeError(`"${valor}" no entra en ${c.largo} caracteres`)
  return valor.padStart(c.largo, c.relleno ?? ' ')
}

function celdaDe(c: DefXlsxColumna, fila: FilaDestino, vacio: DefXlsx['vacio']): CeldaXlsx {
  const campo: CampoDestino = c.campo
  if (campo === 'legajo' || campo === 'concepto') {
    const texto = textoRelleno(fila[campo], c)
    return c.celda === 'texto' ? { t: 's', v: texto } : { t: 'n', v: Number(texto), z: '0'.repeat(c.largo ?? 1) }
  }
  const bruto = fila[campo]
  const d = decimalesDe(c)
  const v = bruto === null ? (vacio === 'cero' ? decimal(0) : null) : redondear(bruto, d)
  if (v === null) return null
  return c.celda === 'texto' ? { t: 's', v: textoConComa(v, d) } : { t: 'n', v: v.toNumber(), z: formatoNumeroXlsx(d) }
}

/** Bytes del xlsx: encabezados en `fila_encabezado`, una fila por legajo y concepto debajo. */
export function generarXlsxDestino(filas: FilaDestino[], def: DefXlsx): Uint8Array {
  const celdas: CeldaXlsx[][] = Array.from({ length: def.fila_encabezado - 1 }, () => [])
  celdas.push(def.columnas.map((c): CeldaXlsx => ({ t: 's', v: c.encabezado })))
  for (const f of filas) celdas.push(def.columnas.map((c) => celdaDe(c, f, def.vacio)))
  return escribirXlsx([{ nombre: def.hoja, celdas }])
}
