import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Asignacion, FilaNovedadCanonica, Liquidacion } from '../puertos'
import { generarGgmReferencia } from '../destinos/__fixtures__/ggm-referencia/generar'
import { liquidacionesConMensual, mensualDe, repartirNovedades, verificarInvariante } from './reparto'

const fx = generarGgmReferencia()
const C = fx.empresa.id
const P = fx.periodo
const nov = (employeeId: string, concepto: string, valor: number): FilaNovedadCanonica => ({ employeeId, concepto, valor, origen: 'grilla' })
const liq = (id: string, tipo: Liquidacion['tipo'], orden: number, periodo = P): Liquidacion => ({ id, companyId: C, periodo, tipo, orden, descripcion: id })
const MENSUAL = liq('m', 'mensual', 1)
const VAC = liq('v', 'vacaciones', 2)
const FINAL = liq('f', 'liq_final', 3)
const asig = (liquidacionId: string, employeeId: string, concepto: string | null): Asignacion => ({ liquidacionId, employeeId, concepto })
const base = [nov('a', 'HE_50', 10), nov('a', 'COMISION', 1000.1), nov('b', 'COMISION', 500), nov('b', 'HE_100', 2), nov('c', 'PRESENTISMO', 10)]
const ids = (r: ReturnType<typeof repartirNovedades>, liqId: string) => (r.porLiquidacion.get(liqId) ?? []).map((n) => `${n.employeeId}|${n.concepto}`).sort()

test('la Mensual de orden 1 se crea sola si no existe, y no se duplica si ya existe', () => {
  const sola = liquidacionesConMensual([], C, P)
  assert.equal(sola.length, 1)
  assert.deepEqual([sola[0].tipo, sola[0].orden, sola[0].periodo], ['mensual', 1, P])
  assert.equal(mensualDe(sola)?.id, sola[0].id)
  const ya = liquidacionesConMensual([VAC, MENSUAL], C, P)
  assert.equal(ya.length, 2)
  assert.equal(mensualDe(ya)?.id, 'm')
  // una liquidación de otro período no cuenta como Mensual de este
  const otra = liquidacionesConMensual([liq('x', 'mensual', 1, '2026-11')], C, P)
  assert.equal(otra.filter((l) => l.periodo === P && l.tipo === 'mensual').length, 1)
})

test('sin asignaciones, toda novedad va a la Mensual', () => {
  const r = repartirNovedades(base, [MENSUAL, VAC], [], P)
  assert.equal(ids(r, 'm').length, 5)
  assert.equal(ids(r, 'v').length, 0)
  assert.deepEqual(r.hallazgos, [])
  assert.deepEqual(verificarInvariante(base, r), [])
})

test('una asignación por par saca solo ese concepto; una por empleado saca todos los suyos', () => {
  const r = repartirNovedades(base, [MENSUAL, VAC, FINAL], [asig('v', 'a', 'HE_50'), asig('f', 'b', null)], P)
  assert.deepEqual(ids(r, 'v'), ['a|HE_50'])
  assert.deepEqual(ids(r, 'f'), ['b|COMISION', 'b|HE_100'])
  assert.deepEqual(ids(r, 'm'), ['a|COMISION', 'c|PRESENTISMO'])
  assert.deepEqual(verificarInvariante(base, r), [])
})

test('INVARIANTE: cada par está en exactamente una liquidación y la suma por par es el valor de novedades', () => {
  const r = repartirNovedades(base, [MENSUAL, VAC, FINAL], [asig('v', 'a', 'COMISION'), asig('f', 'a', 'HE_50'), asig('f', 'b', null)], P)
  const vistos = new Map<string, number>()
  for (const [, filas] of r.porLiquidacion) for (const n of filas) vistos.set(`${n.employeeId}|${n.concepto}`, (vistos.get(`${n.employeeId}|${n.concepto}`) ?? 0) + n.valor)
  assert.equal(vistos.size, base.length)
  for (const n of base) assert.equal(vistos.get(`${n.employeeId}|${n.concepto}`), n.valor)
  const cuenta = base.map((n) => [...r.porLiquidacion.values()].filter((f) => f.some((x) => x.employeeId === n.employeeId && x.concepto === n.concepto)).length)
  assert.deepEqual(cuenta, base.map(() => 1))
  assert.deepEqual(verificarInvariante(base, r), [])
})

test('INVARIANTE con el fixture: Mensual + Vacaciones (2 pares) + Liq. final (1 empleado) reparten todo sin perder ni duplicar nada', () => {
  const r = repartirNovedades(fx.novedades, fx.liquidaciones, fx.asignaciones, P)
  assert.deepEqual(verificarInvariante(fx.novedades, r), [])
  assert.equal(r.porLiquidacion.get(fx.liquidaciones[1].id)!.length, 2)
  const egreso = fx.asignaciones.find((a) => a.concepto === null)!
  assert.equal(r.porLiquidacion.get(fx.liquidaciones[2].id)!.length, fx.novedades.filter((n) => n.employeeId === egreso.employeeId).length)
  const total = [...r.porLiquidacion.values()].reduce((s, f) => s + f.length, 0)
  assert.equal(total, fx.novedades.length)
  assert.deepEqual(r.hallazgos, [])
})

test('un mismo concepto de un mismo empleado en dos liquidaciones es bloqueante, también si una marca es por empleado y la otra por par', () => {
  const r = repartirNovedades(base, [MENSUAL, VAC, FINAL], [asig('v', 'a', 'HE_50'), asig('f', 'a', 'HE_50')], P)
  const h = r.hallazgos.filter((x) => x.codigo === 'CONCEPTO_EN_DOS_LIQUIDACIONES')
  assert.equal(h.length, 1)
  assert.equal(h[0].severidad, 'bloqueante')
  assert.equal(h[0].employeeId, 'a')
  assert.equal(h[0].concepto, 'HE_50')
  assert.equal(r.conflictos.length, 1)
  // el invariante sigue valiendo: el par en conflicto queda en la Mensual, una sola vez
  assert.deepEqual(verificarInvariante(base, r), [])
  assert.ok(ids(r, 'm').includes('a|HE_50'))

  const r2 = repartirNovedades(base, [MENSUAL, VAC, FINAL], [asig('v', 'a', null), asig('f', 'a', 'COMISION')], P)
  assert.equal(r2.conflictos.length, 1)
  assert.equal(r2.conflictos[0].concepto, 'COMISION')
  // HE_50 de 'a' solo estaba en la marca por empleado: va a Vacaciones sin conflicto
  assert.ok(ids(r2, 'v').includes('a|HE_50'))
})

test('la misma marca repetida o hacia la misma liquidación por dos caminos no es conflicto', () => {
  const r = repartirNovedades(base, [MENSUAL, VAC], [asig('v', 'a', 'HE_50'), asig('v', 'a', 'HE_50'), asig('v', 'a', null)], P)
  assert.deepEqual(r.conflictos, [])
  assert.deepEqual(r.hallazgos, [])
  assert.deepEqual(ids(r, 'v'), ['a|COMISION', 'a|HE_50'])
})

test('asignación inválida (liquidación borrada o de otro período): la novedad vuelve a la Mensual y hay un aviso', () => {
  const huerfana = asig('borrada', 'a', 'HE_50')
  const r = repartirNovedades(base, [MENSUAL, VAC], [huerfana], P)
  assert.ok(ids(r, 'm').includes('a|HE_50'), 'la novedad no se pierde')
  assert.equal(r.vueltas.length, 1)
  assert.deepEqual(r.vueltas[0].novedades, [{ employeeId: 'a', concepto: 'HE_50' }])
  const h = r.hallazgos.filter((x) => x.codigo === 'ASIGNACION_INVALIDA')
  assert.equal(h.length, 1)
  assert.equal(h[0].severidad, 'aviso')
  assert.equal(h[0].employeeId, 'a')
  assert.deepEqual(verificarInvariante(base, r), [])

  // liquidación de otro período: no está entre las del período
  const otroPeriodo = liq('v-nov', 'vacaciones', 2, '2026-11')
  const r2 = repartirNovedades(base, [MENSUAL, otroPeriodo], [asig('v-nov', 'b', null)], P)
  assert.deepEqual(ids(r2, 'm').length, 5)
  assert.equal(r2.hallazgos.filter((x) => x.codigo === 'ASIGNACION_INVALIDA').length, 1)
  assert.deepEqual(verificarInvariante(base, r2), [])
})

test('una asignación inválida que no toca ninguna novedad no genera ruido; y si hay otra válida, gana la válida', () => {
  const r = repartirNovedades(base, [MENSUAL, VAC], [asig('borrada', 'zzz', null)], P)
  assert.deepEqual(r.hallazgos, [])
  const r2 = repartirNovedades(base, [MENSUAL, VAC], [asig('borrada', 'a', 'HE_50'), asig('v', 'a', 'HE_50')], P)
  assert.deepEqual(ids(r2, 'v'), ['a|HE_50'])
  assert.equal(r2.hallazgos.filter((x) => x.codigo === 'ASIGNACION_INVALIDA').length, 0)
})

test('asignar a la propia Mensual no cambia nada', () => {
  const r = repartirNovedades(base, [MENSUAL, VAC], [asig('m', 'a', null)], P)
  assert.equal(ids(r, 'm').length, 5)
  assert.deepEqual(r.hallazgos, [])
})

test('sin Mensual cargada, el reparto usa la que se crea sola', () => {
  const r = repartirNovedades(base, [], [], P)
  assert.equal(r.mensualId, `liq-mensual-${P}`)
  assert.equal(r.porLiquidacion.get(r.mensualId)!.length, 5)
})

test('verificarInvariante detecta un reparto roto (par repetido, perdido o con otro valor)', () => {
  const r = repartirNovedades(base, [MENSUAL, VAC], [], P)
  const rota = { ...r, porLiquidacion: new Map(r.porLiquidacion) }
  rota.porLiquidacion.set('m', r.porLiquidacion.get('m')!.slice(1)) // se perdió uno
  assert.ok(verificarInvariante(base, rota).some((h) => h.codigo === 'INVARIANTE_ROTO' && h.severidad === 'bloqueante'))
  const dup = { ...r, porLiquidacion: new Map(r.porLiquidacion) }
  dup.porLiquidacion.set('v', [base[0]])
  assert.ok(verificarInvariante(base, dup).length > 0)
  const otroValor = { ...r, porLiquidacion: new Map(r.porLiquidacion) }
  otroValor.porLiquidacion.set('m', r.porLiquidacion.get('m')!.map((n, i) => (i === 0 ? { ...n, valor: n.valor + 0.01 } : n)))
  assert.ok(verificarInvariante(base, otroValor).length > 0)
})

test('suma exacta en decimal: 0,1 + 0,2 por par no genera un falso invariante roto', () => {
  const sucias = [nov('a', 'COMISION', 0.1), nov('a', 'COMISION', 0.2)] // dos filas del mismo par: la suma debe ser 0,3 en ambos lados
  const r = repartirNovedades(sucias, [MENSUAL], [], P)
  assert.deepEqual(verificarInvariante(sucias, r), [])
})
