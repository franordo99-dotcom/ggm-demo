import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generarGgmReferencia } from '../destinos/__fixtures__/ggm-referencia/generar'
import { leerS360Control } from '../lectores/s360-control'
import { basesDeControl, coberturaHistorico, detectarPeriodo } from './historico'
import type { BaseEmpleadoPeriodo } from '../puertos/tipos'

const fx = generarGgmReferencia()

function basesDeLosSeisArchivos(): BaseEmpleadoPeriodo[] {
  return fx.controlesHistoricos.flatMap((c) => {
    const lectura = leerS360Control(c.tabla)
    assert.ok(lectura.ok)
    return basesDeControl({ periodo: c.periodo, lectura, empleados: fx.empleados, mapeos: fx.mapeos, sha256: `sha-${c.periodo}` }).bases
  })
}
const cobertura = (bases: BaseEmpleadoPeriodo[], archivos = fx.periodosHistoricos.map((periodo) => ({ periodo, nombre: `${periodo}.xlsx`, sha256: 'x', filas: 1 }))) =>
  coberturaHistorico({ empleados: fx.empleados, periodo: fx.periodo, n: 6, clave: 'COMISION', bases, archivos })

test('detectarPeriodo: AAAA-MM, AAAA_MM, AAAAMM, MM-AAAA y mes escrito; null si no se entiende', () => {
  assert.equal(detectarPeriodo('S360_CONTROL_2026-06.xlsx'), '2026-06')
  assert.equal(detectarPeriodo('control 2026_07 final.xlsx'), '2026-07')
  assert.equal(detectarPeriodo('S360_CONTROL_202608.xlsx'), '2026-08')
  assert.equal(detectarPeriodo('control 09-2026.xlsx'), '2026-09')
  assert.equal(detectarPeriodo('Control octubre 2026.xlsx'), '2026-10')
  assert.equal(detectarPeriodo('control nov-2026.xlsx'), '2026-11')
  assert.equal(detectarPeriodo('control.xlsx'), null)
  assert.equal(detectarPeriodo('control_2026-13.xlsx'), null)
  assert.equal(detectarPeriodo('legajos_12345678.xlsx'), null)
})

test('los 6 S360_CONTROL del fixture generan las mismas bases de comisión que el histórico del fixture', () => {
  const bases = basesDeLosSeisArchivos()
  const comision = bases.filter((b) => b.clave === 'COMISION')
  const clave = (b: BaseEmpleadoPeriodo) => `${b.employeeId}|${b.periodo}|${b.valor}`
  assert.deepEqual(comision.map(clave).sort(), fx.bases.map(clave).sort())
  assert.ok(comision.every((b) => b.origen === 'holistor' && b.archivoSha256 === `sha-${b.periodo}`))
  assert.ok(bases.some((b) => b.clave === 'HE_50'), 'también quedan las otras columnas con mapeo')
})

test('basesDeControl: legajos desconocidos y columnas sin mapeo se informan, las celdas vacías no generan base', () => {
  const lectura = leerS360Control({ encabezados: ['Legajo', '007000 Importe', '555555 Importe', '002000 Cantidad'], filas: [['1001', 10, 5, null], ['77777', 1, 1, 1]] })
  assert.ok(lectura.ok)
  const r = basesDeControl({ periodo: '2026-06', lectura, empleados: fx.empleados, mapeos: fx.mapeos, sha256: 's' })
  assert.deepEqual(r.legajosDesconocidos, ['77777'])
  assert.deepEqual(r.columnasSinMapeo, ['555555 Importe'])
  assert.deepEqual(r.bases.map((b) => b.clave), ['COMISION'])
})

test('cobertura con los 6 archivos: completa; los ingresos recientes figuran como "no corresponde", no como faltantes', () => {
  const c = cobertura(basesDeLosSeisArchivos())
  assert.equal(c.completa, true)
  assert.deepEqual(c.periodos, ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'])
  assert.deepEqual(c.mesesSinArchivo, [])
  assert.equal(c.resumen.sin_archivo + c.resumen.no_figura, 0)
  const reciente = c.filas.find((f) => f.employeeId === 'emp-006')!
  assert.deepEqual(reciente.celdas.map((x) => x.estado), ['no_corresponde', 'no_corresponde', 'no_corresponde', 'ok', 'ok', 'ok'])
  assert.equal(reciente.ingresoReciente, true)
  assert.equal(reciente.conFaltantes, false)
  const nov = c.filas.find((f) => f.employeeId === 'emp-018')!
  assert.deepEqual(nov.celdas.map((x) => x.estado), ['no_corresponde', 'no_corresponde', 'no_corresponde', 'no_corresponde', 'no_corresponde', 'ok'])
})

test('cobertura con un archivo menos: ese mes queda "sin archivo" para todos los que estaban activos', () => {
  const sin = basesDeLosSeisArchivos().filter((b) => b.periodo !== '2026-08')
  const c = cobertura(sin, fx.periodosHistoricos.filter((p) => p !== '2026-08').map((periodo) => ({ periodo, nombre: 'x', sha256: 'x', filas: 1 })))
  assert.equal(c.completa, false)
  assert.deepEqual(c.mesesSinArchivo, ['2026-08'])
  const agosto = c.filas.flatMap((f) => f.celdas.filter((x) => x.periodo === '2026-08').map((x) => x.estado))
  assert.ok(agosto.includes('sin_archivo'))
  assert.ok(!agosto.includes('no_figura'))
  assert.ok(!c.filas.find((f) => f.employeeId === 'emp-006')!.conFaltantes, 'emp-006 no estaba en agosto')
})

test('cobertura con el archivo cargado pero un empleado ausente: "no figura" (distinto de "sin archivo")', () => {
  const e = fx.empleados[0].id
  const sin = basesDeLosSeisArchivos().filter((b) => !(b.employeeId === e && b.periodo === '2026-09'))
  const c = cobertura(sin)
  assert.equal(c.completa, false)
  assert.deepEqual(c.mesesSinArchivo, [])
  const f = c.filas.find((x) => x.employeeId === e)!
  assert.equal(f.celdas.find((x) => x.periodo === '2026-09')!.estado, 'no_figura')
  assert.equal(f.conFaltantes, true)
  assert.equal(c.resumen.no_figura, 1)
})

test('cobertura sin nada cargado: todos "sin archivo"', () => {
  const c = cobertura([], [])
  assert.equal(c.completa, false)
  assert.equal(c.mesesSinArchivo.length, 6)
  assert.equal(c.resumen.ok, 0)
})
