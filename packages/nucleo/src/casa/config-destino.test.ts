import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generarGgmReferencia } from '../destinos/__fixtures__/ggm-referencia/generar'
import { ESQUEMAS_SEMILLA } from '../destinos/holistor'
import type { RepoConfig, RepoNomina } from '../puertos/tipos'
import { resolverConfigDestino } from './config-destino'

const fx = generarGgmReferencia()
const config = {
  empresa: async () => fx.empresa,
  mapeos: async () => fx.mapeos,
} as unknown as RepoConfig
const nomina = { empleados: async () => fx.empleados } as unknown as RepoNomina

test('arma la config de destino desde los puertos: legajos por empleado, mapeos sin resolver y políticas de ADR-015', async () => {
  const esquema = ESQUEMAS_SEMILLA[0]
  const cfg = await resolverConfigDestino({ config, nomina }, fx.empresa.id, { esquema })
  assert.equal(cfg.empresaCuit, fx.empresa.cuit)
  assert.equal(cfg.destinoKey, 'destino.holistor')
  assert.equal(cfg.esquema, esquema)
  assert.equal(cfg.mapeos.length, fx.mapeos.length)
  assert.equal(Object.keys(cfg.legajos).length, fx.empleados.length)
  assert.equal(cfg.legajos[fx.empleados[0].id], fx.empleados[0].legajoDestino)
  assert.deepEqual(cfg.politicas, { nomina: { bajas: 'explicitas', desconocidos: 'preguntar' }, reproceso: 'avisar' })
})

test('esquema nulo y reproceso configurable', async () => {
  const cfg = await resolverConfigDestino({ config, nomina }, fx.empresa.id, { esquema: null, reproceso: 'emitir_en_cero' })
  assert.equal(cfg.esquema, null)
  assert.equal(cfg.politicas.reproceso, 'emitir_en_cero')
})
