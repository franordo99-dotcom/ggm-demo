// Lectura y escritura de xlsx con SheetJS. El núcleo no toca archivos: trabaja con bytes.
// Versión: 0.18.5 de npm (estudio360 usa 0.20.3 desde cdn.sheetjs.com; la API de este módulo es la misma
// en las dos: aoa_to_sheet, book_new, write/read con type 'array'). Ver docs/DESTINO_HOLISTOR.md.
import * as XLSX from 'xlsx'
import type { Celda, TablaPlana } from './tabla'

/** Celda con tipo explícito: lo que permite que Legajo y Conc sean texto y los importes, número. */
export type CeldaXlsx = { t: 's'; v: string } | { t: 'n'; v: number; z?: string } | null

export interface HojaXlsx {
  nombre: string
  celdas: CeldaXlsx[][]
}

function hojaDe(celdas: CeldaXlsx[][]): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {}
  let maxC = 0
  celdas.forEach((fila, r) => {
    fila.forEach((c, col) => {
      if (c === null) return
      const celda: XLSX.CellObject = c.t === 's' ? { t: 's', v: c.v } : { t: 'n', v: c.v, ...(c.z ? { z: c.z } : {}) }
      ws[XLSX.utils.encode_cell({ r, c: col })] = celda
      if (col > maxC) maxC = col
    })
    if (fila.length - 1 > maxC) maxC = fila.length - 1
  })
  ws['!ref'] = celdas.length === 0 ? 'A1' : XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: celdas.length - 1, c: Math.max(maxC, 0) } })
  return ws
}

/** Escribe un libro. Los bytes son deterministas: mismas hojas → mismo sha256 (se prueba en los tests). */
export function escribirXlsx(hojas: HojaXlsx[]): Uint8Array {
  const wb = XLSX.utils.book_new()
  for (const h of hojas) XLSX.utils.book_append_sheet(wb, hojaDe(h.celdas), h.nombre)
  const salida = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
  return new Uint8Array(salida)
}

/** TablaPlana → hoja: textos como texto, números como número. */
export function celdasDeTabla(t: TablaPlana): CeldaXlsx[][] {
  const aCelda = (c: Celda): CeldaXlsx => (c === null ? null : typeof c === 'number' ? { t: 'n', v: c } : { t: 's', v: c })
  return [t.encabezados.map((h): CeldaXlsx => ({ t: 's', v: h })), ...t.filas.map((f) => f.map(aCelda))]
}

export function escribirTablas(hojas: Array<{ nombre: string; tabla: TablaPlana }>): Uint8Array {
  return escribirXlsx(hojas.map((h) => ({ nombre: h.nombre, celdas: celdasDeTabla(h.tabla) })))
}

export interface CeldaLeida {
  tipo: 's' | 'n'
  valor: string | number
  formato: string | null
}
export interface HojaLeida {
  nombre: string
  celdas: Array<Array<CeldaLeida | null>>
}

function convertirLibro(wb: XLSX.WorkBook): HojaLeida[] {
  return wb.SheetNames.map((nombre) => {
    const ws = wb.Sheets[nombre]
    const ref = ws['!ref']
    const celdas: HojaLeida['celdas'] = []
    if (ref) {
      const rango = XLSX.utils.decode_range(ref)
      for (let r = rango.s.r; r <= rango.e.r; r++) {
        const fila: Array<CeldaLeida | null> = []
        for (let c = rango.s.c; c <= rango.e.c; c++) {
          const x = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined
          fila.push(x && (x.t === 's' || x.t === 'n') ? { tipo: x.t, valor: x.v as string | number, formato: typeof x.z === 'string' ? x.z : null } : null)
        }
        celdas.push(fila)
      }
    }
    return { nombre, celdas }
  })
}

/** Lee un xlsx conservando el tipo de cada celda (los tests y los lectores de entrada lo usan). */
export function leerXlsx(bytes: Uint8Array): HojaLeida[] {
  return convertirLibro(XLSX.read(bytes, { type: 'array', cellNF: true }))
}

// --- lectura de archivos de terceros -------------------------------------------------------------
// xlsx 0.18.5 tiene avisos conocidos al leer archivos hostiles (ver docs/CARGA_Y_ALTAS.md). El boceto
// solo usa datos sintéticos, pero los archivos que sube el usuario pasan por esta puerta con límites.

export interface LimitesLectura {
  maxBytes: number
  maxHojas: number
  maxFilas: number
  maxColumnas: number
}
export const LIMITES_LECTURA: LimitesLectura = { maxBytes: 5 * 1024 * 1024, maxHojas: 10, maxFilas: 5000, maxColumnas: 100 }

export type CodigoErrorLectura = 'NO_ES_XLSX' | 'DEMASIADO_GRANDE' | 'DEMASIADAS_HOJAS' | 'DEMASIADAS_FILAS' | 'DEMASIADAS_COLUMNAS' | 'ILEGIBLE'
export class ErrorLectura extends Error {
  constructor(readonly codigo: CodigoErrorLectura, mensaje: string) {
    super(mensaje)
    this.name = 'ErrorLectura'
  }
}

/** Como `leerXlsx`, pero exige firma de zip y respeta tamaño, cantidad de hojas, filas y columnas. */
export function leerXlsxAcotado(bytes: Uint8Array, limites: LimitesLectura = LIMITES_LECTURA): HojaLeida[] {
  // SheetJS lee cualquier cosa como texto: un xlsx de verdad es un zip ("PK\x03\x04").
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
    throw new ErrorLectura('NO_ES_XLSX', 'El archivo no es un .xlsx.')
  }
  if (bytes.length > limites.maxBytes) {
    throw new ErrorLectura('DEMASIADO_GRANDE', `El archivo pesa más de ${Math.round(limites.maxBytes / 1024 / 1024)} MB.`)
  }
  let wb: XLSX.WorkBook
  try {
    const nombres = XLSX.read(bytes, { type: 'array', bookSheets: true }).SheetNames
    if (nombres.length > limites.maxHojas) throw new ErrorLectura('DEMASIADAS_HOJAS', `El archivo tiene ${nombres.length} hojas (máximo ${limites.maxHojas}).`)
    wb = XLSX.read(bytes, { type: 'array', cellNF: true, sheetRows: limites.maxFilas + 1 })
  } catch (e) {
    if (e instanceof ErrorLectura) throw e
    throw new ErrorLectura('ILEGIBLE', 'No se pudo leer el archivo: tiene que ser un .xlsx válido.')
  }
  for (const nombre of wb.SheetNames) {
    const ws = wb.Sheets[nombre]
    const completo = (ws['!fullref'] ?? ws['!ref']) as string | undefined
    if (!completo) continue
    const r = XLSX.utils.decode_range(completo)
    if (r.e.r - r.s.r + 1 > limites.maxFilas) throw new ErrorLectura('DEMASIADAS_FILAS', `La hoja "${nombre}" tiene más de ${limites.maxFilas} filas.`)
    if (r.e.c - r.s.c + 1 > limites.maxColumnas) throw new ErrorLectura('DEMASIADAS_COLUMNAS', `La hoja "${nombre}" tiene más de ${limites.maxColumnas} columnas.`)
  }
  return convertirLibro(wb)
}

/** Hoja → TablaPlana (primera fila = encabezados). Para lectores por encabezado (D4, D5, D8). */
export function hojaATabla(h: HojaLeida): TablaPlana {
  const [cab = [], ...filas] = h.celdas
  return {
    encabezados: cab.map((c) => (c === null ? '' : String(c.valor))),
    filas: filas.map((f) => f.map((c): Celda => (c === null ? null : c.valor))),
  }
}
