import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { DefAnchoFijo, DefXlsx, EsquemaDestino } from '../tipos'
import { ESQUEMAS_SEMILLA, HOLISTOR_WEB_TXT40_V1, HOLISTOR_WEB_XLSX_V1, HOLISTOR_WIN_TXT38_V1 } from '../holistor/esquemas'
import { validarEsquema } from './esquema'

const copiar = <T>(x: T): T => structuredClone(x)
const xlsx = (f: (d: DefXlsx) => void): EsquemaDestino => {
  const d = copiar(HOLISTOR_WEB_XLSX_V1.definicion) as DefXlsx
  f(d)
  return { tipo: 'xlsx', version: 1, definicion: d }
}
const fijo = (f: (d: DefAnchoFijo) => void, base = HOLISTOR_WEB_TXT40_V1): EsquemaDestino => {
  const d = copiar(base.definicion) as DefAnchoFijo
  f(d)
  return { tipo: 'ancho_fijo', version: 1, definicion: d }
}
const mensajes = (e: EsquemaDestino | null) => validarEsquema(e).map((h) => h.mensaje).join(' | ')

test('los tres esquemas semilla son válidos', () => {
  for (const e of ESQUEMAS_SEMILLA) assert.deepEqual(validarEsquema(e), [], e.nombre)
})

test('sin esquema → bloqueante ESQUEMA_INVALIDO', () => {
  const h = validarEsquema(null)
  assert.equal(h.length, 1)
  assert.deepEqual([h[0].severidad, h[0].codigo], ['bloqueante', 'ESQUEMA_INVALIDO'])
})

test('xlsx: encabezados repetidos (sin importar mayúsculas), campo repetido y faltantes obligatorios', () => {
  assert.match(mensajes(xlsx((d) => { d.columnas[1].encabezado = ' legajo ' })), /repetido/)
  assert.match(mensajes(xlsx((d) => { d.columnas[2].campo = 'cantidad' })), /campo "cantidad" está repetido/)
  assert.match(mensajes(xlsx((d) => { d.columnas = d.columnas.filter((c) => c.campo !== 'legajo') })), /columna obligatoria "legajo"/)
  assert.match(mensajes(xlsx((d) => { d.columnas = d.columnas.filter((c) => c.campo !== 'concepto') })), /columna obligatoria "concepto"/)
  assert.match(mensajes(xlsx((d) => { d.columnas = [] })), /no tiene columnas/)
})

test('xlsx: tipos de celda, largos, relleno, decimales, hoja y vacío', () => {
  assert.match(mensajes(xlsx((d) => { (d.columnas[0] as { celda: string }).celda = 'fecha' })), /texto" o "numero/)
  assert.match(mensajes(xlsx((d) => { d.columnas[0].largo = 9 })), /supera el máximo de Holistor \(8\)/)
  assert.match(mensajes(xlsx((d) => { d.columnas[1].largo = 7 })), /máximo de Holistor \(6\)/)
  assert.match(mensajes(xlsx((d) => { d.columnas[0].relleno = '00' })), /un solo carácter/)
  assert.match(mensajes(xlsx((d) => { d.columnas[2].decimales = 7 })), /entre 0 y 4/)
  assert.match(mensajes(xlsx((d) => { d.hoja = 'Nov/edades' })), /no es válido en Excel/)
  assert.match(mensajes(xlsx((d) => { d.hoja = '' })), /nombre/)
  assert.match(mensajes(xlsx((d) => { d.fila_encabezado = 0 })), /fila del encabezado/)
  assert.match(mensajes(xlsx((d) => { (d as { vacio: string }).vacio = 'nulo' })), /vacio/)
})

test('ancho fijo: solapamiento, obligatorios, largos máximos y renglón', () => {
  assert.match(mensajes(fijo((d) => { d.campos[2].desde = 12; d.campos[2].largo = 13 })), /se solapan/)
  assert.match(mensajes(fijo((d) => { d.campos = d.campos.filter((c) => c.campo !== 'legajo') })), /campo obligatorio "legajo"/)
  assert.match(mensajes(fijo((d) => { d.campos[1].obligatorio = false })), /"concepto" tiene que ser obligatorio/)
  assert.match(mensajes(fijo((d) => { d.campos[0].hasta = 9; d.campos[0].largo = 9 })), /máximo es 8/)
  assert.match(mensajes(fijo((d) => { d.campos[2].hasta = 26; d.campos[2].largo = 12 })), /máximo es 10/)
  assert.match(mensajes(fijo((d) => { d.campos[3].hasta = 32; d.campos[3].largo = 8 })), /máximo es 6/)
  assert.match(mensajes(fijo((d) => { d.campos[4].largo = 9 })), /no coincide con Desde/)
  assert.match(mensajes(fijo((d) => { d.largo_renglon = 39 })), /fuera del renglón de 39/)
  assert.match(mensajes(fijo((d) => { d.campos[2].hasta = 10 })), /Desde\/Hasta inválidos|no coincide/)
  assert.match(mensajes(fijo((d) => { (d as { codificacion: string }).codificacion = 'utf-8' })), /windows-1252/)
  assert.match(mensajes(fijo((d) => { d.campos[2].decimales = -1 })), /entre 0 y 4/)
})

test('ancho fijo: el concepto de la variante escritorio no puede pasar de 4', () => {
  assert.deepEqual(validarEsquema(HOLISTOR_WIN_TXT38_V1), [])
  assert.match(mensajes(fijo((d) => { d.campos[1].hasta = 14; d.campos[1].largo = 6; d.campos[2].desde = 15 }, HOLISTOR_WIN_TXT38_V1)), /máximo es 4|concepto_largo/)
  assert.match(mensajes(fijo((d) => { d.concepto_largo = 5 }, HOLISTOR_WIN_TXT38_V1)), /concepto_largo/)
})

test('versión y tipo desconocido', () => {
  assert.match(mensajes({ ...HOLISTOR_WEB_XLSX_V1, version: 0 }), /versión/)
  assert.match(mensajes({ tipo: 'csv', version: 1, definicion: {} } as unknown as EsquemaDestino), /desconocido/)
})

test('entradas que no son objetos (jsonb mal formado) dan bloqueante, no TypeError', () => {
  for (const basura of [null, 1, 'x']) {
    assert.match(mensajes(xlsx((d) => { (d.columnas as unknown[]).push(basura) })), /no es una definición de columna/)
    assert.match(mensajes(fijo((d) => { (d.campos as unknown[]).push(basura) })), /no es una definición de campo/)
  }
  assert.match(mensajes(fijo((d) => { d.campos = [null as never] })), /campo obligatorio "legajo"/)
})
