// Dígito verificador del CUIL/CUIT (módulo 11, pesos 5-4-3-2-7-6-5-4-3-2).
// El fixture usa CUIL inválidos a propósito (prefijo 99 + dígito incorrecto); esta función lo comprueba.
const PESOS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]

/** Dígito esperado para los 10 primeros dígitos, o null si el resto da 1 (no existe dígito válido). */
export function digitoEsperadoCuil(diez: string): number | null {
  if (!/^\d{10}$/.test(diez)) return null
  const suma = PESOS.reduce((acc, p, i) => acc + p * Number(diez[i]), 0)
  const resto = suma % 11
  if (resto === 0) return 0
  if (resto === 1) return null
  return 11 - resto
}

export function cuilTieneDigitoValido(cuil: string): boolean {
  const limpio = cuil.replace(/\D/g, '')
  if (limpio.length !== 11) return false
  const esperado = digitoEsperadoCuil(limpio.slice(0, 10))
  return esperado !== null && esperado === Number(limpio[10])
}
