// Lector genérico por encabezado (ARCH §4.8, P-16): el formato exacto de las salidas de Holistor no se
// conoce, así que las columnas se ubican por el TEXTO del encabezado (sin importar orden, mayúsculas ni
// tildes), con un mapa configurable por casa que dice "para nosotros esta columna se llama así".
import type { Celda, TablaPlana } from '../destinos/comun/tabla'
import { normalizarTexto } from '../nomina/normalizar'

export interface ColumnaEsperada {
  clave: string
  alias: string[] // textos de encabezado aceptados (se normalizan)
  obligatoria: boolean
}

export interface ErrorLector {
  codigo: 'COLUMNA_FALTANTE' | 'COLUMNA_DUPLICADA' | 'SIN_ENCABEZADOS' | 'SIN_FILAS'
  mensaje: string
}

export type Ubicacion = { ok: true; indices: Record<string, number>; sobrantes: string[] } | { ok: false; errores: ErrorLector[] }

export const normalizarEncabezado = normalizarTexto

/**
 * Ubica cada columna esperada en los encabezados. `mapa` (clave → texto del encabezado en esa casa) manda sobre
 * los alias. Los encabezados que no corresponden a ninguna columna esperada ni a `esDelPatron` quedan en `sobrantes`.
 */
export function ubicarColumnas(
  encabezados: string[],
  esperadas: ColumnaEsperada[],
  mapa: Record<string, string> = {},
  esDelPatron: (normalizado: string) => boolean = () => false,
): Ubicacion {
  if (encabezados.length === 0 || encabezados.every((h) => h.trim() === '')) {
    return { ok: false, errores: [{ codigo: 'SIN_ENCABEZADOS', mensaje: 'La primera fila no tiene encabezados.' }] }
  }
  const norm = encabezados.map(normalizarEncabezado)
  const errores: ErrorLector[] = []
  const indices: Record<string, number> = {}
  const usadas = new Set<number>()
  for (const c of esperadas) {
    const buscados = mapa[c.clave] !== undefined ? [normalizarEncabezado(mapa[c.clave])] : c.alias.map(normalizarEncabezado)
    const encontrados = norm.map((h, i) => (buscados.includes(h) ? i : -1)).filter((i) => i >= 0)
    if (encontrados.length === 0) {
      if (c.obligatoria) errores.push({ codigo: 'COLUMNA_FALTANTE', mensaje: `No encuentro la columna «${c.clave}» (busqué: ${(mapa[c.clave] !== undefined ? [mapa[c.clave]] : c.alias).join(', ')}).` })
      continue
    }
    if (encontrados.length > 1) {
      errores.push({ codigo: 'COLUMNA_DUPLICADA', mensaje: `La columna «${c.clave}» aparece más de una vez (${encontrados.map((i) => `«${encabezados[i]}»`).join(', ')}).` })
      continue
    }
    indices[c.clave] = encontrados[0]
    usadas.add(encontrados[0])
  }
  if (errores.length > 0) return { ok: false, errores }
  const sobrantes = encabezados.filter((h, i) => !usadas.has(i) && h.trim() !== '' && !esDelPatron(norm[i]))
  return { ok: true, indices, sobrantes }
}

/** Número de una celda: acepta número, "1234.5", "1.234,50" y "2,5". null = vacío; `invalido` = hay algo pero no es un número. */
export function numeroDeCelda(c: Celda): { tipo: 'vacio' } | { tipo: 'numero'; valor: number } | { tipo: 'invalido'; texto: string } {
  if (c === null) return { tipo: 'vacio' }
  if (typeof c === 'number') return Number.isFinite(c) ? { tipo: 'numero', valor: c } : { tipo: 'invalido', texto: String(c) }
  const t = c.trim().replace(/\s/g, '')
  if (t === '') return { tipo: 'vacio' }
  if (!/^-?[\d.,]+$/.test(t) || !/\d/.test(t)) return { tipo: 'invalido', texto: c }
  // Formato es-AR: punto de miles, coma decimal. Lo ambiguo (que podría leerse con otra convención y cambiar el importe
  // por 1000) no se adivina: queda inválido y el lector lo avisa.
  let limpio = t
  if (t.includes(',') && t.includes('.')) {
    if (t.lastIndexOf('.') > t.lastIndexOf(',') || !/^-?\d{1,3}(\.\d{3})*,\d+$/.test(t)) return { tipo: 'invalido', texto: c }
    limpio = t.replace(/\./g, '').replace(',', '.')
  } else if (t.includes(',')) {
    if (!/^-?\d+,\d+$/.test(t) || /^-?\d{1,3},\d{3}$/.test(t)) return { tipo: 'invalido', texto: c }
    limpio = t.replace(',', '.')
  } else if (t.includes('.')) {
    if (!/^-?\d+\.\d+$/.test(t) || /^-?\d{1,3}\.\d{3}$/.test(t)) return { tipo: 'invalido', texto: c }
  }
  const n = Number(limpio)
  return Number.isFinite(n) ? { tipo: 'numero', valor: n } : { tipo: 'invalido', texto: c }
}

export function letraDeColumna(indice: number): string {
  let n = indice + 1
  let s = ''
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

/** Lee una tabla por encabezado y devuelve cada fila como objeto `clave → celda`, con su número de fila de hoja (la 1 es el encabezado). */
export function leerPorEncabezado(
  tabla: TablaPlana,
  esperadas: ColumnaEsperada[],
  mapa: Record<string, string> = {},
): { ok: true; filas: Array<{ fila: number; celdas: Record<string, Celda> }>; indices: Record<string, number> } | { ok: false; errores: ErrorLector[] } {
  const u = ubicarColumnas(tabla.encabezados, esperadas, mapa)
  if (!u.ok) return u
  return {
    ok: true,
    indices: u.indices,
    filas: tabla.filas.map((f, i) => ({ fila: i + 2, celdas: Object.fromEntries(Object.entries(u.indices).map(([k, idx]) => [k, f[idx] ?? null])) })),
  }
}
