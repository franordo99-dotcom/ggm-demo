import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crearRepositorio, type Almacen } from './repositorio-memoria'
import { generarGgmReferencia } from '../../packages/nucleo/src/destinos/__fixtures__/ggm-referencia/generar'
import { relojFijo } from '../../packages/nucleo/src/puertos'

const fx = generarGgmReferencia()
const reloj = relojFijo('2026-12-16T12:00:00Z')

function almacenEnMemoria(falla = false): Almacen & { datos: Map<string, string> } {
  const datos = new Map<string, string>()
  return {
    datos,
    leer: <T>(k: string, def: T): T => (datos.has(k) ? (JSON.parse(datos.get(k)!) as T) : def),
    guardar: (k, v) => {
      if (falla) return false
      datos.set(k, JSON.stringify(v))
      return true
    },
    reiniciarTodo: () => {
      datos.clear()
      return true
    },
  }
}
const cambio = (employeeId: string, concepto: string, valor: number | null) =>
  ({ companyId: fx.empresa.id, periodo: fx.periodo, employeeId, concepto, valor, origen: 'grilla' as const })

test('lee novedades del fixture y su versión inicial', async () => {
  const repo = crearRepositorio(fx, reloj, almacenEnMemoria())
  assert.equal(await repo.versionDelPeriodo(fx.empresa.id, fx.periodo), 'v1')
  assert.deepEqual(await repo.novedadesDelPeriodo(fx.empresa.id, fx.periodo), fx.novedades)
  assert.equal((await repo.empleados(fx.empresa.id)).length, 38)
  assert.equal((await repo.sucursales(fx.empresa.id)).length, 9)
})

test('guardarConVersion: guarda, sube la versión y persiste', async () => {
  const almacen = almacenEnMemoria()
  const repo = crearRepositorio(fx, reloj, almacen)
  const emp = fx.empleados[0].id
  const r = await repo.guardarConVersion([cambio(emp, 'HE_50', 99)], 'v1')
  assert.deepEqual(r, { ok: true, version: 'v2' })
  const nov = await repo.novedadesDelPeriodo(fx.empresa.id, fx.periodo)
  assert.equal(nov.find((n) => n.employeeId === emp && n.concepto === 'HE_50')?.valor, 99)
  // Una instancia nueva sobre el mismo almacén ve lo guardado (como al recargar la página).
  const otra = crearRepositorio(fx, reloj, almacen)
  assert.equal(await otra.versionDelPeriodo(fx.empresa.id, fx.periodo), 'v2')
  assert.equal((await otra.novedadesDelPeriodo(fx.empresa.id, fx.periodo)).find((n) => n.employeeId === emp && n.concepto === 'HE_50')?.valor, 99)
})

test('guardarConVersion con versión vieja no guarda nada', async () => {
  const repo = crearRepositorio(fx, reloj, almacenEnMemoria())
  const antes = await repo.novedadesDelPeriodo(fx.empresa.id, fx.periodo)
  await repo.guardarConVersion([cambio(fx.empleados[0].id, 'HE_50', 1)], 'v1')
  const r = await repo.guardarConVersion([cambio(fx.empleados[1].id, 'HE_50', 2)], 'v1')
  assert.deepEqual(r, { ok: false, motivo: 'version_desactualizada', versionActual: 'v2' })
  const despues = await repo.novedadesDelPeriodo(fx.empresa.id, fx.periodo)
  assert.equal(despues.length, antes.length)
  assert.equal(despues.find((n) => n.employeeId === fx.empleados[1].id && n.concepto === 'HE_50')?.valor, antes.find((n) => n.employeeId === fx.empleados[1].id && n.concepto === 'HE_50')?.valor)
})

test('valor null borra la novedad y un lote mezclado se rechaza', async () => {
  const repo = crearRepositorio(fx, reloj, almacenEnMemoria())
  const emp = fx.empleados[0].id
  assert.equal((await repo.guardarConVersion([cambio(emp, 'COMISION', null)], 'v1')).ok, true)
  assert.equal((await repo.novedadesDelPeriodo(fx.empresa.id, fx.periodo)).some((n) => n.employeeId === emp && n.concepto === 'COMISION'), false)
  const mezcla = await repo.guardarConVersion([cambio(emp, 'HE_50', 1), { ...cambio(emp, 'HE_50', 1), periodo: '2026-11' }], 'v2')
  assert.equal(mezcla.ok, false)
  assert.equal((await repo.guardarConVersion([], 'v2')).ok, false)
})

test('si el almacén falla, el demo sigue andando en memoria y lo avisa', async () => {
  const repo = crearRepositorio(fx, reloj, almacenEnMemoria(true))
  const r = await repo.guardarConVersion([cambio(fx.empleados[0].id, 'HE_50', 5)], 'v1')
  assert.equal(r.ok, true)
  assert.equal(repo.persistente, false)
})

test('reiniciar vuelve al fixture y borra la copia', async () => {
  const almacen = almacenEnMemoria()
  const repo = crearRepositorio(fx, reloj, almacen)
  let avisos = 0
  repo.suscribir(() => avisos++)
  await repo.guardarConVersion([cambio(fx.empleados[0].id, 'HE_50', 77)], 'v1')
  assert.equal(repo.reiniciar(), true)
  assert.equal(almacen.datos.size, 0)
  assert.equal(await repo.versionDelPeriodo(fx.empresa.id, fx.periodo), 'v1')
  assert.deepEqual(await repo.novedadesDelPeriodo(fx.empresa.id, fx.periodo), fx.novedades)
  assert.equal(avisos, 2)
})

test('registrarEmision deja `reemplazado` a la anterior de la misma unidad', async () => {
  const repo = crearRepositorio(fx, reloj, almacenEnMemoria())
  const unidad = { companyId: fx.empresa.id, periodo: fx.periodo, liquidacion: { id: 'liq-mensual-2026-12', tipo: 'mensual', orden: 1, descripcion: 'Mensual' }, filtro: {} }
  const a = await repo.registrarEmision({ id: 'e1', unidad, nombreArchivo: 'a.xlsx', sha256: 'aa', creadaEn: '' })
  assert.equal(a.creadaEn, '2026-12-16T12:00:00.000Z', 'la fecha sale del reloj inyectado')
  await repo.registrarEmision({ id: 'e2', unidad, nombreArchivo: 'b.xlsx', sha256: 'bb', creadaEn: '' })
  const todas = await repo.emisiones(fx.empresa.id, fx.periodo)
  assert.deepEqual(todas.map((e) => e.estado), ['reemplazado', 'vigente'])
})

test('las lecturas devuelven copias: mutarlas no cambia el repositorio', async () => {
  const repo = crearRepositorio(fx, reloj, almacenEnMemoria())
  const emps = await repo.empleados(fx.empresa.id)
  emps[0].apellidoNombre = 'XXX'
  assert.notEqual((await repo.empleados(fx.empresa.id))[0].apellidoNombre, 'XXX')
})

test('aplicarPlanilla cambia mapeos, legajos y atributos que leen los puertos, deja el evento y reiniciar vuelve al fixture', async () => {
  const almacen = almacenEnMemoria()
  const repo = crearRepositorio(fx, reloj, almacen)
  const mapeos = (await repo.mapeos(fx.empresa.id)).map((m) => (m.concepto === 'COMISION' ? { ...m, codigoHolistor: '007001' } : m))
  const emps = await repo.empleados(fx.empresa.id)
  const estado = {
    mapeos,
    legajos: emps.map((e, i) => ({ legajoInterno: e.legajoInterno, legajoHolistor: i === 0 ? '5001' : e.legajoDestino })),
    atributos: (await repo.atributos(fx.empresa.id)).map((a) => ({ legajoInterno: emps.find((e) => e.id === a.employeeId)!.legajoInterno, clave: a.clave, valor: a.valor, vigenteDesde: a.vigenteDesde })),
  }
  const evento = { usuario: 'u', sha256: 'ab', instante: '2026-12-16T12:00:00.000Z', archivo: 'a.xlsx', resumen: { altas: 0, cambios: 2, iguales: 0 } }
  await repo.aplicarPlanilla(fx.empresa.id, estado, evento)
  assert.equal((await repo.mapeos(fx.empresa.id)).find((m) => m.concepto === 'COMISION')!.codigoHolistor, '007001')
  assert.equal((await repo.empleados(fx.empresa.id))[0].legajoDestino, '5001')
  assert.deepEqual(await repo.eventosPlanilla(fx.empresa.id), [evento])
  // sobrevive a "recargar": un repositorio nuevo sobre el mismo almacén
  const otro = crearRepositorio(fx, reloj, almacen)
  assert.equal((await otro.empleados(fx.empresa.id))[0].legajoDestino, '5001')
  assert.equal(otro.reiniciar(), true)
  assert.equal((await otro.mapeos(fx.empresa.id)).find((m) => m.concepto === 'COMISION')!.codigoHolistor, '007000')
  assert.deepEqual(await otro.eventosPlanilla(fx.empresa.id), [])
})

// --- D4: carga y altas contra el repositorio en memoria ------------------------------------------
import { cargarEntradaExcel, resolverAltaPendiente, registrarBaja, type PuertosNomina } from '../../packages/nucleo/src/nomina/servicio'
import { escribirTablas } from '../../packages/nucleo/src/destinos/comun/xlsx-io'

const puertos = (r: ReturnType<typeof crearRepositorio>): PuertosNomina => ({ nomina: r, novedades: r, config: r })
const base = { companyId: fx.empresa.id, periodo: fx.periodo, empresaCuit: fx.empresa.cuit }
const excelFixture = () => escribirTablas([{ nombre: 'Novedades', tabla: fx.entradaExcel }])

test('cargar el Excel: 2 pendientes persistidas, novedades iguales sin cambios y nadie de baja', async () => {
  const almacen = almacenEnMemoria()
  const repo = crearRepositorio(fx, reloj, almacen)
  const v0 = await repo.versionDelPeriodo(fx.empresa.id, fx.periodo)
  const r = await cargarEntradaExcel(puertos(repo), { ...base, bytes: excelFixture() })
  assert.ok(r.ok && r.resumen.pendientesNuevas === 2 && r.resumen.celdasIguales === fx.novedades.length)
  assert.equal(await repo.versionDelPeriodo(fx.empresa.id, fx.periodo), v0, 'sin cambios de novedades no sube la versión')
  assert.equal((await repo.empleados(fx.empresa.id)).length, fx.empleados.length)
  // Recargar desde el almacén (como al reabrir el HTML).
  const otra = crearRepositorio(fx, reloj, almacen)
  const altas = await otra.altasPendientes(fx.empresa.id, fx.periodo)
  assert.equal(altas.filter((a) => a.estado === 'pendiente').length, 2)
})

test('un Excel con un valor distinto cambia solo esa novedad y sube la versión', async () => {
  const repo = crearRepositorio(fx, reloj, almacenEnMemoria())
  const t = { ...fx.entradaExcel, filas: fx.entradaExcel.filas.map((f) => [...f]) }
  const col = t.encabezados.indexOf('Hs. extras 50 %')
  t.filas[0][col] = 99
  const r = await cargarEntradaExcel(puertos(repo), { ...base, bytes: escribirTablas([{ nombre: 'Novedades', tabla: t }]) })
  assert.ok(r.ok && r.resumen.celdasModificadas + r.resumen.celdasNuevas === 1)
  const nov = await repo.novedadesDelPeriodo(fx.empresa.id, fx.periodo)
  assert.equal(nov.find((n) => n.employeeId === fx.empleados[0].id && n.concepto === 'HE_50')?.valor, 99)
})

test('alta: el empleado y sus novedades se guardan juntos, sobreviven a la recarga y "reiniciar" los borra', async () => {
  const almacen = almacenEnMemoria()
  const repo = crearRepositorio(fx, reloj, almacen)
  await cargarEntradaExcel(puertos(repo), { ...base, bytes: excelFixture() })
  const ismael = (await repo.altasPendientes(fx.empresa.id, fx.periodo)).find((a) => a.filaOrigen['Legajo'] === '2901')!
  const r = await resolverAltaPendiente(puertos(repo), { ...base, altaId: ismael.id, accion: { tipo: 'alta', legajoHolistor: '2901', apellidoNombre: 'Pellerano Quiroz, Ismael', sucursal: '03', ingreso: '2025-03-10' } })
  assert.ok(r.ok)
  const otra = crearRepositorio(fx, reloj, almacen)
  const emps = await otra.empleados(fx.empresa.id)
  const nuevo = emps.find((e) => e.legajoDestino === '2901')!
  assert.ok(nuevo)
  assert.equal(emps.length, fx.empleados.length + 1)
  assert.equal((await otra.novedadesDelPeriodo(fx.empresa.id, fx.periodo)).filter((n) => n.employeeId === nuevo.id).length, ismael.novedades.length)
  otra.reiniciar()
  assert.equal((await otra.empleados(fx.empresa.id)).length, fx.empleados.length)
  assert.equal((await otra.altasPendientes(fx.empresa.id, fx.periodo)).length, 0)
})

test('resolver con la versión desactualizada no cambia nada (todo o nada)', async () => {
  const repo = crearRepositorio(fx, reloj, almacenEnMemoria())
  await cargarEntradaExcel(puertos(repo), { ...base, bytes: excelFixture() })
  const alta = (await repo.altasPendientes(fx.empresa.id, fx.periodo))[0]
  const r = await repo.aplicarResolucionAlta({ alta: { ...alta, estado: 'descartada' }, empleadoNuevo: null, alias: [], cambios: [], versionLeida: 'v0' })
  assert.ok(!r.ok && r.motivo === 'version_desactualizada')
  assert.equal((await repo.altasPendientes(fx.empresa.id, fx.periodo)).filter((a) => a.estado === 'pendiente').length, 2)
})

test('baja explícita: queda el egreso, solo de ese empleado', async () => {
  const repo = crearRepositorio(fx, reloj, almacenEnMemoria())
  const e = fx.empleados[0]
  const r = await registrarBaja(puertos(repo), { companyId: fx.empresa.id, employeeId: e.id, fecha: '2026-12-20' })
  assert.ok(r.ok)
  const emps = await repo.empleados(fx.empresa.id)
  assert.equal(emps.find((x) => x.id === e.id)?.egreso, '2026-12-20')
  assert.equal(emps.filter((x) => x.egreso !== null).length, 2)
})

test('guardarAltasPendientes no degrada una alta ya resuelta', async () => {
  const repo = crearRepositorio(fx, reloj, almacenEnMemoria())
  await cargarEntradaExcel(puertos(repo), { ...base, bytes: excelFixture() })
  const alta = (await repo.altasPendientes(fx.empresa.id, fx.periodo))[0]
  await resolverAltaPendiente(puertos(repo), { ...base, altaId: alta.id, accion: { tipo: 'descartar' } })
  await repo.guardarAltasPendientes([alta]) // la versión vieja, pendiente
  assert.equal((await repo.altasPendientes(fx.empresa.id, fx.periodo)).find((a) => a.id === alta.id)?.estado, 'descartada')
})

test('esquemas: rigen las semillas y una versión nueva se suma sin pisar la anterior; sobrevive a reabrir', async () => {
  const almacen = almacenEnMemoria()
  const repo = crearRepositorio(fx, reloj, almacen)
  const antes = await repo.esquemas()
  assert.deepEqual(antes.map((e) => `${e.nombre} v${e.version}`), ['HOLISTOR_WEB_XLSX v1', 'HOLISTOR_WEB_TXT40 v1', 'HOLISTOR_WIN_TXT38 v1'])
  const v2 = { ...structuredClone(antes[0]), version: 2 }
  assert.deepEqual(await repo.guardarVersionEsquema(v2, { creadoEn: '2026-12-17T10:00:00.000Z', usuario: 'demo', cambios: ['x'] }), { ok: true })
  assert.deepEqual(await repo.guardarVersionEsquema(v2, { creadoEn: 'x', usuario: 'demo', cambios: [] }), { ok: false, motivo: 'version_no_consecutiva', versionVigente: 2 })
  assert.deepEqual(await repo.guardarVersionEsquema({ ...v2, version: 5 }, { creadoEn: 'x', usuario: 'demo', cambios: [] }), { ok: false, motivo: 'version_no_consecutiva', versionVigente: 2 })
  const reabierto = crearRepositorio(fx, reloj, almacen)
  assert.equal((await reabierto.esquemas()).length, 4)
  assert.deepEqual((await reabierto.registrosEsquema()).map((r) => [r.nombre, r.version, r.usuario]), [['HOLISTOR_WEB_XLSX', 2, 'demo']])
  reabierto.reiniciar()
  assert.equal((await reabierto.esquemas()).length, 3)
})

test('explicaciones del comparador: persisten al reabrir, se acotan por período, descartan las vacías y "Reiniciar" las borra', async () => {
  const almacen = almacenEnMemoria()
  const repo = crearRepositorio(fx, reloj, almacen)
  const c = fx.empresa.id
  assert.deepEqual(await repo.explicacionesComparador(c, fx.periodo), {})
  await repo.guardarExplicacionesComparador(c, fx.periodo, { '0001|NETO': 'Ajuste de la auxiliar', '0002|NETO': '   ' })
  assert.deepEqual(await repo.explicacionesComparador(c, fx.periodo), { '0001|NETO': 'Ajuste de la auxiliar' })
  assert.deepEqual(await repo.explicacionesComparador(c, '2026-11'), {})
  const reabierto = crearRepositorio(fx, reloj, almacen)
  assert.deepEqual(await reabierto.explicacionesComparador(c, fx.periodo), { '0001|NETO': 'Ajuste de la auxiliar' })
  let avisos = 0
  reabierto.suscribir(() => avisos++)
  reabierto.reiniciar()
  assert.equal(avisos, 1)
  assert.deepEqual(await reabierto.explicacionesComparador(c, fx.periodo), {})
})
