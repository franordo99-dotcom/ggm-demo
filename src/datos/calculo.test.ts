// Casos de uso de la calculadora (calculo/servicio) sobre el repositorio en memoria: el recorrido que hace la pantalla.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crearRepositorio, type Almacen } from './repositorio-memoria'
import { generarGgmReferencia } from '../../packages/nucleo/src/destinos/__fixtures__/ggm-referencia/generar'
import { relojFijo } from '../../packages/nucleo/src/puertos'
import { escribirTablas } from '../../packages/nucleo/src/destinos/comun/xlsx-io'
import {
  aplicarBorrador, calcularBorrador, calculadoraEjemplo, cargarNovedadAMano, decidirConflicto, descartarBorrador, grabarHistorico, guardarPoliticaHistoria,
  guardarReglaNueva, importarResultadoExcel, previsualizarControl, quitarHistorico, coberturaHistorico, sinVersion, type PuertosCalculo,
} from '../../packages/nucleo/src/calculo'

const fx = generarGgmReferencia()
const reloj = relojFijo('2026-12-16T12:00:00Z')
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
function nuevo() {
  const repo = crearRepositorio(fx, reloj, almacen())
  const p: PuertosCalculo = { config: repo, nomina: repo, novedades: repo, calculo: repo, reloj }
  return { repo, p }
}
const borrador = async (p: PuertosCalculo) => {
  const r = await calcularBorrador(p, { companyId: C, periodo: P, usuario })
  assert.ok(r.ok)
  return r.corrida
}
const novedadesDe = async (repo: ReturnType<typeof nuevo>['repo'], emp: string, concepto: string) =>
  (await repo.novedadesDelPeriodo(C, P)).find((n) => n.employeeId === emp && n.concepto === concepto)

test('calcular deja un borrador y no toca las novedades; aplicar escribe los importes con origen "calculo" y registra el evento', async () => {
  const { repo, p } = nuevo()
  const antes = await repo.novedadesDelPeriodo(C, P)
  const c = await borrador(p)
  assert.equal(c.estado, 'borrador')
  assert.equal(c.id, 'corrida-2026-12-001')
  assert.deepEqual(await repo.novedadesDelPeriodo(C, P), antes, 'el borrador no escribe nada')
  assert.equal(c.bloqueos.length, 0)

  const r = await aplicarBorrador(p, { companyId: C, periodo: P, corridaId: c.id, usuario })
  assert.ok(r.ok, r.ok ? '' : r.mensaje)
  assert.equal(r.corrida.estado, 'aplicada')
  const salidas = c.resultados.filter((x) => x.conceptoSalida)
  assert.ok(salidas.length > 0)
  const ahora = await repo.novedadesDelPeriodo(C, P)
  for (const s of salidas) {
    const n = ahora.find((x) => x.employeeId === s.employeeId && x.concepto === s.conceptoSalida)!
    assert.equal(n.valor, s.valor)
    assert.equal(n.origen, 'calculo')
  }
  assert.equal(r.corrida.aplicacion!.escritos.length, salidas.length)
  assert.ok(r.corrida.aplicacion!.escritos.every((e) => e.trazaId && c.trazas.some((t) => t.id === e.trazaId)), 'cada importe escrito apunta a su traza')
  const eventos = await repo.eventosCalculo(C)
  assert.deepEqual(eventos.map((e) => e.tipo), ['calculo_aplicado'])
  assert.equal(eventos[0].corridaId, c.id)
  assert.equal(eventos[0].en, '2026-12-16T12:00:00.000Z')
  assert.equal(await repo.versionDelPeriodo(C, P), 'v2')
})

test('recalcular después de aplicar da lo mismo y no cambia nada (idempotente), y un borrador viejo queda descartado', async () => {
  const { repo, p } = nuevo()
  const c1 = await borrador(p)
  await aplicarBorrador(p, { companyId: C, periodo: P, corridaId: c1.id, usuario })
  const version = await repo.versionDelPeriodo(C, P)
  const c2 = await borrador(p)
  assert.equal(c2.conflictos.length, 0, 'lo que escribió la corrida anterior no es conflicto')
  const r = await aplicarBorrador(p, { companyId: C, periodo: P, corridaId: c2.id, usuario })
  assert.ok(r.ok)
  assert.equal(await repo.versionDelPeriodo(C, P), version, 'no hubo cambios que guardar')
  const c3 = await borrador(p)
  const c4 = await borrador(p)
  const estados = Object.fromEntries((await repo.corridas(C, P)).map((c) => [c.id, c.estado]))
  assert.equal(estados[c3.id], 'descartada')
  assert.equal(estados[c4.id], 'borrador')
})

test('un borrador desactualizado (cambió una novedad después de calcular) no se aplica', async () => {
  const { repo, p } = nuevo()
  const c = await borrador(p)
  await cargarNovedadAMano({ novedades: repo }, { companyId: C, periodo: P, employeeId: fx.empleados[0].id, concepto: 'HE_50', valor: 30 })
  const r = await aplicarBorrador(p, { companyId: C, periodo: P, corridaId: c.id, usuario })
  assert.ok(!r.ok && r.motivo === 'desactualizada')
})

test('conflicto manual vs. cálculo: bloquea hasta decidir, y la decisión queda registrada', async () => {
  const { repo, p } = nuevo()
  const e = fx.novedades.find((n) => n.concepto === 'HE_50')!.employeeId
  await cargarNovedadAMano({ novedades: repo }, { companyId: C, periodo: P, employeeId: e, concepto: 'HE_50_IMP', valor: 1 })
  const c = await borrador(p)
  assert.equal(c.conflictos.length, 1)
  assert.equal(c.conflictos[0].valorManual, 1)
  const sin = await aplicarBorrador(p, { companyId: C, periodo: P, corridaId: c.id, usuario })
  assert.ok(!sin.ok && sin.motivo === 'conflictos_sin_decidir')

  const d = await decidirConflicto(p, { companyId: C, periodo: P, corridaId: c.id, employeeId: e, concepto: 'HE_50_IMP', elegido: 'manual', usuario })
  assert.ok(d.ok)
  assert.equal(d.corrida.decisiones.length, 1)
  assert.equal(d.corrida.decisiones[0].elegido, 'manual')
  const ok = await aplicarBorrador(p, { companyId: C, periodo: P, corridaId: c.id, usuario })
  assert.ok(ok.ok)
  const n = await novedadesDe(repo, e, 'HE_50_IMP')
  assert.equal(n!.valor, 1, 'ganó lo cargado a mano')
  assert.equal(n!.origen, 'grilla')
  assert.deepEqual((await repo.eventosCalculo(C)).map((x) => x.tipo), ['conflicto_decidido', 'calculo_aplicado'])
  assert.ok(ok.corrida.decisiones[0].en)
})

test('conflicto resuelto a favor del cálculo: pisa el valor manual y la próxima corrida ya no lo ve como conflicto', async () => {
  const { repo, p } = nuevo()
  const e = fx.novedades.find((n) => n.concepto === 'HE_50')!.employeeId
  await cargarNovedadAMano({ novedades: repo }, { companyId: C, periodo: P, employeeId: e, concepto: 'HE_50_IMP', valor: 1 })
  const c = await borrador(p)
  await decidirConflicto(p, { companyId: C, periodo: P, corridaId: c.id, employeeId: e, concepto: 'HE_50_IMP', elegido: 'calculo', usuario })
  assert.ok((await aplicarBorrador(p, { companyId: C, periodo: P, corridaId: c.id, usuario })).ok)
  const n = await novedadesDe(repo, e, 'HE_50_IMP')
  assert.equal(n!.valor, c.conflictos[0].valorCalculo)
  assert.equal(n!.origen, 'calculo')
  assert.equal((await borrador(p)).conflictos.length, 0)
})

test('decidir un conflicto que no existe, o descartar algo que no es borrador, es error y no cambia nada', async () => {
  const { p } = nuevo()
  const c = await borrador(p)
  assert.ok(!(await decidirConflicto(p, { companyId: C, periodo: P, corridaId: c.id, employeeId: 'x', concepto: 'Y', elegido: 'manual', usuario })).ok)
  assert.ok((await descartarBorrador(p, { companyId: C, periodo: P, corridaId: c.id, usuario })).ok)
  assert.ok(!(await descartarBorrador(p, { companyId: C, periodo: P, corridaId: c.id, usuario })).ok)
  assert.ok(!(await aplicarBorrador(p, { companyId: C, periodo: P, corridaId: c.id, usuario })).ok)
})

test('si una novedad desaparece, el importe que había escrito el cálculo se retira en la próxima aplicación', async () => {
  const { repo, p } = nuevo()
  const e = fx.novedades.find((n) => n.concepto === 'HE_50')!.employeeId
  const c1 = await borrador(p)
  await aplicarBorrador(p, { companyId: C, periodo: P, corridaId: c1.id, usuario })
  assert.ok(await novedadesDe(repo, e, 'HE_50_IMP'))
  await repo.guardarConVersion([{ companyId: C, periodo: P, employeeId: e, concepto: 'HE_50', valor: null, origen: 'grilla' }], await repo.versionDelPeriodo(C, P))
  const c2 = await borrador(p)
  const r = await aplicarBorrador(p, { companyId: C, periodo: P, corridaId: c2.id, usuario })
  assert.ok(r.ok)
  assert.equal(r.corrida.aplicacion!.retirados.length, 1)
  assert.equal(await novedadesDe(repo, e, 'HE_50_IMP'), undefined)
})

test('bloqueos: no se aplica la corrida entera, pero se puede aplicar solo lo calculable dejando constancia', async () => {
  const { repo, p } = nuevo()
  // Un empleado con novedad de horas extra pero sin atributos (como un alta recién hecha en D4).
  const e = fx.novedades.find((n) => n.concepto === 'HE_50')!.employeeId
  const atributos = fx.atributos.filter((a) => a.employeeId !== e)
  const repoSinAtributos = Object.assign(Object.create(repo), { atributos: async () => atributos })
  const q: PuertosCalculo = { ...p, nomina: repoSinAtributos }
  const c = await calcularBorrador(q, { companyId: C, periodo: P, usuario })
  assert.ok(c.ok && c.corrida.bloqueos.length > 0)
  assert.ok(c.corrida.bloqueos.every((b) => b.employeeId === e))
  const estricta = await aplicarBorrador(q, { companyId: C, periodo: P, corridaId: c.corrida.id, usuario })
  assert.ok(!estricta.ok && estricta.motivo === 'bloqueos')
  const parcial = await aplicarBorrador(q, { companyId: C, periodo: P, corridaId: c.corrida.id, usuario, parcial: true })
  assert.ok(parcial.ok)
  assert.equal(parcial.corrida.aplicacion!.parcial, true)
  assert.deepEqual(parcial.corrida.aplicacion!.excluidosPorBloqueo, [e])
  assert.equal(await novedadesDe(repo, e, 'HE_50_IMP'), undefined)
  assert.ok((await repo.novedadesDelPeriodo(C, P)).some((n) => n.concepto === 'HE_50_IMP' && n.origen === 'calculo'))
})

test('reglas: una con expresión peligrosa no se guarda; una válida entra como versión nueva y cambia los importes', async () => {
  const { repo, p } = nuevo()
  const base = (await repo.reglas(C)).find((r) => r.clave === 'HE50_IMPORTE')!
  const sinV = sinVersion(base)
  const mala = await guardarReglaNueva(p, { companyId: C, usuario, regla: { ...sinV, expresion: 'eval("1")' } })
  assert.ok(!mala.ok && mala.errores[0].campo === 'expresion' && /no está permitida/.test(mala.errores[0].mensaje))
  assert.equal((await repo.reglas(C)).filter((r) => r.clave === 'HE50_IMPORTE').length, 1, 'no se guardó nada')
  const buena = await guardarReglaNueva(p, { companyId: C, usuario, regla: { ...sinV, expresion: 'emp.remuneracion / 200 * 2 * nov.HE_50' } })
  assert.ok(buena.ok && buena.regla.version === 2)
  const c = await borrador(p)
  assert.ok(c.trazas.filter((t) => t.regla === 'HE50_IMPORTE').every((t) => t.version === 2))
  assert.ok((await repo.eventosCalculo(C)).some((e) => e.tipo === 'regla_guardada'))
  const ciclo = await guardarReglaNueva(p, { companyId: C, usuario, regla: { ...(await repo.reglas(C)).find((r) => r.clave === 'VALOR_DIA')!, expresion: 'calc.LLEGADAS_TARDE + 1' } })
  assert.ok(!ciclo.ok && ciclo.configuracion[0].codigo === 'CICLO_REGLAS')
})

test('importar_resultado de punta a punta: regla nueva, Excel de la calculadora, corrida con traza por archivo, fila y celda', async () => {
  const { repo, p } = nuevo()
  const tarde = (await repo.reglas(C)).find((r) => r.clave === 'LLEGADAS_TARDE')!
  const sinV = sinVersion(tarde)
  // La fórmula deja de escribir DESC_TARDE y lo pasa a escribir el Excel del estudio.
  assert.ok((await guardarReglaNueva(p, { companyId: C, usuario, regla: { ...sinV, activa: false } })).ok)
  const imp = await guardarReglaNueva(p, {
    companyId: C, usuario,
    regla: { clave: 'DESC_TARDE_ESTUDIO', tipo: 'importar_resultado', vigenteDesde: P, activa: true, conceptoSalida: 'DESC_TARDE', condicion: null, expresion: '', redondeo: { decimales: 2, modo: 'half_up' }, importar: { hoja: null, encabezadoLegajo: 'Legajo', encabezadoValor: 'Descuento tarde' } },
  })
  assert.ok(imp.ok, imp.ok ? '' : JSON.stringify(imp.errores))
  const rem = (id: string) => String(fx.atributos.filter((a) => a.employeeId === id && a.clave === 'remuneracion').sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde))[0].valor)
  const bytes = escribirTablas([{ nombre: 'Calculadora', tabla: calculadoraEjemplo({ periodo: P, empleados: fx.empleados, novedades: fx.novedades, remuneracion: rem }) }])
  const i = await importarResultadoExcel(p, { companyId: C, periodo: P, reglaClave: 'DESC_TARDE_ESTUDIO', nombreArchivo: 'calculadora-estudio.xlsx', bytes, usuario })
  assert.ok(i.ok)
  const c = await borrador(p)
  assert.equal(c.bloqueos.length, 0)
  const importados = c.trazas.filter((t) => t.regla === 'DESC_TARDE_ESTUDIO')
  assert.equal(importados.length, i.filas)
  const t = importados[0]
  assert.equal(t.variables[0].fuente.tipo, 'importado')
  assert.ok(t.variables[0].fuente.tipo === 'importado' && /^C\d+$/.test(t.variables[0].fuente.celda) && t.variables[0].fuente.hoja === 'Calculadora' && t.variables[0].fuente.archivo === 'calculadora-estudio.xlsx' && t.variables[0].fuente.sha256.length === 64)
  // Sin LLEGADAS_TARDE (desactivada) no hay doble escritura de DESC_TARDE.
  assert.ok(!c.resultados.some((r) => r.regla === 'LLEGADAS_TARDE'))
  // Un archivo que no es xlsx no rompe nada.
  const mal = await importarResultadoExcel(p, { companyId: C, periodo: P, reglaClave: 'DESC_TARDE_ESTUDIO', nombreArchivo: 'x.xlsx', bytes: new TextEncoder().encode('no'), usuario })
  assert.ok(!mal.ok)
})

test('si la fórmula y la importación escriben el mismo concepto a la vez, la corrida lo marca como SALIDA_DUPLICADA', async () => {
  const { p } = nuevo()
  const imp = await guardarReglaNueva(p, {
    companyId: C, usuario,
    regla: { clave: 'DESC_TARDE_ESTUDIO', tipo: 'importar_resultado', vigenteDesde: P, activa: true, conceptoSalida: 'DESC_TARDE', condicion: null, expresion: '', redondeo: { decimales: 2, modo: 'half_up' }, importar: { hoja: null, encabezadoLegajo: 'Legajo', encabezadoValor: 'Descuento tarde' } },
  })
  assert.ok(imp.ok)
  const rem = (id: string) => String(fx.atributos.filter((a) => a.employeeId === id && a.clave === 'remuneracion').sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde))[0].valor)
  const bytes = escribirTablas([{ nombre: 'C', tabla: calculadoraEjemplo({ periodo: P, empleados: fx.empleados, novedades: fx.novedades, remuneracion: rem }) }])
  assert.ok((await importarResultadoExcel(p, { companyId: C, periodo: P, reglaClave: 'DESC_TARDE_ESTUDIO', nombreArchivo: 'c.xlsx', bytes, usuario })).ok)
  const c = await borrador(p)
  assert.ok(c.bloqueos.some((b) => b.codigo === 'SALIDA_DUPLICADA'))
})

// --- histórico ---------------------------------------------------------------------------------------------

const xlsxControl = (periodo: string) => escribirTablas([{ nombre: 'S360_CONTROL', tabla: fx.controlesHistoricos.find((c) => c.periodo === periodo)!.tabla }])
async function cargarArchivos(p: PuertosCalculo, periodos: string[]) {
  const previews = []
  for (const per of periodos) previews.push(await previsualizarControl(p, { companyId: C, nombre: `S360_CONTROL_${per}.xlsx`, bytes: xlsxControl(per) }))
  return previews
}
const cobertura = async (repo: ReturnType<typeof nuevo>['repo']) =>
  coberturaHistorico({ empleados: await repo.empleados(C), periodo: P, n: 6, clave: 'COMISION', bases: await repo.bases(C), archivos: await repo.archivosHistorico(C) })

test('histórico: vaciar y cargar los 6 S360_CONTROL detecta el período de cada archivo y deja la cobertura completa', async () => {
  const { repo, p } = nuevo()
  await quitarHistorico(p, { companyId: C, periodos: fx.periodosHistoricos, usuario })
  assert.equal((await repo.bases(C)).length, 0)
  assert.equal((await cobertura(repo)).completa, false)

  const previews = await cargarArchivos(p, fx.periodosHistoricos)
  assert.deepEqual(previews.map((x) => x.periodo), fx.periodosHistoricos)
  assert.ok(previews.every((x) => x.lectura.ok && x.bases && x.sha256.length === 64))
  const r = await grabarHistorico(p, { companyId: C, archivos: previews, usuario })
  assert.ok(r.ok)
  assert.deepEqual(r.periodos, fx.periodosHistoricos)
  const c = await cobertura(repo)
  assert.equal(c.completa, true)
  assert.equal((await repo.archivosHistorico(C)).length, 6)
  const comision = (await repo.bases(C)).filter((b) => b.clave === 'COMISION')
  assert.equal(comision.length, fx.bases.length)
  assert.ok(comision.every((b) => b.origen === 'holistor' && b.archivoSha256?.length === 64))
  // Y con eso la corrida sigue sin bloqueos.
  assert.equal((await borrador(p)).bloqueos.length, 0)
  // Grabar lo mismo otra vez no duplica nada.
  const cuantas = (await repo.bases(C)).length
  assert.ok((await grabarHistorico(p, { companyId: C, archivos: previews, usuario })).ok)
  assert.equal((await repo.bases(C)).length, cuantas)
  assert.equal((await repo.archivosHistorico(C)).length, 6)
})

test('histórico: con un archivo menos `bloquear` frena la corrida y `calcular_con_disponible` la deja pasar con n_usados < n_pedidos', async () => {
  const { repo, p } = nuevo()
  // Vacaciones cargadas a dos empleados con historia completa, así la regla de vacaciones necesita las bases.
  const conVac = fx.novedades.filter((n) => n.concepto === 'VAC_DIAS').map((n) => n.employeeId)
  assert.ok(conVac.length >= 2)
  await quitarHistorico(p, { companyId: C, periodos: ['2026-08'], usuario })
  const c = await cobertura(repo)
  assert.deepEqual(c.mesesSinArchivo, ['2026-08'])

  const frena = await borrador(p)
  assert.ok(frena.bloqueos.length >= 2)
  assert.ok(frena.bloqueos.every((b) => b.codigo === 'HISTORIA_INSUFICIENTE' && b.mesesFaltantes!.join() === '2026-08'))
  assert.ok(!(await aplicarBorrador(p, { companyId: C, periodo: P, corridaId: frena.id, usuario })).ok)

  await guardarPoliticaHistoria(p, { companyId: C, nivel: 'empresa', valor: 'calcular_con_disponible', usuario })
  const pasa = await borrador(p)
  assert.equal(pasa.bloqueos.length, 0)
  const t = pasa.trazas.find((x) => x.regla === 'VAC_COMERCIO')!
  const f = t.variables.find((v) => v.fuente.tipo === 'base')!.fuente
  assert.ok(f.tipo === 'base' && f.nUsados === 5 && f.nPedidos === 6 && f.nUsados < f.nPedidos && f.causa === 'faltan_datos')
  assert.ok(pasa.avisos.some((a) => a.codigo === 'HISTORIA_PARCIAL'))
  assert.ok((await aplicarBorrador(p, { companyId: C, periodo: P, corridaId: pasa.id, usuario })).ok)

  // Volver a cargar agosto lo arregla.
  const [agosto] = await cargarArchivos(p, ['2026-08'])
  assert.ok((await grabarHistorico(p, { companyId: C, archivos: [agosto], usuario })).ok)
  assert.equal((await cobertura(repo)).completa, true)
})

test('histórico: dos archivos del mismo período, uno ilegible o uno sin período frenan todo antes de grabar nada', async () => {
  const { repo, p } = nuevo()
  await quitarHistorico(p, { companyId: C, periodos: fx.periodosHistoricos, usuario })
  const [a] = await cargarArchivos(p, ['2026-06'])
  const repetido = { ...a, nombre: 'otro_2026-06.xlsx' }
  const dos = await grabarHistorico(p, { companyId: C, archivos: [a, repetido], usuario })
  assert.ok(!dos.ok && dos.errores[0].includes('mismo período'))
  const ilegible = await previsualizarControl(p, { companyId: C, nombre: 'S360_CONTROL_2026-07.xlsx', bytes: new TextEncoder().encode('no') })
  assert.ok(!ilegible.lectura.ok)
  assert.ok(!(await grabarHistorico(p, { companyId: C, archivos: [a, ilegible], usuario })).ok)
  const sinPeriodo = await previsualizarControl(p, { companyId: C, nombre: 'control.xlsx', bytes: xlsxControl('2026-06') })
  assert.equal(sinPeriodo.periodo, null)
  assert.ok(!(await grabarHistorico(p, { companyId: C, archivos: [sinPeriodo], usuario })).ok)
  assert.equal((await repo.bases(C)).length, 0, 'no se grabó nada')
  const forzado = await previsualizarControl(p, { companyId: C, nombre: 'control.xlsx', bytes: xlsxControl('2026-06'), periodo: '2026-06' })
  assert.ok(forzado.bases && (await grabarHistorico(p, { companyId: C, archivos: [forzado], usuario })).ok)
})

test('la política de historia insuficiente se guarda por casa y por empresa y deja evento', async () => {
  const { repo, p } = nuevo()
  await guardarPoliticaHistoria(p, { companyId: C, nivel: 'casa', valor: 'calcular_con_disponible', usuario })
  await guardarPoliticaHistoria(p, { companyId: C, nivel: 'empresa', valor: 'bloquear', usuario })
  assert.deepEqual(await repo.parametrosCalculo(C), { casa: 'calcular_con_disponible', empresa: 'bloquear' })
  await guardarPoliticaHistoria(p, { companyId: C, nivel: 'empresa', valor: null, usuario })
  assert.deepEqual(await repo.parametrosCalculo(C), { casa: 'calcular_con_disponible' })
  assert.equal((await repo.eventosCalculo(C)).filter((e) => e.tipo === 'parametro_historia').length, 3)
})

test('el estado de la calculadora sobrevive a un reinicio del repositorio con el mismo almacén, y "Reiniciar demo" lo borra', async () => {
  const alm = almacen()
  const repo1 = crearRepositorio(fx, reloj, alm)
  const p1: PuertosCalculo = { config: repo1, nomina: repo1, novedades: repo1, calculo: repo1, reloj }
  const c = await borrador(p1)
  await aplicarBorrador(p1, { companyId: C, periodo: P, corridaId: c.id, usuario })
  const repo2 = crearRepositorio(fx, reloj, alm)
  assert.equal((await repo2.corridas(C, P)).length, 1)
  assert.equal((await repo2.corridas(C, P))[0].estado, 'aplicada')
  assert.equal((await repo2.reglas(C)).length, 6)
  repo2.reiniciar()
  assert.equal((await repo2.corridas(C, P)).length, 0)
  assert.equal((await repo2.eventosCalculo(C)).length, 0)
})

test('se conservan como mucho 10 corridas por período: se van las descartadas más viejas, no las aplicadas', async () => {
  const { repo, p } = nuevo()
  const primera = await borrador(p)
  await aplicarBorrador(p, { companyId: C, periodo: P, corridaId: primera.id, usuario })
  for (let i = 0; i < 14; i++) await borrador(p)
  const corridas = await repo.corridas(C, P)
  assert.ok(corridas.length <= 11)
  assert.ok(corridas.some((c) => c.id === primera.id && c.estado === 'aplicada'))
  assert.equal(corridas.filter((c) => c.estado === 'borrador').length, 1)
})

test('el repositorio no aplica dos veces la misma corrida (aunque las novedades no hayan cambiado de versión)', async () => {
  const { repo, p } = nuevo()
  const c = await borrador(p)
  const v = await repo.versionDelPeriodo(C, P)
  const aplicada = { ...c, estado: 'aplicada' as const, aplicacion: { en: 'x', usuario, parcial: false, escritos: [], retirados: [], excluidosPorBloqueo: [] } }
  const ev = { tipo: 'calculo_aplicado' as const, companyId: C, periodo: P, corridaId: c.id, usuario, en: 'x', detalle: 'x' }
  const primera = await repo.aplicarCorrida({ corrida: aplicada, cambios: [], versionLeida: v, evento: ev })
  assert.ok(primera.ok)
  const segunda = await repo.aplicarCorrida({ corrida: aplicada, cambios: [], versionLeida: v, evento: ev })
  assert.ok(!segunda.ok && segunda.motivo === 'cambios_invalidos')
  assert.equal((await repo.eventosCalculo(C)).filter((e) => e.tipo === 'calculo_aplicado').length, 1)
})
