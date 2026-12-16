// Goldens de D2 (DEMO_SPEC §4): el esperado se escribió a mano desde ARCH §4.1 (carpeta __golden__/),
// no se genera con el código que prueba.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { DefXlsx, EsquemaDestino } from '../tipos'
import { leerXlsx } from '../comun/xlsx-io'
import { decodificarCp1252 } from '../comun/cp1252'
import { generarHolistor } from './generar'
import { validarHolistor } from './filas'
import { HOLISTOR_WEB_TXT40_V1, HOLISTOR_WEB_XLSX_V1, HOLISTOR_WIN_TXT38_V1 } from './esquemas'
import { config, lote, MAPEOS_EJEMPLO, MAPEOS_EJEMPLO_4 } from './__helpers__'

const golden = (n: string) => readFileSync(fileURLToPath(new URL(`./__golden__/${n}`, import.meta.url)))
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

test('xlsx v1 (§4.1.A): hoja Novedades, encabezados, Legajo y Conc como TEXTO, números con 2 decimales, vacíos', () => {
  const esperado = JSON.parse(golden('ejemplo-4-1-A.xlsx.celdas.json').toString()) as { hoja: string; filas: Array<Array<[string, string | number] | null>>; formatoNumerico: string }
  const a = generarHolistor(lote(), config(HOLISTOR_WEB_XLSX_V1))
  assert.deepEqual(validarHolistor(lote(), config(HOLISTOR_WEB_XLSX_V1)), [])
  const hojas = leerXlsx(a.bytes)
  assert.equal(hojas.length, 1)
  assert.equal(hojas[0].nombre, esperado.hoja)
  assert.equal(hojas[0].celdas.length, esperado.filas.length)
  esperado.filas.forEach((fila, r) => {
    fila.forEach((e, c) => {
      const real = hojas[0].celdas[r][c]
      if (e === null) return assert.equal(real, null, `celda vacía en fila ${r + 1} col ${c + 1}`)
      assert.ok(real, `fila ${r + 1} col ${c + 1} no debería estar vacía`)
      assert.equal(real.tipo, e[0], `tipo en fila ${r + 1} col ${c + 1}`)
      assert.equal(real.valor, e[1], `valor en fila ${r + 1} col ${c + 1}`)
      if (r > 0 && e[0] === 'n') assert.equal(real.formato, esperado.formatoNumerico, `formato en fila ${r + 1} col ${c + 1}`)
    })
  })
  assert.equal(a.mime, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  assert.equal(a.sha256, sha(a.bytes))
  assert.equal(a.nombre, 'HOLISTOR_30000000000_2026-12_mensual1_v1.xlsx')
})

test('txt40 v1 (§4.1.B): igual al ejemplo — renglones de 40, CRLF, windows-1252, sha256', () => {
  const a = generarHolistor(lote(), config(HOLISTOR_WEB_TXT40_V1))
  const esperado = golden('ejemplo-4-1-B.txt40.txt')
  assert.deepEqual(Buffer.from(a.bytes), esperado)
  assert.equal(a.sha256, '06a8f14055c3bbff05a2dd413771066046146dd33e9f8a7b92f13ffd36a9e87d') // literal: sha del golden escrito a mano
  assert.equal(a.sha256, sha(esperado))
  const texto = decodificarCp1252(a.bytes)
  const renglones = texto.split('\r\n')
  assert.equal(renglones.pop(), '', 'termina con CRLF')
  assert.equal(renglones.length, 5)
  for (const r of renglones) assert.equal(r.length, 40)
  assert.equal(renglones[0], '00000123' + '002000' + '0000001250' + ' '.repeat(16)) // §4.1.B: 40 caracteres, 16 espacios
  assert.ok(!texto.includes('\n') || texto.split('\n').length - 1 === texto.split('\r\n').length - 1, 'no hay LF sueltos')
  assert.equal(a.mime, 'text/plain')
  assert.equal(a.nombre, 'HOLISTOR_30000000000_2026-12_mensual1_v1.txt')
})

test('txt38 (§4.1.C): concepto de 4, renglón de 38, con mapeo de 4 dígitos', () => {
  const cfg = config(HOLISTOR_WIN_TXT38_V1, MAPEOS_EJEMPLO_4)
  assert.deepEqual(validarHolistor(lote(), cfg), [])
  const a = generarHolistor(lote(), cfg)
  assert.deepEqual(Buffer.from(a.bytes), golden('ejemplo-4-1-C.txt38.txt'))
  assert.equal(decodificarCp1252(a.bytes).split('\r\n').slice(0, -1).every((r) => r.length === 38), true)
})

test('txt38: el código de 6 dígitos se recorta SOLO si lo que se pierde son ceros', () => {
  const h = validarHolistor(lote(), config(HOLISTOR_WIN_TXT38_V1, MAPEOS_EJEMPLO))
  const desbordes = h.filter((x) => x.codigo === 'DESBORDE').map((x) => x.concepto).sort()
  assert.deepEqual(desbordes, ['FALTAS_INJ', 'PRESENTISMO']) // 010000 y 019000 perderían el "01"
  // 002000 → 2000, 002100 → 2100, 007000 → 7000: recorte sin pérdida
  const solo = lote(lote().items.filter((i) => ['HE_50', 'HE_100', 'GRATIFICACION'].includes(i.concepto)))
  const texto = decodificarCp1252(generarHolistor(solo, config(HOLISTOR_WIN_TXT38_V1, MAPEOS_EJEMPLO)).bytes)
  assert.deepEqual(texto.split('\r\n').slice(0, -1).map((r) => r.slice(8, 12)), ['2000', '7000', '2100'])
})

test('configurabilidad (ADR-005): una v2 del esquema xlsx con otro orden, otro encabezado y Porcen como texto produce el archivo esperado SIN tocar código', () => {
  const def: DefXlsx = {
    hoja: 'Datos',
    fila_encabezado: 2, // una fila de título arriba
    columnas: [
      { campo: 'concepto', encabezado: 'Código', celda: 'texto', largo: 6, relleno: '0' },
      { campo: 'legajo', encabezado: 'Nro Legajo', celda: 'texto', largo: 5, relleno: '0' },
      { campo: 'importe', encabezado: 'Monto', celda: 'numero', decimales: 2 },
      { campo: 'cantidad', encabezado: 'Cant.', celda: 'numero', decimales: 1 },
      { campo: 'porcentaje', encabezado: 'Porcen', celda: 'texto', decimales: 2 },
    ],
    vacio: 'cero',
  }
  const v2: EsquemaDestino = { tipo: 'xlsx', version: 2, definicion: def }
  const a = generarHolistor(lote(), config(v2), { versionEmision: 3 })
  assert.match(a.nombre, /_v3\.xlsx$/)
  const [hoja] = leerXlsx(a.bytes)
  assert.equal(hoja.nombre, 'Datos')
  assert.equal(hoja.celdas[0].every((c) => c === null), true, 'la fila 1 queda vacía')
  const v = (r: number) => hoja.celdas[r].map((c) => (c === null ? null : [c.tipo, c.valor]))
  assert.deepEqual(v(1), [['s', 'Código'], ['s', 'Nro Legajo'], ['s', 'Monto'], ['s', 'Cant.'], ['s', 'Porcen']])
  assert.deepEqual(v(2), [['s', '002000'], ['s', '00123'], ['n', 0], ['n', 12.5], ['s', '0,00']]) // vacío = cero; texto con coma
  assert.deepEqual(v(3), [['s', '007000'], ['s', '00123'], ['n', 45000], ['n', 0], ['s', '0,00']])
  assert.deepEqual(v(6), [['s', '019000'], ['s', '00045'], ['n', 0], ['n', 0], ['s', '10,00']])
  assert.equal(hoja.celdas.length, 7)
})

test('configurabilidad: una v2 de ancho fijo con otro orden de campos también sale sin código nuevo', () => {
  const v2: EsquemaDestino = {
    tipo: 'ancho_fijo', version: 2,
    definicion: {
      largo_renglon: 30, codificacion: 'windows-1252', fin_de_linea: 'CRLF',
      campos: [
        { campo: 'concepto', desde: 1, hasta: 6, largo: 6, relleno: '0', obligatorio: true },
        { campo: 'legajo', desde: 7, hasta: 11, largo: 5, relleno: ' ', obligatorio: true },
        { campo: 'importe', desde: 21, hasta: 30, largo: 10, decimales: 2, relleno: '0', obligatorio: false }, // hay un hueco 12–20
        { campo: 'cantidad', desde: 12, hasta: 20, largo: 9, decimales: 3, relleno: '0', obligatorio: false },
      ],
    },
  }
  const sinPorcentaje = lote(lote().items.filter((i) => i.concepto !== 'PRESENTISMO')) // este esquema no tiene columna Porcentaje
  const a = generarHolistor(sinPorcentaje, config(v2))
  const r = decodificarCp1252(a.bytes).split('\r\n')
  assert.equal(r[0], '002000' + '  123' + '000012500' + ' '.repeat(10)) // 3 decimales implícitos: 12,500
  assert.equal(r[1], '007000' + '  123' + ' '.repeat(9) + '0004500000')
  assert.ok(validarHolistor(lote(), config(v2)).some((h) => h.codigo === 'CAMPO_SIN_COLUMNA' && h.concepto === 'PRESENTISMO'))
})

test('esquema inválido → bloqueante y no se genera nada', () => {
  const malo = structuredClone(HOLISTOR_WEB_TXT40_V1)
  if (malo.tipo !== 'ancho_fijo') throw new Error('x')
  malo.definicion.campos[2].desde = 12 // se solapa con concepto
  const h = validarHolistor(lote(), config(malo))
  assert.ok(h.length > 0 && h.every((x) => x.severidad === 'bloqueante' && x.codigo === 'ESQUEMA_INVALIDO'))
  assert.throws(() => generarHolistor(lote(), config(malo)), /ESQUEMA_INVALIDO/)
  assert.throws(() => generarHolistor(lote(), config(null)), /ESQUEMA_INVALIDO/)
})

test('determinismo: dos corridas dan los mismos bytes y el mismo sha256 (xlsx y txt)', () => {
  for (const e of [HOLISTOR_WEB_XLSX_V1, HOLISTOR_WEB_TXT40_V1]) {
    const a = generarHolistor(lote(), config(e))
    const b = generarHolistor(lote(), config(e))
    assert.deepEqual(a.bytes, b.bytes)
    assert.equal(a.sha256, b.sha256)
  }
})

test('con MAPEOS_EJEMPLO el ejemplo no tiene hallazgos en ningún esquema de 6', () => {
  for (const e of [HOLISTOR_WEB_XLSX_V1, HOLISTOR_WEB_TXT40_V1]) assert.deepEqual(validarHolistor(lote(), config(e, MAPEOS_EJEMPLO)), [])
})
