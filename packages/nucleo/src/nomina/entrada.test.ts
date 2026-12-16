import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { TablaPlana } from '../destinos/comun/tabla'
import { escribirTablas } from '../destinos/comun/xlsx-io'
import { leerEntrada, leerEntradaXlsx } from './entrada'
import { ctxEntrada, fx } from './__helpers__'

const ok = (r: ReturnType<typeof leerEntrada>) => {
  assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.errores))
  return r
}

test('lee el Excel de entrada del fixture: 39 filas (37 conocidas + 2 desconocidos)', () => {
  const r = ok(leerEntrada(fx.entradaExcel, ctxEntrada()))
  assert.equal(r.filas.length, 39)
  assert.equal(r.avisos.filter((a) => a.severidad !== 'info').length, 0)
  const primera = r.filas[0]
  assert.equal(primera.numeroFila, 2)
  assert.equal(primera.legajo, fx.empleados[0].legajoDestino)
  assert.equal(primera.nombre, fx.empleados[0].apellidoNombre)
})

test('encabezados en otro orden, con otra grafía y con alias → mismo resultado', () => {
  const base = ok(leerEntrada(fx.entradaExcel, ctxEntrada()))
  const t = fx.entradaExcel
  const orden = [...t.encabezados.keys()].reverse()
  const encabezados = orden.map((i) => t.encabezados[i].toUpperCase().replace('Á', 'A').replace('É', 'E'))
  const barajada: TablaPlana = { encabezados, filas: t.filas.map((f) => orden.map((i) => f[i])) }
  const r = ok(leerEntrada(barajada, ctxEntrada()))
  assert.deepEqual(r.filas.map((f) => [f.legajo, f.nombre, f.valores]), base.filas.map((f) => [f.legajo, f.nombre, f.valores]))
})

test('alias configurables: "Matrícula", "Colaborador" y "Hs 50%" se reconocen solo si se configuran', () => {
  const tabla: TablaPlana = { encabezados: ['Matrícula', 'Colaborador', 'Hs 50%'], filas: [['1001', 'X', 4]] }
  const sin = leerEntrada(tabla, ctxEntrada())
  assert.ok(!sin.ok && sin.errores.some((e) => e.codigo === 'SIN_COLUMNA_IDENTIFICACION'))
  const con = ok(leerEntrada(tabla, ctxEntrada({ legajo: ['Matrícula'], nombre: ['Colaborador'], conceptos: { HE_50: ['Hs 50%'] } })))
  assert.equal(con.filas[0].legajo, '1001')
  assert.deepEqual(con.filas[0].valores, [{ concepto: 'HE_50', valor: 4 }])
})

test('también reconoce el código canónico como encabezado', () => {
  const r = ok(leerEntrada({ encabezados: ['Legajo', 'HE_50'], filas: [['1001', 3]] }, ctxEntrada()))
  assert.deepEqual(r.filas[0].valores, [{ concepto: 'HE_50', valor: 3 }])
})

test('sin columna de identificación → error; columna repetida → error', () => {
  const sin = leerEntrada({ encabezados: ['Sucursal', 'Hs. extras 50 %'], filas: [['01', 3]] }, ctxEntrada())
  assert.ok(!sin.ok && sin.errores.some((e) => e.codigo === 'SIN_COLUMNA_IDENTIFICACION'))
  const dup = leerEntrada({ encabezados: ['Legajo', 'Leg', 'Hs. extras 50 %'], filas: [['1', '1', 3]] }, ctxEntrada({ legajo: ['Leg'] }))
  assert.ok(!dup.ok && dup.errores.some((e) => e.codigo === 'COLUMNA_REPETIDA'))
})

test('valores: coma decimal, texto numérico, vacío; inválidos y negativos se avisan y se ignoran', () => {
  const r = ok(leerEntrada({
    encabezados: ['Legajo', 'Hs. extras 50 %', 'Hs. extras 100 %', 'Comisiones', 'Inasistencias (días)'],
    filas: [['1001', '2,5', '', '1.234,50', 'abc'], ['1002', -3, 0, null, 1]],
  }, ctxEntrada()))
  assert.deepEqual(r.filas[0].valores, [{ concepto: 'HE_50', valor: 2.5 }, { concepto: 'COMISION', valor: 1234.5 }])
  assert.ok(r.avisos.some((a) => a.codigo === 'CELDA_INVALIDA' && a.fila === 2))
  assert.ok(r.avisos.some((a) => a.codigo === 'CELDA_NEGATIVA' && a.fila === 3))
  assert.deepEqual(r.filas[1].valores, [{ concepto: 'HE_100', valor: 0 }, { concepto: 'FALTAS_INJ', valor: 1 }])
})

test('legajo numérico de Excel (1001.0) se normaliza a texto; filas totalmente vacías se saltean', () => {
  const r = ok(leerEntrada({ encabezados: ['Legajo', 'Apellido y Nombre', 'Hs. extras 50 %'], filas: [[1001, 'A', 1], [null, null, null], ['', '  ', '']] }, ctxEntrada()))
  assert.equal(r.filas.length, 1)
  assert.equal(r.filas[0].legajo, '1001')
})

test('la fila de origen conserva las celdas por encabezado', () => {
  const r = ok(leerEntrada({ encabezados: ['Legajo', 'Hs. extras 50 %'], filas: [['1001', 4]] }, ctxEntrada()))
  assert.deepEqual(r.filas[0].origen, { Legajo: '1001', 'Hs. extras 50 %': 4 })
})

test('leerEntradaXlsx: ida y vuelta por xlsx y rechazo de archivos que no son xlsx', () => {
  const bytes = escribirTablas([{ nombre: 'Novedades', tabla: fx.entradaExcel }])
  const r = leerEntradaXlsx(bytes, ctxEntrada())
  assert.ok(r.ok && r.filas.length === 39)
  const mal = leerEntradaXlsx(new TextEncoder().encode('legajo;nombre'), ctxEntrada())
  assert.ok(!mal.ok && mal.errores[0].codigo === 'NO_ES_XLSX')
})
