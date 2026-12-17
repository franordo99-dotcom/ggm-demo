// Recorrido completo de punta a punta, sin navegador (DEMO_SPEC §4, D9): encadena D3 → D8 sobre el repositorio en
// memoria con el fixture ggm-referencia, igual que lo hace el usuario en las pantallas.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crearRepositorio, type Almacen } from './repositorio-memoria'
import { generarGgmReferencia } from '../../packages/nucleo/src/destinos/__fixtures__/ggm-referencia/generar'
import { relojFijo } from '../../packages/nucleo/src/puertos'
import { escribirTablas, leerXlsx } from '../../packages/nucleo/src/destinos/comun/xlsx-io'
import { ESQUEMAS_SEMILLA } from '../../packages/nucleo/src/destinos/holistor'
import { crearEventoPlanilla, estadoPlanilla, exportarPlanilla, importarPlanilla, planillaABytes } from '../../packages/nucleo/src/casa/planilla'
import { cargarEntradaExcel, resolverAltaPendiente, type PuertosNomina } from '../../packages/nucleo/src/nomina'
import { aplicarBorrador, calcularBorrador, type PuertosCalculo } from '../../packages/nucleo/src/calculo'
import { HOJAS_RESUMEN, emitir, leerContexto, type PuertosEmision } from '../../packages/nucleo/src/emision'
import { claveExplicacion, compararControles } from '../../packages/nucleo/src/comparador'
import { leerS360ControlXlsx } from '../../packages/nucleo/src/lectores'
import { guardarNuevaVersionEsquema } from '../../packages/nucleo/src/destinos/comun/esquema-servicio'
import { moverColumnaXlsx } from '../../packages/nucleo/src/destinos/comun/esquema-version'
import type { DefXlsx } from '../../packages/nucleo/src/destinos/tipos'
import { ESTADO_INICIAL, evaluarRecorrido, leerEstadoRecorrido } from '../../packages/nucleo/src/recorrido'

const fx = generarGgmReferencia()
const reloj = relojFijo('2026-12-17T12:00:00Z')
const C = fx.empresa.id
const P = fx.periodo
const usuario = 'tester'

function almacen(): Almacen {
  const datos = new Map<string, string>()
  return {
    leer: <T>(k: string, def: T): T => (datos.has(k) ? (JSON.parse(datos.get(k)!) as T) : def),
    guardar: (k, v) => (datos.set(k, JSON.stringify(v)), true),
    reiniciarTodo: () => (datos.clear(), true),
  }
}

const estadoDe = (repo: ReturnType<typeof crearRepositorio>) =>
  leerEstadoRecorrido({ nomina: repo, calculo: repo, emisiones: repo, esquemas: repo, explicaciones: repo }, C, P)

test('recorrido completo D3→D8: plantilla, carga, altas, cálculo, emisión, resumen, comparador y esquema, y el estado de cada paso acompaña', async () => {
  const alm = almacen()
  const repo = crearRepositorio(fx, reloj, alm)
  const pn: PuertosNomina = { nomina: repo, novedades: repo, config: repo }
  const pc: PuertosCalculo = { config: repo, nomina: repo, novedades: repo, calculo: repo, reloj }
  const pe: PuertosEmision = { config: repo, liquidaciones: repo, nomina: repo, novedades: repo, calculo: repo, emisiones: repo, reloj }
  const visitadas = new Set<string>()
  const siguiente = async () => evaluarRecorrido(await estadoDe(repo), visitadas).siguiente?.id ?? null

  // Arranque: lo primero es la plantilla.
  assert.equal(await siguiente(), 'plantilla')

  // D3 · plantilla: la planilla de mapeos exportada se reimporta sin cambios (idempotente) y la plantilla se puede bajar.
  const empleados = await repo.empleados(C)
  const estado = estadoPlanilla(await repo.mapeos(C), empleados, await repo.atributos(C))
  const exportada = exportarPlanilla({ empresaCuit: fx.empresa.cuit, conceptos: await repo.conceptos(), estado })
  const imp = importarPlanilla(planillaABytes(exportada), { empresaCuit: fx.empresa.cuit, conceptos: await repo.conceptos(), actual: estado })
  assert.ok(imp.ok && imp.sinCambios)
  await repo.aplicarPlanilla(C, imp.estadoNuevo, crearEventoPlanilla(imp, usuario, 'planilla.xlsx', reloj))
  visitadas.add('/plantilla')
  assert.equal(await siguiente(), 'carga')

  // D4 · carga: el Excel del fixture deja 2 desconocidos pendientes y no guarda sus novedades.
  const bytes = escribirTablas([{ nombre: 'Novedades', tabla: fx.entradaExcel }])
  const carga = await cargarEntradaExcel(pn, { companyId: C, periodo: P, empresaCuit: fx.empresa.cuit, bytes })
  assert.ok(carga.ok && carga.resumen.pendientesNuevas === 2)
  assert.equal(await siguiente(), 'altas')

  // D4 · altas: las dos se descartan (dar de alta una exige cargar sus atributos por la planilla: ver el test siguiente).
  const pendientes = (await repo.altasPendientes(C, P)).filter((a) => a.estado === 'pendiente')
  for (const alta of pendientes) {
    const r = await resolverAltaPendiente(pn, { companyId: C, periodo: P, altaId: alta.id, accion: { tipo: 'descartar' } })
    assert.ok(r.ok)
  }
  assert.equal((await estadoDe(repo)).altasPendientes, 0)
  assert.equal(await siguiente(), 'calculo')

  // D5 · cálculo: borrador y aplicar.
  const c = await calcularBorrador(pc, { companyId: C, periodo: P, usuario })
  assert.ok(c.ok)
  const ap = await aplicarBorrador(pc, { companyId: C, periodo: P, corridaId: c.corrida.id, usuario })
  assert.ok(ap.ok, ap.ok ? '' : ap.mensaje)
  visitadas.add('/liquidaciones')
  assert.equal(await siguiente(), 'emision')

  // D6 · emisión de la Mensual con su resumen de 6 hojas.
  const XLSX_V1 = ESQUEMAS_SEMILLA.find((e) => e.nombre === 'HOLISTOR_WEB_XLSX')!
  const ctx = await leerContexto(pe, C, P)
  const mensual = ctx.reparto.mensualId
  const em = await emitir(pe, { companyId: C, periodo: P, usuario, liquidacionId: mensual, sucursales: [], esquema: XLSX_V1, reproceso: 'avisar' })
  assert.ok(em.ok, em.ok ? '' : JSON.stringify(em))
  assert.equal(leerXlsx(em.generada.archivo.bytes)[0].nombre, 'Novedades')
  assert.equal(leerXlsx(em.generada.resumen.bytes).length, HOJAS_RESUMEN.length)
  assert.equal(em.generada.emision.resumen?.length, HOJAS_RESUMEN.length)
  assert.equal(await siguiente(), 'comparador')

  // D8 · comparador: real vs. auxiliar vs. emitido; las diferencias de NETO se explican y la explicación persiste.
  const real = leerS360ControlXlsx(escribirTablas([{ nombre: 'S360_CONTROL', tabla: fx.controlPeriodo.real }]))
  const aux = leerS360ControlXlsx(escribirTablas([{ nombre: 'S360_CONTROL', tabla: fx.controlPeriodo.auxiliar }]))
  assert.ok(real.ok && aux.ok)
  const sin = compararControles({ real, auxiliar: aux, emitido: em.generada.emision.filas ?? null, tolerancia: 0.005, explicaciones: {} })
  assert.ok(sin.ok)
  const netoSinExplicar = sin.criterio.netoSinExplicar
  assert.ok(netoSinExplicar > 0, 'el fixture siembra diferencias de NETO')
  const explicaciones = Object.fromEntries(sin.diferencias.filter((d) => d.clave === 'NETO').map((d) => [claveExplicacion(d.legajo, d.clave), 'Diferencia conocida del cálculo auxiliar']))
  await repo.guardarExplicacionesComparador(C, P, explicaciones)
  const reabierto = crearRepositorio(fx, reloj, alm) // como recargar el HTML
  const guardadas = await reabierto.explicacionesComparador(C, P)
  assert.deepEqual(guardadas, explicaciones)
  const con = compararControles({ real, auxiliar: aux, emitido: em.generada.emision.filas ?? null, tolerancia: 0.005, explicaciones: guardadas })
  assert.ok(con.ok && con.criterio.netoSinExplicar === 0)

  // D7 · esquema nuevo (opcional): una versión nueva y un esquema con nombre propio.
  const def = moverColumnaXlsx(XLSX_V1.definicion as DefXlsx, 4, -2)
  assert.ok((await guardarNuevaVersionEsquema({ esquemas: repo, reloj }, { nombre: XLSX_V1.nombre, tipo: 'xlsx', definicion: def, usuario })).ok)
  const propio = await guardarNuevaVersionEsquema({ esquemas: repo, reloj }, { nombre: 'DESTINO_PROPIO_XLSX', tipo: 'xlsx', definicion: def, usuario })
  assert.ok(propio.ok)
  // El esquema nuevo sirve para emitir sin código nuevo (reemisión: la emisión anterior de la unidad queda reemplazada).
  const reem = await emitir(pe, { companyId: C, periodo: P, usuario, liquidacionId: mensual, sucursales: [], esquema: propio.esquema, reproceso: 'avisar' })
  assert.ok(reem.ok, reem.ok ? '' : JSON.stringify(reem.preparacion.hallazgos))
  assert.equal(reem.generada.emision.version, 2)
  assert.equal((await repo.emisiones(C, P)).filter((e) => e.estado === 'vigente').length, 1)

  // Al final el recorrido está completo y el paso opcional también.
  const final = evaluarRecorrido(await estadoDe(crearRepositorio(fx, reloj, alm)), new Set([...visitadas, '/plantilla']))
  assert.equal(final.completo, true)
  assert.equal(final.siguiente, null)
  assert.equal(final.pasos.find((p) => p.id === 'esquemas')!.estado, 'hecho')

  // "Reiniciar demo" vuelve al principio.
  reabierto.reiniciar()
  assert.equal(evaluarRecorrido(await estadoDe(reabierto), []).hechos, 0)
  assert.deepEqual(await estadoDe(reabierto), ESTADO_INICIAL)
})

test('dar de alta un desconocido sin atributos: el cálculo lo bloquea por variable faltante y lo dice (el recorrido guiado avisa)', async () => {
  const repo = crearRepositorio(fx, reloj, almacen())
  const pn: PuertosNomina = { nomina: repo, novedades: repo, config: repo }
  const pc: PuertosCalculo = { config: repo, nomina: repo, novedades: repo, calculo: repo, reloj }
  await cargarEntradaExcel(pn, { companyId: C, periodo: P, empresaCuit: fx.empresa.cuit, bytes: escribirTablas([{ nombre: 'Novedades', tabla: fx.entradaExcel }]) })
  const d0 = fx.desconocidos[0]
  const alta = (await repo.altasPendientes(C, P)).find((a) => a.filaOrigen['Legajo'] === d0.legajo)!
  const r = await resolverAltaPendiente(pn, { companyId: C, periodo: P, altaId: alta.id, accion: { tipo: 'alta', legajoHolistor: d0.legajo, apellidoNombre: d0.apellidoNombre, sucursal: d0.sucursal, ingreso: d0.ingreso } })
  assert.ok(r.ok)
  const c = await calcularBorrador(pc, { companyId: C, periodo: P, usuario })
  assert.ok(c.ok)
  assert.ok(c.corrida.bloqueos.length > 0 && c.corrida.bloqueos.every((b) => b.codigo === 'VARIABLE_FALTANTE'))
  assert.ok(c.corrida.bloqueos.some((b) => b.variable === 'emp.convenio'))
})
