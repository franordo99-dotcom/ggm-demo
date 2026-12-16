import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { sha256Hex } from './sha256'

test('sha256: vectores conocidos', () => {
  assert.equal(sha256Hex(new Uint8Array()), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  assert.equal(sha256Hex(new TextEncoder().encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})

test('sha256: coincide con node:crypto en largos alrededor de los bordes de bloque', () => {
  for (const n of [1, 55, 56, 57, 63, 64, 65, 119, 120, 128, 1000, 5000]) {
    const datos = Uint8Array.from({ length: n }, (_, i) => (i * 31 + 7) % 256)
    assert.equal(sha256Hex(datos), createHash('sha256').update(datos).digest('hex'), `largo ${n}`)
  }
})
