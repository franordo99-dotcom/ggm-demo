import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generarGgmReferencia } from '../destinos/__fixtures__/ggm-referencia/generar'
import { sha256Hex } from '../destinos/comun/sha256'
import { escribirTablas } from '../destinos/comun/xlsx-io'
import { calculadoraEjemplo, leerImportacionXlsx, leerResultadosImportados } from './importar-resultado'
import type { ConfigImportar } from './tipos'

const fx = generarGgmReferencia()
const cfg: ConfigImportar = { hoja: null, encabezadoLegajo: 'Legajo', encabezadoValor: 'Descuento tarde' }
const args = { reglaClave: 'DESC_IMPORTADO', periodo: '2026-12', config: cfg }

test('lee legajo y valor por encabezado y registra hoja, fila y celda de cada valor', () => {
  const bytes = escribirTablas([{ nombre: 'Calculadora', tabla: { encabezados: ['Empleado', 'Legajo', 'Descuento tarde'], filas: [['A', '1001', 100.5], ['B', 1002, '2.500,25'], ['C', '1003', null]] } }])
  const r = leerImportacionXlsx(bytes, 'calc.xlsx', args)
  assert.ok(r.ok)
  assert.equal(r.importacion.hoja, 'Calculadora')
  assert.equal(r.importacion.archivo, 'calc.xlsx')
  assert.equal(r.importacion.sha256, sha256Hex(bytes))
  assert.deepEqual(r.importacion.filas, [
    { legajo: '1001', valor: '100.5', fila: 2, celda: 'C2' },
    { legajo: '1002', valor: '2500.25', fila: 3, celda: 'C3' },
  ])
})

test('elige la hoja por nombre; una hoja que no existe es error con las que hay', () => {
  const bytes = escribirTablas([
    { nombre: 'Resumen', tabla: { encabezados: ['x'], filas: [] } },
    { nombre: 'Calculo', tabla: { encabezados: ['Legajo', 'Descuento tarde'], filas: [['1001', 5]] } },
  ])
  const r = leerImportacionXlsx(bytes, 'c.xlsx', { ...args, config: { ...cfg, hoja: 'Calculo' } })
  assert.ok(r.ok && r.importacion.hoja === 'Calculo')
  const mal = leerImportacionXlsx(bytes, 'c.xlsx', { ...args, config: { ...cfg, hoja: 'Nada' } })
  assert.ok(!mal.ok && mal.errores[0].includes('Resumen, Calculo'))
})

test('avisa valores inválidos, filas sin legajo y legajos repetidos sin frenar; falla si falta una columna o no hay filas', () => {
  const t = { encabezados: ['Legajo', 'Descuento tarde'], filas: [['1001', 'abc'], [null, 7], ['1002', 1], ['1002', 2]] as Array<Array<string | number | null>> }
  const r = leerResultadosImportados(t, 'H', { ...args, archivo: { nombre: 'a.xlsx', sha256: 'f'.repeat(64) } })
  assert.ok(r.ok)
  assert.deepEqual(r.importacion.filas.map((f) => [f.legajo, f.valor, f.celda]), [['1002', '2', 'B5']])
  assert.equal(r.avisos.length, 3)
  const faltante = leerResultadosImportados({ encabezados: ['Legajo'], filas: [['1']] }, 'H', { ...args, archivo: { nombre: 'a', sha256: 'f' } })
  assert.ok(!faltante.ok && faltante.errores[0].includes('Descuento tarde'))
  const vacio = leerResultadosImportados({ encabezados: ['Legajo', 'Descuento tarde'], filas: [] }, 'H', { ...args, archivo: { nombre: 'a', sha256: 'f' } })
  assert.ok(!vacio.ok)
})

test('la misma importación (mismo archivo) tiene el mismo id: subirla dos veces no duplica', () => {
  const t = { encabezados: ['Legajo', 'Descuento tarde'], filas: [['1001', 5]] as Array<Array<string | number | null>> }
  const a = leerResultadosImportados(t, 'H', { ...args, archivo: { nombre: 'a.xlsx', sha256: 'ab'.repeat(32) } })
  const b = leerResultadosImportados(t, 'H', { ...args, archivo: { nombre: 'a.xlsx', sha256: 'ab'.repeat(32) } })
  assert.ok(a.ok && b.ok && a.importacion.id === b.importacion.id)
})

test('no es un xlsx: error en vez de excepción', () => {
  const r = leerImportacionXlsx(new TextEncoder().encode('hola'), 'x.xlsx', args)
  assert.ok(!r.ok)
})

test('calculadoraEjemplo arma el Excel "del estudio" con quienes llegaron tarde', () => {
  const rem = (id: string) => String(fx.atributos.filter((a) => a.employeeId === id && a.clave === 'remuneracion').sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde))[0].valor)
  const t = calculadoraEjemplo({ periodo: fx.periodo, empleados: fx.empleados, novedades: fx.novedades, remuneracion: rem })
  const conTarde = new Set(fx.novedades.filter((n) => n.concepto === 'MIN_TARDE' && n.valor > 0).map((n) => n.employeeId))
  assert.equal(t.filas.length, conTarde.size)
  assert.deepEqual(t.encabezados, ['Legajo', 'Empleado', 'Descuento tarde'])
})
