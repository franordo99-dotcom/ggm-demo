// Los contratos son tipos: este test existe para que `tsc` falle si DestinoSueldos deja de poder
// implementarse con la forma de ARCH §3.1, y para fijar los valores de `origen` permitidos.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { DestinoSueldos, ItemCanonico, EsquemaDestino } from './tipos'

const ORIGENES: ItemCanonico['origen'][] = ['grilla', 'excel', 'ia', 'reloj', 'calculo', 'sistema']

test('un destino mínimo cumple DestinoSueldos (ARCH §3.1)', () => {
  const destino: DestinoSueldos = {
    key: 'prueba',
    version: '0',
    formatosSoportados: ['xlsx', 'ancho_fijo'],
    plantillaEntrada: () => ({ columnas: [] }),
    traducirClavePersistida: (c) => c,
    mapeoBase: () => [],
    requiereMapeoExplicito: true,
    normalizarLegajo: (raw) => raw.trim(),
    validar: () => [],
    generar: () => ({ nombre: 'x', mime: 'text/plain', bytes: new Uint8Array(), sha256: '' }),
    resumenControl: () => ({ hojas: [] }),
  }
  assert.equal(destino.key, 'prueba')
  assert.deepEqual(destino.formatosSoportados, ['xlsx', 'ancho_fijo'])
})

test('el formato se elige por esquema.tipo', () => {
  const esquemas: EsquemaDestino[] = [
    { tipo: 'xlsx', version: 1, definicion: { hoja: 'Novedades', fila_encabezado: 1, columnas: [], vacio: 'celda_vacia' } },
    { tipo: 'ancho_fijo', version: 1, definicion: { largo_renglon: 40, codificacion: 'windows-1252', fin_de_linea: 'CRLF', campos: [] } },
  ]
  assert.deepEqual(esquemas.map((e) => e.tipo), ['xlsx', 'ancho_fijo'])
  assert.equal(ORIGENES.length, 6)
})
