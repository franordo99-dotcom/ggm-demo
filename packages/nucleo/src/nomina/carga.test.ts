import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leerEntrada } from './entrada'
import { procesarCarga } from './carga'
import { ctxCarga, ctxEntrada, fx } from './__helpers__'

const filas = (() => {
  const r = leerEntrada(fx.entradaExcel, ctxEntrada())
  assert.ok(r.ok)
  return r.filas
})()
const clave = (c: { employeeId: string; concepto: string; valor: number | null }) => `${c.employeeId}|${c.concepto}|${c.valor}`

test('Excel con 2 desconocidos → 2 pendientes y sus novedades NO se guardan', () => {
  const r = procesarCarga(filas, ctxCarga())
  assert.equal(r.pendientes.length, 2)
  assert.deepEqual(r.pendientes.map((p) => p.filaOrigen['Legajo']).sort(), ['2901', '2902'])
  assert.ok(r.pendientes.every((p) => p.estado === 'pendiente' && p.motivo === 'desconocido' && p.novedades.length > 0 && p.numeroFila > 1))
  const ids = new Set(fx.empleados.map((e) => e.id))
  assert.ok(r.cambios.every((c) => ids.has(c.employeeId)), 'ningún cambio apunta a un desconocido')
  assert.equal(r.resumen.pendientesNuevas, 2)
})

test('las novedades de los conocidos son exactamente las del fixture', () => {
  const r = procesarCarga(filas, ctxCarga())
  assert.deepEqual(r.cambios.map(clave).sort(), fx.novedades.map(clave).sort())
  assert.ok(r.cambios.every((c) => c.origen === 'excel' && c.companyId === fx.empresa.id && c.periodo === fx.periodo))
})

test('subir de nuevo lo ya cargado no cambia nada (idempotente) y no duplica pendientes', () => {
  const primera = procesarCarga(filas, ctxCarga())
  const segunda = procesarCarga(filas, ctxCarga({ novedadesActuales: fx.novedades, altas: primera.pendientes }))
  assert.equal(segunda.cambios.length, 0)
  assert.equal(segunda.resumen.celdasIguales, fx.novedades.length)
  assert.deepEqual(segunda.pendientes.map((p) => p.id).sort(), primera.pendientes.map((p) => p.id).sort())
})

test('cuenta celdas nuevas, modificadas e iguales', () => {
  const e = fx.empleados[0]
  const act = fx.novedades.filter((n) => n.employeeId === e.id)
  const modificadas = act.map((n, i) => (i === 0 ? { ...n, valor: n.valor + 1 } : n))
  const r = procesarCarga(filas.filter((f) => f.legajo === e.legajoDestino), ctxCarga({ novedadesActuales: modificadas.slice(0, -1) }))
  assert.equal(r.resumen.celdasModificadas, 1)
  assert.equal(r.resumen.celdasNuevas, 1)
  assert.equal(r.resumen.celdasIguales, act.length - 2)
  assert.equal(r.cambios.length, 2)
})

test('empleado sin novedades en el Excel sigue activo: no hay bajas ni cambios para él', () => {
  const r = procesarCarga(filas, ctxCarga())
  const sin = fx.sinNovedades[0]
  assert.deepEqual(r.resumen.sinNovedades, [sin])
  assert.ok(!r.cambios.some((c) => c.employeeId === sin))
  assert.ok(!('bajas' in r) && !('egresos' in r), 'la carga no tiene salida de bajas')
})

test('desconocido descartado antes no vuelve a preguntarse; se avisa', () => {
  const primera = procesarCarga(filas, ctxCarga())
  const descartada = { ...primera.pendientes[0], estado: 'descartada' as const }
  const r = procesarCarga(filas, ctxCarga({ altas: [descartada, primera.pendientes[1]] }))
  assert.equal(r.pendientes.length, 1)
  assert.equal(r.resumen.descartadasAntes, 1)
  assert.ok(r.avisos.some((a) => a.codigo === 'DESCARTADA_ANTES'))
})

test('un ambiguo (legajo de uno, nombre de otro) queda pendiente con candidatos', () => {
  const a = fx.empleados[1]
  const b = fx.empleados[2]
  const r = procesarCarga(
    [{ numeroFila: 2, legajo: a.legajoDestino, nombre: b.apellidoNombre, cuil: null, sucursal: null, valores: [{ concepto: 'HE_50', valor: 3 }], origen: { Legajo: a.legajoDestino, 'Apellido y Nombre': b.apellidoNombre } }],
    ctxCarga(),
  )
  assert.equal(r.cambios.length, 0)
  assert.equal(r.pendientes.length, 1)
  assert.equal(r.pendientes[0].motivo, 'ambiguo')
  assert.deepEqual([...r.pendientes[0].candidatos].sort(), [a.id, b.id].sort())
})

test('filas repetidas del mismo empleado: gana la última, con aviso; fila sin identificar se rechaza', () => {
  const e = fx.empleados[3]
  const f = (valor: number, n: number) => ({ numeroFila: n, legajo: e.legajoDestino, nombre: null, cuil: null, sucursal: null, valores: [{ concepto: 'HE_50', valor }], origen: {} })
  const r = procesarCarga([f(1, 2), f(5, 3), { ...f(1, 4), legajo: null }], ctxCarga())
  assert.deepEqual(r.cambios.map((c) => c.valor), [5])
  assert.ok(r.avisos.some((a) => a.codigo === 'FILA_DUPLICADA'))
  assert.ok(r.avisos.some((a) => a.codigo === 'FILA_SIN_IDENTIFICAR' && a.severidad === 'error' && a.fila === 4))
  assert.equal(r.pendientes.length, 0)
})

test('es determinista: dos corridas dan lo mismo', () => {
  assert.deepEqual(procesarCarga(filas, ctxCarga()), procesarCarga(filas, ctxCarga()))
})
