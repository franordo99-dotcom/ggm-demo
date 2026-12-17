import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generarGgmReferencia } from '../destinos/__fixtures__/ggm-referencia/generar'
import { ordenarReglas, reglasVigentes, validarEnConjunto, validarRegla, type CatalogoValidacion } from './reglas'
import { REGLAS_GGM } from './reglas-ggm'
import type { ReglaCalculo } from './tipos'

const fx = generarGgmReferencia()
const cat: CatalogoValidacion = { conceptos: [...fx.conceptos.map((c) => c.codigo), 'REMUNERACION'].filter((c) => c !== 'REMUNERACION'), tablas: ['BASICOS'], reglas: REGLAS_GGM.map((r) => r.clave) }
const una = (cambios: Partial<ReglaCalculo>): ReglaCalculo => ({ ...REGLAS_GGM[0], clave: 'PRUEBA', ...cambios })
const errores = (cambios: Partial<ReglaCalculo>) => validarRegla(una(cambios), cat)

test('las 6 reglas semilla son válidas', () => {
  for (const r of REGLAS_GGM) assert.deepEqual(validarRegla(r, { ...cat, reglas: cat.reglas.filter((x) => x !== r.clave) }), [], r.clave)
})

test('una regla con una expresión peligrosa no se guarda, con el error y su posición', () => {
  for (const [expresion, patron] of [
    ['eval("1")', /no está permitida/],
    ['nov.constructor', /no está permitido/],
    ['globalThis.process', /no está permitido/],
    ['nov["HE_50"]', /corchetes/],
    ['Math.max(1, 2)', /no está permitido/],
    ['abs(nov.HE_50)', /no está permitida/],
  ] as const) {
    const e = errores({ expresion })
    assert.equal(e.length, 1, expresion)
    assert.equal(e[0].campo, 'expresion')
    assert.match(e[0].mensaje, patron)
    assert.equal(typeof e[0].posicion, 'number')
  }
  assert.equal(errores({ condicion: 'nov.HE_50 > 0 and window' })[0].campo, 'condicion')
})

test('detecta nombres mal escritos en vez de dejar que valgan 0 sin avisar', () => {
  assert.match(errores({ expresion: 'nov.HE_5O * 2' })[0].mensaje, /no existe en el catálogo/)
  assert.match(errores({ expresion: 'calc.NO_EXISTE + 1' })[0].mensaje, /no existe/)
  assert.match(errores({ expresion: 'calc.PRUEBA + 1' })[0].mensaje, /propio resultado/)
  assert.match(errores({ expresion: 'tabla("OTRA", emp.convenio)' })[0].mensaje, /tabla «OTRA» no existe/)
  assert.match(errores({ expresion: 'base("NO_ES_CONCEPTO", 6, "suma")' })[0].mensaje, /no existe/)
  assert.deepEqual(errores({ expresion: 'base("REMUNERACION", 6, "max")' }), [])
})

test('chequea los tipos al guardar: números donde van números y condiciones donde van condiciones', () => {
  assert.match(errores({ expresion: 'nov.HE_50 > 0' })[0].mensaje, /tiene que dar un número/)
  assert.match(errores({ condicion: 'nov.HE_50 + 1' })[0].mensaje, /verdadero o falso/)
  assert.match(errores({ expresion: 'emp.convenio + 1' })[0].mensaje, /se esperaba un número/)
  assert.match(errores({ condicion: 'emp.convenio == 1' })[0].mensaje, /No se puede comparar/)
  assert.match(errores({ expresion: 'if(nov.HE_50, 1, 2)' })[0].mensaje, /condición/)
  assert.match(errores({ expresion: 'if(nov.HE_50 > 1, 1, "a")' })[0].mensaje, /mismo tipo/)
  assert.deepEqual(errores({ expresion: 'round(min(nov.HE_50, 10) * emp.remuneracion / 200, 2)' }), [])
})

test('valida clave, vigencia, redondeo y concepto de salida', () => {
  assert.equal(errores({ clave: 'minúscula' })[0].campo, 'clave')
  assert.equal(errores({ vigenteDesde: '2026-13' })[0].campo, 'vigencia')
  assert.equal(errores({ redondeo: { decimales: 9, modo: 'half_up' } })[0].campo, 'redondeo')
  assert.equal(errores({ conceptoSalida: 'NO_EXISTE' })[0].campo, 'salida')
  assert.equal(errores({ expresion: '   ' })[0].campo, 'expresion')
})

test('importar_resultado: pide concepto de salida y columnas, y no lleva fórmula', () => {
  const imp: Partial<ReglaCalculo> = { tipo: 'importar_resultado', condicion: null, expresion: '', importar: { hoja: null, encabezadoLegajo: 'Legajo', encabezadoValor: 'Valor' } }
  assert.deepEqual(errores(imp), [])
  assert.equal(errores({ ...imp, conceptoSalida: null })[0].campo, 'salida')
  assert.equal(errores({ ...imp, importar: { hoja: null, encabezadoLegajo: '', encabezadoValor: 'Valor' } })[0].campo, 'importar')
  assert.equal(errores({ ...imp, expresion: 'nov.HE_50' })[0].campo, 'expresion')
})

test('reglasVigentes: la versión más alta con vigencia ≤ período, y solo si está activa', () => {
  const v2 = { ...REGLAS_GGM[0], version: 2, vigenteDesde: '2026-12' }
  const v3 = { ...REGLAS_GGM[0], version: 3, vigenteDesde: '2027-01' }
  const r = reglasVigentes([...REGLAS_GGM, v2, v3], '2026-12').find((x) => x.clave === 'HE50_IMPORTE')!
  assert.equal(r.version, 2)
  assert.equal(reglasVigentes([...REGLAS_GGM, v2, v3], '2026-11').length, 0, 'todas arrancan en 2026-12')
  assert.ok(!reglasVigentes([...REGLAS_GGM, { ...v2, activa: false }], '2026-12').some((x) => x.clave === 'HE50_IMPORTE'))
})

test('reglasVigentes: manda la vigencia, no el número de versión (una versión retroactiva no pisa a la posterior)', () => {
  const base = REGLAS_GGM[0]
  const v1 = { ...base, version: 1, vigenteDesde: '2026-01', expresion: 'emp.remuneracion' }
  const v2 = { ...base, version: 2, vigenteDesde: '2026-06', expresion: 'emp.remuneracion * 2' }
  const v3 = { ...base, version: 3, vigenteDesde: '2026-03', expresion: 'emp.remuneracion * 3' }
  assert.equal(reglasVigentes([v1, v2, v3], '2026-12').find((x) => x.clave === base.clave)!.version, 2)
  assert.equal(reglasVigentes([v1, v2, v3], '2026-04').find((x) => x.clave === base.clave)!.version, 3)
  assert.equal(reglasVigentes([v1, { ...v2, vigenteDesde: '2026-01' }], '2026-12').find((x) => x.clave === base.clave)!.version, 2, 'a igual vigencia, la versión más alta')
})

test('ordenarReglas: LLEGADAS_TARDE va después de VALOR_DIA; ciclo y huérfana son errores de configuración', () => {
  const o = ordenarReglas([...REGLAS_GGM].reverse())
  assert.ok(o.ok)
  const claves = o.orden.map((r) => r.clave)
  assert.ok(claves.indexOf('VALOR_DIA') < claves.indexOf('LLEGADAS_TARDE'))
  const ciclo = ordenarReglas([{ ...REGLAS_GGM[1], expresion: 'calc.LLEGADAS_TARDE + 1' }, REGLAS_GGM[2]])
  assert.ok(!ciclo.ok && ciclo.errores[0].codigo === 'CICLO_REGLAS')
  const huerfana = ordenarReglas([REGLAS_GGM[2]])
  assert.ok(!huerfana.ok && huerfana.errores[0].codigo === 'REGLA_INEXISTENTE')
})

test('validarEnConjunto: no deja cerrar un ciclo ni dar de baja una regla que otra usa', () => {
  const c = { conceptos: cat.conceptos, tablas: cat.tablas }
  const ciclo = validarEnConjunto({ ...REGLAS_GGM[1], version: 2, expresion: 'calc.LLEGADAS_TARDE + 1' }, REGLAS_GGM, c)
  assert.deepEqual(ciclo.errores, [])
  assert.equal(ciclo.config[0].codigo, 'CICLO_REGLAS')
  const baja = validarEnConjunto({ ...REGLAS_GGM[1], version: 2, activa: false }, REGLAS_GGM, c)
  assert.equal(baja.config[0].codigo, 'REGLA_INEXISTENTE')
  const ok = validarEnConjunto({ ...REGLAS_GGM[1], version: 2, expresion: 'emp.remuneracion / 25' }, REGLAS_GGM, c)
  assert.deepEqual([ok.errores, ok.config], [[], []])
})
