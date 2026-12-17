import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aTexto, dependencias, parsear } from './parser'

const ok = (t: string) => {
  const r = parsear(t)
  assert.ok(r.ok, `debía parsear: ${t} → ${r.ok ? '' : r.error.mensaje}`)
  return r.ast
}
const mal = (t: string) => {
  const r = parsear(t)
  assert.ok(!r.ok, `no debía parsear: ${t}`)
  return r.ok ? { mensaje: '', posicion: -1 } : r.error
}

test('parsea las 6 expresiones de ejemplo del ARCH §4.4 y sus condiciones', () => {
  for (const t of [
    'nov.HE_50 > 0',
    'emp.remuneracion / 200 * 1.5 * nov.HE_50',
    'emp.remuneracion / 30',
    'nov.MIN_TARDE > 0',
    'calc.VALOR_DIA / 8 / 60 * nov.MIN_TARDE',
    'emp.convenio == "COMERCIO" and nov.VAC_DIAS > 0',
    '(emp.remuneracion + base("COMISION", 6, "promedio")) / 25 * nov.VAC_DIAS',
    'emp.convenio == "CAMIONEROS" and nov.VAC_DIAS > 0',
    'tabla("BASICOS", emp.convenio, emp.categoria)',
  ]) ok(t)
})

test('respeta la precedencia y la asociatividad a izquierda', () => {
  assert.equal(aTexto(ok('1 + 2 * 3')), '(1 + (2 * 3))')
  assert.equal(aTexto(ok('10 - 4 - 3')), '((10 - 4) - 3)')
  assert.equal(aTexto(ok('8 / 4 / 2')), '((8 / 4) / 2)')
  assert.equal(aTexto(ok('not nov.A > 1 or nov.B > 2 and nov.C > 3')), '(not (nov.A > 1) or ((nov.B > 2) and (nov.C > 3)))')
  assert.equal(aTexto(ok('-nov.A * 2')), '(-nov.A * 2)')
})

test('rechaza eval, constructor, globalThis y cualquier identificador fuera de la lista blanca', () => {
  assert.match(mal('eval("1+1")').mensaje, /no está permitida/)
  assert.match(mal('nov.constructor').mensaje, /no está permitido/)
  assert.match(mal('emp.constructor').mensaje, /no está permitido|no existe/)
  assert.match(mal('globalThis').mensaje, /no está permitido/)
  assert.match(mal('globalThis.process').mensaje, /no está permitido/)
  assert.match(mal('this.x').mensaje, /no está permitido/)
  assert.match(mal('window').mensaje, /no está permitido/)
  assert.match(mal('nov.__proto__').mensaje, /no está permitido/)
  assert.match(mal('nov.prototype').mensaje, /no está permitido/)
  assert.match(mal('Function("return 1")()').mensaje, /no está permitida/)
  assert.match(mal('constructor("x")').mensaje, /no está permitida/)
  assert.match(mal('nov.A.constructor').mensaje, /encadenar/)
})

test('rechaza corchetes, llaves, comillas simples, plantillas y operadores fuera de la lista', () => {
  assert.match(mal('nov["HE_50"]').mensaje, /corchetes/)
  assert.match(mal('emp[0]').mensaje, /Falta el nombre|corchetes/)
  assert.match(mal('nov.A[0]').mensaje, /corchetes/)
  assert.match(mal('{}').mensaje, /llaves/)
  assert.match(mal("nov.A == 'x'").mensaje, /comillas dobles/)
  assert.match(mal('`${1}`').mensaje, /comillas invertidas/)
  assert.match(mal('nov.A % 2').mensaje, /no es un operador/)
  assert.match(mal('nov.A ** 2').mensaje, /No se esperaba/)
  assert.match(mal('nov.A = 2').mensaje, /no es un operador/)
  assert.match(mal('nov.A; nov.B').mensaje, /no es un operador/)
  assert.match(mal('nov.A ? 1 : 2').mensaje, /no es un operador/)
})

test('rechaza funciones fuera de lista y aridades incorrectas', () => {
  assert.match(mal('abs(nov.A)').mensaje, /abs/)
  assert.match(mal('sqrt(4)').mensaje, /no está permitida/)
  assert.match(mal('base("X", 6)').mensaje, /3 argumentos/)
  assert.match(mal('base(nov.A, 6, "suma")').mensaje, /texto entre comillas/)
  assert.match(mal('base("X", 0, "suma")').mensaje, /entero de 1 a 24/)
  assert.match(mal('base("X", 6, "mediana")').mensaje, /agregación/)
  assert.match(mal('tabla("T")').mensaje, /al menos una clave/)
  assert.match(mal('tabla(nov.A, 1)').mensaje, /entre comillas/)
  assert.match(mal('min(1)').mensaje, /al menos 2/)
  assert.match(mal('round(1)').mensaje, /2 argumentos/)
  assert.match(mal('round(1, 9)').mensaje, /0 a 8/)
  assert.match(mal('if(1, 2)').mensaje, /3 argumentos/)
})

test('rechaza atributos y datos del período inexistentes, espacios sin nombre y nombres chicos raros', () => {
  assert.match(mal('emp.sueldo').mensaje, /no existe/)
  assert.match(mal('periodo.semanas').mensaje, /no existe/)
  assert.match(mal('nov').mensaje, /Falta el nombre/)
  assert.match(mal('nov.').mensaje, /Falta el nombre/)
  assert.match(mal('nov.1').mensaje, /Falta el nombre|Número/)
})

test('errores de sintaxis con posición', () => {
  assert.equal(mal('').mensaje, 'La expresión está vacía.')
  assert.equal(mal('1 +').posicion, 3)
  assert.match(mal('(1 + 2').mensaje, /Se esperaba «\)»/)
  assert.match(mal('1 2').mensaje, /No se esperaba/)
  assert.match(mal('"abierto').mensaje, /comillas/)
  assert.match(mal('nov.A < 1 < 2').mensaje, /encadenar/)
  assert.match(mal('2x').mensaje, /mal formado/)
  assert.equal(mal('1 + $').posicion, 4)
})

test('limita el largo y la profundidad', () => {
  assert.match(mal('1+'.repeat(400) + '1').mensaje, /demasiado larga/)
  assert.match(mal('('.repeat(40) + '1' + ')'.repeat(40)).mensaje, /demasiados niveles/)
  assert.match(mal('-'.repeat(40) + '1').mensaje, /demasiados niveles/)
})

test('dependencias: calc, nov, emp, bases y tablas', () => {
  const d = dependencias(ok('calc.A + nov.X + emp.remuneracion + base("COMISION", 6, "promedio") + tabla("BASICOS", emp.convenio, emp.categoria)'))
  assert.deepEqual(d.calc, ['A'])
  assert.deepEqual(d.nov, ['X'])
  assert.deepEqual(d.emp, ['categoria', 'convenio', 'remuneracion'])
  assert.deepEqual(d.bases, [{ clave: 'COMISION', n: 6, agregacion: 'promedio' }])
  assert.deepEqual(d.tablas, ['BASICOS'])
})

test('entradas hostiles: ninguna ejecuta ni lanza (el parser siempre devuelve ok o error)', () => {
  for (const t of ['__proto__', 'nov.__proto__.x', 'process.exit(1)', 'require("fs")', 'import("x")', 'new Function("x")', '(()=>1)()', 'a=>a', '1;alert(1)', 'nov.A//x', '\u0000', 'ｎｏｖ.A']) {
    const r = parsear(t)
    assert.equal(typeof r.ok, 'boolean')
    assert.ok(!r.ok, t)
  }
})

test('una entrada que no es texto (p. ej. null desde localStorage corrupto) es un error de parseo, no una excepción', () => {
  for (const x of [null, undefined, 5, {}]) {
    const r = parsear(x as unknown as string)
    assert.ok(!r.ok && /texto/.test(r.error.mensaje))
  }
})
