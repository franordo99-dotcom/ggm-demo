import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { MapeoConcepto } from '../destinos/tipos'
import { mapeosEfectivos, resolverHerencia } from './herencia'

const CUIT = '30-00000000-0'
const m = (empresaCuit: string | null, concepto: string, codigo: string | null, etiqueta: string | null = null): MapeoConcepto => ({
  empresaCuit, concepto, rol: 'destino', etiquetaEstudio: etiqueta, orden: null, codigoHolistor: codigo, campoDestino: 'cantidad', transformacion: 'ninguna',
})

test('la empresa pisa a la casa por concepto, sin importar el orden de las filas', () => {
  const casa = m(null, 'HE_50', '002000', 'Casa')
  const emp = m(CUIT, 'HE_50', '002001', 'Empresa')
  for (const mapeos of [[casa, emp], [emp, casa]]) {
    const r = mapeosEfectivos(mapeos, CUIT)
    assert.equal(r.length, 1)
    assert.equal(r[0].codigoHolistor, '002001')
    assert.equal(r[0].etiquetaEstudio, 'Empresa')
  }
})

test('la fila de la empresa reemplaza la de la casa entera: no se mezclan campos', () => {
  const casa = { ...m(null, 'COMISION', '007000', 'Comisiones'), orden: 50 }
  const emp = { ...m(CUIT, 'COMISION', '007100'), orden: null, etiquetaEstudio: null }
  const [x] = mapeosEfectivos([casa, emp], CUIT)
  assert.equal(x.orden, null)
  assert.equal(x.etiquetaEstudio, null)
})

test('sin fila de la empresa rige la de la casa; los conceptos que son solo de la empresa se conservan', () => {
  const r = resolverHerencia([m(null, 'HE_100', '002100'), m(CUIT, 'MIN_TARDE', null)], CUIT)
  assert.deepEqual(r.map((x) => [x.mapeo.concepto, x.fuente]), [['HE_100', 'casa'], ['MIN_TARDE', 'empresa']])
  assert.equal(r[0].pisa, null)
})

test('informa qué fila de la casa pisa la empresa', () => {
  const casa = m(null, 'HE_50', '002000')
  const [x] = resolverHerencia([casa, m(CUIT, 'HE_50', '002001')], CUIT)
  assert.equal(x.fuente, 'empresa')
  assert.equal(x.pisa, casa)
})

test('las filas de otra empresa no cuentan', () => {
  const r = mapeosEfectivos([m(null, 'HE_50', '002000'), m('30-11111111-1', 'HE_50', '009999')], CUIT)
  assert.equal(r[0].codigoHolistor, '002000')
  assert.deepEqual(mapeosEfectivos([m('30-11111111-1', 'HE_50', '009999')], CUIT), [])
})
