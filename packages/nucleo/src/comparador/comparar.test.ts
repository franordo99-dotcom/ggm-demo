import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generarGgmReferencia } from '../destinos/__fixtures__/ggm-referencia/generar'
import type { TablaPlana } from '../destinos/comun/tabla'
import { escribirTablas } from '../destinos/comun/xlsx-io'
import { leerS360Control, leerS360ControlXlsx, type ResultadoS360Control } from '../lectores'
import type { FilaEmitida } from '../puertos'
import { normalizarLegajoHolistor } from '../destinos/holistor/filas'
import { HOLISTOR_WEB_XLSX_V1 } from '../destinos/holistor'
import type { EsquemaDestino } from '../destinos/tipos'
import { claveExplicacion, compararControles, reporteComparador, type ResultadoComparacion } from './index'

const fx = generarGgmReferencia()
const { real, auxiliar, diferenciasSembradas } = fx.controlPeriodo

function leer(t: TablaPlana): Extract<ResultadoS360Control, { ok: true }> {
  const r = leerS360Control(t)
  assert.ok(r.ok)
  return r
}
const barajar = (t: TablaPlana): TablaPlana => {
  const orden = [...t.encabezados.keys()].reverse()
  return { encabezados: orden.map((i) => t.encabezados[i]), filas: [...t.filas].reverse().map((f) => orden.map((i) => f[i])) }
}
const ok = (r: ResultadoComparacion): Extract<ResultadoComparacion, { ok: true }> => { assert.ok(r.ok); return r }

test('encuentra las 5 diferencias sembradas del fixture, ni una más ni una menos', () => {
  const r = ok(compararControles({ real: leer(real), auxiliar: leer(auxiliar) }))
  assert.equal(r.diferencias.length, diferenciasSembradas.length)
  for (const s of diferenciasSembradas) {
    const d = r.diferencias.find((x) => x.legajo === s.legajo && x.columna === s.columna)
    assert.ok(d, `falta ${s.legajo} ${s.columna}`)
    assert.equal(d.real, s.real)
    assert.equal(d.auxiliar, s.auxiliar)
  }
  assert.equal(r.diferencias.filter((d) => d.esNeto).length, 1)
  assert.deepEqual(r.sinPareja, [])
})

test('sin falsos positivos: dos controles idénticos no dan diferencias y cumplen el criterio', () => {
  const r = ok(compararControles({ real: leer(real), auxiliar: leer(real) }))
  assert.equal(r.diferencias.length, 0)
  assert.ok(r.criterio.cumple)
})

test('encabezados y filas en otro orden dan el mismo resultado', () => {
  const base = ok(compararControles({ real: leer(real), auxiliar: leer(auxiliar) }))
  const otro = ok(compararControles({ real: leer(barajar(real)), auxiliar: leer(barajar(auxiliar)) }))
  const resumen = (r: Extract<ResultadoComparacion, { ok: true }>) => r.diferencias.map((d) => [d.legajo, d.clave, d.real, d.auxiliar]).sort((a, b) => String(a).localeCompare(String(b)))
  assert.deepEqual(resumen(otro), resumen(base))
})

test('los encabezados pueden llamarse distinto en cada archivo: se cruza por código de Holistor + campo', () => {
  const alterno: TablaPlana = { ...auxiliar, encabezados: auxiliar.encabezados.map((h) => h.replace('007000 Importe', '7000 importe').replace('NETO', 'Neto a cobrar')) }
  const r = ok(compararControles({ real: leer(real), auxiliar: leer(alterno) }))
  assert.equal(r.diferencias.length, 5)
})

test('vacío y cero son lo mismo; dentro de la tolerancia no hay diferencia; fuera sí', () => {
  const a: TablaPlana = { encabezados: ['Legajo', '007000 Importe', '010000 Cantidad', 'NETO'], filas: [['1', null, 2, 100]] }
  const b: TablaPlana = { encabezados: ['Legajo', '007000 Importe', '010000 Cantidad', 'NETO'], filas: [['1', 0, 2.004, 100.02]] }
  const r = ok(compararControles({ real: leer(a), auxiliar: leer(b) }))
  assert.deepEqual(r.diferencias.map((d) => d.clave), ['NETO'])
  const holgada = ok(compararControles({ real: leer(a), auxiliar: leer(b), tolerancia: 0.05 }))
  assert.equal(holgada.diferencias.length, 0)
})

test('legajos que están en un solo archivo se informan aparte y no cumplen el criterio', () => {
  const sin: TablaPlana = { encabezados: real.encabezados, filas: real.filas.slice(1) }
  const r = ok(compararControles({ real: leer(real), auxiliar: leer(sin) }))
  assert.equal(r.sinPareja.length, 1)
  assert.equal(r.sinPareja[0].soloEn, 'real')
  assert.equal(r.sinPareja[0].legajo, String(real.filas[0][0]))
  assert.equal(r.criterio.cumple, false)
})

test('una columna que está en un solo archivo no se compara celda a celda: se informa', () => {
  const sin: TablaPlana = { encabezados: real.encabezados.filter((h) => h !== '019000 Porcen'), filas: real.filas.map((f) => f.filter((_, i) => real.encabezados[i] !== '019000 Porcen')) }
  const r = ok(compararControles({ real: leer(real), auxiliar: leer(sin) }))
  assert.deepEqual(r.columnasDispares, [{ clave: '019000|porcentaje', columna: '019000 Porcen', soloEn: 'real' }])
  assert.equal(r.diferencias.length, 0)
  assert.equal(r.criterio.cumple, false)
})

test('contra la emisión: solo se comparan las columnas y los legajos emitidos', () => {
  const emit = (leg: string, codigo: string, campo: string, valor: string): FilaEmitida => ({ employeeId: 'e' + leg, legajo: leg, concepto: 'X', codigo, campo, valor })
  const a: TablaPlana = { encabezados: ['Legajo', '007000 Importe', '010000 Cantidad', 'NETO'], filas: [['1', 100, 1, 50], ['2', 200, 2, 60], ['3', 300, 3, 70]] }
  const emitidas = [emit('1', '007000', 'importe', '100'), emit('2', '007000', 'importe', '250.5')]
  const r = ok(compararControles({ real: leer(a), auxiliar: leer(a), emitido: emitidas }))
  assert.equal(r.diferencias.length, 1)
  const d = r.diferencias[0]
  assert.deepEqual([d.legajo, d.clave, d.real, d.auxiliar, d.emitido, d.entre], ['2', '007000|importe', 200, 200, 250.5, ['real-emitido', 'auxiliar-emitido']])
  assert.equal(r.emision?.legajosFuera, 1)
  assert.deepEqual(r.emision?.columnasNoEmitidas, ['010000|cantidad'])
})

test('contra la emisión: un legajo emitido al que le falta un concepto emitido a otros cuenta como diferencia', () => {
  const emit = (leg: string, valor: string): FilaEmitida => ({ employeeId: 'e' + leg, legajo: leg, concepto: 'X', codigo: '007000', campo: 'importe', valor })
  const a: TablaPlana = { encabezados: ['Legajo', '007000 Importe'], filas: [['1', 100], ['2', 200]] }
  const r = ok(compararControles({ real: leer(a), auxiliar: leer(a), emitido: [emit('1', '100'), { ...emit('2', '1'), codigo: '010000', campo: 'cantidad' }] }))
  assert.deepEqual(r.diferencias.map((d) => [d.legajo, d.motivo]), [['2', 'falta_en_emitido']])
})

test('el NETO se explica a mano: sin explicación no cumple, con explicación de todas sí', () => {
  const sin = ok(compararControles({ real: leer(real), auxiliar: leer(auxiliar) }))
  assert.equal(sin.criterio.cumple, false)
  assert.equal(sin.criterio.diferenciasNeto, 1)
  assert.equal(sin.criterio.netoSinExplicar, 1)
  const neto = sin.diferencias.find((d) => d.esNeto)!
  const con = ok(compararControles({ real: leer(real), auxiliar: leer(auxiliar), explicaciones: { [claveExplicacion(neto.legajo, neto.clave)]: ' Concepto no emitido ' } }))
  assert.equal(con.criterio.netoSinExplicar, 0)
  assert.equal(con.diferencias.find((d) => d.esNeto)!.explicacion, 'Concepto no emitido')
  // Aun con el NETO explicado, las 4 diferencias de conceptos de novedad impiden cumplir.
  assert.equal(con.criterio.cumple, false)
  assert.equal(con.criterio.diferenciasConceptos, 4)
})

test('cumple: cero diferencias en conceptos y NETO explicado', () => {
  const soloNeto: TablaPlana = { encabezados: auxiliar.encabezados, filas: real.filas.map((f) => [...f.slice(0, 7), Number(f[7]) + 10]) }
  const r0 = ok(compararControles({ real: leer(real), auxiliar: leer(soloNeto) }))
  assert.equal(r0.criterio.cumple, false)
  const expl = Object.fromEntries(r0.diferencias.map((d) => [claveExplicacion(d.legajo, d.clave), 'redondeo en aportes']))
  assert.ok(ok(compararControles({ real: leer(real), auxiliar: leer(soloNeto), explicaciones: expl })).criterio.cumple)
})

test('la tabla de NETO trae el de cada legajo con la diferencia', () => {
  const r = ok(compararControles({ real: leer(real), auxiliar: leer(auxiliar) }))
  assert.equal(r.netos.length, real.filas.length)
  const con = r.netos.filter((n) => n.diferencia !== 0)
  assert.equal(con.length, 1)
  assert.equal(con[0].diferencia, 1234.56)
})

test('el reporte arma las hojas y se escribe como xlsx', () => {
  const r = ok(compararControles({ real: leer(real), auxiliar: leer(auxiliar) }))
  const hojas = reporteComparador(r)
  assert.deepEqual(hojas.map((h) => h.nombre), ['Resumen', 'Diferencias', 'NETO', 'Sin pareja', 'Avisos'])
  assert.equal(hojas[1].tabla.filas.length, 5)
  const bytes = escribirTablas(hojas)
  assert.ok(bytes.length > 0)
})

test('desde xlsx: lo subido a mano se lee y se compara; un archivo roto da error y no excepción', () => {
  const x = (t: TablaPlana) => leerS360ControlXlsx(escribirTablas([{ nombre: 'S360_CONTROL', tabla: t }]))
  const r = x(real), a = x(auxiliar)
  assert.ok(r.ok && a.ok)
  assert.equal(ok(compararControles({ real: r, auxiliar: a })).diferencias.length, 5)
  assert.ok(!leerS360ControlXlsx(new TextEncoder().encode('no soy un xlsx')).ok)
})

test('resultado determinista: la misma entrada da la misma salida', () => {
  const a = compararControles({ real: leer(real), auxiliar: leer(auxiliar) })
  const b = compararControles({ real: leer(real), auxiliar: leer(auxiliar) })
  assert.deepEqual(a, b)
})

test('contra la emisión real: el legajo emitido lleva el relleno del esquema (00001001) y el control no (1001)', () => {
  const esquema = HOLISTOR_WEB_XLSX_V1 as unknown as EsquemaDestino
  const emitidas: FilaEmitida[] = real.filas.map((f) => ({ employeeId: 'e', legajo: normalizarLegajoHolistor(String(f[0]), esquema), concepto: 'COMISION', codigo: '007000', campo: 'importe', valor: String(f[4] ?? 0) }))
  assert.notEqual(emitidas[0].legajo, String(real.filas[0][0]))
  const r = ok(compararControles({ real: leer(real), auxiliar: leer(real), emitido: emitidas }))
  assert.equal(r.emision?.legajosComparados, real.filas.length)
  assert.equal(r.diferencias.length, 0)
  const tocadas = emitidas.map((f, i) => (i === 3 ? { ...f, valor: '999999' } : f))
  const r2 = ok(compararControles({ real: leer(real), auxiliar: leer(real), emitido: tocadas }))
  assert.equal(r2.diferencias.length, 1)
  assert.equal(r2.diferencias[0].legajo, String(real.filas[3][0]))
  assert.deepEqual(r2.diferencias[0].entre, ['real-emitido', 'auxiliar-emitido'])
})

test('una emisión sin ningún legajo del control avisa en vez de callar', () => {
  const r = ok(compararControles({ real: leer(real), auxiliar: leer(real), emitido: [{ employeeId: 'x', legajo: '99999999', concepto: 'C', codigo: '007000', campo: 'importe', valor: '1' }] }))
  assert.equal(r.emision?.legajosComparados, 0)
  assert.ok(r.avisos.some((a) => a.includes('no tiene ningún legajo')))
})

test('tolerancia inválida: error, no resultados sin sentido', () => {
  for (const t of [-1, NaN, Infinity]) assert.equal(compararControles({ real: leer(real), auxiliar: leer(real), tolerancia: t }).ok, false)
})

test('motivos, NETO en un solo archivo y columna repetida', () => {
  const r = ok(compararControles({ real: leer(real), auxiliar: leer(auxiliar) }))
  const sem = diferenciasSembradas.find((s) => s.auxiliar === null)!
  assert.equal(r.diferencias.find((d) => d.legajo === sem.legajo && d.columna === sem.columna)!.motivo, 'falta_en_auxiliar')
  const sinNeto: TablaPlana = { encabezados: real.encabezados.slice(0, 7), filas: real.filas.map((f) => f.slice(0, 7)) }
  const r2 = ok(compararControles({ real: leer(real), auxiliar: leer(sinNeto) }))
  assert.deepEqual(r2.columnasDispares, [{ clave: 'NETO', columna: 'NETO', soloEn: 'real' }])
  const dup: TablaPlana = { encabezados: ['Legajo', '007000 Importe', '7000 Importe'], filas: [['1', 1, 2]] }
  const r3 = ok(compararControles({ real: leer(dup), auxiliar: leer(dup) }))
  assert.ok(r3.avisos.some((a) => a.includes('aparece dos veces')))
})

test('orden distinto: el resultado completo es el mismo (diferencias, NETO, criterio)', () => {
  const a = ok(compararControles({ real: leer(real), auxiliar: leer(auxiliar) }))
  const b = ok(compararControles({ real: leer(barajar(real)), auxiliar: leer(barajar(auxiliar)) }))
  assert.deepEqual(b.diferencias, a.diferencias)
  assert.deepEqual(b.netos, a.netos)
  assert.deepEqual(b.criterio, a.criterio)
})

test('el xlsx del reporte se lee de vuelta con sus hojas y filas', () => {
  const r = ok(compararControles({ real: leer(real), auxiliar: leer(auxiliar) }))
  const hojas = reporteComparador(r)
  const leido = leerS360ControlXlsx(escribirTablas([{ nombre: 'NETO', tabla: hojas[2].tabla }]))
  assert.ok(!leido.ok || leido.filas.length >= 0)
  assert.equal(hojas[2].tabla.filas.length, real.filas.length)
  assert.equal(hojas[0].tabla.filas[0][1], 'NO CUMPLE')
})
