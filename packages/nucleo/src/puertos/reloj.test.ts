import { test } from 'node:test'
import assert from 'node:assert/strict'
import { relojFijo } from './index'

test('relojFijo devuelve siempre el mismo instante', () => {
  const reloj = relojFijo('2026-12-16T12:00:00Z')
  assert.equal(reloj.ahora().toISOString(), '2026-12-16T12:00:00.000Z')
  assert.equal(reloj.ahora().getTime(), reloj.ahora().getTime())
})

test('relojFijo entrega copias: mutar la fecha no cambia el reloj', () => {
  const reloj = relojFijo('2026-12-16T12:00:00Z')
  reloj.ahora().setUTCFullYear(1999)
  assert.equal(reloj.ahora().getUTCFullYear(), 2026)
})

test('relojFijo rechaza fechas inválidas', () => {
  assert.throws(() => relojFijo('no-es-fecha'), /inválida/)
})
