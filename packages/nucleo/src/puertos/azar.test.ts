import { test } from 'node:test'
import assert from 'node:assert/strict'
import { azarSemilla } from './index'

test('azarSemilla es determinista: misma semilla, misma secuencia', () => {
  const a = azarSemilla(42)
  const b = azarSemilla(42)
  const sa = Array.from({ length: 5 }, () => a.siguiente())
  const sb = Array.from({ length: 5 }, () => b.siguiente())
  assert.deepEqual(sa, sb)
})

test('azarSemilla devuelve valores en [0, 1) y semillas distintas divergen', () => {
  const a = azarSemilla(1)
  const b = azarSemilla(2)
  for (let i = 0; i < 1000; i++) {
    const v = a.siguiente()
    assert.ok(v >= 0 && v < 1)
  }
  assert.notEqual(azarSemilla(1).siguiente(), b.siguiente())
})
