import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decimal } from './numeros'
import { generarAnchoFijo, renglonAnchoFijo } from './ancho-fijo'
import { HOLISTOR_WEB_TXT40_V1 } from '../holistor/esquemas'
import type { DefAnchoFijo } from '../tipos'

const def = (HOLISTOR_WEB_TXT40_V1.definicion) as DefAnchoFijo
const fila = (o: Partial<{ legajo: string; concepto: string; porcentaje: number; cantidad: number; importe: number }>) => ({
  legajo: o.legajo ?? '1', concepto: o.concepto ?? '2000',
  porcentaje: o.porcentaje === undefined ? null : decimal(o.porcentaje), cantidad: o.cantidad === undefined ? null : decimal(o.cantidad), importe: o.importe === undefined ? null : decimal(o.importe),
})

test('ancho fijo: decimales implícitos, ceros a la izquierda, vacío = espacios, CRLF', () => {
  const { texto, bytes } = generarAnchoFijo([fila({ legajo: '5', concepto: '123', cantidad: 0.05, importe: 99999999.99 })], def)
  assert.equal(texto, '00000005' + '000123' + '0000000005' + ' '.repeat(6) + '9999999999' + '\r\n')
  assert.equal(bytes.length, 42)
  assert.equal(bytes[40], 13)
  assert.equal(bytes[41], 10)
})

test('ancho fijo: lo que no entra o no se puede representar falla en voz alta, no se recorta', () => {
  assert.throws(() => renglonAnchoFijo(fila({ importe: 100000000 }), def), RangeError)
  assert.throws(() => renglonAnchoFijo(fila({ legajo: '123456789' }), def), RangeError)
  assert.throws(() => renglonAnchoFijo(fila({ cantidad: -1 }), def), /negativos/)
  assert.doesNotThrow(() => renglonAnchoFijo(fila({ cantidad: -0.001 }), def)) // redondea a cero
})

test('ancho fijo: sin filas, archivo vacío', () => {
  assert.equal(generarAnchoFijo([], def).bytes.length, 0)
})
