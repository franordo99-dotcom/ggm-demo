import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Empleado, FilaEmitida } from '../puertos'
import type { LoteCanonico } from '../destinos/tipos'
import { aplicarPoliticaReproceso, diffEmision } from './diff'

const f = (employeeId: string, concepto: string, valor: string, codigo = '002000'): FilaEmitida => ({ employeeId, legajo: employeeId.toUpperCase(), concepto, codigo, campo: 'cantidad', valor })

test('sin emisión anterior no hay diff: todo es nuevo y se avisa que es la primera', () => {
  const d = diffEmision(null, [f('a', 'HE_50', '10')])
  assert.equal(d.hayAnterior, false)
  assert.equal(d.nuevos.length, 1)
  assert.deepEqual([d.cambiados.length, d.desaparecidos.length, d.iguales], [0, 0, 0])
})

test('nuevos, cambiados, desaparecidos e iguales, por empleado × concepto', () => {
  const antes = [f('a', 'HE_50', '10'), f('a', 'HE_100', '2', '002100'), f('b', 'HE_50', '5'), f('c', 'HE_50', '1')]
  const ahora = [f('a', 'HE_50', '10.00'), f('a', 'HE_100', '3', '002100'), f('d', 'HE_50', '7')]
  const d = diffEmision(antes, ahora)
  assert.equal(d.hayAnterior, true)
  assert.deepEqual(d.iguales, 1, '10 y 10.00 son el mismo importe')
  assert.deepEqual(d.cambiados.map((x) => [x.employeeId, x.concepto, x.antes, x.despues]), [['a', 'HE_100', '2', '3']])
  assert.deepEqual(d.nuevos.map((x) => [x.employeeId, x.despues]), [['d', '7']])
  assert.deepEqual(d.desaparecidos.map((x) => [x.employeeId, x.concepto, x.antes]), [['b', 'HE_50', '5'], ['c', 'HE_50', '1']])
})

test('el diff compara en decimal, no como texto: 0.3 y 0.30 son lo mismo; 0.30 y 0.31 no', () => {
  assert.equal(diffEmision([f('a', 'COMISION', '0.3')], [f('a', 'COMISION', '0.30')]).cambiados.length, 0)
  assert.equal(diffEmision([f('a', 'COMISION', '0.30')], [f('a', 'COMISION', '0.31')]).cambiados.length, 1)
  const d = diffEmision([f('a', 'COMISION', '0.3')], [f('a', 'COMISION', '0.30')])
  assert.equal(d.cambiados.length, 0)
})

const empleados: Empleado[] = [
  { id: 'a', companyId: 'c', legajoInterno: '1', legajoDestino: 'A', apellidoNombre: 'A', cuil: '', sucursal: '01', ingreso: '2020-01-01', egreso: null },
  { id: 'b', companyId: 'c', legajoInterno: '2', legajoDestino: 'B', apellidoNombre: 'B', cuil: '', sucursal: '02', ingreso: '2020-01-01', egreso: null },
]
const lote = (): LoteCanonico => ({
  estudioId: 'e', unidad: { companyId: 'c', periodo: '2026-12', liquidacion: { id: 'm', tipo: 'mensual', orden: 1, descripcion: 'Mensual' }, filtro: {} },
  empleados: [{ employeeId: 'a', legajoDestino: 'A', sucursal: '01' }], items: [{ employeeId: 'a', concepto: 'HE_50', valor: 10, origen: 'grilla' }],
})
const desaparecidos = diffEmision([f('a', 'HE_50', '10'), f('b', 'HE_100', '4', '002100')], [f('a', 'HE_50', '10')]).desaparecidos

test('política "avisar" (por defecto): un aviso fuerte por desaparecido y el lote no cambia', () => {
  const r = aplicarPoliticaReproceso('avisar', lote(), desaparecidos, empleados)
  assert.deepEqual(r.lote, lote())
  assert.equal(r.hallazgos.length, 1)
  assert.equal(r.hallazgos[0].codigo, 'DESAPARECIDO')
  assert.equal(r.hallazgos[0].severidad, 'aviso')
  assert.match(r.hallazgos[0].mensaje, /^Aviso fuerte/)
  assert.deepEqual(r.instrucciones, [])
})

test('política "emitir_en_cero": el desaparecido viaja con valor 0, también si su empleado no estaba en el lote', () => {
  const r = aplicarPoliticaReproceso('emitir_en_cero', lote(), desaparecidos, empleados)
  assert.deepEqual(r.lote.items.at(-1), { employeeId: 'b', concepto: 'HE_100', valor: 0, origen: 'sistema' })
  assert.ok(r.lote.empleados.some((e) => e.employeeId === 'b' && e.legajoDestino === 'B' && e.sucursal === '02'))
  assert.equal(r.hallazgos[0].codigo, 'DESAPARECIDO_EN_CERO')
  assert.equal(r.hallazgos[0].severidad, 'aviso')
  assert.equal(lote().items.length, 1, 'no muta el lote original')
})

test('política "instruir_borrado": no emite el desaparecido y deja la instrucción de borrarlo a mano en Holistor', () => {
  const r = aplicarPoliticaReproceso('instruir_borrado', lote(), desaparecidos, empleados)
  assert.deepEqual(r.lote, lote())
  assert.equal(r.instrucciones.length, 1)
  assert.match(r.instrucciones[0], /B/)
  assert.match(r.instrucciones[0], /002100/)
  assert.equal(r.hallazgos[0].codigo, 'DESAPARECIDO_INSTRUIR_BORRADO')
})

test('sin desaparecidos ninguna política agrega nada', () => {
  for (const p of ['avisar', 'emitir_en_cero', 'instruir_borrado'] as const) {
    const r = aplicarPoliticaReproceso(p, lote(), [], empleados)
    assert.deepEqual(r.hallazgos, [])
    assert.deepEqual(r.lote, lote())
  }
})
