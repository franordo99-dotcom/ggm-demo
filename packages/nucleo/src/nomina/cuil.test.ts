import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cuilTieneDigitoValido, digitoEsperadoCuil } from './cuil'

test('con el dígito esperado el CUIL es válido y con cualquier otro no', () => {
  const diez = '2011111111'
  const bueno = digitoEsperadoCuil(diez)
  assert.notEqual(bueno, null)
  assert.equal(cuilTieneDigitoValido(`20-11111111-${bueno}`), true)
  for (let d = 0; d <= 9; d++) {
    if (d !== bueno) assert.equal(cuilTieneDigitoValido(`20-11111111-${d}`), false)
  }
})

test('largo incorrecto o caracteres no numéricos no son válidos', () => {
  assert.equal(cuilTieneDigitoValido('20-1111111-1'), false)
  assert.equal(cuilTieneDigitoValido(''), false)
  assert.equal(digitoEsperadoCuil('abc'), null)
})
