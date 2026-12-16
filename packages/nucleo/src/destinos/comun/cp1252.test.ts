import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byteCp1252, codificarCp1252, decodificarCp1252 } from './cp1252'

test('cp1252: ida y vuelta de ASCII, Latin-1 y la zona 0x80–0x9F', () => {
  const texto = 'Año 00000123 € – “ok” ñÑ áéíóú'
  const bytes = codificarCp1252(texto)
  assert.equal(bytes.length, [...texto].length)
  assert.equal(decodificarCp1252(bytes), texto)
  assert.equal(bytes[[...texto].indexOf('€')], 0x80)
  assert.equal(bytes[1], 0xf1) // ñ
})

test('cp1252: un carácter fuera de la tabla no se codifica en silencio', () => {
  assert.equal(byteCp1252('漢'), null)
  assert.throws(() => codificarCp1252('a漢'), RangeError)
})
