import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generarGgmReferencia, PERIODOS_HISTORICOS, PERIODO } from './generar'
import { cuilTieneDigitoValido } from '../../../nomina/cuil'

const fx = generarGgmReferencia()

test('es determinista: dos corridas con la misma semilla dan lo mismo, otra semilla da otra cosa', () => {
  assert.deepEqual(generarGgmReferencia(), generarGgmReferencia())
  assert.equal(JSON.stringify(generarGgmReferencia()), JSON.stringify(fx))
  assert.notEqual(JSON.stringify(generarGgmReferencia(7)), JSON.stringify(fx))
})

test('tiene 38 empleados, 9 sucursales con gente y 2 convenios', () => {
  assert.equal(fx.empleados.length, 38)
  assert.equal(fx.sucursales.length, 9)
  assert.deepEqual(fx.sucursales.map((s) => s.codigo), ['01', '02', '03', '04', '05', '06', '07', '08', '09'])
  for (const s of fx.sucursales) assert.ok(fx.empleados.some((e) => e.sucursal === s.codigo), `sucursal ${s.codigo} sin empleados`)
  const convenios = new Set(fx.atributos.filter((a) => a.clave === 'convenio').map((a) => a.valor))
  assert.deepEqual([...convenios].sort(), ['CAMIONEROS', 'COMERCIO'])
  for (const e of fx.empleados) {
    assert.equal(fx.atributos.filter((a) => a.employeeId === e.id && a.clave === 'convenio').length, 1)
  }
})

test('todos los CUIL son inválidos (prefijo 99 y dígito verificador incorrecto), también los de S360_NOMINA', () => {
  const cuils = [...fx.empleados.map((e) => e.cuil), ...fx.nomina.tabla.filas.map((f) => String(f[2]))]
  assert.ok(cuils.length >= 38)
  for (const c of cuils) {
    assert.match(c, /^99-\d{8}-\d$/)
    assert.equal(cuilTieneDigitoValido(c), false, `CUIL válido: ${c}`)
  }
})

test('legajos y nombres no se repiten', () => {
  assert.equal(new Set(fx.empleados.map((e) => e.legajoDestino)).size, 38)
  assert.equal(new Set(fx.empleados.map((e) => e.legajoInterno)).size, 38)
  assert.equal(new Set(fx.empleados.map((e) => e.apellidoNombre)).size, 38)
})

test('hay atributos con vigencia: algún empleado tiene dos remuneraciones', () => {
  const porEmpleado = new Map<string, number>()
  for (const a of fx.atributos.filter((x) => x.clave === 'remuneracion')) porEmpleado.set(a.employeeId, (porEmpleado.get(a.employeeId) ?? 0) + 1)
  assert.ok([...porEmpleado.values()].some((n) => n === 2))
})

test('6 meses de comisiones por empleado (desde el ingreso si fue después de junio)', () => {
  assert.deepEqual(fx.periodosHistoricos, PERIODOS_HISTORICOS)
  let recientes = 0
  for (const e of fx.empleados) {
    const meses = fx.bases.filter((b) => b.employeeId === e.id && b.clave === 'COMISION').map((b) => b.periodo).sort()
    const esperados = PERIODOS_HISTORICOS.filter((p) => p >= e.ingreso.slice(0, 7))
    assert.deepEqual(meses, esperados, e.apellidoNombre)
    if (esperados.length < 6) recientes++
    else assert.equal(meses.length, 6)
  }
  assert.equal(recientes, 2, 'dos ingresos recientes con historia incompleta por definición')
})

test('2 tablas de básicos (2 períodos) por convenio y categoría', () => {
  const claves = new Set(fx.tablasValores.map((t) => t.claves.join('/')))
  assert.equal(claves.size, 7)
  for (const k of claves) {
    const vigencias = fx.tablasValores.filter((t) => t.claves.join('/') === k).map((t) => t.vigenteDesde)
    assert.deepEqual(vigencias.sort(), ['2026-06', '2026-12'])
  }
})

test('2 desconocidos en el Excel, 1 empleado sin novedades', () => {
  assert.equal(fx.desconocidos.length, 2)
  const nombres = new Set(fx.empleados.map((e) => e.apellidoNombre))
  const legajos = new Set(fx.empleados.map((e) => e.legajoDestino))
  for (const d of fx.desconocidos) {
    assert.ok(!nombres.has(d.apellidoNombre) && !legajos.has(d.legajo))
    assert.equal(fx.entradaExcel.filas.filter((f) => f[0] === d.legajo).length, 1)
  }
  assert.equal(fx.sinNovedades.length, 1)
  const sin = fx.empleados.find((e) => e.id === fx.sinNovedades[0])!
  assert.equal(fx.novedades.filter((n) => n.employeeId === sin.id).length, 0)
  assert.equal(fx.entradaExcel.filas.some((f) => f[0] === sin.legajoDestino), false)
  assert.equal(sin.egreso, null, 'sin novedades no es una baja')
  assert.equal(fx.entradaExcel.filas.length, 38 - 1 + 2)
})

test('S360_NOMINA: un desconocido figura y el ingreso del mes falta', () => {
  const legajos = fx.nomina.tabla.filas.map((f) => String(f[0]))
  const [conocido, ausente] = [fx.desconocidos.find((d) => d.enNominaLeida)!, fx.desconocidos.find((d) => !d.enNominaLeida)!]
  assert.ok(legajos.includes(conocido.legajo))
  assert.ok(!legajos.includes(ausente.legajo))
  assert.ok(ausente.ingreso.startsWith(PERIODO))
  assert.match(fx.nomina.liquidacionOrigen, /Mensual/)
})

test('liquidaciones: Mensual, Vacaciones (2 empleados) y Liq. final (1 egreso del mes)', () => {
  assert.deepEqual(fx.liquidaciones.map((l) => l.tipo), ['mensual', 'vacaciones', 'liq_final'])
  const vac = fx.asignaciones.filter((a) => a.liquidacionId === fx.liquidaciones[1].id)
  assert.equal(new Set(vac.map((a) => a.employeeId)).size, 2)
  for (const a of vac) assert.ok(fx.novedades.some((n) => n.employeeId === a.employeeId && n.concepto === a.concepto))
  const fin = fx.asignaciones.filter((a) => a.liquidacionId === fx.liquidaciones[2].id)
  assert.equal(fin.length, 1)
  const egresado = fx.empleados.find((e) => e.id === fin[0].employeeId)!
  assert.ok(egresado.egreso?.startsWith(PERIODO))
  assert.equal(fx.empleados.filter((e) => e.egreso).length, 1)
})

test('mapeo semilla: códigos del wiki y calculados ficticios 9xxxxx', () => {
  const cod = (c: string) => fx.mapeos.find((m) => m.concepto === c)!
  assert.deepEqual(['HE_50', 'HE_100', 'COMISION', 'FALTAS_INJ', 'PRESENTISMO'].map((c) => cod(c).codigoHolistor), ['002000', '002100', '007000', '010000', '019000'])
  for (const c of ['HE_50_IMP', 'VAC_IMP', 'DESC_TARDE']) {
    assert.match(cod(c).codigoHolistor!, /^9\d{5}$/)
    assert.equal(cod(c).ficticio, true)
  }
  for (const m of fx.mapeos.filter((x) => x.rol === 'destino')) assert.match(m.codigoHolistor!, /^\d{6}$/)
  for (const n of fx.novedades) assert.ok(fx.conceptos.some((c) => c.codigo === n.concepto))
})

test('6 S360_CONTROL históricos, uno por mes, con NETO', () => {
  assert.equal(fx.controlesHistoricos.length, 6)
  assert.deepEqual(fx.controlesHistoricos.map((c) => c.periodo), PERIODOS_HISTORICOS)
  for (const c of fx.controlesHistoricos) {
    assert.equal(c.tabla.encabezados.at(-1), 'NETO')
    assert.ok(c.tabla.filas.length >= 36)
    for (const f of c.tabla.filas) assert.equal(f.length, c.tabla.encabezados.length)
  }
})

test('control real vs auxiliar: las diferencias sembradas son exactamente las que están documentadas', () => {
  const { real, auxiliar, diferenciasSembradas } = fx.controlPeriodo
  assert.equal(real.filas.length, auxiliar.filas.length)
  const halladas: string[] = []
  real.filas.forEach((f, i) => f.forEach((v, j) => {
    if (v !== auxiliar.filas[i][j]) halladas.push(`${f[0]}|${real.encabezados[j]}`)
  }))
  assert.equal(diferenciasSembradas.length, 5)
  assert.deepEqual(halladas.sort(), diferenciasSembradas.map((d) => `${d.legajo}|${d.columna}`).sort())
  for (const d of diferenciasSembradas) assert.notEqual(d.real, d.auxiliar)
})
