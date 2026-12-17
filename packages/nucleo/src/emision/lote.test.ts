import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generarGgmReferencia } from '../destinos/__fixtures__/ggm-referencia/generar'
import { armarLoteEmision, claveUnidad } from './lote'
import { repartirNovedades } from './reparto'

const fx = generarGgmReferencia()
const reparto = repartirNovedades(fx.novedades, fx.liquidaciones, fx.asignaciones, fx.periodo)
const entrada = (liqIdx: number, sucursales: string[] = []) => ({
  estudioId: fx.casa.id, companyId: fx.empresa.id, periodo: fx.periodo, liquidacion: fx.liquidaciones[liqIdx], esMensual: liqIdx === 0, sucursales,
  empleados: fx.empleados, novedades: reparto.porLiquidacion.get(fx.liquidaciones[liqIdx].id) ?? [],
})

test('la Mensual lleva a todos los activos del mes (también el que no tiene novedades); las otras, solo a quien tiene filas', () => {
  const m = armarLoteEmision(entrada(0))
  assert.equal(m.empleados.length, 38)
  assert.ok(m.empleados.some((e) => e.employeeId === fx.sinNovedades[0]))
  const v = armarLoteEmision(entrada(1))
  assert.equal(v.empleados.length, 2)
  assert.equal(v.items.length, 2)
})

test('el filtro de sucursales recorta empleados e ítems, y la unidad lo registra ordenado', () => {
  const l = armarLoteEmision(entrada(0, ['03', '01']))
  assert.deepEqual(l.unidad.filtro.sucursales, ['01', '03'])
  assert.ok(l.empleados.every((e) => ['01', '03'].includes(e.sucursal)))
  const ids = new Set(l.empleados.map((e) => e.employeeId))
  assert.ok(l.items.every((i) => ids.has(i.employeeId)))
  assert.deepEqual(armarLoteEmision(entrada(0)).unidad.filtro, {})
})

test('la clave de unidad distingue liquidación y sucursales, y no depende del orden de las sucursales', () => {
  const a = armarLoteEmision(entrada(0, ['01', '02'])).unidad
  const b = armarLoteEmision(entrada(0, ['02', '01'])).unidad
  assert.equal(claveUnidad(a), claveUnidad(b))
  assert.notEqual(claveUnidad(a), claveUnidad(armarLoteEmision(entrada(0, ['01'])).unidad))
  assert.notEqual(claveUnidad(a), claveUnidad(armarLoteEmision(entrada(1, ['01', '02'])).unidad))
})

test('el egresado del mes sale en la Liq. final con todos sus conceptos, y no queda en la Mensual', () => {
  const egreso = fx.empleados.find((e) => e.egreso)!
  const f = armarLoteEmision(entrada(2))
  assert.deepEqual(f.empleados.map((e) => e.employeeId), [egreso.id])
  assert.equal(f.items.length, fx.novedades.filter((n) => n.employeeId === egreso.id).length)
  assert.ok(!armarLoteEmision(entrada(0)).items.some((i) => i.employeeId === egreso.id))
})
