import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generarGgmReferencia } from '../destinos/__fixtures__/ggm-referencia/generar'
import { escribirTablas } from '../destinos/comun/xlsx-io'
import { letraDeColumna, numeroDeCelda, ubicarColumnas } from './generico'
import { leerControlComoCeldas, leerS360Control, leerS360ControlXlsx } from './s360-control'

const fx = generarGgmReferencia()
const control = fx.controlesHistoricos[0].tabla

test('numeroDeCelda: números, textos con coma o punto, vacíos e inválidos', () => {
  assert.deepEqual(numeroDeCelda(12.5), { tipo: 'numero', valor: 12.5 })
  assert.deepEqual(numeroDeCelda('1.234,50'), { tipo: 'numero', valor: 1234.5 })
  assert.deepEqual(numeroDeCelda('2,5'), { tipo: 'numero', valor: 2.5 })
  assert.deepEqual(numeroDeCelda(' '), { tipo: 'vacio' })
  assert.deepEqual(numeroDeCelda(null), { tipo: 'vacio' })
  assert.equal(numeroDeCelda('abc').tipo, 'invalido')
  assert.equal(numeroDeCelda('1.2.3').tipo, 'invalido')
})

test('numeroDeCelda: lo ambiguo no se adivina (un 1.234 leído como 1,234 cambiaría el importe por mil)', () => {
  for (const t of ['1,234.50', '1.234', '1,234', '1.234.567', '12,34,56', '1.234,5,6']) assert.equal(numeroDeCelda(t).tipo, 'invalido', t)
  assert.deepEqual(numeroDeCelda('1234,5'), { tipo: 'numero', valor: 1234.5 })
  assert.deepEqual(numeroDeCelda('1.234.567,89'), { tipo: 'numero', valor: 1234567.89 })
  assert.deepEqual(numeroDeCelda('0.5'), { tipo: 'numero', valor: 0.5 })
  assert.deepEqual(numeroDeCelda('-12,50'), { tipo: 'numero', valor: -12.5 })
})

test('letraDeColumna', () => {
  assert.deepEqual([0, 1, 25, 26, 27, 701, 702].map(letraDeColumna), ['A', 'B', 'Z', 'AA', 'AB', 'ZZ', 'AAA'])
})

test('ubicarColumnas: alias sin importar mayúsculas ni tildes, el mapa de la casa manda, y avisa faltantes y duplicadas', () => {
  const esperadas = [{ clave: 'legajo', alias: ['legajo', 'leg'], obligatoria: true }, { clave: 'valor', alias: ['valor'], obligatoria: true }]
  const u = ubicarColumnas(['  LEGAJO ', 'Otra', 'Válor'], esperadas)
  assert.ok(u.ok && u.indices.legajo === 0 && u.indices.valor === 2 && u.sobrantes[0] === 'Otra')
  const mapa = ubicarColumnas(['Nro', 'Total'], esperadas, { legajo: 'nro', valor: 'total' })
  assert.ok(mapa.ok && mapa.indices.legajo === 0 && mapa.indices.valor === 1)
  const falta = ubicarColumnas(['Legajo'], esperadas)
  assert.ok(!falta.ok && falta.errores[0].codigo === 'COLUMNA_FALTANTE')
  const dup = ubicarColumnas(['Legajo', 'Leg', 'Valor'], esperadas)
  assert.ok(!dup.ok && dup.errores[0].codigo === 'COLUMNA_DUPLICADA')
  assert.ok(!ubicarColumnas([], esperadas).ok)
})

test('S360_CONTROL: lee el fixture por encabezado (código de Holistor + campo) con su NETO', () => {
  const r = leerS360Control(control)
  assert.ok(r.ok)
  assert.deepEqual(r.columnas.map((c) => [c.codigoHolistor, c.campo]), [['002000', 'cantidad'], ['002100', 'cantidad'], ['007000', 'importe'], ['010000', 'cantidad'], ['019000', 'porcentaje']])
  assert.equal(r.filas.length, control.filas.length)
  const f = r.filas[0]
  assert.equal(f.legajo, String(control.filas[0][0]))
  assert.equal(f.valores['007000 Importe'], control.filas[0][4])
  assert.equal(f.neto, control.filas[0][7])
  assert.ok(r.tieneNeto)
})

test('S360_CONTROL: columnas en otro orden, en minúscula y con otro nombre de legajo', () => {
  const orden = [...control.encabezados.keys()].reverse()
  const barajada = { encabezados: orden.map((i) => control.encabezados[i].toLowerCase().replace('legajo', 'nro legajo')), filas: control.filas.map((f) => orden.map((i) => f[i])) }
  const r = leerS360Control(barajada)
  assert.ok(r.ok)
  assert.equal(r.filas[0].legajo, String(control.filas[0][0]))
  assert.equal(r.filas[0].valores['007000 importe'], control.filas[0][4])
})

test('S360_CONTROL: el mapa por casa nombra las columnas propias', () => {
  const t = { encabezados: ['Matrícula', '007000 Importe', 'A cobrar'], filas: [['1001', 100, 83]] }
  assert.ok(!leerS360Control(t).ok)
  const r = leerS360Control(t, { legajo: 'Matrícula', neto: 'A cobrar' })
  assert.ok(r.ok && r.filas[0].legajo === '1001' && r.filas[0].neto === 83)
})

test('S360_CONTROL: avisa lo raro sin frenar (valor inválido, legajo repetido, fila sin legajo, columna desconocida) y falla si no hay conceptos', () => {
  const t = { encabezados: ['Legajo', '007000 Importe', 'Cosa rara'], filas: [['1001', 'x', 1], ['1001', '2,5', 2], [null, 5, 3], ['1002', 7, 4]] }
  const r = leerS360Control(t)
  assert.ok(r.ok)
  assert.deepEqual(r.filas.map((f) => [f.legajo, f.valores['007000 Importe']]), [['1001', 2.5], ['1002', 7]])
  assert.deepEqual(r.avisos.map((a) => a.codigo).sort(), ['COLUMNA_IGNORADA', 'FILA_SIN_LEGAJO', 'LEGAJO_REPETIDO', 'VALOR_INVALIDO'])
  const sin = leerS360Control({ encabezados: ['Legajo', 'Algo'], filas: [] })
  assert.ok(!sin.ok)
})

test('S360_CONTROL desde xlsx: ida y vuelta, y un archivo que no es xlsx da error y no excepción', () => {
  const r = leerS360ControlXlsx(escribirTablas([{ nombre: 'S360_CONTROL', tabla: control }]))
  assert.ok(r.ok && r.filas.length === control.filas.length)
  const mal = leerS360ControlXlsx(new TextEncoder().encode('esto no es un xlsx'))
  assert.ok(!mal.ok)
})

test('leerControlComoCeldas respeta la forma del contrato LectorSalidaDestino.leerControl', () => {
  const celdas = leerControlComoCeldas(control)
  assert.equal(celdas.length, control.filas.length * 6)
  assert.deepEqual(celdas[0], { legajo: String(control.filas[0][0]), columna: '002000 Cantidad', valor: control.filas[0][2] })
  assert.ok(celdas.some((c) => c.columna === 'NETO'))
})
