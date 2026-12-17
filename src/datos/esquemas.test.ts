// Esquemas (D7) sobre el repositorio en memoria: el recorrido de la pantalla. Se propone una v2 desde un xlsx
// observado, se guarda y la emisión con la v2 produce el archivo con el otro orden, sin tocar código.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crearRepositorio, type Almacen } from './repositorio-memoria'
import { generarGgmReferencia } from '../../packages/nucleo/src/destinos/__fixtures__/ggm-referencia/generar'
import { xlsxObservadoEstiloHolistor } from '../../packages/nucleo/src/destinos/__fixtures__/ggm-referencia/xlsx-observado'
import { relojFijo } from '../../packages/nucleo/src/puertos'
import { leerXlsx } from '../../packages/nucleo/src/destinos/comun/xlsx-io'
import { proponerEsquemaDesdeXlsx } from '../../packages/nucleo/src/destinos/comun/esquema-desde-xlsx'
import { guardarNuevaVersionEsquema } from '../../packages/nucleo/src/destinos/comun/esquema-servicio'
import { versionVigente } from '../../packages/nucleo/src/destinos/comun/esquema-version'
import { emitir, type PuertosEmision } from '../../packages/nucleo/src/emision'
import type { DefXlsx } from '../../packages/nucleo/src/destinos/tipos'

const fx = generarGgmReferencia()
const reloj = relojFijo('2026-12-17T12:00:00Z')

function nuevo() {
  const datos = new Map<string, string>()
  const almacen: Almacen = {
    leer: <T>(k: string, def: T): T => (datos.has(k) ? (JSON.parse(datos.get(k)!) as T) : def),
    guardar: (k, v) => (datos.set(k, JSON.stringify(v)), true),
    reiniciarTodo: () => (datos.clear(), true),
  }
  const repo = crearRepositorio(fx, reloj, almacen)
  const pe: PuertosEmision = { config: repo, liquidaciones: repo, nomina: repo, novedades: repo, calculo: repo, emisiones: repo, reloj }
  return { repo, pe }
}

test('propuesta desde el xlsx observado → guardar v2 → emitir con la v2 sale con el orden nuevo; la v1 sigue emitiendo igual', async () => {
  const { repo, pe } = nuevo()
  const v1 = versionVigente(await repo.esquemas(), 'HOLISTOR_WEB_XLSX')!
  const p = proponerEsquemaDesdeXlsx(xlsxObservadoEstiloHolistor(), { base: v1 })
  assert.ok(p.ok)
  const g = await guardarNuevaVersionEsquema({ esquemas: repo, reloj }, { nombre: 'HOLISTOR_WEB_XLSX', tipo: 'xlsx', definicion: p.esquema.definicion, usuario: 'tester' })
  assert.ok(g.ok && g.esquema.version === 2)

  const todas = await repo.esquemas()
  const v2 = versionVigente(todas, 'HOLISTOR_WEB_XLSX')!
  assert.equal(v2.version, 2)
  assert.deepEqual(todas.find((e) => e.nombre === 'HOLISTOR_WEB_XLSX' && e.version === 1), v1, 'la v1 no cambió')

  const args = { companyId: fx.empresa.id, periodo: fx.periodo, usuario: 'tester', liquidacionId: fx.liquidaciones[0].id, sucursales: [], reproceso: 'avisar' as const }
  const r2 = await emitir(pe, { ...args, esquema: v2 })
  assert.ok(r2.ok, r2.ok ? '' : JSON.stringify(r2))
  const hoja2 = leerXlsx(r2.generada.archivo.bytes)[0].celdas
  assert.deepEqual(hoja2[0].map((c) => c!.valor), ['Legajo', 'Conc', 'Importe', 'Cantidad', 'Porcen'])
  const r1 = await emitir(pe, { ...args, esquema: v1, reproceso: 'avisar' })
  assert.ok(r1.ok)
  assert.deepEqual(leerXlsx(r1.generada.archivo.bytes)[0].celdas[0].map((c) => c!.valor), ['Legajo', 'Conc', 'Porcen', 'Cantidad', 'Importe'])
  // Mismo contenido, otro orden: la cantidad de filas de datos es la misma.
  assert.equal(hoja2.length, leerXlsx(r1.generada.archivo.bytes)[0].celdas.length)
  // Porcen como texto en la v2, como en el archivo observado.
  const def = v2.definicion as DefXlsx
  assert.equal(def.columnas.find((c) => c.campo === 'porcentaje')!.celda, 'texto')
})
