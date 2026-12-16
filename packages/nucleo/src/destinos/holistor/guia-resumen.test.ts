import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { generarGgmReferencia } from '../__fixtures__/ggm-referencia/generar'
import { armarLoteReferencia, configReferencia, mapeosDe4Digitos } from '../__fixtures__/ggm-referencia/emision'
import { hojaATabla, leerXlsx } from '../comun/xlsx-io'
import { destinoHolistor } from './index'
import { vocabularioProhibido } from './vocabulario'
import { HOLISTOR_WEB_TXT40_V1, HOLISTOR_WEB_XLSX_V1, HOLISTOR_WIN_TXT38_V1, ESQUEMAS_SEMILLA } from './esquemas'
import { config, lote, MAPEOS_EJEMPLO } from './__helpers__'

const fx = generarGgmReferencia()

test('guía (ancho fijo): hoja Esquema con Desde/Hasta, Relación de Conceptos 1 a 1 y el recordatorio de legajos', () => {
  const g = destinoHolistor.guiaConfiguracion!(configReferencia(fx, HOLISTOR_WEB_TXT40_V1))
  assert.equal(g.sha256, createHash('sha256').update(g.bytes).digest('hex'))
  assert.equal(g.nombre, 'HOLISTOR_30000000000_GUIA_CONFIGURACION_v1.xlsx')
  const hojas = leerXlsx(g.bytes)
  assert.deepEqual(hojas.map((h) => h.nombre), ['Esquema', 'Relación de Conceptos', 'Pasos'])
  const esquema = hojaATabla(hojas[0])
  assert.deepEqual(esquema.filas.map((f) => [f[0], f[1], f[2]]), [['legajo', 1, 8], ['concepto', 9, 14], ['cantidad', 15, 24], ['porcentaje', 25, 30], ['importe', 31, 40]])
  const rel = hojaATabla(hojas[1])
  assert.ok(rel.filas.length >= 5)
  for (const f of rel.filas) assert.equal(f[0], f[1], 'código de importación = código Holistor')
  assert.ok(!rel.filas.some((f) => f[2] === 'MIN_TARDE' || f[2] === 'VAC_DIAS'), 'los de entrada_calculo no se relacionan')
  assert.ok(rel.filas.some((f) => f[1] === '900001' && String(f[5]).includes('ficticio')))
  const pasos = hojaATabla(hojas[2]).filas.map((f) => String(f[1])).join('\n')
  assert.match(pasos, /\[Restablecer predeterminados\]/)
  assert.match(pasos, /\[Relacionar Empresas\]/)
})

test('guía (txt38): usa el código de 4 y avisa los que no entran', () => {
  const buenos = hojaATabla(leerXlsx(destinoHolistor.guiaConfiguracion!(configReferencia(fx, HOLISTOR_WIN_TXT38_V1, mapeosDe4Digitos(fx.mapeos))).bytes)[1])
  assert.ok(buenos.filas.every((f) => String(f[0]).length === 4))
  const malos = hojaATabla(leerXlsx(destinoHolistor.guiaConfiguracion!(configReferencia(fx, HOLISTOR_WIN_TXT38_V1)).bytes)[1])
  assert.ok(malos.filas.some((f) => f[0] === '(no entra)' && f[1] === '010000'))
})

test('la guía solo existe para ancho fijo', () => {
  assert.throws(() => destinoHolistor.guiaConfiguracion!(config(HOLISTOR_WEB_XLSX_V1)), /solo existe para esquemas de ancho fijo/)
  assert.throws(() => destinoHolistor.guiaConfiguracion!(config(null)), /solo existe/)
})

test('resumen de control: Control, Cálculos, Totales y Hallazgos; las dos que faltan las arma emision/ (D6)', () => {
  const l = armarLoteReferencia(fx)
  const cfg = configReferencia(fx, HOLISTOR_WEB_XLSX_V1)
  const emp = fx.empleados[0]
  const r = destinoHolistor.resumenControl(l, cfg, [
    { id: 'tz1', employeeId: emp.id, regla: 'HE_50_IMP', version: 1, expresion: 'HE_50 * valor_hora * 1.5', resultado: 1234.5 },
    { id: 'tz2', employeeId: 'no-esta-en-el-lote', regla: 'X', version: 1, expresion: '1', resultado: 1 },
  ])
  assert.deepEqual(r.hojas.map((h) => h.nombre), ['Control', 'Cálculos', 'Totales', 'Hallazgos'])
  const [control, calculos, totales, hallazgos] = r.hojas.map((h) => h.tabla)
  const esperadas = l.items.filter((i) => ['HE_50', 'HE_100', 'COMISION', 'FALTAS_INJ', 'PRESENTISMO'].includes(i.concepto)).length
  assert.equal(control.filas.length, esperadas)
  const fila = control.filas.find((f) => f[2] === 'COMISION')!
  assert.deepEqual([fila[1], fila[3], fila[4], fila[7]], ['007000', 'Comisiones', 'importe', 'carga'])
  assert.equal(fila[6], String(Number(fila[5]).toFixed(2)).replace('.', ','))
  assert.equal(calculos.filas.length, 1) // la traza de un empleado que no está en el lote no aparece
  assert.deepEqual(calculos.filas[0].slice(1, 5), ['HE_50_IMP', 1, 'HE_50 * valor_hora * 1.5', 1234.5])
  const totalCom = totales.filas.find((f) => f[0] === 'concepto' && f[1] === '007000')!
  const suma = l.items.filter((i) => i.concepto === 'COMISION').reduce((a, i) => a + Math.round(i.valor * 100), 0) / 100
  assert.equal(totalCom[5], suma)
  assert.equal(totales.filas.filter((f) => f[0] === 'sucursal').length, 9)
  assert.equal(hallazgos.filas.length, 0)
  // en txt40 el "valor emitido" es la cadena de dígitos del archivo
  const t = destinoHolistor.resumenControl(lote(), config(HOLISTOR_WEB_TXT40_V1), []).hojas[0].tabla
  assert.deepEqual(t.filas.map((f) => f[6]), ['0000001250', '0004500000', '0000000200', '0000000300', '001000'])
})

test('vocabularioProhibido: lo propio de Holistor, para el test simétrico de los otros destinos', () => {
  const v = vocabularioProhibido()
  for (const palabra of ['Holistor', '.prn', 'Conc', 'Porcen', ...ESQUEMAS_SEMILLA.map((e) => e.nombre)]) assert.ok(v.literales.includes(palabra), palabra)
  const re = new RegExp(v.patrones[0], 'u')
  assert.ok(re.test('código 002000 de Holistor') && !re.test('1234567') && !re.test('12345'))
  assert.ok(MAPEOS_EJEMPLO.every((m) => !m.codigoHolistor || re.test(m.codigoHolistor)))
})

test('guía con esquema inválido: ErrorGeneracion con los hallazgos, no TypeError', async () => {
  const { ErrorGeneracion } = await import('./generar')
  const malo = structuredClone(HOLISTOR_WEB_TXT40_V1)
  if (malo.tipo === 'ancho_fijo') malo.definicion.campos = malo.definicion.campos.filter((c) => c.campo !== 'legajo')
  assert.throws(() => destinoHolistor.guiaConfiguracion!(config(malo)), ErrorGeneracion)
})
