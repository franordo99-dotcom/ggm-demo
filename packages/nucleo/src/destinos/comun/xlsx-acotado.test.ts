import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ErrorLectura, escribirTablas, leerXlsxAcotado, type LimitesLectura } from './xlsx-io'

const tabla = (filas: number, columnas = 3) => ({
  encabezados: Array.from({ length: columnas }, (_, i) => `c${i}`),
  filas: Array.from({ length: filas }, (_, r) => Array.from({ length: columnas }, (_, c) => r * 10 + c)),
})
const limites: LimitesLectura = { maxBytes: 5 * 1024 * 1024, maxHojas: 2, maxFilas: 50, maxColumnas: 5 }
const codigo = (f: () => unknown) => {
  try {
    f()
  } catch (e) {
    return e instanceof ErrorLectura ? e.codigo : `otro:${String(e)}`
  }
  return null
}

test('lee un xlsx dentro de los límites', () => {
  const hojas = leerXlsxAcotado(escribirTablas([{ nombre: 'A', tabla: tabla(10) }]), limites)
  assert.equal(hojas.length, 1)
  assert.equal(hojas[0].celdas.length, 11)
})

test('rechaza lo que no es zip, lo ilegible y lo que pasa los límites', () => {
  assert.equal(codigo(() => leerXlsxAcotado(new TextEncoder().encode('a;b\n1;2'), limites)), 'NO_ES_XLSX')
  assert.equal(codigo(() => leerXlsxAcotado(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]), limites)), 'ILEGIBLE')
  const bytes = escribirTablas([{ nombre: 'A', tabla: tabla(10) }])
  assert.equal(codigo(() => leerXlsxAcotado(bytes, { ...limites, maxBytes: 100 })), 'DEMASIADO_GRANDE')
  assert.equal(codigo(() => leerXlsxAcotado(escribirTablas([1, 2, 3].map((n) => ({ nombre: `H${n}`, tabla: tabla(2) }))), limites)), 'DEMASIADAS_HOJAS')
  assert.equal(codigo(() => leerXlsxAcotado(escribirTablas([{ nombre: 'A', tabla: tabla(80) }]), limites)), 'DEMASIADAS_FILAS')
  assert.equal(codigo(() => leerXlsxAcotado(escribirTablas([{ nombre: 'A', tabla: tabla(3, 9) }]), limites)), 'DEMASIADAS_COLUMNAS')
})
