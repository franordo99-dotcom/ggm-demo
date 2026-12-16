import { test } from 'node:test'
import assert from 'node:assert/strict'
import { D, ErrorEvaluacion, decimalATexto, evaluar, redondear, type Resolutor, type Resuelto } from './evaluador'
import { parsear } from './parser'

const faltante = (mensaje: string): Resuelto => ({ ok: false, codigo: 'VARIABLE_FALTANTE', mensaje })
const resolutor = (v: { nov?: Record<string, string>; emp?: Record<string, string>; calc?: Record<string, string> } = {}): Resolutor => ({
  nov: (c) => (v.nov?.[c] !== undefined ? { ok: true, valor: new D(v.nov[c]), fuente: { tipo: 'novedad', concepto: c, periodo: '2026-12', cargada: true, origen: 'excel' } } : faltante(`falta nov.${c}`)),
  emp: (a) =>
    v.emp?.[a] !== undefined
      ? { ok: true, valor: a === 'remuneracion' ? new D(v.emp[a]) : v.emp[a], fuente: { tipo: 'atributo', clave: a, vigenteDesde: '2026-01' } }
      : faltante(`falta emp.${a}`),
  calc: (r) => (v.calc?.[r] !== undefined ? { ok: true, valor: new D(v.calc[r]), fuente: { tipo: 'calculo', regla: r, version: 1, trazaId: 't' } } : faltante(`falta calc.${r}`)),
  periodo: (c) => ({ ok: true, valor: new D(c === 'dias' ? 31 : 12), fuente: { tipo: 'periodo', clave: c } }),
  base: (_c, n, _a, nombre) => (n === 6 ? { ok: true, valor: new D('100'), fuente: { tipo: 'periodo', clave: nombre } } : faltante(`falta ${nombre}`)),
  tabla: () => ({ ok: true, valor: new D('900000'), fuente: { tipo: 'tabla', tabla: 'BASICOS', claves: ['a'], vigenteDesde: '2026-06' } }),
})

const corre = (texto: string, r: Resolutor = resolutor()) => {
  const p = parsear(texto)
  assert.ok(p.ok)
  return evaluar(p.ast, r)
}

test('aritmética decimal exacta: 0,1 + 0,2 = 0,3 y sin errores de coma flotante', () => {
  assert.equal(decimalATexto(corre('0.1 + 0.2').valor as never), '0.3')
  assert.equal(decimalATexto(corre('1.1 * 3').valor as never), '3.3')
  assert.equal(decimalATexto(corre('10 / 4').valor as never), '2.5')
})

test('las 6 fórmulas de ejemplo dan lo mismo que el cálculo a mano', () => {
  const r = resolutor({ nov: { HE_50: '10', MIN_TARDE: '45', VAC_DIAS: '14' }, emp: { remuneracion: '1000000', convenio: 'COMERCIO', categoria: 'CAJA' }, calc: { VALOR_DIA: '33333.33' } })
  assert.equal(decimalATexto(corre('emp.remuneracion / 200 * 1.5 * nov.HE_50', r).valor as never), '75000')
  assert.equal(decimalATexto(redondear(corre('emp.remuneracion / 30', r).valor as never, { decimales: 2, modo: 'half_up' })), '33333.33')
  assert.equal(decimalATexto(corre('calc.VALOR_DIA / 8 / 60 * nov.MIN_TARDE', r).valor as never), '3124.9996875')
  assert.equal(decimalATexto(corre('(emp.remuneracion + base("COMISION", 6, "promedio")) / 25 * nov.VAC_DIAS', r).valor as never), '560056')
  assert.equal(decimalATexto(corre('tabla("BASICOS", emp.convenio, emp.categoria)', r).valor as never), '900000')
})

test('registra cada variable una sola vez, con su valor y su fuente, en orden de uso', () => {
  const r = resolutor({ nov: { HE_50: '10' }, emp: { remuneracion: '1000' } })
  const e = corre('emp.remuneracion / 200 * 1.5 * nov.HE_50 + emp.remuneracion', r)
  assert.deepEqual(e.variables.map((v) => v.nombre), ['emp.remuneracion', 'nov.HE_50'])
  assert.equal(e.variables[1].valor, '10')
  assert.equal(e.variables[0].fuente.tipo, 'atributo')
})

test('variable faltante: error con el nombre exacto, nunca 0 silencioso', () => {
  try {
    corre('emp.remuneracion * 2')
    assert.fail('debía lanzar')
  } catch (e) {
    assert.ok(e instanceof ErrorEvaluacion)
    assert.equal(e.codigo, 'VARIABLE_FALTANTE')
    assert.equal(e.variable, 'emp.remuneracion')
  }
})

test('if y and/or son perezosos: la rama o el operando que no se usa no necesita sus variables', () => {
  assert.equal(decimalATexto(corre('if(1 > 2, emp.remuneracion, 7)').valor as never), '7')
  assert.equal(corre('1 > 2 and nov.NO_EXISTE > 0').valor, false)
  assert.equal(corre('2 > 1 or nov.NO_EXISTE > 0').valor, true)
  assert.throws(() => corre('2 > 1 and nov.NO_EXISTE > 0'), (e: unknown) => e instanceof ErrorEvaluacion && e.variable === 'nov.NO_EXISTE')
})

test('división por cero y errores de tipo son bloqueos, no NaN ni Infinity', () => {
  assert.throws(() => corre('1 / (2 - 2)'), (e: unknown) => e instanceof ErrorEvaluacion && e.codigo === 'DIVISION_POR_CERO')
  assert.throws(() => corre('emp.convenio + 1', resolutor({ emp: { convenio: 'COMERCIO' } })), (e: unknown) => e instanceof ErrorEvaluacion && e.codigo === 'ERROR_DE_TIPOS')
  assert.throws(() => corre('emp.convenio == 1', resolutor({ emp: { convenio: 'COMERCIO' } })), (e: unknown) => e instanceof ErrorEvaluacion && e.codigo === 'ERROR_DE_TIPOS')
  assert.throws(() => corre('not 3'), (e: unknown) => e instanceof ErrorEvaluacion && e.codigo === 'ERROR_DE_TIPOS')
  assert.throws(() => corre('if(3, 1, 2)'), (e: unknown) => e instanceof ErrorEvaluacion && e.codigo === 'ERROR_DE_TIPOS')
})

test('comparación de textos y funciones min, max y round', () => {
  const r = resolutor({ emp: { convenio: 'COMERCIO' } })
  assert.equal(corre('emp.convenio == "COMERCIO"', r).valor, true)
  assert.equal(corre('emp.convenio != "COMERCIO"', r).valor, false)
  assert.equal(decimalATexto(corre('min(3, 1, 2)').valor as never), '1')
  assert.equal(decimalATexto(corre('max(3, 1, 2)').valor as never), '3')
  assert.equal(decimalATexto(corre('round(2.345, 2)').valor as never), '2.35')
  assert.equal(decimalATexto(corre('round(-2.5, 0)').valor as never), '-3')
})

test('redondeo: mitad hacia arriba, mitad al par y hacia abajo', () => {
  const x = new D('2.345')
  assert.equal(decimalATexto(redondear(x, { decimales: 2, modo: 'half_up' })), '2.35')
  assert.equal(decimalATexto(redondear(x, { decimales: 2, modo: 'half_even' })), '2.34')
  assert.equal(decimalATexto(redondear(x, { decimales: 2, modo: 'abajo' })), '2.34')
  assert.equal(decimalATexto(redondear(new D('0.285'), { decimales: 2, modo: 'half_up' })), '0.29') // en float daría 0.28
})

test('periodo.dias y periodo.mes salen del resolutor', () => {
  assert.equal(decimalATexto(corre('periodo.dias').valor as never), '31')
  assert.equal(decimalATexto(corre('periodo.mes').valor as never), '12')
})
