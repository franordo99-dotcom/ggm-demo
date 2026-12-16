// Redondeo, capacidad y formato de los valores del archivo. Todo en Decimal: nunca se acumula ni se
// compara dinero en punto flotante (regla 8 del repo). Redondeo: ROUND_HALF_UP al final, una sola vez.
import Decimal from 'decimal.js'
import type { CampoDestino } from '../tipos'

// Decimal global compartido con el resto de la app: se usa una clase propia para no tocar su configuración.
const D = Decimal.clone({ rounding: Decimal.ROUND_HALF_UP })

export const decimal = (n: number | string | Decimal): Decimal => new D(n)

export function redondear(v: Decimal, decimales: number): Decimal {
  return v.toDecimalPlaces(decimales, Decimal.ROUND_HALF_UP)
}

/** Máximos de Holistor en dígitos del campo, decimales incluidos [E wiki Esquemas de Importación]. */
export const LIMITES_CAMPO: Record<CampoDestino, number> = { legajo: 8, concepto: 6, cantidad: 10, porcentaje: 6, importe: 10 }

/** ¿El valor redondeado entra en `digitos` dígitos contando los decimales (sin signo)? */
export function entraEnDigitos(v: Decimal, decimales: number, digitos: number): boolean {
  const enteros = redondear(v.abs(), decimales).times(new D(10).pow(decimales)).toFixed(0)
  return enteros.length <= digitos
}

/** Dígitos sin punto: 12,5 con 2 decimales → '1250' (el signo no entra). */
export function digitosImplicitos(v: Decimal, decimales: number): string {
  return redondear(v.abs(), decimales).times(new D(10).pow(decimales)).toFixed(0)
}

/** Texto con coma decimal y sin separador de miles: 45000,00. */
export function textoConComa(v: Decimal, decimales: number): string {
  return redondear(v, decimales).toFixed(decimales).replace('.', ',')
}

export function formatoNumeroXlsx(decimales: number): string {
  return decimales > 0 ? `0.${'0'.repeat(decimales)}` : '0'
}
