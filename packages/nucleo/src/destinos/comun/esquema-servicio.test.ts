import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ESQUEMAS_SEMILLA } from '../holistor/esquemas'
import { relojFijo } from '../../puertos/reloj'
import type { RegistroVersionEsquema, RepoEsquemas } from '../../puertos/tipos'
import type { DefXlsx } from '../tipos'
import { guardarNuevaVersionEsquema } from './esquema-servicio'
import { moverColumnaXlsx, versionVigente, type EsquemaConNombre } from './esquema-version'

function puerto(): RepoEsquemas & { lista: EsquemaConNombre[]; registros: RegistroVersionEsquema[] } {
  const lista: EsquemaConNombre[] = structuredClone(ESQUEMAS_SEMILLA)
  const registros: RegistroVersionEsquema[] = []
  return {
    lista, registros,
    async esquemas() { return structuredClone(lista) },
    async registrosEsquema() { return structuredClone(registros) },
    async guardarVersionEsquema(e, r) {
      const vig = versionVigente(lista, e.nombre)?.version ?? 0
      if (e.version !== vig + 1) return { ok: false, motivo: 'version_no_consecutiva', versionVigente: vig }
      lista.push(structuredClone(e))
      registros.push({ nombre: e.nombre, version: e.version, ...r })
      return { ok: true }
    },
  }
}
const reloj = relojFijo('2026-12-17T10:00:00Z')
const def = () => moverColumnaXlsx(ESQUEMAS_SEMILLA[0].definicion as DefXlsx, 4, -2)

test('guarda la v2 con el reloj inyectado, el usuario y los cambios; la v1 queda intacta', async () => {
  const p = puerto()
  const v1 = JSON.stringify(p.lista[0])
  const r = await guardarNuevaVersionEsquema({ esquemas: p, reloj }, { nombre: 'HOLISTOR_WEB_XLSX', tipo: 'xlsx', definicion: def(), usuario: 'demo' })
  assert.ok(r.ok && r.esquema.version === 2)
  assert.equal(p.lista.length, 4)
  assert.equal(JSON.stringify(p.lista[0]), v1)
  assert.deepEqual(p.registros.map((x) => [x.nombre, x.version, x.creadoEn, x.usuario]), [['HOLISTOR_WEB_XLSX', 2, '2026-12-17T10:00:00.000Z', 'demo']])
  assert.ok(p.registros[0].cambios.some((c) => /orden/i.test(c)))
})

test('inválido o sin cambios: no guarda nada', async () => {
  const p = puerto()
  const malo = def()
  malo.columnas[0].encabezado = ''
  const a = await guardarNuevaVersionEsquema({ esquemas: p, reloj }, { nombre: 'HOLISTOR_WEB_XLSX', tipo: 'xlsx', definicion: malo, usuario: 'demo' })
  const b = await guardarNuevaVersionEsquema({ esquemas: p, reloj }, { nombre: 'HOLISTOR_WEB_XLSX', tipo: 'xlsx', definicion: ESQUEMAS_SEMILLA[0].definicion as DefXlsx, usuario: 'demo' })
  assert.ok(!a.ok && a.motivo === 'invalido')
  assert.ok(!b.ok && b.motivo === 'sin_cambios')
  assert.equal(p.lista.length, 3)
})

test('dos guardados con la misma base: el segundo se rechaza por versión no consecutiva', async () => {
  const p = puerto()
  const lento = { ...p, esquemas: async () => structuredClone(ESQUEMAS_SEMILLA) } // lee el historial viejo
  const primero = await guardarNuevaVersionEsquema({ esquemas: p, reloj }, { nombre: 'HOLISTOR_WEB_XLSX', tipo: 'xlsx', definicion: def(), usuario: 'a' })
  const segundo = await guardarNuevaVersionEsquema({ esquemas: lento as RepoEsquemas, reloj }, { nombre: 'HOLISTOR_WEB_XLSX', tipo: 'xlsx', definicion: { ...def(), hoja: 'Otra' }, usuario: 'b' })
  assert.ok(primero.ok)
  assert.ok(!segundo.ok && segundo.motivo === 'version_no_consecutiva')
  assert.equal(p.lista.filter((e) => e.nombre === 'HOLISTOR_WEB_XLSX').length, 2)
})
