// Normalización para cruzar lo que viene del Excel con la nómina: sin tildes, sin mayúsculas, sin ruido.

/** Minúsculas, sin tildes, solo letras y números separados por un espacio. */
export function normalizarTexto(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export const normalizarNombre = normalizarTexto

/** Legajo como texto: Excel manda 1001 o 1001.0 según cómo se formateó la columna. */
export function normalizarLegajo(v: string | number | null | undefined): string | null {
  if (v === null || v === undefined) return null
  const t = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : v.trim()
  if (t === '') return null
  return /^\d+\.0+$/.test(t) ? t.replace(/\.0+$/, '') : t
}

/** Solo dígitos; null si no tiene 11 (no es un CUIL). */
export function normalizarCuil(v: string | number | null | undefined): string | null {
  if (v === null || v === undefined) return null
  const d = String(v).replace(/\D/g, '')
  return d.length === 11 ? d : null
}

export const claveLegajo = (legajo: string) => `L:${legajo}`
export const claveNombre = (nombreNormalizado: string) => `N:${nombreNormalizado}`

/** Fecha AAAA-MM-DD real (no acepta 2026-02-30). */
export function esFechaValida(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return false
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const f = new Date(Date.UTC(a, mes - 1, d))
  return f.getUTCFullYear() === a && f.getUTCMonth() === mes - 1 && f.getUTCDate() === d
}
