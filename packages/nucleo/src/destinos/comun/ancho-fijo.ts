// Generador de ancho fijo por definición (ARCH §4.1.B y §4.1.C): posiciones Desde/Hasta, valores con
// decimales implícitos, relleno a la izquierda, vacío = espacios, CRLF, windows-1252, sin encabezado.
import type { DefAnchoFijo, DefAnchoFijoCampo } from '../tipos'
import { codificarCp1252 } from './cp1252'
import type { FilaDestino } from './filas'
import { digitosImplicitos, redondear } from './numeros'

const DECIMALES_POR_DEFECTO = 2

export const decimalesImplicitos = (c: Pick<DefAnchoFijoCampo, 'decimales'>) => c.decimales ?? DECIMALES_POR_DEFECTO

function campoDe(c: DefAnchoFijoCampo, f: FilaDestino): string {
  if (c.campo === 'legajo' || c.campo === 'concepto') {
    const v = f[c.campo]
    if (v.length > c.largo) throw new RangeError(`"${v}" no entra en ${c.largo} posiciones`)
    return v.padStart(c.largo, c.relleno)
  }
  const bruto = f[c.campo]
  if (bruto === null) return ' '.repeat(c.largo)
  const dec = decimalesImplicitos(c)
  if (redondear(bruto, dec).isNegative() && !redondear(bruto, dec).isZero()) throw new RangeError('El ancho fijo no representa valores negativos')
  const digitos = digitosImplicitos(bruto, dec)
  if (digitos.length > c.largo) throw new RangeError(`${bruto.toString()} no entra en ${c.largo} posiciones`)
  return digitos.padStart(c.largo, c.relleno)
}

/** Un renglón de `largo_renglon` caracteres, con los campos en sus posiciones. */
export function renglonAnchoFijo(f: FilaDestino, def: DefAnchoFijo): string {
  const r = Array.from({ length: def.largo_renglon }, () => ' ')
  for (const c of def.campos) {
    const texto = campoDe(c, f)
    for (let i = 0; i < c.largo; i++) r[c.desde - 1 + i] = texto[i]
  }
  return r.join('')
}

/** Texto completo (renglones unidos y terminados con CRLF) y sus bytes en windows-1252. */
export function generarAnchoFijo(filas: FilaDestino[], def: DefAnchoFijo): { texto: string; bytes: Uint8Array } {
  const texto = filas.map((f) => renglonAnchoFijo(f, def) + '\r\n').join('')
  return { texto, bytes: codificarCp1252(texto) }
}
