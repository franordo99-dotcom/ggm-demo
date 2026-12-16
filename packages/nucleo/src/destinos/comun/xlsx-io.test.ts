import { test } from 'node:test'
import assert from 'node:assert/strict'
import { celdasDeTabla, escribirTablas, escribirXlsx, hojaATabla, leerXlsx } from './xlsx-io'

test('xlsx: ida y vuelta con tipos (texto con ceros, número con formato, vacío)', () => {
  const bytes = escribirXlsx([{ nombre: 'Hoja', celdas: [[{ t: 's', v: 'Id' }, { t: 's', v: 'N' }], [{ t: 's', v: '00012' }, { t: 'n', v: 3.5, z: '0.00' }], [null, { t: 'n', v: 7 }]] }])
  const [h] = leerXlsx(bytes)
  assert.equal(h.nombre, 'Hoja')
  assert.deepEqual(h.celdas[1].map((c) => c && [c.tipo, c.valor, c.formato]), [['s', '00012', 'General'], ['n', 3.5, '0.00']])
  assert.equal(h.celdas[2][0], null)
})

test('xlsx: TablaPlana → hojas → TablaPlana, y los bytes no dependen de la hora', async () => {
  const tabla = { encabezados: ['A', 'B'], filas: [['x', 1], [null, 2.25]] }
  const a = escribirTablas([{ nombre: 'T', tabla }])
  await new Promise((r) => setTimeout(r, 1100))
  const b = escribirTablas([{ nombre: 'T', tabla }])
  assert.deepEqual(a, b)
  assert.deepEqual(hojaATabla(leerXlsx(a)[0]), tabla)
  assert.equal(celdasDeTabla(tabla)[0][0]?.t, 's')
})
