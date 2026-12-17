// Emisión (D6) sobre el repositorio en memoria: el recorrido que hace la pantalla, con los casos de aceptación de la spec.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crearRepositorio, type Almacen } from './repositorio-memoria'
import { generarGgmReferencia } from '../../packages/nucleo/src/destinos/__fixtures__/ggm-referencia/generar'
import { relojFijo, type AltaPendiente } from '../../packages/nucleo/src/puertos'
import { ESQUEMAS_SEMILLA } from '../../packages/nucleo/src/destinos/holistor'
import { leerXlsx } from '../../packages/nucleo/src/destinos/comun/xlsx-io'
import { decodificarCp1252 } from '../../packages/nucleo/src/destinos/comun/cp1252'
import { aplicarBorrador, calcularBorrador, type PuertosCalculo } from '../../packages/nucleo/src/calculo'
import {
  asegurarMensual, emitir, emitirPorSucursal, HOJAS_RESUMEN, leerContexto, prepararUnidad, sucursalesConFilas, verificarInvariante,
  type ArgsUnidad, type PuertosEmision,
} from '../../packages/nucleo/src/emision'

const fx = generarGgmReferencia()
const reloj = relojFijo('2026-12-16T12:00:00Z')
const C = fx.empresa.id
const P = fx.periodo
const usuario = 'tester'
const [MENSUAL, VAC, FINAL] = fx.liquidaciones.map((l) => l.id)
const XLSX_V1 = ESQUEMAS_SEMILLA.find((e) => e.nombre === 'HOLISTOR_WEB_XLSX')!
const TXT40 = ESQUEMAS_SEMILLA.find((e) => e.nombre === 'HOLISTOR_WEB_TXT40')!

function almacen(): Almacen {
  const datos = new Map<string, string>()
  return {
    leer: <T>(k: string, def: T): T => (datos.has(k) ? (JSON.parse(datos.get(k)!) as T) : def),
    guardar: (k, v) => (datos.set(k, JSON.stringify(v)), true),
    reiniciarTodo: () => (datos.clear(), true),
  }
}
function nuevo() {
  const repo = crearRepositorio(fx, reloj, almacen())
  const pe: PuertosEmision = { config: repo, liquidaciones: repo, nomina: repo, novedades: repo, calculo: repo, emisiones: repo, reloj }
  const pc: PuertosCalculo = { config: repo, nomina: repo, novedades: repo, calculo: repo, reloj }
  return { repo, pe, pc }
}
const args = (liquidacionId: string, extra: Partial<ArgsUnidad> = {}): ArgsUnidad & { companyId: string; periodo: string; usuario: string } =>
  ({ companyId: C, periodo: P, usuario, liquidacionId, sucursales: [], esquema: XLSX_V1, reproceso: 'avisar', ...extra })
const prep = async (pe: PuertosEmision, liq: string, extra: Partial<ArgsUnidad> = {}) => prepararUnidad(await leerContexto(pe, C, P), args(liq, extra))
const codigos = (h: { codigo: string }[]) => h.map((x) => x.codigo)
const cambio = (employeeId: string, concepto: string, valor: number | null) => ({ companyId: C, periodo: P, employeeId, concepto, valor, origen: 'grilla' as const })

async function aplicarCalculo(pc: PuertosCalculo) {
  const c = await calcularBorrador(pc, { companyId: C, periodo: P, usuario })
  assert.ok(c.ok)
  const r = await aplicarBorrador(pc, { companyId: C, periodo: P, corridaId: c.corrida.id, usuario })
  assert.ok(r.ok, r.ok ? '' : r.mensaje)
}

test('INVARIANTE sobre el repositorio: el reparto del fixture no pierde ni duplica nada', async () => {
  const { pe, repo } = nuevo()
  const ctx = await leerContexto(pe, C, P)
  assert.deepEqual(verificarInvariante(await repo.novedadesDelPeriodo(C, P), ctx.reparto), [])
  assert.equal(ctx.reparto.mensualId, MENSUAL)
  assert.deepEqual(ctx.globales, [])
})

test('la Mensual se crea sola con el primer guardado del período si no existe', async () => {
  const { pe, repo } = nuevo()
  await repo.quitarLiquidacion(C, P, MENSUAL)
  assert.equal((await repo.liquidaciones(C, P)).some((l) => l.tipo === 'mensual'), false)
  const todas = await asegurarMensual(pe, C, P)
  assert.equal(todas.filter((l) => l.tipo === 'mensual').length, 1)
  assert.equal((await repo.liquidaciones(C, P)).filter((l) => l.tipo === 'mensual' && l.orden === 1).length, 1)
  await asegurarMensual(pe, C, P) // idempotente
  assert.equal((await repo.liquidaciones(C, P)).filter((l) => l.tipo === 'mensual').length, 1)
})

test('Mensual: emite el xlsx con todos los empleados con novedades y registra la emisión con el resumen', async () => {
  const { pe, repo } = nuevo()
  const r = await emitir(pe, args(MENSUAL))
  assert.ok(r.ok)
  const g = r.generada
  assert.match(g.archivo.nombre, /^HOLISTOR_30000000000_2026-12_mensual1_v1\.xlsx$/)
  assert.equal(g.emision.version, 1)
  assert.equal(g.emision.estado, 'vigente')
  assert.equal(g.emision.sha256, g.archivo.sha256)
  assert.equal(g.emision.creadaEn, '2026-12-16T12:00:00.000Z')
  assert.equal(g.emision.resumen?.length, 6)
  assert.ok(g.guia === null, 'la guía de configuración es solo para ancho fijo')
  const emisiones = await repo.emisiones(C, P)
  assert.equal(emisiones.length, 1)
  // Mismas entradas y mismo reloj → mismo archivo (sin azar ni hora real adentro).
  const otra = nuevo()
  const r2 = await emitir(otra.pe, args(MENSUAL))
  assert.ok(r2.ok)
  assert.equal(r2.generada.archivo.sha256, g.archivo.sha256)
  assert.equal(r2.generada.resumen.sha256, g.resumen.sha256)
})

test('liquidación final: el egreso del mes sale en su propia liquidación con todos sus conceptos; la Mensual no lo repite', async () => {
  const { pe } = nuevo()
  const egreso = fx.asignaciones.find((a) => a.concepto === null)!.employeeId
  const fin = await prep(pe, FINAL)
  assert.equal(fin.bloqueada, false)
  assert.deepEqual([...new Set(fin.filas.map((f) => f.employeeId))], [egreso])
  const mensual = await prep(pe, MENSUAL)
  assert.ok(!mensual.filas.some((f) => f.employeeId === egreso), 'el egreso no está en la Mensual')
  const total = fx.novedades.filter((n) => n.employeeId === egreso && ['HE_50', 'HE_100', 'COMISION', 'FALTAS_INJ', 'PRESENTISMO'].includes(n.concepto)).length
  assert.equal(fin.filas.length, total)
})

test('Vacaciones (2 empleados): VAC_DIAS no viaja a Holistor, así que sola no tiene filas; con VAC_IMP calculado y marcado, emite a los 2', async () => {
  const { pe, pc, repo } = nuevo()
  const vacio = await prep(pe, VAC)
  assert.equal(vacio.bloqueada, true)
  assert.ok(codigos(vacio.hallazgos).includes('SIN_FILAS'))

  await aplicarCalculo(pc)
  const empleadosVac = [...new Set(fx.asignaciones.filter((a) => a.liquidacionId === VAC).map((a) => a.employeeId))]
  assert.equal(empleadosVac.length, 2)
  for (const e of empleadosVac) {
    assert.ok((await repo.novedadesDelPeriodo(C, P)).some((n) => n.employeeId === e && n.concepto === 'VAC_IMP' && n.origen === 'calculo'), 'VAC_IMP calculado')
    await repo.marcarAsignacion(C, P, { liquidacionId: VAC, employeeId: e, concepto: 'VAC_IMP' })
  }
  const r = await emitir(pe, args(VAC))
  assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.preparacion.hallazgos))
  assert.deepEqual([...new Set(r.generada.preparacion.filas.map((f) => f.employeeId))].sort(), [...empleadosVac].sort())
  assert.ok(r.generada.preparacion.filas.every((f) => f.concepto === 'VAC_IMP'))
  // y esos importes ya no están en la Mensual
  const mensual = await prep(pe, MENSUAL)
  assert.ok(!mensual.filas.some((f) => f.concepto === 'VAC_IMP' && empleadosVac.includes(f.employeeId)))
  assert.deepEqual(verificarInvariante(await repo.novedadesDelPeriodo(C, P), (await leerContexto(pe, C, P)).reparto), [])
})

test('uno por sucursal: 9 archivos independientes; entre todos suman las filas de la Mensual completa', async () => {
  const { pe } = nuevo()
  const ctx = await leerContexto(pe, C, P)
  assert.equal(sucursalesConFilas(ctx, MENSUAL).length, 9)
  const todos = await emitirPorSucursal(pe, args(MENSUAL))
  assert.equal(todos.length, 9)
  assert.ok(todos.every((x) => x.resultado.ok))
  const nombres = todos.map((x) => (x.resultado.ok ? x.resultado.generada.archivo.nombre : ''))
  for (const s of fx.sucursales) assert.ok(nombres.some((n) => n.includes(`_suc${s.codigo}_`)), `falta el de la sucursal ${s.codigo}`)
  const suma = todos.reduce((n, x) => n + (x.resultado.ok ? x.resultado.generada.preparacion.filas.length : 0), 0)
  assert.equal(suma, (await prep(pe, MENSUAL)).filas.length)
  // cada archivo trae solo empleados de su sucursal
  for (const x of todos) {
    assert.ok(x.resultado.ok)
    const delaSucursal = new Set(fx.empleados.filter((e) => e.sucursal === x.sucursal).map((e) => e.id))
    assert.ok(x.resultado.generada.preparacion.filas.every((f) => delaSucursal.has(f.employeeId)))
  }
})

test('un concepto en dos liquidaciones es bloqueante para todas las unidades, y emitir se niega', async () => {
  const { pe, repo } = nuevo()
  const a = fx.asignaciones.find((x) => x.liquidacionId === VAC)!
  await repo.marcarAsignacion(C, P, { liquidacionId: FINAL, employeeId: a.employeeId, concepto: a.concepto })
  const p = await prep(pe, MENSUAL)
  assert.equal(p.bloqueada, true)
  assert.ok(codigos(p.hallazgos).includes('CONCEPTO_EN_DOS_LIQUIDACIONES'))
  const r = await emitir(pe, args(MENSUAL))
  assert.equal(r.ok, false)
  assert.equal((await repo.emisiones(C, P)).length, 0, 'no se registró nada')
  // se corrige la marca y vuelve a andar
  await repo.desmarcarAsignacion(C, P, { liquidacionId: FINAL, employeeId: a.employeeId, concepto: a.concepto })
  assert.equal((await prep(pe, MENSUAL)).bloqueada, false)
})

test('asignación inválida: se borra la liquidación de Vacaciones y sus novedades vuelven a la Mensual con aviso en el resumen', async () => {
  const { pe, pc, repo } = nuevo()
  await aplicarCalculo(pc)
  const e = fx.asignaciones.find((x) => x.liquidacionId === VAC)!.employeeId
  await repo.marcarAsignacion(C, P, { liquidacionId: VAC, employeeId: e, concepto: 'VAC_IMP' })
  const antes = await prep(pe, MENSUAL)
  assert.ok(!antes.filas.some((f) => f.employeeId === e && f.concepto === 'VAC_IMP'))
  await repo.quitarLiquidacion(C, P, VAC)
  const despues = await prep(pe, MENSUAL)
  assert.ok(despues.filas.some((f) => f.employeeId === e && f.concepto === 'VAC_IMP'), 'la novedad no se pierde: vuelve a la Mensual')
  const aviso = despues.hallazgos.filter((h) => h.codigo === 'ASIGNACION_INVALIDA' && h.employeeId === e)
  assert.ok(aviso.length > 0 && aviso.every((h) => h.severidad === 'aviso'))
  assert.equal(despues.bloqueada, false, 'es un aviso, no un bloqueante')
  assert.deepEqual(verificarInvariante(await repo.novedadesDelPeriodo(C, P), (await leerContexto(pe, C, P)).reparto), [])
  // el resumen de esa emisión lo deja escrito
  const r = await emitir(pe, args(MENSUAL))
  assert.ok(r.ok)
  const hallazgos = r.generada.emision.resumen!.find((h) => h.nombre === 'Hallazgos')!.tabla
  assert.ok(hallazgos.filas.some((f) => f[1] === 'ASIGNACION_INVALIDA'))
})

test('alta pendiente: bloquea la emisión hasta resolverla; una alta ya resuelta queda como "resuelto" en Hallazgos', async () => {
  const { pe, repo } = nuevo()
  const alta: AltaPendiente = {
    id: 'alta-1', companyId: C, periodo: P, filaOrigen: {}, numeroFila: 7, legajo: '9999', nombre: 'Persona Inventada', motivo: 'desconocido', candidatos: [],
    novedades: [{ concepto: 'HE_50', valor: 3 }], estado: 'pendiente', resolucion: null,
  }
  await repo.guardarAltasPendientes([alta])
  const p = await prep(pe, MENSUAL)
  assert.equal(p.bloqueada, true)
  assert.ok(codigos(p.hallazgos).includes('ALTA_PENDIENTE'))
  assert.equal((await emitir(pe, args(MENSUAL))).ok, false)
  // se resuelve como lo hace la pantalla: con aplicarResolucionAlta
  const v = await repo.versionDelPeriodo(C, P)
  const ok = await repo.aplicarResolucionAlta({ alta: { ...alta, estado: 'descartada' }, empleadoNuevo: null, alias: [], cambios: [], versionLeida: v })
  assert.ok(ok.ok)
  const r = await emitir(pe, args(MENSUAL))
  assert.ok(r.ok)
  const h = r.generada.emision.resumen!.find((x) => x.nombre === 'Hallazgos')!.tabla
  assert.ok(h.filas.some((f) => f[0] === 'resuelto' && f[1] === 'ALTA_PENDIENTE'))
})

test('cálculo: un borrador con bloqueos frena la emisión; sin aplicar solo avisa; una aplicación parcial avisa', async () => {
  const { pe, pc, repo } = nuevo()
  const e = fx.novedades.find((n) => n.concepto === 'HE_50')!.employeeId
  const atributos = fx.atributos.filter((a) => a.employeeId !== e)
  const sinAtributos = Object.assign(Object.create(repo), { atributos: async () => atributos })
  const q: PuertosCalculo = { ...pc, nomina: sinAtributos }
  const c = await calcularBorrador(q, { companyId: C, periodo: P, usuario })
  assert.ok(c.ok && c.corrida.bloqueos.length > 0)
  const bloqueado = await prep(pe, MENSUAL)
  assert.equal(bloqueado.bloqueada, true)
  assert.ok(codigos(bloqueado.hallazgos).includes('CALCULO_CON_BLOQUEOS'))
  const parcial = await aplicarBorrador(q, { companyId: C, periodo: P, corridaId: c.corrida.id, usuario, parcial: true })
  assert.ok(parcial.ok)
  const luego = await prep(pe, MENSUAL)
  assert.equal(luego.bloqueada, false)
  assert.ok(codigos(luego.hallazgos).includes('CALCULO_PARCIAL'))

  const limpio = nuevo()
  const b = await calcularBorrador(limpio.pc, { companyId: C, periodo: P, usuario })
  assert.ok(b.ok && b.corrida.bloqueos.length === 0)
  const sinAplicar = await prep(limpio.pe, MENSUAL)
  assert.equal(sinAplicar.bloqueada, false)
  assert.ok(codigos(sinAplicar.hallazgos).includes('CALCULO_SIN_APLICAR'))
})

test('reemisión: la anterior queda "reemplazado" y suelta el resumen; el número de emisión sube; sin cambios se avisa', async () => {
  const { pe, repo } = nuevo()
  const r1 = await emitir(pe, args(MENSUAL))
  assert.ok(r1.ok)
  const sin = await prep(pe, MENSUAL)
  assert.ok(codigos(sin.hallazgos).includes('SIN_CAMBIOS'))
  assert.equal(sin.versionEmision, 2)
  const e = fx.novedades.find((n) => n.concepto === 'HE_50')!
  const v = await repo.versionDelPeriodo(C, P)
  assert.ok((await repo.guardarConVersion([cambio(e.employeeId, 'HE_50', e.valor + 1)], v)).ok)
  const r2 = await emitir(pe, args(MENSUAL))
  assert.ok(r2.ok)
  assert.match(r2.generada.archivo.nombre, /_v2\.xlsx$/)
  assert.equal(r2.generada.preparacion.diff.cambiados.length, 1)
  const todas = await repo.emisiones(C, P)
  assert.deepEqual(todas.map((x) => [x.version, x.estado]), [[1, 'reemplazado'], [2, 'vigente']])
  assert.equal(todas[0].resumen, undefined)
  assert.ok(todas[1].resumen)
  // otra unidad (otro esquema no cambia la unidad; otra sucursal sí) no reemplaza a la Mensual
  const suc = await emitir(pe, args(MENSUAL, { sucursales: ['01'] }))
  assert.ok(suc.ok)
  assert.equal((await repo.emisiones(C, P)).filter((x) => x.estado === 'vigente').length, 2)
})

async function conDesaparecido() {
  const t = nuevo()
  const r1 = await emitir(t.pe, args(MENSUAL))
  assert.ok(r1.ok)
  const objetivo = fx.novedades.find((n) => n.concepto === 'COMISION')!
  const v = await t.repo.versionDelPeriodo(C, P)
  assert.ok((await t.repo.guardarConVersion([cambio(objetivo.employeeId, 'COMISION', null)], v)).ok, 'se borra la novedad sembrada')
  return { ...t, objetivo }
}

test('reemisión con un desaparecido sembrado — política avisar: aviso fuerte, el archivo no lo trae', async () => {
  const { pe, objetivo } = await conDesaparecido()
  const r = await emitir(pe, args(MENSUAL, { reproceso: 'avisar' }))
  assert.ok(r.ok)
  const g = r.generada
  assert.equal(g.preparacion.diff.desaparecidos.length, 1)
  assert.equal(g.preparacion.diff.desaparecidos[0].employeeId, objetivo.employeeId)
  assert.ok(g.preparacion.hallazgos.some((h) => h.codigo === 'DESAPARECIDO' && h.severidad === 'aviso' && h.mensaje.startsWith('Aviso fuerte')))
  assert.ok(!g.preparacion.filas.some((f) => f.employeeId === objetivo.employeeId && f.concepto === 'COMISION'))
  const dif = g.emision.resumen!.find((h) => h.nombre === 'Diferencias')!.tabla
  assert.ok(dif.filas.some((f) => f[0] === 'desaparecido' && f[2] === 'COMISION'))
})

test('reemisión con un desaparecido sembrado — política emitir_en_cero: el archivo trae el concepto en 0', async () => {
  const { pe, objetivo } = await conDesaparecido()
  const r = await emitir(pe, args(MENSUAL, { reproceso: 'emitir_en_cero' }))
  assert.ok(r.ok)
  const fila = r.generada.preparacion.filas.find((f) => f.employeeId === objetivo.employeeId && f.concepto === 'COMISION')!
  assert.equal(Number(fila.valor), 0)
  const hoja = leerXlsx(r.generada.archivo.bytes)[0]
  const filas = hoja.celdas.slice(1).filter((c) => c[0]?.valor === fila.legajo && c[1]?.valor === fila.codigo)
  assert.equal(filas.length, 1)
  assert.equal(filas[0][4]?.valor, 0, 'Importe en 0')
  assert.ok(r.generada.preparacion.hallazgos.some((h) => h.codigo === 'DESAPARECIDO_EN_CERO'))
})

test('reemisión con un desaparecido sembrado — política instruir_borrado: no lo emite y deja la instrucción en el resumen', async () => {
  const { pe, objetivo } = await conDesaparecido()
  const r = await emitir(pe, args(MENSUAL, { reproceso: 'instruir_borrado' }))
  assert.ok(r.ok)
  assert.ok(!r.generada.preparacion.filas.some((f) => f.employeeId === objetivo.employeeId && f.concepto === 'COMISION'))
  assert.equal(r.generada.preparacion.instrucciones.length, 1)
  const h = r.generada.emision.resumen!.find((x) => x.nombre === 'Hallazgos')!.tabla
  assert.ok(h.filas.some((f) => f[1] === 'INSTRUIR_BORRADO' && String(f[2]).includes('007000')))
})

test('el resumen es un xlsx con las 6 hojas en orden; Metadatos lleva el sha256 del archivo; Cálculos explica los importes calculados', async () => {
  const { pe, pc } = nuevo()
  await aplicarCalculo(pc)
  const r = await emitir(pe, args(MENSUAL))
  assert.ok(r.ok)
  const g = r.generada
  const hojas = leerXlsx(g.resumen.bytes)
  assert.deepEqual(hojas.map((h) => h.nombre), [...HOJAS_RESUMEN])
  const valores = (n: string) => hojas.find((h) => h.nombre === n)!.celdas.map((f) => f.map((c) => c?.valor ?? null))
  assert.deepEqual(valores('Control')[0].slice(0, 3), ['Legajo', 'Código Holistor', 'Concepto'])
  assert.equal(valores('Control').length - 1, g.preparacion.filas.length)
  const meta = new Map(valores('Metadatos').slice(1).map((f) => [String(f[0]), f[1]]))
  assert.equal(meta.get('sha256 del archivo'), g.archivo.sha256)
  assert.equal(meta.get('Generado por'), usuario)
  assert.equal(meta.get('Fecha'), '2026-12-16T12:00:00.000Z')
  assert.equal(meta.get('Archivo'), g.archivo.nombre)
  assert.equal(meta.get('Esquema'), 'HOLISTOR_WEB_XLSX')
  const calc = valores('Cálculos')
  assert.ok(calc.length > 1, 'hay trazas de los importes calculados')
  assert.ok(calc.slice(1).some((f) => f[3] === 'HE_50_IMP' && typeof f[4] === 'string' && String(f[5]).length > 0 && f[6] !== null))
  assert.ok(valores('Totales').length > 1)
  assert.equal(valores('Diferencias')[1][0], '—', 'primera emisión: no hay con qué comparar')
})

test('una traza de otra liquidación no ensucia el resumen: solo se explican los importes que viajan', async () => {
  const { pe, pc, repo } = nuevo()
  await aplicarCalculo(pc)
  const e = fx.asignaciones.find((x) => x.liquidacionId === VAC)!.employeeId
  await repo.marcarAsignacion(C, P, { liquidacionId: VAC, employeeId: e, concepto: 'VAC_IMP' })
  const r = await emitir(pe, args(MENSUAL))
  assert.ok(r.ok)
  const calc = r.generada.emision.resumen!.find((h) => h.nombre === 'Cálculos')!.tabla
  const legajo = fx.empleados.find((x) => x.id === e)!.legajoDestino
  assert.ok(!calc.filas.some((f) => f[0] === legajo && f[3] === 'VAC_IMP'), 'VAC_IMP de ese empleado no viaja en la Mensual')
})

test('ancho fijo (txt40): emite con la guía de configuración y el resumen, y el archivo mide 40 por renglón con CRLF', async () => {
  const { pe } = nuevo()
  const r = await emitir(pe, args(MENSUAL, { esquema: TXT40 }))
  assert.ok(r.ok)
  assert.ok(r.generada.guia)
  const texto = decodificarCp1252(r.generada.archivo.bytes)
  const renglones = texto.split('\r\n').filter((x) => x !== '')
  assert.equal(renglones.length, r.generada.preparacion.filas.length)
  assert.ok(renglones.every((x) => x.length === 40))
})

test('una unidad inexistente se rechaza con un error claro', async () => {
  const { pe } = nuevo()
  await assert.rejects(() => emitir(pe, args('no-existe')), /no existe/)
})

// --- Correcciones de la revisión ---------------------------------------------------------------------

async function sembrarDesaparecido() {
  const t = nuevo()
  assert.ok((await emitir(t.pe, args(MENSUAL))).ok)
  const objetivo = fx.novedades.find((n) => n.concepto === 'COMISION')!
  const v = await t.repo.versionDelPeriodo(C, P)
  assert.ok((await t.repo.guardarConVersion([cambio(objetivo.employeeId, 'COMISION', null)], v)).ok)
  return { ...t, objetivo }
}
const desaparecidos = (r: Awaited<ReturnType<typeof emitir>>) => (r.ok ? r.generada.preparacion : r.preparacion).diff.desaparecidos.length

test('reproceso repetido — avisar dos veces: el aviso fuerte no se pierde mientras Holistor siga con el valor viejo', async () => {
  const { pe } = await sembrarDesaparecido()
  const r1 = await emitir(pe, args(MENSUAL, { reproceso: 'avisar' }))
  const r2 = await emitir(pe, args(MENSUAL, { reproceso: 'avisar' }))
  assert.equal(desaparecidos(r1), 1)
  assert.equal(desaparecidos(r2), 1, 'sigue avisando')
  assert.ok(r2.ok && r2.generada.preparacion.hallazgos.some((h) => h.codigo === 'DESAPARECIDO'))
})

test('reproceso repetido — instruir_borrado dos veces: la instrucción sigue hasta que se resuelva', async () => {
  const { pe } = await sembrarDesaparecido()
  const r1 = await emitir(pe, args(MENSUAL, { reproceso: 'instruir_borrado' }))
  const r2 = await emitir(pe, args(MENSUAL, { reproceso: 'instruir_borrado' }))
  assert.ok(r1.ok && r2.ok)
  assert.equal(r2.generada.preparacion.instrucciones.length, 1)
})

test('reproceso repetido — avisar y después emitir_en_cero: el cero sale, y la tercera emisión ya no avisa nada', async () => {
  const { pe, objetivo } = await sembrarDesaparecido()
  assert.ok((await emitir(pe, args(MENSUAL, { reproceso: 'avisar' }))).ok)
  const r2 = await emitir(pe, args(MENSUAL, { reproceso: 'emitir_en_cero' }))
  assert.ok(r2.ok)
  const fila = r2.generada.preparacion.filas.find((f) => f.employeeId === objetivo.employeeId && f.concepto === 'COMISION')
  assert.ok(fila && Number(fila.valor) === 0, 'el valor viejo se pisa con 0')
  const r3 = await emitir(pe, args(MENSUAL, { reproceso: 'avisar' }))
  assert.equal(desaparecidos(r3), 0, 'ya se resolvió: no hay nada que arrastrar')
})

test('reproceso repetido — emitir_en_cero dos veces: la segunda no vuelve a emitir el 0 como desaparecido', async () => {
  const { pe } = await sembrarDesaparecido()
  assert.ok((await emitir(pe, args(MENSUAL, { reproceso: 'emitir_en_cero' }))).ok)
  const r2 = await emitir(pe, args(MENSUAL, { reproceso: 'emitir_en_cero' }))
  assert.equal(desaparecidos(r2), 0)
  assert.ok(r2.ok && !r2.generada.preparacion.hallazgos.some((h) => h.codigo.startsWith('DESAPARECIDO')))
})

test('si el concepto vuelve a tener valor, deja de arrastrarse', async () => {
  const { pe, repo, objetivo } = await sembrarDesaparecido()
  assert.ok((await emitir(pe, args(MENSUAL))).ok)
  const v = await repo.versionDelPeriodo(C, P)
  assert.ok((await repo.guardarConVersion([cambio(objetivo.employeeId, 'COMISION', 123)], v)).ok)
  const r = await emitir(pe, args(MENSUAL))
  assert.equal(desaparecidos(r), 0)
  assert.equal((r.ok ? r.generada.preparacion : r.preparacion).arrastrados.length, 0)
})

test('una por sucursal incluye a la que perdió todas sus filas pero tenía emisión vigente', async () => {
  const { pe, repo } = nuevo()
  assert.ok((await emitirPorSucursal(pe, args(MENSUAL))).every((x) => x.resultado.ok))
  const suc = '01'
  const ids = new Set(fx.empleados.filter((e) => e.sucursal === suc).map((e) => e.id))
  const v = await repo.versionDelPeriodo(C, P)
  const borrar = (await repo.novedadesDelPeriodo(C, P)).filter((n) => ids.has(n.employeeId)).map((n) => cambio(n.employeeId, n.concepto, null))
  assert.ok((await repo.guardarConVersion(borrar, v)).ok)
  const ctx = await leerContexto(pe, C, P)
  assert.ok(sucursalesConFilas(ctx, MENSUAL).includes(suc))
  const r = await emitirPorSucursal(pe, args(MENSUAL, { reproceso: 'emitir_en_cero' }))
  const de01 = r.find((x) => x.sucursal === suc)!
  assert.ok(de01.resultado.ok && de01.resultado.generada.preparacion.diff.desaparecidos.length > 0)
})

test('un importe calculado que viaja en la Mensual de un empleado con marcas avisa (no bloquea)', async () => {
  const { pe, pc } = nuevo()
  await aplicarCalculo(pc)
  const p = await prep(pe, MENSUAL)
  const avisos = p.hallazgos.filter((h) => h.codigo === 'CALCULADO_EN_MENSUAL_CON_MARCAS')
  assert.ok(avisos.length > 0 && avisos.every((h) => h.severidad === 'aviso'))
  assert.equal(p.bloqueada, false)
})

test('las liquidaciones, asignaciones y emisiones sobreviven a recargar con el mismo almacén', async () => {
  const al = almacen()
  const repo = crearRepositorio(fx, reloj, al)
  const pe: PuertosEmision = { config: repo, liquidaciones: repo, nomina: repo, novedades: repo, calculo: repo, emisiones: repo, reloj }
  await repo.guardarLiquidacion({ id: 'liq-x', companyId: C, periodo: P, tipo: 'vacaciones', orden: 4, descripcion: 'Extra' })
  await repo.marcarAsignacion(C, P, { liquidacionId: 'liq-x', employeeId: fx.empleados[0].id, concepto: 'COMISION' })
  assert.ok((await emitir(pe, args(MENSUAL))).ok)
  const otro = crearRepositorio(fx, reloj, al)
  assert.ok((await otro.liquidaciones(C, P)).some((l) => l.id === 'liq-x'))
  assert.ok((await otro.asignaciones(C, P)).some((a) => a.liquidacionId === 'liq-x'))
  assert.equal((await otro.emisiones(C, P)).length, 1)
})
