import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HOLISTOR_WEB_TXT40_V1, HOLISTOR_WEB_XLSX_V1 } from '../holistor/esquemas'
import {
  crearVersionEsquema, diffEsquemas, moverCampoAnchoFijo, moverColumnaXlsx, versionVigente, type EsquemaConNombre,
} from './esquema-version'
import type { DefAnchoFijo, DefXlsx } from '../tipos'

const historial = (): EsquemaConNombre[] => [structuredClone(HOLISTOR_WEB_XLSX_V1), structuredClone(HOLISTOR_WEB_TXT40_V1)]
const defXlsx = (): DefXlsx => structuredClone(HOLISTOR_WEB_XLSX_V1.definicion as DefXlsx)

test('versionVigente devuelve la mayor versión del nombre', () => {
  const h = historial()
  assert.equal(versionVigente(h, 'HOLISTOR_WEB_XLSX')?.version, 1)
  assert.equal(versionVigente(h, 'NO_EXISTE'), null)
  const r = crearVersionEsquema(h, 'HOLISTOR_WEB_XLSX', 'xlsx', { ...defXlsx(), hoja: 'Hoja nueva' })
  assert.ok(r.ok)
  assert.equal(versionVigente([...h, r.esquema], 'HOLISTOR_WEB_XLSX')?.version, 2)
})

test('una versión nueva sube la versión y no modifica la anterior', () => {
  const h = historial()
  const antes = JSON.stringify(h)
  const def = defXlsx()
  def.columnas = moverColumnaXlsx(def, 4, -2).columnas // Importe antes de Porcen
  const r = crearVersionEsquema(h, 'HOLISTOR_WEB_XLSX', 'xlsx', def)
  assert.ok(r.ok)
  assert.equal(r.esquema.version, 2)
  assert.equal(r.esquema.nombre, 'HOLISTOR_WEB_XLSX')
  assert.equal(JSON.stringify(h), antes, 'el historial recibido no se toca')
  assert.deepEqual(r.esquema.tipo === 'xlsx' && r.esquema.definicion.columnas.map((c) => c.campo), ['legajo', 'concepto', 'importe', 'porcentaje', 'cantidad'])
})

test('un esquema inválido no se guarda: devuelve los hallazgos bloqueantes', () => {
  const def = defXlsx()
  def.columnas[1].encabezado = 'Legajo' // repetido
  const r = crearVersionEsquema(historial(), 'HOLISTOR_WEB_XLSX', 'xlsx', def)
  assert.equal(r.ok, false)
  assert.ok(!r.ok && r.motivo === 'invalido' && r.hallazgos.some((h) => h.codigo === 'ESQUEMA_INVALIDO' && /repetido/.test(h.mensaje)))
})

test('sin cambios respecto de la vigente no crea versión', () => {
  const r = crearVersionEsquema(historial(), 'HOLISTOR_WEB_XLSX', 'xlsx', defXlsx())
  assert.ok(!r.ok && r.motivo === 'sin_cambios')
})

test('no se puede cambiar el tipo de un esquema existente', () => {
  const r = crearVersionEsquema(historial(), 'HOLISTOR_WEB_XLSX', 'ancho_fijo', structuredClone(HOLISTOR_WEB_TXT40_V1.definicion) as DefAnchoFijo)
  assert.ok(!r.ok && r.motivo === 'tipo_distinto')
})

test('nombre vacío o inválido se rechaza; un nombre nuevo arranca en v1', () => {
  assert.ok(!crearVersionEsquema(historial(), '  ', 'xlsx', defXlsx()).ok)
  const r = crearVersionEsquema(historial(), 'HOLISTOR_OTRO', 'xlsx', defXlsx())
  assert.ok(r.ok && r.esquema.version === 1)
})

test('moverColumnaXlsx cambia el orden y no toca el original; fuera de rango no cambia nada', () => {
  const def = defXlsx()
  const m = moverColumnaXlsx(def, 4, -1)
  assert.deepEqual(m.columnas.map((c) => c.campo), ['legajo', 'concepto', 'porcentaje', 'importe', 'cantidad'])
  assert.deepEqual(def.columnas.map((c) => c.campo), ['legajo', 'concepto', 'porcentaje', 'cantidad', 'importe'])
  assert.deepEqual(moverColumnaXlsx(def, 0, -1).columnas.map((c) => c.campo), def.columnas.map((c) => c.campo))
})

test('moverCampoAnchoFijo reacomoda las posiciones contiguas con los mismos largos', () => {
  const def = structuredClone(HOLISTOR_WEB_TXT40_V1.definicion) as DefAnchoFijo
  const m = moverCampoAnchoFijo(def, 4, -1) // Importe antes de Porcentaje
  assert.deepEqual(m.campos.map((c) => [c.campo, c.desde, c.hasta]), [
    ['legajo', 1, 8], ['concepto', 9, 14], ['cantidad', 15, 24], ['importe', 25, 34], ['porcentaje', 35, 40],
  ])
  assert.equal(m.largo_renglon, 40)
})

test('diffEsquemas describe orden, encabezado y tipo de celda', () => {
  const a = HOLISTOR_WEB_XLSX_V1
  const def = moverColumnaXlsx(defXlsx(), 4, -2)
  def.columnas.find((c) => c.campo === 'porcentaje')!.celda = 'texto'
  def.columnas.find((c) => c.campo === 'concepto')!.encabezado = 'Concepto'
  const cambios = diffEsquemas(a, { tipo: 'xlsx', version: 2, definicion: def })
  assert.ok(cambios.some((c) => /orden/i.test(c)))
  assert.ok(cambios.some((c) => /Conc.*Concepto/.test(c)))
  assert.ok(cambios.some((c) => /porcentaje.*texto/i.test(c)))
  assert.deepEqual(diffEsquemas(a, a), [])
})

test('moverCampoAnchoFijo parte del orden por posición aunque el arreglo esté desordenado', () => {
  const def = structuredClone(HOLISTOR_WEB_TXT40_V1.definicion) as DefAnchoFijo
  def.campos.reverse() // mismo contenido, arreglo al revés
  const m = moverCampoAnchoFijo(def, 0, 1) // legajo (posición 1) pasa después de concepto
  assert.deepEqual(m.campos.map((c) => [c.campo, c.desde, c.hasta]), [
    ['concepto', 1, 6], ['legajo', 7, 14], ['cantidad', 15, 24], ['porcentaje', 25, 30], ['importe', 31, 40],
  ])
})
