// Un test por cada bloqueante y aviso de ARCH §3.3 que D2 cubre. Los que dependen de datos de otras
// etapas (alta pendiente sin resolver → D4; conflicto cálculo vs. carga manual → D5; conceptos que
// desaparecen → D6) se prueban en esas etapas.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Hallazgo, ItemCanonico, MapeoConcepto } from '../tipos'
import { validarHolistor } from './filas'
import { destinoHolistor } from './index'
import { HOLISTOR_WEB_TXT40_V1, HOLISTOR_WEB_XLSX_V1 } from './esquemas'
import { config, ITEMS_EJEMPLO, lote, MAPEOS_EJEMPLO } from './__helpers__'

const item = (employeeId: string, concepto: string, valor: number): ItemCanonico => ({ employeeId, concepto, valor, origen: 'excel' })
const codigos = (h: Hallazgo[], sev?: Hallazgo['severidad']) => h.filter((x) => !sev || x.severidad === sev).map((x) => x.codigo)
const AMBOS = [HOLISTOR_WEB_XLSX_V1, HOLISTOR_WEB_TXT40_V1]

test('bloqueante: concepto con valor ≠ 0 sin mapeo (y con valor 0 no bloquea)', () => {
  for (const e of AMBOS) {
    const h = validarHolistor(lote([item('e123', 'BONO_X', 500)]), config(e))
    assert.deepEqual(codigos(h), ['SIN_MAPEO'])
    assert.equal(h[0].concepto, 'BONO_X')
    assert.equal(h[0].employeeId, 'e123')
    assert.deepEqual(validarHolistor(lote([item('e123', 'BONO_X', 0)]), config(e)), [])
  }
})

test('bloqueante: mapeo de rol destino sin código o sin campo cuenta como sin mapeo', () => {
  const sinCodigo: MapeoConcepto[] = [{ ...MAPEOS_EJEMPLO[0], codigoHolistor: null }]
  assert.deepEqual(codigos(validarHolistor(lote([item('e123', 'HE_50', 4)]), config(HOLISTOR_WEB_XLSX_V1, sinCodigo))), ['SIN_MAPEO'])
  const sinCampo: MapeoConcepto[] = [{ ...MAPEOS_EJEMPLO[0], campoDestino: null }]
  assert.deepEqual(codigos(validarHolistor(lote([item('e123', 'HE_50', 4)]), config(HOLISTOR_WEB_XLSX_V1, sinCampo))), ['SIN_MAPEO'])
})

test('un concepto de entrada_calculo no va al archivo ni exige mapeo', () => {
  const h = validarHolistor(lote([item('e123', 'MIN_TARDE', 35)]), config(HOLISTOR_WEB_TXT40_V1))
  assert.deepEqual(h, [])
})

test('bloqueante: legajo sin legajo_destino (una vez por empleado) y legajo vacío', () => {
  const l = lote([item('e123', 'HE_50', 4), item('e123', 'HE_100', 2)], {
    empleados: [{ employeeId: 'e123', legajoDestino: null, sucursal: '01' }, { employeeId: 'e45', legajoDestino: '  ', sucursal: '01' }],
  })
  const h = validarHolistor({ ...l, items: [...l.items, item('e45', 'HE_50', 1)] }, config(HOLISTOR_WEB_XLSX_V1))
  assert.deepEqual(codigos(h), ['LEGAJO_SIN_DESTINO', 'LEGAJO_SIN_DESTINO'])
  assert.deepEqual(h.map((x) => x.employeeId), ['e123', 'e45'])
})

test('bloqueante: legajo + concepto duplicado (mismo concepto dos veces, o dos alias del mismo código)', () => {
  for (const e of AMBOS) {
    const dos = validarHolistor(lote([item('e123', 'HE_50', 4), item('e123', 'HE_50', 6)]), config(e))
    assert.deepEqual(codigos(dos), ['DUPLICADO'])
    const alias = [...MAPEOS_EJEMPLO, { ...MAPEOS_EJEMPLO[0], concepto: 'HE_50_ALIAS' }]
    const h = validarHolistor(lote([item('e123', 'HE_50', 4), item('e123', 'HE_50_ALIAS', 6)]), config(e, alias))
    assert.deepEqual(codigos(h), ['DUPLICADO'])
    assert.match(h[0].mensaje, /002000/)
    // el mismo código en dos empleados distintos NO es duplicado
    assert.deepEqual(validarHolistor(lote([item('e123', 'HE_50', 4), item('e45', 'HE_50', 6)]), config(e)), [])
  }
})

test('bloqueante: dos empleados cuyos legajos terminan iguales en el archivo ("77" y "077" → 00000077) chocan como duplicado', () => {
  const l = lote([item('e123', 'HE_50', 4), item('e45', 'HE_50', 6)], {
    empleados: [{ employeeId: 'e123', legajoDestino: '77', sucursal: '01' }, { employeeId: 'e45', legajoDestino: '077', sucursal: '01' }],
  })
  for (const e of AMBOS) assert.deepEqual(codigos(validarHolistor(l, config(e))), ['DUPLICADO'])
})

test('bloqueante: desborde de largo (legajo, código y valor)', () => {
  for (const e of AMBOS) {
    const legajoLargo = lote([item('e123', 'HE_50', 4)], { empleados: [{ employeeId: 'e123', legajoDestino: '123456789', sucursal: '01' }] })
    assert.deepEqual(codigos(validarHolistor(legajoLargo, config(e))), ['DESBORDE'])
    const codigoLargo: MapeoConcepto[] = [{ ...MAPEOS_EJEMPLO[0], codigoHolistor: '1002000' }]
    assert.deepEqual(codigos(validarHolistor(lote([item('e123', 'HE_50', 4)]), config(e, codigoLargo))), ['DESBORDE'])
  }
  // Capacidades del ancho fijo (§4.1.B): cantidad e importe ≤ 99.999.999,99 y porcentaje ≤ 9.999,99
  const cap = (concepto: string, valor: number) => codigos(validarHolistor(lote([item('e123', concepto, valor)]), config(HOLISTOR_WEB_TXT40_V1)))
  assert.deepEqual(cap('HE_50', 99999999.99), [])
  assert.deepEqual(cap('HE_50', 100000000), ['DESBORDE'])
  assert.deepEqual(cap('GRATIFICACION', 99999999.99), [])
  assert.deepEqual(cap('GRATIFICACION', 99999999.995), ['DESBORDE']) // redondea a 100.000.000,00
  assert.deepEqual(cap('PRESENTISMO', 9999.99), [])
  assert.deepEqual(cap('PRESENTISMO', 10000), ['DESBORDE'])
})

test('bloqueante: esquema inválido o ausente', () => {
  assert.deepEqual(codigos(validarHolistor(lote(), config(null))), ['ESQUEMA_INVALIDO'])
})

test('bloqueante: item de un empleado que no está en el lote; columna que el esquema no tiene; código no numérico', () => {
  assert.deepEqual(codigos(validarHolistor(lote([item('otro', 'HE_50', 1)]), config(HOLISTOR_WEB_XLSX_V1))), ['EMPLEADO_FUERA_DEL_LOTE'])
  const sinPorcentaje = structuredClone(HOLISTOR_WEB_XLSX_V1)
  if (sinPorcentaje.tipo === 'xlsx') sinPorcentaje.definicion.columnas = sinPorcentaje.definicion.columnas.filter((c) => c.campo !== 'porcentaje')
  assert.deepEqual(codigos(validarHolistor(lote([item('e45', 'PRESENTISMO', 10)]), config(sinPorcentaje))), ['CAMPO_SIN_COLUMNA'])
  const abc: MapeoConcepto[] = [{ ...MAPEOS_EJEMPLO[0], codigoHolistor: '00A000' }]
  assert.deepEqual(codigos(validarHolistor(lote([item('e123', 'HE_50', 1)]), config(HOLISTOR_WEB_XLSX_V1, abc))), ['MAPEO_INVALIDO'])
  assert.deepEqual(codigos(validarHolistor(lote([item('e123', 'HE_50', Number.NaN)]), config(HOLISTOR_WEB_XLSX_V1))), ['VALOR_INVALIDO'])
})

test('negativos (P-09): aviso en xlsx; bloqueante en ancho fijo, que no tiene dónde poner el signo', () => {
  const neg = lote([item('e123', 'GRATIFICACION', -1500.5)])
  const x = validarHolistor(neg, config(HOLISTOR_WEB_XLSX_V1))
  assert.deepEqual(x.map((h) => [h.severidad, h.codigo]), [['aviso', 'NEGATIVO']])
  const t = validarHolistor(neg, config(HOLISTOR_WEB_TXT40_V1))
  assert.deepEqual(t.map((h) => [h.severidad, h.codigo]), [['bloqueante', 'NEGATIVO']])
  // un -0,001 que redondea a 0,00 no es negativo
  assert.deepEqual(validarHolistor(lote([item('e123', 'GRATIFICACION', -0.001)]), config(HOLISTOR_WEB_TXT40_V1)), [])
})

test('legajo con caracteres que windows-1252 no puede escribir (ancho fijo)', () => {
  const l = lote([item('e123', 'HE_50', 1)], { empleados: [{ employeeId: 'e123', legajoDestino: '1\t3', sucursal: '01' }] })
  assert.deepEqual(codigos(validarHolistor(l, config(HOLISTOR_WEB_TXT40_V1))), ['CARACTER_INVALIDO'])
  assert.deepEqual(codigos(validarHolistor(l, config(HOLISTOR_WEB_XLSX_V1))), [])
})

test('un campo obligatorio de valor (si el esquema lo exige) y la fila no lo trae', () => {
  const e = structuredClone(HOLISTOR_WEB_TXT40_V1)
  if (e.tipo === 'ancho_fijo') e.definicion.campos.find((c) => c.campo === 'importe')!.obligatorio = true
  const h = validarHolistor(lote([item('e123', 'HE_50', 4)]), config(e))
  assert.deepEqual(codigos(h), ['CAMPO_OBLIGATORIO_VACIO'])
})

test('el redondeo es ROUND_HALF_UP a los decimales de la columna (la mitad se aleja del cero)', async () => {
  const { generarHolistor } = await import('./generar')
  const { leerXlsx } = await import('../comun/xlsx-io')
  const l = lote([item('e123', 'HE_50', 2.675), item('e123', 'HE_100', 0.005), item('e123', 'GRATIFICACION', 1.004), item('e123', 'FALTAS_INJ', 1.115)])
  const [hoja] = leerXlsx(generarHolistor(l, config(HOLISTOR_WEB_XLSX_V1)).bytes)
  const valores = Object.fromEntries(hoja.celdas.slice(1).map((f) => [f[1]!.valor, (f[3] ?? f[4])!.valor]))
  assert.deepEqual(valores, { '002000': 2.68, '002100': 0.01, '007000': 1, '010000': 1.12 })
})

test('contrato DestinoSueldos: formatos, mapeoBase vacío, legajo, clave, plantilla', () => {
  const d = destinoHolistor
  assert.deepEqual([d.key, d.requiereMapeoExplicito, d.formatosSoportados, d.mapeoBase()], ['holistor', true, ['xlsx', 'ancho_fijo'], []])
  assert.equal(d.normalizarLegajo('  45 ', null), '45') // sin padding a 5
  assert.equal(d.normalizarLegajo(' 45 ', HOLISTOR_WEB_XLSX_V1), '00000045')
  assert.equal(d.normalizarLegajo('123456789', HOLISTOR_WEB_XLSX_V1), '123456789') // no se trunca: validar lo marca
  assert.equal(d.traducirClavePersistida('HE_50'), 'HE_50')
  assert.equal(d.traducirClavePersistida('Hs. extras'), null)
  const pl = d.plantillaEntrada({ companyId: 'emp-x', cuit: '30-00000000-0', sucursales: [], mapeos: [
    { ...MAPEOS_EJEMPLO[1], orden: 20, etiquetaEstudio: 'Hs 100' }, { ...MAPEOS_EJEMPLO[0], orden: 10, etiquetaEstudio: 'Hs 50' },
    { ...MAPEOS_EJEMPLO[2], orden: null }, // concepto calculado: no va en la plantilla
  ] })
  assert.deepEqual(pl.columnas.map((c) => [c.concepto, c.etiqueta, c.orden]), [['HE_50', 'Hs 50', 10], ['HE_100', 'Hs 100', 20]])
  assert.deepEqual(codigos(d.validar(lote(ITEMS_EJEMPLO), config(HOLISTOR_WEB_XLSX_V1))), [])
})

test('el mapeo de la empresa pisa al de la casa por concepto', () => {
  const casa: MapeoConcepto = { ...MAPEOS_EJEMPLO[0], empresaCuit: null, codigoHolistor: '002000' }
  const empresa: MapeoConcepto = { ...MAPEOS_EJEMPLO[0], empresaCuit: '30-00000000-0', codigoHolistor: '002500' }
  const otra: MapeoConcepto = { ...MAPEOS_EJEMPLO[0], empresaCuit: '30-11111111-1', codigoHolistor: '009999' }
  for (const orden of [[casa, empresa, otra], [otra, empresa, casa]]) {
    const h = destinoHolistor.generar(lote([item('e123', 'HE_50', 4)]), config(HOLISTOR_WEB_TXT40_V1, orden))
    assert.equal(new TextDecoder().decode(h.bytes).slice(8, 14), '002500')
  }
})

test('Legajo como celda numérica: un legajo con letras es bloqueante (no se escribe una celda corrupta)', async () => {
  const { generarHolistor, ErrorGeneracion } = await import('./generar')
  const num = structuredClone(HOLISTOR_WEB_XLSX_V1)
  if (num.tipo === 'xlsx') num.definicion.columnas[0].celda = 'numero'
  const l = lote([item('e123', 'HE_50', 1)], { empleados: [{ employeeId: 'e123', legajoDestino: 'A12', sucursal: '01' }] })
  assert.deepEqual(codigos(validarHolistor(l, config(num))), ['CARACTER_INVALIDO'])
  assert.throws(() => generarHolistor(l, config(num)), ErrorGeneracion)
  assert.deepEqual(validarHolistor(lote([item('e123', 'HE_50', 1)]), config(num)), []) // con dígitos, bien
})

test('un valor 0 con concepto mapeado se emite como 0,00; sin mapeo no bloquea ni se emite', async () => {
  const { generarHolistor } = await import('./generar')
  const { leerXlsx } = await import('../comun/xlsx-io')
  const [hoja] = leerXlsx(generarHolistor(lote([item('e123', 'HE_50', 0), item('e123', 'BONO_X', 0)]), config(HOLISTOR_WEB_XLSX_V1)).bytes)
  assert.equal(hoja.celdas.length, 2)
  assert.deepEqual([hoja.celdas[1][1]?.valor, hoja.celdas[1][3]?.valor], ['002000', 0])
})
