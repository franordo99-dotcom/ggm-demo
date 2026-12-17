import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generarGgmReferencia } from '../__fixtures__/ggm-referencia/generar'
import { armarLoteReferencia, configReferencia, mapeosDe4Digitos } from '../__fixtures__/ggm-referencia/emision'
import { moverCampoAnchoFijo, moverColumnaXlsx } from '../comun/esquema-version'
import type { DefAnchoFijo, DefXlsx } from '../tipos'
import { HOLISTOR_WEB_TXT40_V1, HOLISTOR_WEB_XLSX_V1, HOLISTOR_WIN_TXT38_V1 } from './esquemas'
import { vistaPreviaHolistor } from './vista-previa'
import { generarHolistor } from './generar'
import { leerXlsx } from '../comun/xlsx-io'

const fx = generarGgmReferencia()
const lote = armarLoteReferencia(fx)
const cfg = configReferencia(fx, HOLISTOR_WEB_XLSX_V1)

test('la vista previa con el fixture coincide con las primeras filas del archivo que emite el generador', () => {
  const { vista, hallazgos } = vistaPreviaHolistor(lote, cfg, HOLISTOR_WEB_XLSX_V1, { maxFilas: 5 })
  assert.deepEqual(hallazgos, [])
  assert.ok(vista.ok && vista.tipo === 'xlsx')
  const real = leerXlsx(generarHolistor(lote, cfg).bytes)[0].celdas
  assert.deepEqual(vista.encabezados, real[0].map((c) => String(c!.valor)))
  assert.deepEqual(vista.filas.map((f) => f.map((c) => (c ? c.texto : null))).slice(0, 5).map((f) => f.slice(0, 2)), real.slice(1, 6).map((f) => f.slice(0, 2).map((c) => String(c!.valor))))
  assert.equal(vista.totalFilas, real.length - 1)
})

test('cambiar el orden en el esquema cambia la vista previa sin tocar código', () => {
  const def = moverColumnaXlsx(HOLISTOR_WEB_XLSX_V1.definicion as DefXlsx, 4, -2)
  const { vista } = vistaPreviaHolistor(lote, cfg, { tipo: 'xlsx', version: 2, definicion: def })
  assert.ok(vista.ok && vista.tipo === 'xlsx')
  assert.deepEqual(vista.encabezados, ['Legajo', 'Conc', 'Importe', 'Porcen', 'Cantidad'])
})

test('ancho fijo: reordenar campos reacomoda las posiciones y cada renglón sigue midiendo 40', () => {
  const def = moverCampoAnchoFijo(HOLISTOR_WEB_TXT40_V1.definicion as DefAnchoFijo, 4, -1)
  const { vista } = vistaPreviaHolistor(lote, cfg, { tipo: 'ancho_fijo', version: 2, definicion: def })
  assert.ok(vista.ok && vista.tipo === 'ancho_fijo')
  assert.ok(vista.renglones.length > 0 && vista.renglones.every((r) => r.length === 40))
})

test('txt38 con mapeos de 4 dígitos: la vista previa no marca hallazgos', () => {
  const c = configReferencia(fx, HOLISTOR_WIN_TXT38_V1, mapeosDe4Digitos(fx.mapeos))
  const { vista, hallazgos } = vistaPreviaHolistor(lote, c, HOLISTOR_WIN_TXT38_V1)
  assert.ok(vista.ok)
  assert.equal(hallazgos.filter((h) => h.severidad === 'bloqueante').length, 0)
})

test('esquema inválido en el borrador: sin archivo y con los bloqueantes del esquema', () => {
  const def = structuredClone(HOLISTOR_WEB_XLSX_V1.definicion) as DefXlsx
  def.columnas[1].encabezado = 'Legajo'
  const { vista, hallazgos } = vistaPreviaHolistor(lote, cfg, { tipo: 'xlsx', version: 2, definicion: def })
  assert.ok(!vista.ok)
  assert.ok(hallazgos.some((h) => h.codigo === 'ESQUEMA_INVALIDO'))
})
