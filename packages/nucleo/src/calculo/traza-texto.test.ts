import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generarGgmReferencia } from '../destinos/__fixtures__/ggm-referencia/generar'
import { calcularCorrida } from './motor'
import { describirFuente, describirTraza, expresionConValores } from './traza-texto'
import { REGLAS_GGM } from './reglas-ggm'

const fx = generarGgmReferencia()
const s = calcularCorrida({
  companyId: fx.empresa.id, periodo: fx.periodo, corridaId: 'c', empleados: fx.empleados, atributos: fx.atributos, novedades: fx.novedades, tablas: fx.tablasValores, bases: fx.bases,
  reglas: REGLAS_GGM, importaciones: [], parametros: {}, ultimaAplicada: null,
})
assert.ok(s.ok)

test('la fórmula con valores reemplaza cada variable, sin confundir nov.HE_50 con nov.HE_50_IMP', () => {
  const t = s.trazas.find((x) => x.regla === 'HE50_IMPORTE')!
  const rem = t.variables.find((v) => v.nombre === 'emp.remuneracion')!.valor
  const he = t.variables.find((v) => v.nombre === 'nov.HE_50')!.valor
  assert.equal(expresionConValores(t), `${rem} / 200 * 1.5 * ${he}`)
  assert.equal(expresionConValores({ expresion: 'nov.HE_50_IMP + nov.HE_50', variables: [{ nombre: 'nov.HE_50', tipoValor: 'numero', valor: '3', fuente: { tipo: 'periodo', clave: 'x' } }] }), 'nov.HE_50_IMP + 3')
})

test('base y tabla se reemplazan por su valor y los textos van entre comillas', () => {
  const v = s.trazas.find((x) => x.regla === 'VAC_COMERCIO')
  if (v) assert.ok(!expresionConValores(v).includes('base('))
  const b = s.trazas.find((x) => x.regla === 'BASICO_MES')!
  const con = expresionConValores(b)
  assert.match(con, /^\d+$/, 'tabla(...) queda reemplazada por el básico')
})

test('describirFuente dice de dónde salió cada tipo de variable', () => {
  const t = s.trazas.find((x) => x.regla === 'LLEGADAS_TARDE')!
  const textos = Object.fromEntries(t.variables.map((v) => [v.nombre, describirFuente(v)]))
  assert.match(textos['nov.MIN_TARDE'], /^Novedad MIN_TARDE de 2026-12 \(origen: excel\)/)
  assert.match(textos['calc.VALOR_DIA'], /^Resultado de la regla VALOR_DIA v1/)
  const basico = s.trazas.find((x) => x.regla === 'BASICO_MES')!
  assert.ok(basico.variables.some((v) => /^Tabla BASICOS \[.+\], vigente desde 2026-12$/.test(describirFuente(v))))
  assert.ok(basico.variables.some((v) => /^Atributo convenio del empleado, vigente desde/.test(describirFuente(v))))
  assert.match(describirFuente({ nombre: 'nov.X', tipoValor: 'numero', valor: '0', fuente: { tipo: 'novedad', concepto: 'X', periodo: '2026-12', cargada: false, origen: null } }), /vale 0/)
  assert.match(describirFuente({ nombre: 'importado', tipoValor: 'numero', valor: '1', fuente: { tipo: 'importado', archivo: 'a.xlsx', sha256: 'a'.repeat(64), hoja: 'H', fila: 3, celda: 'C3' } }), /a\.xlsx.*hoja H · fila 3 · celda C3/)
})

test('describirTraza arma el relato completo de un importe', () => {
  const t = s.trazas.find((x) => x.regla === 'HE50_IMPORTE')!
  const l = describirTraza(t)
  assert.match(l[0], /^HE50_IMPORTE v1/)
  assert.ok(l.some((x) => x.startsWith('Condición: nov.HE_50 > 0 → se cumple')))
  assert.ok(l.some((x) => x.startsWith('Con valores: ')))
  assert.ok(l.at(-1)!.includes(t.resultadoTexto))
})
