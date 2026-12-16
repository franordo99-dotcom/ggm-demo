// Windows-1252 sin TextEncoder/TextDecoder (que no garantizan la tabla en todos los entornos).
// Los bytes 0x80–0x9F no coinciden con Unicode; el resto (0x00–0x7F y 0xA0–0xFF) es Latin-1.
const ALTO: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021,
  0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d,
  0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014,
  0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178,
}
const INVERSO = new Map<number, number>(Object.entries(ALTO).map(([b, u]) => [u, Number(b)]))

/** Byte de windows-1252 para un carácter, o null si no existe en la codificación. */
export function byteCp1252(c: string): number | null {
  const u = c.codePointAt(0)!
  if (u < 0x80 || (u >= 0xa0 && u <= 0xff)) return u
  return INVERSO.get(u) ?? null
}

export function codificarCp1252(texto: string): Uint8Array {
  const salida: number[] = []
  for (const c of texto) {
    const b = byteCp1252(c)
    if (b === null) throw new RangeError(`El carácter "${c}" no existe en windows-1252`)
    salida.push(b)
  }
  return Uint8Array.from(salida)
}

export function decodificarCp1252(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => String.fromCodePoint(ALTO[b] ?? b)).join('')
}
