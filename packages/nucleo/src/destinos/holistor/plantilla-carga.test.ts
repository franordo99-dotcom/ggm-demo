import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generarGgmReferencia } from '../__fixtures__/ggm-referencia/generar'
import { leerXlsx } from '../comun/xlsx-io'
import { sha256Hex } from '../comun/sha256'
import { columnasPlantilla, construirPlantillaCarga, generarPlantillaCarga, nombrePlantillaCarga, type ContextoPlantillaCarga } from '.'

const fx = generarGgmReferencia()
const ctx: ContextoPlantillaCarga = { periodo: fx.periodo, empresaCuit: fx.empresa.cuit, mapeos: fx.mapeos, conceptos: fx.conceptos, empleados: fx.empleados }

test('las columnas salen de la configuración del estudio: etiqueta y orden, y solo los conceptos con orden', () => {
  const { tabla, columnas } = construirPlantillaCarga(ctx)
  assert.deepEqual(columnas.map((c) => c.concepto), ['HE_50', 'HE_100', 'MIN_TARDE', 'VAC_DIAS', 'COMISION', 'FALTAS_INJ', 'PRESENTISMO'])
  assert.deepEqual(tabla.encabezados, ['Legajo', 'Apellido y Nombre', 'Sucursal', 'Hs. extras 50 %', 'Hs. extras 100 %', 'Llegadas tarde (min)', 'Días de vacaciones', 'Comisiones', 'Inasistencias (días)', 'Presentismo (%)'])
  // los calculados (sin orden) no tienen columna; es la misma lista que da el contrato del destino
  assert.ok(!columnas.some((c) => ['HE_50_IMP', 'VAC_IMP', 'DESC_TARDE'].includes(c.concepto)))
  assert.deepEqual(columnasPlantilla(ctx), columnas)
})

test('cambiar el orden o la etiqueta en el mapeo cambia la plantilla, sin tocar código', () => {
  const mapeos = fx.mapeos.map((m) => (m.concepto === 'COMISION' ? { ...m, orden: 5, etiquetaEstudio: 'Comisión del mes' } : m))
  const { tabla } = construirPlantillaCarga({ ...ctx, mapeos })
  assert.equal(tabla.encabezados[3], 'Comisión del mes')
})

test('completa: todos los empleados activos del período; ni CUIL ni egresados anteriores', () => {
  const { tabla } = construirPlantillaCarga(ctx)
  const activos = fx.empleados.filter((e) => e.ingreso.slice(0, 7) <= fx.periodo && (e.egreso === null || e.egreso.slice(0, 7) >= fx.periodo))
  assert.equal(tabla.filas.length, activos.length)
  assert.ok(!JSON.stringify(tabla).includes(fx.empleados[0].cuil))
  assert.ok(tabla.filas.every((f) => f.slice(3).every((c) => c === null)), 'sale en blanco')
})

test('por sucursal: solo los empleados de esa sucursal, y se refleja en el nombre', () => {
  const suc = fx.sucursales[1].codigo
  const { tabla } = construirPlantillaCarga(ctx, { sucursales: [suc] })
  assert.ok(tabla.filas.length > 0)
  assert.ok(tabla.filas.every((f) => f[2] === suc))
  const todos = construirPlantillaCarga(ctx).tabla.filas
  assert.equal(tabla.filas.length, todos.filter((f) => f[2] === suc).length)
  assert.ok(generarPlantillaCarga(ctx, { sucursales: [suc] }).nombre.includes(`_suc${suc}`))
  assert.equal(nombrePlantillaCarga(ctx), 'PLANTILLA_30000000000_2026-12.xlsx')
})

test('prellenada con las novedades cargadas', () => {
  const { tabla } = construirPlantillaCarga(ctx, { novedades: fx.novedades })
  const e = fx.empleados.find((x) => fx.novedades.some((n) => n.employeeId === x.id && n.concepto === 'COMISION'))!
  const fila = tabla.filas.find((f) => f[0] === e.legajoDestino)!
  assert.equal(fila[7], fx.novedades.find((n) => n.employeeId === e.id && n.concepto === 'COMISION')!.valor)
})

test('xlsx: hoja Novedades (legajo como texto) y hoja Columnas; bytes deterministas', () => {
  const a = generarPlantillaCarga(ctx)
  assert.ok(a.nombre.endsWith('.xlsx'))
  assert.equal(a.sha256, sha256Hex(a.bytes))
  assert.equal(generarPlantillaCarga(ctx).sha256, a.sha256)
  const hojas = leerXlsx(a.bytes)
  assert.deepEqual(hojas.map((h) => h.nombre), ['Novedades', 'Columnas'])
  assert.equal(hojas[0].celdas[1][0]?.tipo, 's')
  assert.equal(hojas[1].celdas.length, 1 + 7)
})
