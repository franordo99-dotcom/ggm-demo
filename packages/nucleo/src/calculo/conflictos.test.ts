import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planificarAplicacion } from './conflictos'
import type { AplicacionCorrida, Bloqueo, CorridaCalculo, ResultadoRegla } from './tipos'
import type { FilaNovedadCanonica } from '../puertos/tipos'

const res = (employeeId: string, valor: number, concepto: string | null = 'HE_50_IMP'): ResultadoRegla => ({
  employeeId, regla: 'R', reglaVersion: 1, conceptoSalida: concepto, valor, valorTexto: String(valor), trazaId: `t|${employeeId}`,
})
const corrida = (c: Partial<CorridaCalculo> = {}): CorridaCalculo => ({
  id: 'c1', companyId: 'e', periodo: '2026-12', estado: 'borrador', hashEntradas: 'h', creadaEn: 'x', usuario: 'u', politicas: {}, resultados: [], trazas: [], bloqueos: [], avisos: [],
  conflictos: [], decisiones: [], noAplica: 0, aplicacion: null, ...c,
})
const nov = (employeeId: string, concepto: string, valor: number, origen: FilaNovedadCanonica['origen']): FilaNovedadCanonica => ({ employeeId, concepto, valor, origen })
const bloqueo = (employeeId: string): Bloqueo => ({ severidad: 'bloqueante', codigo: 'VARIABLE_FALTANTE', mensaje: 'x', employeeId, regla: 'R' })
const aplicacionCon = (escritos: AplicacionCorrida['escritos']): AplicacionCorrida => ({ en: 'x', usuario: 'u', parcial: false, escritos, retirados: [], excluidosPorBloqueo: [] })

test('escribe los importes calculados con origen "calculo" y los deja como escritos de la corrida', () => {
  const p = planificarAplicacion({ corrida: corrida({ resultados: [res('a', 100), res('b', 50, null)] }), novedades: [], ultimaAplicada: null, parcial: false })
  assert.ok(p.ok)
  assert.deepEqual(p.cambios, [{ companyId: 'e', periodo: '2026-12', employeeId: 'a', concepto: 'HE_50_IMP', valor: 100, origen: 'calculo' }])
  assert.deepEqual(p.escritos.map((x) => [x.employeeId, x.trazaId]), [['a', 't|a']])
})

test('si ya vale lo mismo y lo escribió el cálculo, no hay cambio (idempotente)', () => {
  const p = planificarAplicacion({ corrida: corrida({ resultados: [res('a', 100)] }), novedades: [nov('a', 'HE_50_IMP', 100, 'calculo')], ultimaAplicada: aplicacionCon([{ employeeId: 'a', concepto: 'HE_50_IMP', valor: 100, trazaId: 't' }]), parcial: false })
  assert.ok(p.ok && p.cambios.length === 0 && p.escritos.length === 1)
})

test('bloqueos frenan la aplicación; "solo lo calculable" excluye a los bloqueados', () => {
  const c = corrida({ resultados: [res('a', 100), res('b', 200)], bloqueos: [bloqueo('b')] })
  const estricta = planificarAplicacion({ corrida: c, novedades: [], ultimaAplicada: null, parcial: false })
  assert.ok(!estricta.ok && estricta.motivo === 'bloqueos')
  const parcial = planificarAplicacion({ corrida: c, novedades: [], ultimaAplicada: null, parcial: true })
  assert.ok(parcial.ok)
  assert.deepEqual(parcial.cambios.map((x) => x.employeeId), ['a'])
  assert.deepEqual(parcial.excluidosPorBloqueo, ['b'])
})

test('un conflicto sin decidir frena; si gana el manual no se escribe, si gana el cálculo se pisa', () => {
  const conflicto = { employeeId: 'a', concepto: 'HE_50_IMP', valorManual: 7, origenManual: 'grilla', valorCalculo: 100, trazaId: 't|a' }
  const base = { resultados: [res('a', 100)], conflictos: [conflicto] }
  const novedades = [nov('a', 'HE_50_IMP', 7, 'grilla')]
  const sin = planificarAplicacion({ corrida: corrida(base), novedades, ultimaAplicada: null, parcial: false })
  assert.ok(!sin.ok && sin.motivo === 'conflictos_sin_decidir')
  const dec = (elegido: 'calculo' | 'manual') => ({ employeeId: 'a', concepto: 'HE_50_IMP', elegido, valorManual: 7, valorCalculo: 100, usuario: 'u', en: 'x' })
  const manual = planificarAplicacion({ corrida: corrida({ ...base, decisiones: [dec('manual')] }), novedades, ultimaAplicada: null, parcial: false })
  assert.ok(manual.ok && manual.cambios.length === 0 && manual.escritos.length === 0)
  const calculo = planificarAplicacion({ corrida: corrida({ ...base, decisiones: [dec('calculo')] }), novedades, ultimaAplicada: null, parcial: false })
  assert.ok(calculo.ok && calculo.cambios[0].valor === 100 && calculo.cambios[0].origen === 'calculo')
})

test('retira lo que la corrida anterior escribió y esta ya no calcula, salvo que alguien lo haya tocado a mano', () => {
  const anterior = aplicacionCon([{ employeeId: 'a', concepto: 'HE_50_IMP', valor: 100, trazaId: 't' }, { employeeId: 'b', concepto: 'HE_50_IMP', valor: 80, trazaId: 't' }])
  const novedades = [nov('a', 'HE_50_IMP', 100, 'calculo'), nov('b', 'HE_50_IMP', 81, 'grilla')]
  const p = planificarAplicacion({ corrida: corrida({ resultados: [] }), novedades, ultimaAplicada: anterior, parcial: false })
  assert.ok(p.ok)
  assert.deepEqual(p.cambios.map((x) => [x.employeeId, x.valor]), [['a', null]])
  assert.deepEqual(p.retirados, [{ employeeId: 'a', concepto: 'HE_50_IMP', valorAnterior: 100 }])
})

test('solo se aplica un borrador', () => {
  const p = planificarAplicacion({ corrida: corrida({ estado: 'aplicada' }), novedades: [], ultimaAplicada: null, parcial: false })
  assert.ok(!p.ok && p.motivo === 'estado')
})
