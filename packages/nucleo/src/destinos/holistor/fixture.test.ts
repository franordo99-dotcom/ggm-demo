// El destino Holistor contra el fixture ggm-referencia: los tres formatos salen del mismo lote y dicen lo mismo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generarGgmReferencia } from '../__fixtures__/ggm-referencia/generar'
import { armarLoteReferencia, configReferencia, mapeosDe4Digitos } from '../__fixtures__/ggm-referencia/emision'
import { decodificarCp1252 } from '../comun/cp1252'
import { hojaATabla, leerXlsx } from '../comun/xlsx-io'
import { generarHolistor } from './generar'
import { validarHolistor } from './filas'
import { destinoHolistor } from './index'
import { HOLISTOR_WEB_TXT40_V1, HOLISTOR_WEB_XLSX_V1, HOLISTOR_WIN_TXT38_V1 } from './esquemas'
import { ESQUEMAS_SEMILLA } from './esquemas'

const fx = generarGgmReferencia()
const MAPEADOS = ['HE_50', 'HE_100', 'COMISION', 'FALTAS_INJ', 'PRESENTISMO']
const CAMPO_DE: Record<string, string> = { '002000': 'cantidad', '002100': 'cantidad', '007000': 'importe', '010000': 'cantidad', '019000': 'porcentaje' }
const CODIGO_DE: Record<string, string> = { HE_50: '002000', HE_100: '002100', COMISION: '007000', FALTAS_INJ: '010000', PRESENTISMO: '019000' }

type Tupla = string // legajo|concepto canónico|campo|valor
function tuplasXlsx(bytes: Uint8Array): Tupla[] {
  const t = hojaATabla(leerXlsx(bytes)[0])
  const canon = Object.fromEntries(Object.entries(CODIGO_DE).map(([k, v]) => [v, k]))
  return t.filas.map((f) => {
    const [leg, cod, por, can, imp] = f
    const [campo, valor] = por !== null ? ['porcentaje', por] : can !== null ? ['cantidad', can] : ['importe', imp]
    return `${leg}|${canon[String(cod)]}|${campo}|${valor}`
  }).sort()
}
function tuplasTxt(bytes: Uint8Array, anchoConcepto: number, canon: Record<string, string>): Tupla[] {
  return decodificarCp1252(bytes).split('\r\n').slice(0, -1).map((r) => {
    const leg = r.slice(0, 8)
    const cod = r.slice(8, 8 + anchoConcepto)
    const resto = r.slice(8 + anchoConcepto)
    const cant = resto.slice(0, 10), por = resto.slice(10, 16), imp = resto.slice(16, 26)
    const [campo, digitos] = cant.trim() ? ['cantidad', cant] : por.trim() ? ['porcentaje', por] : ['importe', imp]
    return `${leg}|${canon[cod]}|${campo}|${Number(digitos) / 100}`
  }).sort()
}

test('los tres esquemas semilla emiten el fixture sin bloqueantes y con las mismas filas', () => {
  const lote = armarLoteReferencia(fx)
  const esperadas = lote.items.filter((i) => MAPEADOS.includes(i.concepto)).length
  assert.ok(esperadas > 80, `solo ${esperadas} filas esperadas`)
  const x = generarHolistor(lote, configReferencia(fx, HOLISTOR_WEB_XLSX_V1))
  const t40 = generarHolistor(lote, configReferencia(fx, HOLISTOR_WEB_TXT40_V1))
  const t38 = generarHolistor(lote, configReferencia(fx, HOLISTOR_WIN_TXT38_V1, mapeosDe4Digitos(fx.mapeos)))

  const a = tuplasXlsx(x.bytes)
  const b = tuplasTxt(t40.bytes, 6, { '002000': 'HE_50', '002100': 'HE_100', '007000': 'COMISION', '010000': 'FALTAS_INJ', '019000': 'PRESENTISMO' })
  const c = tuplasTxt(t38.bytes, 4, { '2000': 'HE_50', '2100': 'HE_100', '7000': 'COMISION', '1000': 'FALTAS_INJ', '1900': 'PRESENTISMO' })
  assert.equal(a.length, esperadas)
  assert.deepEqual(b, a, 'txt40 = xlsx')
  assert.deepEqual(c, a, 'txt38 = xlsx')
  // Cada valor del lote está en el archivo, con el campo que dice el mapeo.
  const esperado = lote.items.filter((i) => MAPEADOS.includes(i.concepto)).map((i) => {
    const e = fx.empleados.find((x) => x.id === i.employeeId)!
    return `${e.legajoDestino!.padStart(8, '0')}|${i.concepto}|${CAMPO_DE[CODIGO_DE[i.concepto]]}|${i.valor}`
  }).sort()
  assert.deepEqual(a, esperado)
  assert.equal(new Set([x.sha256, t40.sha256, t38.sha256]).size, 3)
  assert.equal(destinoHolistor.generar(lote, configReferencia(fx, HOLISTOR_WEB_TXT40_V1)).sha256, t40.sha256, 'el contrato da lo mismo')
})

test('los conceptos de entrada_calculo (MIN_TARDE, VAC_DIAS) no viajan y no bloquean', () => {
  const lote = armarLoteReferencia(fx)
  assert.ok(lote.items.some((i) => i.concepto === 'MIN_TARDE') && lote.items.some((i) => i.concepto === 'VAC_DIAS'))
  for (const e of ESQUEMAS_SEMILLA.filter((e) => e.tipo === 'xlsx' || e.version === 1)) {
    const mapeos = e.nombre === 'HOLISTOR_WIN_TXT38' ? mapeosDe4Digitos(fx.mapeos) : fx.mapeos
    assert.deepEqual(validarHolistor(lote, configReferencia(fx, e, mapeos)), [], e.nombre)
  }
})

test('con el mapeo de 6 dígitos, el escritorio (txt38) bloquea FALTAS_INJ y PRESENTISMO y dice por qué', () => {
  const h = validarHolistor(armarLoteReferencia(fx), configReferencia(fx, HOLISTOR_WIN_TXT38_V1))
  assert.ok(h.length > 0 && h.every((x) => x.codigo === 'DESBORDE' && x.severidad === 'bloqueante'))
  assert.deepEqual([...new Set(h.map((x) => x.concepto))].sort(), ['FALTAS_INJ', 'PRESENTISMO'])
})

test('un archivo por sucursal: todos juntos dan las mismas filas que el completo, y cada uno trae solo lo suyo', () => {
  const completo = tuplasXlsx(generarHolistor(armarLoteReferencia(fx), configReferencia(fx, HOLISTOR_WEB_XLSX_V1)).bytes)
  const juntos: string[] = []
  for (const s of fx.sucursales) {
    const lote = armarLoteReferencia(fx, { sucursales: [s.codigo] })
    const a = generarHolistor(lote, configReferencia(fx, HOLISTOR_WEB_XLSX_V1))
    assert.match(a.nombre, new RegExp(`_suc${s.codigo}_v1\\.xlsx$`))
    const legajosSuc = new Set(fx.empleados.filter((e) => e.sucursal === s.codigo).map((e) => e.legajoDestino!.padStart(8, '0')))
    const filas = tuplasXlsx(a.bytes)
    assert.ok(filas.length > 0)
    assert.ok(filas.every((f) => legajosSuc.has(f.split('|')[0])))
    juntos.push(...filas)
  }
  assert.deepEqual(juntos.sort(), completo)
})

test('el archivo no lleva nombres ni CUIL (ARCH §4.2: nunca datos personales)', () => {
  const lote = armarLoteReferencia(fx)
  const todo = [
    decodificarCp1252(generarHolistor(lote, configReferencia(fx, HOLISTOR_WEB_TXT40_V1)).bytes),
    JSON.stringify(leerXlsx(generarHolistor(lote, configReferencia(fx, HOLISTOR_WEB_XLSX_V1)).bytes)),
  ].join('\n')
  for (const e of fx.empleados) {
    assert.ok(!todo.includes(e.apellidoNombre.split(',')[0]) && !todo.includes(e.cuil), `aparece un dato personal de ${e.id}`)
  }
})

test('los empleados con novedades quedan en el orden del lote; empleado sin novedades no genera filas', () => {
  const lote = armarLoteReferencia(fx)
  const legajos = tuplasXlsx(generarHolistor(lote, configReferencia(fx, HOLISTOR_WEB_XLSX_V1)).bytes).map((f) => f.split('|')[0])
  const sin = fx.empleados.find((e) => fx.sinNovedades.includes(e.id))!
  assert.ok(!legajos.includes(sin.legajoDestino!.padStart(8, '0')))
  const filas = hojaATabla(leerXlsx(generarHolistor(lote, configReferencia(fx, HOLISTOR_WEB_XLSX_V1)).bytes)[0]).filas.map((f) => String(f[0]))
  const orden = fx.empleados.map((e) => e.legajoDestino!.padStart(8, '0'))
  const indices = filas.map((l) => orden.indexOf(l))
  assert.deepEqual(indices, [...indices].sort((p, q) => p - q), 'filas agrupadas por empleado en el orden del lote')
})
