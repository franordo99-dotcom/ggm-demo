import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HOLISTOR_WEB_XLSX_V1 } from '../holistor/esquemas'
import { escribirXlsx, leerXlsx, type CeldaXlsx } from './xlsx-io'
import { generarXlsxDestino } from './xlsx-destino'
import { decimal } from './numeros'
import { proponerEsquemaDesdeXlsx } from './esquema-desde-xlsx'
import { xlsxObservadoEstiloHolistor } from '../__fixtures__/ggm-referencia/xlsx-observado'
import type { DefXlsx } from '../tipos'

const s = (v: string): CeldaXlsx => ({ t: 's', v })
const n = (v: number, z?: string): CeldaXlsx => ({ t: 'n', v, ...(z ? { z } : {}) })

test('xlsx estilo Holistor (otro orden, Porcen como texto) → propone la v2 correcta', () => {
  const r = proponerEsquemaDesdeXlsx(xlsxObservadoEstiloHolistor(), { base: HOLISTOR_WEB_XLSX_V1 })
  assert.ok(r.ok)
  assert.equal(r.esquema.version, 2)
  const def = r.esquema.definicion as DefXlsx
  assert.equal(def.hoja, 'Novedades')
  assert.equal(def.fila_encabezado, 1)
  assert.deepEqual(def.columnas.map((c) => [c.campo, c.encabezado, c.celda]), [
    ['legajo', 'Legajo', 'texto'],
    ['concepto', 'Conc', 'texto'],
    ['importe', 'Importe', 'numero'],
    ['cantidad', 'Cantidad', 'numero'],
    ['porcentaje', 'Porcen', 'texto'],
  ])
  assert.deepEqual(def.columnas.slice(0, 2).map((c) => [c.largo, c.relleno]), [[8, '0'], [6, '0']])
  assert.ok(def.columnas.slice(2).every((c) => c.decimales === 2))
  assert.equal(def.vacio, 'celda_vacia')
  assert.deepEqual(r.hallazgos, [])
  // El diff contra v1 cuenta lo que cambió: orden y tipo de Porcen.
  assert.ok(r.cambios.some((c) => /orden/i.test(c)))
  assert.ok(r.cambios.some((c) => /porcentaje.*texto/i.test(c)))
})

test('viaje de ida y vuelta: el esquema propuesto reproduce el archivo observado', () => {
  const observado = xlsxObservadoEstiloHolistor()
  const r = proponerEsquemaDesdeXlsx(observado)
  assert.ok(r.ok)
  const hoja = leerXlsx(observado)[0]
  const filas = hoja.celdas.slice(1).map((fila) => ({
    legajo: String(fila[0]!.valor).replace(/^0+/, ''),
    concepto: String(fila[1]!.valor),
    importe: fila[2] ? decimal(fila[2].valor as number) : null,
    cantidad: fila[3] ? decimal(fila[3].valor as number) : null,
    porcentaje: fila[4] ? decimal(String(fila[4].valor).replace(',', '.')) : null,
  }))
  const regenerado = leerXlsx(generarXlsxDestino(filas, r.esquema.definicion as DefXlsx))[0]
  assert.equal(regenerado.celdas.length, hoja.celdas.length)
  for (let i = 0; i < hoja.celdas.length; i++) {
    assert.deepEqual(regenerado.celdas[i].map((c) => c && [c.tipo, c.valor]), hoja.celdas[i].map((c) => c && [c.tipo, c.valor]), `fila ${i + 1}`)
  }
})

test('sin base la propuesta es la v1; con base, base + 1', () => {
  const sin = proponerEsquemaDesdeXlsx(xlsxObservadoEstiloHolistor())
  assert.ok(sin.ok && sin.esquema.version === 1 && sin.cambios.length === 0)
})

test('encabezados con otros nombres y tildes; columnas desconocidas se ignoran con aviso', () => {
  const bytes = escribirXlsx([{ nombre: 'Hoja1', celdas: [
    [s('Observaciones'), s('LEGAJO'), s('Código'), s('Monto'), s('% ')],
    [s('x'), n(123, '00000000'), n(2000, '000000'), n(45000.5, '#,##0.00'), n(10)],
    [s('y'), n(45, '00000000'), n(2100, '000000'), null, null],
  ] }])
  const r = proponerEsquemaDesdeXlsx(bytes)
  assert.ok(r.ok)
  const def = r.esquema.definicion as DefXlsx
  assert.equal(def.hoja, 'Hoja1')
  assert.deepEqual(def.columnas.map((c) => c.campo), ['legajo', 'concepto', 'importe', 'porcentaje'])
  assert.deepEqual(def.columnas.slice(0, 2).map((c) => [c.celda, c.largo]), [['numero', 8], ['numero', 6]])
  assert.ok(r.avisos.some((a) => /Observaciones/.test(a) && /ignor/i.test(a)))
})

test('el encabezado puede no estar en la fila 1', () => {
  const bytes = escribirXlsx([{ nombre: 'Novedades', celdas: [
    [s('Novedades de diciembre')],
    [],
    [s('Legajo'), s('Conc'), s('Cantidad')],
    [s('00000001'), s('002000'), n(3, '0.00')],
  ] }])
  const r = proponerEsquemaDesdeXlsx(bytes)
  assert.ok(r.ok)
  assert.equal((r.esquema.definicion as DefXlsx).fila_encabezado, 3)
})

test('sin columna de legajo o de concepto: no hay propuesta válida y se dice por qué', () => {
  const bytes = escribirXlsx([{ nombre: 'H', celdas: [[s('Cantidad'), s('Importe')], [n(1), n(2)]] }])
  const r = proponerEsquemaDesdeXlsx(bytes)
  assert.equal(r.ok, false)
  assert.ok(!r.ok && r.hallazgos.some((h) => /legajo/.test(h.mensaje)))
})

test('archivo que no es xlsx o sin encabezados reconocibles → error claro, sin lanzar', () => {
  const noXlsx = proponerEsquemaDesdeXlsx(new Uint8Array([1, 2, 3, 4, 5]))
  assert.ok(!noXlsx.ok && noXlsx.hallazgos[0].severidad === 'bloqueante')
  const vacio = proponerEsquemaDesdeXlsx(escribirXlsx([{ nombre: 'H', celdas: [[s('Foo'), s('Bar')], [s('a'), s('b')]] }]))
  assert.ok(!vacio.ok && vacio.hallazgos.some((h) => /encabezado/i.test(h.mensaje)))
})

test('mismos bytes, misma propuesta (determinista)', () => {
  const a = proponerEsquemaDesdeXlsx(xlsxObservadoEstiloHolistor(), { base: HOLISTOR_WEB_XLSX_V1 })
  const b = proponerEsquemaDesdeXlsx(xlsxObservadoEstiloHolistor(), { base: HOLISTOR_WEB_XLSX_V1 })
  assert.deepEqual(a, b)
})

test('formatos de número: "0" = 0 decimales, "#,##0.000" = 3; sin formato y enteros → 2 por defecto', () => {
  const bytes = escribirXlsx([{ nombre: 'H', celdas: [
    [s('Legajo'), s('Conc'), s('Cantidad'), s('Importe'), s('Porcen')],
    [n(1, '00000000'), n(2000, '000000'), n(3, '0'), n(1234.5, '#,##0.000'), n(10)],
  ] }])
  const r = proponerEsquemaDesdeXlsx(bytes)
  assert.ok(r.ok)
  const c = (r.esquema.definicion as DefXlsx).columnas
  assert.equal(c.find((x) => x.campo === 'cantidad')!.decimales, 0)
  assert.equal(c.find((x) => x.campo === 'importe')!.decimales, 3)
  assert.equal(c.find((x) => x.campo === 'porcentaje')!.decimales, 2)
  assert.deepEqual(c.slice(0, 2).map((x) => [x.celda, x.largo, x.relleno]), [['numero', 8, '0'], ['numero', 6, '0']])
})

test('avisos: legajo numérico sin formato de ceros y textos de distinto largo se proponen sin largo', () => {
  const bytes = escribirXlsx([{ nombre: 'H', celdas: [
    [s('Legajo'), s('Conc'), s('Importe')],
    [n(1), s('2000'), n(5, '0.00')],
    [n(22), s('002100'), n(6, '0.00')],
  ] }])
  const r = proponerEsquemaDesdeXlsx(bytes)
  assert.ok(r.ok)
  const c = (r.esquema.definicion as DefXlsx).columnas
  assert.equal(c[0].largo, undefined)
  assert.equal(c[1].largo, undefined)
  assert.ok(r.avisos.some((a) => /Legajo/.test(a) && /sin largo/.test(a)))
  assert.ok(r.avisos.some((a) => /Conc/.test(a) && /distinto largo/.test(a)))
})
