import { test } from 'node:test'
import assert from 'node:assert/strict'
import type {
  AliasCruce, AltaPendiente, CambioNovedad, Empleado, FilaNovedadCanonica, RepoConfig, RepoNomina, RepoNovedades, ResolucionAlta, ResultadoGuardado,
} from '../puertos/tipos'
import { cargarEntradaExcel, registrarBaja, resolverAltaPendiente, type PuertosNomina } from './servicio'
import { escribirTablas } from '../destinos/comun/xlsx-io'
import { fx } from './__helpers__'

// Repositorio mínimo en memoria solo para probar el servicio contra los puertos.
function fake(novedadesIniciales: FilaNovedadCanonica[] = []) {
  let empleados: Empleado[] = structuredClone(fx.empleados)
  const novedades = structuredClone(novedadesIniciales)
  let version = 1
  let altas: AltaPendiente[] = []
  const cruces: AliasCruce[] = []
  const aplicar = (cambios: CambioNovedad[]) => {
    for (const c of cambios) {
      const i = novedades.findIndex((n) => n.employeeId === c.employeeId && n.concepto === c.concepto)
      if (c.valor === null) {
        if (i >= 0) novedades.splice(i, 1)
      } else if (i >= 0) {
        novedades[i] = { ...novedades[i], valor: c.valor, origen: c.origen }
      } else {
        novedades.push({ employeeId: c.employeeId, concepto: c.concepto, valor: c.valor, origen: c.origen })
      }
    }
    version++
  }
  const nomina: RepoNomina = {
    async empleados() { return structuredClone(empleados) },
    async atributos() { return [] },
    async altasPendientes() { return structuredClone(altas) },
    async cruces() { return structuredClone(cruces) },
    async guardarAltasPendientes(nuevas) { for (const a of nuevas) { const i = altas.findIndex((x) => x.id === a.id); if (i >= 0) altas[i] = a; else altas.push(a) } },
    async aplicarResolucionAlta(r: ResolucionAlta): Promise<ResultadoGuardado> {
      if (`v${version}` !== r.versionLeida) return { ok: false, motivo: 'version_desactualizada', versionActual: `v${version}` }
      if (r.empleadoNuevo) empleados.push(r.empleadoNuevo)
      cruces.push(...r.alias)
      altas = altas.map((a) => (a.id === r.alta.id ? r.alta : a))
      aplicar(r.cambios)
      return { ok: true, version: `v${version}` }
    },
    async registrarEgreso(_c, id, fecha) { empleados = empleados.map((e) => (e.id === id ? { ...e, egreso: fecha } : e)) },
  }
  const nov: RepoNovedades = {
    async novedadesDelPeriodo() { return structuredClone(novedades) },
    async versionDelPeriodo() { return `v${version}` },
    async guardarConVersion(cambios, v): Promise<ResultadoGuardado> {
      if (`v${version}` !== v) return { ok: false, motivo: 'version_desactualizada', versionActual: `v${version}` }
      aplicar(cambios)
      return { ok: true, version: `v${version}` }
    },
  }
  const config: Pick<RepoConfig, 'mapeos' | 'conceptos' | 'sucursales'> = {
    async mapeos() { return structuredClone(fx.mapeos) },
    async conceptos() { return structuredClone(fx.conceptos) },
    async sucursales() { return structuredClone(fx.sucursales) },
  }
  const puertos: PuertosNomina = { nomina, novedades: nov, config }
  return { puertos, estado: () => ({ empleados, novedades, altas, cruces, version }) }
}

const excel = () => escribirTablas([{ nombre: 'Novedades', tabla: fx.entradaExcel }])
const base = { companyId: fx.empresa.id, periodo: fx.periodo, empresaCuit: fx.empresa.cuit }

test('cargar el Excel guarda a los conocidos, deja 2 pendientes y no toca a los empleados', async () => {
  const f = fake()
  const r = await cargarEntradaExcel(f.puertos, { ...base, bytes: excel() })
  assert.ok(r.ok)
  assert.equal(r.resumen.pendientesNuevas, 2)
  const e = f.estado()
  assert.equal(e.novedades.length, fx.novedades.length)
  assert.equal(e.altas.length, 2)
  assert.equal(e.empleados.length, fx.empleados.length, 'no se da de alta nadie solo')
  assert.ok(e.empleados.every((x) => x.egreso === null || x.id === fx.empleados[11].id), 'ni se infiere ninguna baja')
  assert.ok(e.novedades.every((n) => fx.empleados.some((x) => x.id === n.employeeId)))
})

test('cargar dos veces no duplica pendientes ni novedades', async () => {
  const f = fake()
  await cargarEntradaExcel(f.puertos, { ...base, bytes: excel() })
  const r2 = await cargarEntradaExcel(f.puertos, { ...base, bytes: excel() })
  assert.ok(r2.ok && r2.resumen.celdasNuevas === 0 && r2.resumen.celdasModificadas === 0)
  assert.equal(f.estado().altas.length, 2)
  assert.equal(f.estado().novedades.length, fx.novedades.length)
})

test('archivo inválido o con errores de formato → no guarda nada', async () => {
  const f = fake()
  const r = await cargarEntradaExcel(f.puertos, { ...base, bytes: new TextEncoder().encode('hola') })
  assert.ok(!r.ok && r.errores[0].codigo === 'NO_ES_XLSX')
  assert.equal(f.estado().version, 1)
})

test('alta: el desconocido pasa a empleado con sus novedades; el cruce siguiente ya lo reconoce', async () => {
  const f = fake()
  await cargarEntradaExcel(f.puertos, { ...base, bytes: excel() })
  const ismael = f.estado().altas.find((a) => a.filaOrigen['Legajo'] === '2901')!
  const r = await resolverAltaPendiente(f.puertos, { ...base, altaId: ismael.id, accion: { tipo: 'alta', legajoHolistor: '2901', apellidoNombre: 'Pellerano Quiroz, Ismael', sucursal: '03', ingreso: '2025-03-10' } })
  assert.ok(r.ok)
  const e = f.estado()
  const nuevo = e.empleados.find((x) => x.legajoDestino === '2901')!
  assert.ok(nuevo)
  assert.equal(e.novedades.filter((n) => n.employeeId === nuevo.id).length, ismael.novedades.length)
  assert.equal(e.altas.find((a) => a.id === ismael.id)?.estado, 'alta')
  const r2 = await cargarEntradaExcel(f.puertos, { ...base, bytes: excel() })
  assert.ok(r2.ok && r2.resumen.pendientesNuevas === 0 && r2.pendientes.length === 1, 'solo queda Brenda')
})

test('asociar y descartar; resolver dos veces falla', async () => {
  const f = fake()
  await cargarEntradaExcel(f.puertos, { ...base, bytes: excel() })
  const [a, b] = f.estado().altas
  const dest = fx.empleados[2]
  const r1 = await resolverAltaPendiente(f.puertos, { ...base, altaId: a.id, accion: { tipo: 'asociar', employeeId: dest.id } })
  assert.ok(r1.ok)
  assert.equal(f.estado().cruces.length > 0, true)
  assert.ok(f.estado().novedades.some((n) => n.employeeId === dest.id && n.origen === 'excel'))
  const r2 = await resolverAltaPendiente(f.puertos, { ...base, altaId: b.id, accion: { tipo: 'descartar' } })
  assert.ok(r2.ok)
  assert.ok(f.estado().altas.every((x) => x.estado !== 'pendiente'))
  const r3 = await resolverAltaPendiente(f.puertos, { ...base, altaId: b.id, accion: { tipo: 'descartar' } })
  assert.ok(!r3.ok)
  const r4 = await resolverAltaPendiente(f.puertos, { ...base, altaId: 'no-existe', accion: { tipo: 'descartar' } })
  assert.ok(!r4.ok && r4.errores[0].codigo === 'ALTA_INEXISTENTE')
})

test('baja explícita: solo cuando alguien la carga, con fecha; las demás quedan activas', async () => {
  const f = fake()
  const e = fx.empleados[0]
  const mala = await registrarBaja(f.puertos, { companyId: fx.empresa.id, employeeId: e.id, fecha: '2000-01-01' })
  assert.ok(!mala.ok)
  const ok = await registrarBaja(f.puertos, { companyId: fx.empresa.id, employeeId: e.id, fecha: '2026-12-20' })
  assert.ok(ok.ok)
  assert.equal(f.estado().empleados.filter((x) => x.egreso !== null).length, 2) // el del fixture + este
})

test('alta con legajo y nombre distintos de los del Excel: re-subir el Excel no la deshace', async () => {
  const f = fake()
  await cargarEntradaExcel(f.puertos, { ...base, bytes: excel() })
  const ismael = f.estado().altas.find((a) => a.filaOrigen['Legajo'] === '2901')!
  const r = await resolverAltaPendiente(f.puertos, { ...base, altaId: ismael.id, accion: { tipo: 'alta', legajoHolistor: '7777', apellidoNombre: 'Otro Nombre Distinto', sucursal: '03', ingreso: '2025-03-10' } })
  assert.ok(r.ok)
  const r2 = await cargarEntradaExcel(f.puertos, { ...base, bytes: excel() })
  assert.ok(r2.ok && r2.resumen.pendientesNuevas === 0)
  assert.equal(f.estado().altas.find((a) => a.id === ismael.id)?.estado, 'alta')
  assert.equal(f.estado().empleados.length, fx.empleados.length + 1)
})
