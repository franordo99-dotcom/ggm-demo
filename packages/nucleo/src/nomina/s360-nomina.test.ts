import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { TablaPlana } from '../destinos/comun/tabla'
import { cotejarNomina, leerS360Nomina } from './s360-nomina'
import { ctxCarga, fx } from './__helpers__'
import { leerEntrada } from './entrada'
import { procesarCarga } from './carga'
import { ctxEntrada } from './__helpers__'

const barajar = (t: TablaPlana): TablaPlana => {
  const orden = [...t.encabezados.keys()].reverse()
  return { encabezados: orden.map((i) => t.encabezados[i].toLowerCase()), filas: t.filas.map((f) => orden.map((i) => f[i])) }
}

test('lee S360_NOMINA con los encabezados en otro orden y en minúscula', () => {
  const normal = leerS360Nomina(fx.nomina.tabla)
  const otra = leerS360Nomina(barajar(fx.nomina.tabla))
  assert.ok(normal.ok && otra.ok)
  assert.deepEqual(otra.filas, normal.filas)
  assert.ok(normal.filas.length > 30)
  assert.equal(normal.filas[0].legajo, fx.empleados[0].legajoDestino)
})

test('falta una columna obligatoria → error claro', () => {
  const r = leerS360Nomina({ encabezados: ['Apellido y Nombre', 'Sucursal'], filas: [['X', '01']] })
  assert.ok(!r.ok && r.errores.some((e) => e.codigo === 'COLUMNA_FALTANTE' && e.mensaje.includes('Legajo')))
})

test('el listado trae a Ismael pero no a Brenda (ingreso del mes)', () => {
  const r = leerS360Nomina(fx.nomina.tabla)
  assert.ok(r.ok)
  assert.ok(r.filas.some((f) => f.legajo === '2901'))
  assert.ok(!r.filas.some((f) => f.legajo === '2902'))
})

test('cotejo: sugiere datos para el alta de Ismael, pero Brenda y Pellerano siguen pendientes (nunca se da un alta por hecha)', () => {
  const entrada = leerEntrada(fx.entradaExcel, ctxEntrada())
  assert.ok(entrada.ok)
  const carga = procesarCarga(entrada.filas, ctxCarga())
  const nomina = leerS360Nomina(barajar(fx.nomina.tabla))
  assert.ok(nomina.ok)
  const c = cotejarNomina(nomina, { empleados: fx.empleados, altas: carga.pendientes })
  const ismael = carga.pendientes.find((p) => p.filaOrigen['Legajo'] === '2901')!
  const brenda = carga.pendientes.find((p) => p.filaOrigen['Legajo'] === '2902')!
  assert.equal(c.sugerencias[ismael.id]?.sucursal, '03')
  assert.equal(c.sugerencias[ismael.id]?.ingreso, '2025-03-10')
  assert.equal(c.sugerencias[brenda.id], undefined)
  assert.deepEqual(c.sinConfirmar.sort(), [brenda.id, ismael.id].sort(), 'las dos pasan por confirmación humana')
  assert.ok(c.enListadoNoEnStudio.some((f) => f.legajo === '2901'))
})

test('nunca da bajas: el resultado no tiene bajas y un empleado que falta en el listado no se toca', () => {
  const nomina = leerS360Nomina(fx.nomina.tabla)
  assert.ok(nomina.ok)
  const recortada = { ...nomina, filas: nomina.filas.slice(5) } // 5 empleados activos no aparecen
  const c = cotejarNomina(recortada, { empleados: fx.empleados, altas: [] })
  assert.equal(c.enStudioNoEnListado.length >= 5, true)
  assert.ok(!('bajas' in c))
  assert.ok(fx.empleados.every((e) => e.egreso === null || e.id === fx.empleados[11].id), 'el cotejo no muta los empleados')
})
