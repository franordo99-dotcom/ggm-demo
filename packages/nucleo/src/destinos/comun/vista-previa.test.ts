import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HOLISTOR_WEB_TXT40_V1, HOLISTOR_WEB_XLSX_V1, HOLISTOR_WIN_TXT38_V1 } from '../holistor/esquemas'
import { decimal } from './numeros'
import type { FilaDestino } from './filas'
import { vistaPreviaEsquema } from './vista-previa'
import { moverColumnaXlsx } from './esquema-version'
import type { DefXlsx, EsquemaDestino } from '../tipos'

const d = (n: number | null) => (n === null ? null : decimal(n))
const FILAS: FilaDestino[] = [
  { legajo: '123', concepto: '002000', porcentaje: null, cantidad: d(12.5), importe: null },
  { legajo: '123', concepto: '007000', porcentaje: null, cantidad: null, importe: d(45000) },
  { legajo: '45', concepto: '019000', porcentaje: d(10), cantidad: null, importe: null },
]

test('xlsx: encabezados en orden, tipo de cada celda y valores', () => {
  const v = vistaPreviaEsquema(HOLISTOR_WEB_XLSX_V1, FILAS)
  assert.ok(v.ok && v.tipo === 'xlsx')
  assert.equal(v.hoja, 'Novedades')
  assert.deepEqual(v.encabezados, ['Legajo', 'Conc', 'Porcen', 'Cantidad', 'Importe'])
  assert.deepEqual(v.filas[0].map((c) => c && c.texto), ['00000123', '002000', null, '12.50', null])
  assert.deepEqual(v.filas[0].map((c) => c && c.tipo), ['texto', 'texto', null, 'numero', null])
  assert.equal(v.filas[2][2]?.texto, '10.00')
})

test('xlsx: cambiar el orden y el encabezado cambia la vista previa y el sha256, sin código', () => {
  const a = vistaPreviaEsquema(HOLISTOR_WEB_XLSX_V1, FILAS)
  const def = moverColumnaXlsx(HOLISTOR_WEB_XLSX_V1.definicion as DefXlsx, 4, -2)
  def.columnas.find((c) => c.campo === 'concepto')!.encabezado = 'Concepto'
  const b = vistaPreviaEsquema({ tipo: 'xlsx', version: 2, definicion: def }, FILAS)
  assert.ok(a.ok && b.ok && b.tipo === 'xlsx')
  assert.deepEqual(b.encabezados, ['Legajo', 'Concepto', 'Importe', 'Porcen', 'Cantidad'])
  assert.notEqual(a.sha256, b.sha256)
  assert.equal(b.filas[1][2]?.texto, '45000.00')
})

test('xlsx: texto con coma si la columna es de texto', () => {
  const def = structuredClone(HOLISTOR_WEB_XLSX_V1.definicion) as DefXlsx
  def.columnas.find((c) => c.campo === 'porcentaje')!.celda = 'texto'
  const v = vistaPreviaEsquema({ tipo: 'xlsx', version: 2, definicion: def }, FILAS)
  assert.ok(v.ok && v.tipo === 'xlsx')
  assert.deepEqual(v.filas[2][2], { texto: '10,00', tipo: 'texto' })
})

test('ancho fijo: renglones de 40 con las posiciones y la regla de columnas', () => {
  const v = vistaPreviaEsquema(HOLISTOR_WEB_TXT40_V1, FILAS)
  assert.ok(v.ok && v.tipo === 'ancho_fijo')
  assert.equal(v.renglones[0], '00000123002000' + '0000001250' + ' '.repeat(16))
  assert.ok(v.renglones.every((r) => r.length === 40))
  assert.deepEqual(v.campos.map((c) => [c.campo, c.desde, c.hasta]), [['legajo', 1, 8], ['concepto', 9, 14], ['cantidad', 15, 24], ['porcentaje', 25, 30], ['importe', 31, 40]])
})

test('ancho fijo de 38 con concepto de 4: el código se recorta como lo hace el generador', () => {
  const filas = FILAS.map((f) => ({ ...f, concepto: f.concepto.slice(2) }))
  const v = vistaPreviaEsquema(HOLISTOR_WIN_TXT38_V1, filas)
  assert.ok(v.ok && v.tipo === 'ancho_fijo')
  assert.ok(v.renglones.every((r) => r.length === 38))
  assert.equal(v.renglones[0].slice(0, 12), '000001232000')
})

test('esquema inválido: no hay vista previa, hay hallazgos bloqueantes', () => {
  const def = structuredClone(HOLISTOR_WEB_XLSX_V1.definicion) as DefXlsx
  def.columnas = def.columnas.slice(1)
  const v = vistaPreviaEsquema({ tipo: 'xlsx', version: 2, definicion: def }, FILAS)
  assert.ok(!v.ok && v.hallazgos.some((h) => h.severidad === 'bloqueante' && /legajo/.test(h.mensaje)))
})

test('un valor que desborda el campo: la vista previa lo informa en vez de romper', () => {
  const filas: FilaDestino[] = [{ legajo: '1', concepto: '002000', porcentaje: null, cantidad: null, importe: d(123456789.5) }]
  const v = vistaPreviaEsquema(HOLISTOR_WEB_TXT40_V1, filas)
  assert.ok(!v.ok && v.hallazgos.some((h) => h.codigo === 'VISTA_PREVIA'))
})

test('respeta el tope de filas y avisa cuántas hay en total', () => {
  const muchas = Array.from({ length: 30 }, (_, i) => ({ ...FILAS[0], legajo: String(i + 1) }))
  const v = vistaPreviaEsquema(HOLISTOR_WEB_XLSX_V1, muchas, { maxFilas: 8 })
  assert.ok(v.ok && v.tipo === 'xlsx')
  assert.equal(v.filas.length, 8)
  assert.equal(v.totalFilas, 30)
})

test('esquema desconocido o nulo', () => {
  assert.ok(!vistaPreviaEsquema(null, FILAS).ok)
  assert.ok(!vistaPreviaEsquema({ tipo: 'otro' } as unknown as EsquemaDestino, FILAS).ok)
})
