import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ESTADO_INICIAL, PASOS_RECORRIDO, evaluarRecorrido, type EstadoRecorrido } from './pasos'

const con = (x: Partial<EstadoRecorrido>): EstadoRecorrido => ({ ...ESTADO_INICIAL, ...x })

test('al empezar, el siguiente paso es el primero y no hay nada hecho', () => {
  const r = evaluarRecorrido(ESTADO_INICIAL, [])
  assert.equal(r.hechos, 0)
  assert.equal(r.siguiente?.id, PASOS_RECORRIDO[0].id)
  assert.equal(r.pasos.filter((p) => p.esSiguiente).length, 1)
  assert.equal(r.completo, false)
})

test('los pasos informativos se hacen visitando; los operativos, haciendo la operación (visitar no alcanza)', () => {
  const r = evaluarRecorrido(ESTADO_INICIAL, ['/plantilla', '/carga', '/calculo'])
  const est = Object.fromEntries(r.pasos.map((p) => [p.id, p.estado]))
  assert.equal(est.plantilla, 'hecho')
  assert.equal(est.carga, 'pendiente')
  assert.equal(est.calculo, 'pendiente')
  assert.equal(r.siguiente?.id, 'carga')
})

test('altas: queda pendiente mientras haya pendientes y recién se hace cuando se resolvieron todas', () => {
  const dos = evaluarRecorrido(con({ altasTotal: 2, altasPendientes: 2 }), ['/plantilla'])
  assert.equal(dos.pasos.find((p) => p.id === 'carga')!.estado, 'hecho')
  assert.equal(dos.pasos.find((p) => p.id === 'altas')!.estado, 'pendiente')
  assert.equal(dos.siguiente?.id, 'altas')
  const cero = evaluarRecorrido(con({ altasTotal: 2, altasPendientes: 0 }), ['/plantilla'])
  assert.equal(cero.pasos.find((p) => p.id === 'altas')!.estado, 'hecho')
  assert.equal(evaluarRecorrido(ESTADO_INICIAL, []).pasos.find((p) => p.id === 'altas')!.estado, 'pendiente')
})

test('el paso opcional no frena el siguiente ni el recorrido completo', () => {
  const todo = con({ altasTotal: 2, corridaAplicada: true, emisionesVigentes: 1, emisionVigenteConResumen: true, explicacionesComparador: 1 })
  const r = evaluarRecorrido(todo, ['/plantilla', '/liquidaciones'])
  assert.equal(r.completo, true)
  assert.equal(r.siguiente, null)
  assert.equal(r.hechos, r.obligatorios)
  const esq = r.pasos.find((p) => p.id === 'esquemas')!
  assert.equal(esq.estado, 'opcional')
  assert.equal(evaluarRecorrido(con({ ...todo, versionesEsquemaCreadas: 1 }), []).pasos.find((p) => p.id === 'esquemas')!.estado, 'hecho')
})

test('cada paso apunta a una ruta distinta y tiene qué hacer y criterio', () => {
  assert.equal(new Set(PASOS_RECORRIDO.map((p) => p.ruta)).size, PASOS_RECORRIDO.length)
  for (const p of PASOS_RECORRIDO) assert.ok(p.hacer.length > 10 && p.criterio.length > 5, p.id)
})
