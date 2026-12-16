import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generarGgmReferencia, type FixtureGgm } from '../destinos/__fixtures__/ggm-referencia/generar'
import type { FilaNovedadCanonica } from '../puertos/tipos'
import { D, decimalATexto, evaluar, type Resolutor, type Resuelto } from './evaluador'
import { calcularCorrida, hashDeEntradas, type EntradaCorrida } from './motor'
import { dependencias, parsear } from './parser'
import { REGLAS_GGM } from './reglas-ggm'
import type { ImportacionResultado, ReglaCalculo, TrazaCalculo } from './tipos'

const fx = generarGgmReferencia()
const PERIODO = fx.periodo

function entradaDe(extra: Partial<EntradaCorrida> = {}, f: FixtureGgm = fx): EntradaCorrida {
  return {
    companyId: f.empresa.id, periodo: f.periodo, corridaId: 'c-test', empleados: f.empleados, atributos: f.atributos, novedades: f.novedades, tablas: f.tablasValores,
    bases: f.bases, reglas: REGLAS_GGM, importaciones: [], parametros: {}, ultimaAplicada: null, ...extra,
  }
}
const corre = (extra: Partial<EntradaCorrida> = {}) => {
  const s = calcularCorrida(entradaDe(extra))
  assert.ok(s.ok, 'la corrida debía poder armarse')
  return s
}
const emp = (n: number) => fx.empleados[n - 1] // emp-001 = 1
const nov = (employeeId: string, concepto: string, valor: number): FilaNovedadCanonica => ({ employeeId, concepto, valor, origen: 'excel' })

// Cálculo independiente: nada de parser ni evaluador, solo Decimal y los datos del fixture.
const rem = (id: string) => new D(String(fx.atributos.filter((a) => a.employeeId === id && a.clave === 'remuneracion' && a.vigenteDesde <= PERIODO).sort((a, b) => a.vigenteDesde.localeCompare(b.vigenteDesde)).at(-1)!.valor))
const atr = (id: string, clave: string) => String(fx.atributos.filter((a) => a.employeeId === id && a.clave === clave && a.vigenteDesde <= PERIODO).sort((a, b) => a.vigenteDesde.localeCompare(b.vigenteDesde)).at(-1)!.valor)
const novDe = (novs: FilaNovedadCanonica[], id: string, c: string) => novs.find((n) => n.employeeId === id && n.concepto === c)?.valor ?? 0
const dos = (x: InstanceType<typeof D>) => x.toDecimalPlaces(2, D.ROUND_HALF_UP).toFixed()
const mesesPrevios = ['2026-11', '2026-10', '2026-09', '2026-08', '2026-07', '2026-06']
function promedioComision(id: string, bases = fx.bases): InstanceType<typeof D> {
  const v = bases.filter((b) => b.employeeId === id && b.clave === 'COMISION' && mesesPrevios.includes(b.periodo)).map((b) => new D(String(b.valor)))
  return v.reduce((x, y) => x.plus(y), new D(0)).div(v.length)
}
const activos = fx.empleados.filter((e) => e.ingreso.slice(0, 7) <= PERIODO && (e.egreso === null || e.egreso.slice(0, 7) >= PERIODO))

// Novedades de prueba: las del fixture más vacaciones para dos ingresos recientes y un camionero.
const idsRecientes = [emp(6).id, emp(18).id] // ingresaron 2026-09-14 y 2026-11-02
const idCamionero = fx.empleados.find((e) => atr(e.id, 'convenio') === 'CAMIONEROS' && !fx.novedades.some((n) => n.employeeId === e.id && n.concepto === 'VAC_DIAS'))!.id
const novedadesConVac = [...fx.novedades, ...[...idsRecientes, idCamionero].map((id) => nov(id, 'VAC_DIAS', 10))]

test('las 6 reglas dan los mismos importes que un cálculo independiente (todos los empleados activos)', () => {
  const s = corre({ novedades: novedadesConVac })
  assert.equal(s.bloqueos.length, 0, JSON.stringify(s.bloqueos.slice(0, 2)))
  const esperado = new Map<string, string>() // `${emp}|${regla}` → importe
  for (const e of activos) {
    const r = rem(e.id)
    const he = novDe(novedadesConVac, e.id, 'HE_50')
    const tarde = novDe(novedadesConVac, e.id, 'MIN_TARDE')
    const vac = novDe(novedadesConVac, e.id, 'VAC_DIAS')
    if (he > 0) esperado.set(`${e.id}|HE50_IMPORTE`, dos(r.div(200).times(1.5).times(he)))
    esperado.set(`${e.id}|VALOR_DIA`, dos(r.div(30)))
    if (tarde > 0) esperado.set(`${e.id}|LLEGADAS_TARDE`, dos(new D(dos(r.div(30))).div(8).div(60).times(tarde)))
    const conv = atr(e.id, 'convenio')
    if (vac > 0 && conv === 'COMERCIO') esperado.set(`${e.id}|VAC_COMERCIO`, dos(r.plus(promedioComision(e.id)).div(25).times(vac)))
    if (vac > 0 && conv === 'CAMIONEROS') esperado.set(`${e.id}|VAC_CAMIONEROS`, dos(r.plus(promedioComision(e.id)).div(30).times(vac)))
    const basico = fx.tablasValores.filter((t) => t.tabla === 'BASICOS' && t.claves[0] === conv && t.claves[1] === atr(e.id, 'categoria') && t.vigenteDesde <= PERIODO).sort((a, b) => a.vigenteDesde.localeCompare(b.vigenteDesde)).at(-1)!
    esperado.set(`${e.id}|BASICO_MES`, dos(new D(String(basico.valor))))
  }
  const obtenido = new Map(s.resultados.map((r) => [`${r.employeeId}|${r.regla}`, r.valorTexto]))
  assert.deepEqual([...obtenido].sort(), [...esperado].sort())
  // Las seis reglas aparecen al menos una vez con importe.
  for (const clave of ['HE50_IMPORTE', 'VALOR_DIA', 'LLEGADAS_TARDE', 'VAC_COMERCIO', 'VAC_CAMIONEROS', 'BASICO_MES']) {
    assert.ok(s.resultados.some((r) => r.regla === clave), `sin importes de ${clave}`)
  }
})

test('cada importe tiene su traza completa: regla, versión, fórmula, variables con valor y fuente, antes y después del redondeo', () => {
  const s = corre({ novedades: novedadesConVac })
  assert.equal(s.trazas.length, s.resultados.length)
  const porId = new Map(s.trazas.map((t) => [t.id, t]))
  for (const r of s.resultados) {
    const t = porId.get(r.trazaId)
    assert.ok(t, `falta la traza de ${r.trazaId}`)
    assert.equal(t.regla, r.regla)
    assert.equal(t.employeeId, r.employeeId)
    assert.equal(t.version, 1)
    assert.ok(t.expresion.length > 0)
    assert.equal(t.resultadoTexto, r.valorTexto)
    assert.ok(t.resultadoSinRedondear.length > 0)
    assert.ok(t.variables.length > 0, `${t.id} sin variables`)
    for (const v of t.variables) {
      assert.ok(v.nombre.length > 0 && v.valor.length > 0, `${t.id}: variable sin valor`)
      assert.ok(['novedad', 'atributo', 'tabla', 'base', 'calculo', 'periodo', 'importado'].includes(v.fuente.tipo))
    }
    // Están todas las variables que usa la fórmula (la condición incluida).
    const regla = REGLAS_GGM.find((x) => x.clave === t.regla)!
    const nombres = new Set(t.variables.map((v) => v.nombre))
    for (const texto of [regla.condicion, regla.expresion]) {
      if (!texto) continue
      const p = parsear(texto)
      assert.ok(p.ok)
      const d = dependencias(p.ast)
      d.nov.forEach((n) => assert.ok(nombres.has(`nov.${n}`), `${t.id} sin nov.${n}`))
      d.emp.forEach((n) => assert.ok(nombres.has(`emp.${n}`), `${t.id} sin emp.${n}`))
      d.calc.forEach((n) => assert.ok(nombres.has(`calc.${n}`), `${t.id} sin calc.${n}`))
      d.bases.forEach((b) => assert.ok(nombres.has(`base("${b.clave}", ${b.n}, "${b.agregacion}")`), `${t.id} sin base`))
      if (d.tablas.length > 0) assert.ok([...nombres].some((n) => n.startsWith('tabla(')))
    }
  }
})

test('la traza alcanza para reconstruir el número: re-evaluar la fórmula con las variables de la traza da el mismo resultado', () => {
  const s = corre({ novedades: novedadesConVac })
  const reproducir = (t: TrazaCalculo): string => {
    const valores = new Map(t.variables.map((v) => [v.nombre, v]))
    const dame = (nombre: string): Resuelto => {
      const v = valores.get(nombre)
      assert.ok(v, `la traza ${t.id} no tiene ${nombre}`)
      return { ok: true, valor: v.tipoValor === 'numero' ? new D(v.valor) : v.valor, fuente: v.fuente }
    }
    const r: Resolutor = {
      nov: (c) => dame(`nov.${c}`), emp: (a) => dame(`emp.${a}`), calc: (c) => dame(`calc.${c}`), periodo: (c) => dame(`periodo.${c}`),
      base: (_c, _n, _a, nombre) => dame(nombre),
      tabla: (_t, _k, nombre) => dame(nombre),
    }
    const p = parsear(t.expresion)
    assert.ok(p.ok)
    return decimalATexto(evaluar(p.ast, r).valor as InstanceType<typeof D>)
  }
  for (const t of s.trazas) assert.equal(reproducir(t), t.resultadoSinRedondear, t.id)
})

test('la fuente de cada variable dice de dónde salió (atributo con vigencia, tabla con vigencia, base con sus períodos, calc con su traza)', () => {
  const s = corre({ novedades: novedadesConVac })
  const t = s.trazas.find((x) => x.regla === 'VAC_COMERCIO')!
  const base = t.variables.find((v) => v.nombre === 'base("COMISION", 6, "promedio")')!
  assert.equal(base.fuente.tipo, 'base')
  if (base.fuente.tipo === 'base') {
    assert.equal(base.fuente.periodosUsados.length, 6)
    assert.equal(base.fuente.nPedidos, 6)
    assert.equal(base.fuente.causa, 'completa')
    assert.deepEqual(base.fuente.periodosPedidos, mesesPrevios)
  }
  const tarde = s.trazas.find((x) => x.regla === 'LLEGADAS_TARDE')!
  const dia = tarde.variables.find((v) => v.nombre === 'calc.VALOR_DIA')!
  assert.equal(dia.fuente.tipo, 'calculo')
  if (dia.fuente.tipo === 'calculo') assert.equal(dia.fuente.trazaId, `c-test|${tarde.employeeId}|VALOR_DIA`)
  const basico = s.trazas.find((x) => x.regla === 'BASICO_MES')!
  const tabla = basico.variables.find((v) => v.nombre.startsWith('tabla('))!
  assert.ok(tabla.fuente.tipo === 'tabla' && tabla.fuente.vigenteDesde === '2026-12', 'usa la tabla vigente al período, no la de junio')
})

test('una remuneración con aumento usa el valor vigente al período', () => {
  const conAumento = fx.atributos.filter((a) => a.clave === 'remuneracion' && a.vigenteDesde === '2026-10')
  assert.ok(conAumento.length > 0, 'el fixture tiene aumentos para probar la vigencia')
  const a = conAumento[0]
  const s = corre()
  const t = s.trazas.find((x) => x.employeeId === a.employeeId && x.regla === 'VALOR_DIA')!
  const v = t.variables.find((x) => x.nombre === 'emp.remuneracion')!
  assert.equal(v.valor, String(a.valor))
  assert.ok(v.fuente.tipo === 'atributo' && v.fuente.vigenteDesde === '2026-10')
})

test('una novedad sin cargar vale 0 y la traza lo dice; un empleado sin novedades no genera importes de novedad', () => {
  const s = corre()
  const sinNov = fx.sinNovedades[0]
  assert.ok(!s.resultados.some((r) => r.employeeId === sinNov && ['HE50_IMPORTE', 'LLEGADAS_TARDE'].includes(r.regla)))
  assert.ok(s.resultados.some((r) => r.employeeId === sinNov && r.regla === 'VALOR_DIA'))
  assert.ok(!s.trazas.some((t) => t.regla === 'VAC_COMERCIO' && !fx.novedades.some((n) => n.employeeId === t.employeeId && n.concepto === 'VAC_DIAS')), 'sin VAC_DIAS cargado nadie cobra vacaciones')
  // nov.MIN_TARDE sin cargar: la condición no se cumple y no hay traza; pero en una fórmula la variable queda con cargada = false.
  const reglaTest: ReglaCalculo = { ...REGLAS_GGM[1], clave: 'PRUEBA_NOV', conceptoSalida: null, expresion: 'nov.MIN_TARDE + 1' }
  const r = corre({ reglas: [...REGLAS_GGM, reglaTest] })
  const t = r.trazas.find((x) => x.regla === 'PRUEBA_NOV' && x.employeeId === sinNov)!
  assert.equal(t.resultadoTexto, '1')
  const v = t.variables.find((x) => x.nombre === 'nov.MIN_TARDE')!
  assert.ok(v.fuente.tipo === 'novedad' && v.fuente.cargada === false && v.valor === '0')
})

test('variable faltante: bloqueo con el nombre exacto de la variable y sin importe (nunca 0 silencioso); lo demás sigue', () => {
  const e1 = emp(1).id
  const s = corre({ atributos: fx.atributos.filter((a) => !(a.employeeId === e1 && a.clave === 'remuneracion')) })
  const b = s.bloqueos.filter((x) => x.employeeId === e1)
  assert.ok(b.length >= 2)
  assert.ok(b.every((x) => x.codigo === 'VARIABLE_FALTANTE'))
  assert.ok(b.some((x) => x.regla === 'VALOR_DIA' && x.variable === 'emp.remuneracion'))
  assert.ok(b.every((x) => x.mensaje.includes('emp.remuneracion') || x.mensaje.includes('calc.VALOR_DIA')))
  assert.ok(!s.resultados.some((r) => r.employeeId === e1 && r.regla === 'VALOR_DIA'))
  assert.ok(s.resultados.some((r) => r.employeeId === emp(2).id && r.regla === 'VALOR_DIA'), 'los demás empleados se calculan')
  // BASICO_MES no usa la remuneración: el empleado igual lo tiene.
  assert.ok(s.resultados.some((r) => r.employeeId === e1 && r.regla === 'BASICO_MES'))
})

test('un alta nueva sin atributos (D4) queda bloqueada por variable faltante, con convenio y categoría exactos', () => {
  const nuevo = { ...emp(1), id: 'emp-nuevo', legajoInterno: '9999', legajoDestino: '2901', ingreso: '2025-03-10', apellidoNombre: 'Pellerano Quiroz, Ismael' }
  const s = corre({ empleados: [...fx.empleados, nuevo], novedades: [...fx.novedades, nov('emp-nuevo', 'HE_50', 4)] })
  const b = s.bloqueos.filter((x) => x.employeeId === 'emp-nuevo')
  assert.ok(b.some((x) => x.regla === 'HE50_IMPORTE' && x.variable === 'emp.remuneracion'))
  assert.ok(b.some((x) => x.regla === 'BASICO_MES' && x.variable === 'emp.convenio'))
})

test('ingreso reciente ≠ faltante: con menos de 6 meses por haber ingresado hace poco no bloquea y la traza lo distingue', () => {
  const s = corre({ novedades: novedadesConVac })
  for (const [id, usados] of [[idsRecientes[0], 3], [idsRecientes[1], 1]] as const) {
    assert.ok(!s.bloqueos.some((b) => b.employeeId === id), `${id} no tiene que estar bloqueado`)
    const esComercio = atr(id, 'convenio') === 'COMERCIO'
    const t = s.trazas.find((x) => x.employeeId === id && x.regla === (esComercio ? 'VAC_COMERCIO' : 'VAC_CAMIONEROS'))!
    const f = t.variables.find((v) => v.fuente.tipo === 'base')!.fuente
    assert.ok(f.tipo === 'base')
    assert.equal(f.nPedidos, 6)
    assert.equal(f.nUsados, usados)
    assert.ok(f.nUsados < f.nPedidos)
    assert.equal(f.causa, 'ingreso_reciente')
    assert.deepEqual(f.periodosFaltantes, [])
    assert.ok(s.avisos.some((a) => a.codigo === 'INGRESO_RECIENTE' && a.employeeId === id))
    // El importe usa solo los meses que el empleado tuvo.
    const r = s.resultados.find((x) => x.employeeId === id && x.regla === t.regla)!
    const meses = mesesPrevios.filter((m) => fx.bases.some((b) => b.employeeId === id && b.periodo === m && b.clave === 'COMISION'))
    assert.equal(meses.length, usados)
    assert.equal(r.valorTexto, dos(rem(id).plus(promedioComision(id)).div(esComercio ? 25 : 30).times(10)))
  }
  assert.ok(!s.avisos.some((a) => a.codigo === 'HISTORIA_PARCIAL'))
})

test('un ingreso del mismo mes sin ninguna historia queda bloqueado: base sin historia = variable faltante', () => {
  const hoy = { ...emp(2), id: 'emp-hoy', legajoInterno: '9998', legajoDestino: '2902', ingreso: '2026-12-01' }
  const atributos = [...fx.atributos, ...fx.atributos.filter((a) => a.employeeId === emp(2).id).map((a) => ({ ...a, employeeId: 'emp-hoy' }))]
  const s = corre({ empleados: [...fx.empleados, hoy], atributos, novedades: [...fx.novedades, nov('emp-hoy', 'VAC_DIAS', 5)] })
  const b = s.bloqueos.find((x) => x.employeeId === 'emp-hoy' && x.regla.startsWith('VAC_'))!
  assert.equal(b.codigo, 'VARIABLE_FALTANTE')
  assert.equal(b.variable, 'base("COMISION", 6, "promedio")')
})

test('historia insuficiente con `bloquear` (por defecto): frena con el empleado y los meses que faltan', () => {
  const e = emp(4) // tiene vacaciones en el fixture
  const bases = fx.bases.filter((b) => !(b.employeeId === e.id && b.periodo === '2026-08'))
  const s = corre({ bases })
  const b = s.bloqueos.find((x) => x.employeeId === e.id)!
  assert.equal(b.codigo, 'HISTORIA_INSUFICIENTE')
  assert.deepEqual(b.mesesFaltantes, ['2026-08'])
  assert.equal(b.regla, 'VAC_COMERCIO')
  assert.ok(!s.resultados.some((r) => r.employeeId === e.id && r.regla === 'VAC_COMERCIO'))
  assert.equal(s.politicas.VAC_COMERCIO, 'bloquear')
})

test('historia insuficiente con `calcular_con_disponible`: calcula con lo que hay y registra n_usados < n_pedidos', () => {
  const e = emp(4)
  const bases = fx.bases.filter((b) => !(b.employeeId === e.id && b.periodo === '2026-08'))
  const s = corre({ bases, parametros: { empresa: 'calcular_con_disponible' } })
  assert.equal(s.bloqueos.length, 0)
  const t = s.trazas.find((x) => x.employeeId === e.id && x.regla === 'VAC_COMERCIO')!
  const f = t.variables.find((v) => v.fuente.tipo === 'base')!.fuente
  assert.ok(f.tipo === 'base')
  assert.equal(f.nUsados, 5)
  assert.equal(f.nPedidos, 6)
  assert.equal(f.causa, 'faltan_datos')
  assert.deepEqual(f.periodosFaltantes, ['2026-08'])
  assert.ok(s.avisos.some((a) => a.codigo === 'HISTORIA_PARCIAL' && a.employeeId === e.id), 'el resumen lo avisa')
  const vals = mesesPrevios.filter((m) => m !== '2026-08').map((m) => new D(String(fx.bases.find((b) => b.employeeId === e.id && b.periodo === m)!.valor)))
  const prom = vals.reduce((x, y) => x.plus(y), new D(0)).div(5)
  const dias = novDe(fx.novedades, e.id, 'VAC_DIAS')
  assert.equal(t.resultadoTexto, dos(rem(e.id).plus(prom).div(25).times(dias)))
})

test('la política se resuelve regla > empresa > casa > bloquear', () => {
  const e = emp(4)
  const bases = fx.bases.filter((b) => !(b.employeeId === e.id && b.periodo === '2026-08'))
  const soloCasa = corre({ bases, parametros: { casa: 'calcular_con_disponible' } })
  assert.equal(soloCasa.politicas.VAC_COMERCIO, 'calcular_con_disponible')
  const empresaPisaCasa = corre({ bases, parametros: { casa: 'calcular_con_disponible', empresa: 'bloquear' } })
  assert.equal(empresaPisaCasa.bloqueos.length, 1)
  const reglaPisaEmpresa = REGLAS_GGM.map((r) => (r.clave === 'VAC_COMERCIO' ? { ...r, historiaInsuficiente: 'calcular_con_disponible' as const } : r))
  const s = corre({ bases, reglas: reglaPisaEmpresa, parametros: { empresa: 'bloquear' } })
  assert.equal(s.bloqueos.length, 0)
})

test('un mes entero sin archivo (falta el S360_CONTROL de agosto) frena a todos los que lo necesitan', () => {
  const bases = fx.bases.filter((b) => b.periodo !== '2026-08')
  const s = corre({ bases, novedades: novedadesConVac })
  const bloqueados = new Set(s.bloqueos.filter((b) => b.codigo === 'HISTORIA_INSUFICIENTE').map((b) => b.employeeId))
  // Los dos ingresos recientes no tenían agosto: no se les pidió.
  assert.ok(!bloqueados.has(idsRecientes[0]) && !bloqueados.has(idsRecientes[1]))
  assert.ok(bloqueados.has(emp(4).id) && bloqueados.has(emp(25).id))
})

test('ciclos entre reglas son error de configuración (con el camino) y una regla inexistente también', () => {
  const a: ReglaCalculo = { ...REGLAS_GGM[1], clave: 'A', conceptoSalida: null, expresion: 'calc.B + 1' }
  const b: ReglaCalculo = { ...REGLAS_GGM[1], clave: 'B', conceptoSalida: null, expresion: 'calc.C + 1' }
  const c: ReglaCalculo = { ...REGLAS_GGM[1], clave: 'C', conceptoSalida: null, expresion: 'calc.A + 1' }
  const s = calcularCorrida(entradaDe({ reglas: [a, b, c] }))
  assert.ok(!s.ok)
  assert.equal(s.errores[0].codigo, 'CICLO_REGLAS')
  assert.deepEqual([...s.errores[0].reglas].sort(), ['A', 'B', 'C'])
  assert.match(s.errores[0].mensaje, /A → B → C → A/)
  const huerfana = calcularCorrida(entradaDe({ reglas: [{ ...a, expresion: 'calc.NO_EXISTE + 1' }] }))
  assert.ok(!huerfana.ok && huerfana.errores[0].codigo === 'REGLA_INEXISTENTE')
  const propia = calcularCorrida(entradaDe({ reglas: [{ ...a, expresion: 'calc.A + 1' }] }))
  assert.ok(!propia.ok && propia.errores[0].codigo === 'CICLO_REGLAS')
})

test('el orden de cálculo respeta las dependencias aunque las reglas vengan desordenadas', () => {
  const s = corre({ reglas: [...REGLAS_GGM].reverse(), novedades: novedadesConVac })
  assert.ok(s.resultados.some((r) => r.regla === 'LLEGADAS_TARDE'))
  assert.equal(s.bloqueos.length, 0)
})

test('dos reglas que escriben el mismo concepto para el mismo empleado: bloqueo SALIDA_DUPLICADA y ninguna se aplica', () => {
  const dup: ReglaCalculo = { ...REGLAS_GGM[0], clave: 'HE50_OTRA', expresion: 'emp.remuneracion / 180 * 1.5 * nov.HE_50' }
  const s = corre({ reglas: [...REGLAS_GGM, dup] })
  const duplicados = s.bloqueos.filter((b) => b.codigo === 'SALIDA_DUPLICADA')
  assert.ok(duplicados.length >= 2)
  assert.ok(duplicados.every((b) => b.concepto === 'HE_50_IMP'))
  assert.ok(!s.resultados.some((r) => r.conceptoSalida === 'HE_50_IMP'))
  // VAC_COMERCIO y VAC_CAMIONEROS escriben el mismo concepto pero nunca para el mismo empleado.
  assert.equal(corre({ novedades: novedadesConVac }).bloqueos.length, 0)
})

test('versiones y vigencia: se usa la versión más alta vigente al período y una regla desactivada no corre', () => {
  const v2: ReglaCalculo = { ...REGLAS_GGM[0], version: 2, vigenteDesde: '2026-12', expresion: 'emp.remuneracion / 200 * 2 * nov.HE_50' }
  const futura: ReglaCalculo = { ...REGLAS_GGM[0], version: 3, vigenteDesde: '2027-01', expresion: '0' }
  const s = corre({ reglas: [...REGLAS_GGM, v2, futura] })
  const t = s.trazas.find((x) => x.regla === 'HE50_IMPORTE')!
  assert.equal(t.version, 2)
  assert.match(t.expresion, /\* 2 \*/)
  const baja = corre({ reglas: [...REGLAS_GGM, { ...REGLAS_GGM[0], version: 2, activa: false }] })
  assert.ok(!baja.resultados.some((r) => r.regla === 'HE50_IMPORTE'))
})

test('determinismo: misma entrada, misma salida y mismo hash; si cambia un dato, cambia el hash', () => {
  const a = corre()
  const b = corre()
  assert.deepEqual(a, b)
  assert.equal(a.hashEntradas, hashDeEntradas({ ...entradaDe(), corridaId: undefined } as never))
  const distinta = corre({ novedades: [...fx.novedades, nov(emp(1).id, 'HE_50', 99)] })
  assert.notEqual(distinta.hashEntradas, a.hashEntradas)
  assert.notEqual(corre({ parametros: { empresa: 'calcular_con_disponible' } }).hashEntradas, a.hashEntradas)
})

test('importar_resultado: el importe sale del Excel y la traza registra archivo (sha256), hoja, fila y celda', () => {
  const regla: ReglaCalculo = {
    clave: 'DESC_IMPORTADO', tipo: 'importar_resultado', version: 1, vigenteDesde: '2026-12', activa: true, conceptoSalida: 'DESC_TARDE', condicion: null, expresion: '',
    redondeo: { decimales: 2, modo: 'half_up' }, importar: { hoja: null, encabezadoLegajo: 'Legajo', encabezadoValor: 'Descuento tarde' },
  }
  const e1 = emp(1)
  const imp: ImportacionResultado = {
    id: 'imp|2026-12|DESC_IMPORTADO|abc', reglaClave: 'DESC_IMPORTADO', periodo: PERIODO, archivo: 'calculadora.xlsx', sha256: 'a'.repeat(64), hoja: 'Hoja1',
    filas: [{ legajo: e1.legajoDestino!, valor: '1234.567', fila: 7, celda: 'C7' }, { legajo: '99999', valor: '1', fila: 8, celda: 'C8' }],
  }
  const sinFormula = REGLAS_GGM.filter((r) => r.clave !== 'LLEGADAS_TARDE')
  const s = corre({ reglas: [...sinFormula, regla], importaciones: [imp] })
  const r = s.resultados.find((x) => x.regla === 'DESC_IMPORTADO')!
  assert.equal(r.employeeId, e1.id)
  assert.equal(r.valorTexto, '1234.57')
  assert.equal(r.conceptoSalida, 'DESC_TARDE')
  const t = s.trazas.find((x) => x.id === r.trazaId)!
  assert.equal(t.reglaTipo, 'importar_resultado')
  assert.equal(t.resultadoSinRedondear, '1234.567')
  assert.deepEqual(t.variables[0].fuente, { tipo: 'importado', archivo: 'calculadora.xlsx', sha256: 'a'.repeat(64), hoja: 'Hoja1', fila: 7, celda: 'C7' })
  assert.ok(s.avisos.some((a) => a.codigo === 'IMPORTADO_SIN_EMPLEADO' && a.mensaje.includes('99999')))
  assert.equal(s.resultados.filter((x) => x.regla === 'DESC_IMPORTADO').length, 1, 'solo los legajos que vienen en el archivo')
})

test('conflicto manual vs. cálculo: lo cargado a mano en un concepto de salida es conflicto; lo que escribió la última corrida, no', () => {
  const e = emp(1)
  const conHe = [nov(e.id, 'HE_50', 10)]
  const base = fx.novedades.filter((n) => n.employeeId !== e.id || n.concepto !== 'HE_50')
  const calculado = corre({ novedades: [...base, ...conHe] }).resultados.find((r) => r.employeeId === e.id && r.regla === 'HE50_IMPORTE')!
  // A mano, con otro valor.
  const manual: FilaNovedadCanonica = { employeeId: e.id, concepto: 'HE_50_IMP', valor: 12345, origen: 'grilla' }
  const s1 = corre({ novedades: [...base, ...conHe, manual] })
  assert.equal(s1.conflictos.length, 1)
  assert.deepEqual({ ...s1.conflictos[0], trazaId: undefined }, { employeeId: e.id, concepto: 'HE_50_IMP', valorManual: 12345, origenManual: 'grilla', valorCalculo: calculado.valor, trazaId: undefined })
  // A mano pero con el mismo valor: nada que decidir.
  assert.equal(corre({ novedades: [...base, ...conHe, { ...manual, valor: calculado.valor }] }).conflictos.length, 0)
  // Lo escribió la última corrida aplicada: se actualiza sin conflicto.
  const previo: FilaNovedadCanonica = { employeeId: e.id, concepto: 'HE_50_IMP', valor: 100, origen: 'calculo' }
  const aplicacion = { en: 'x', usuario: 'u', parcial: false, escritos: [{ employeeId: e.id, concepto: 'HE_50_IMP', valor: 100, trazaId: 't' }], retirados: [], excluidosPorBloqueo: [] }
  assert.equal(corre({ novedades: [...base, ...conHe, previo], ultimaAplicada: aplicacion }).conflictos.length, 0)
  // Origen "calculo" pero que no escribió la última corrida aplicada (no hay ninguna): conflicto.
  assert.equal(corre({ novedades: [...base, ...conHe, previo] }).conflictos.length, 1)
  // Editado a mano después de aplicar: el origen deja de ser "calculo".
  assert.equal(corre({ novedades: [...base, ...conHe, { ...previo, origen: 'grilla', valor: 101 }], ultimaAplicada: aplicacion }).conflictos.length, 1)
})
