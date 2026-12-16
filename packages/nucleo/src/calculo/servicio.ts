// Casos de uso de la calculadora sobre los puertos: calcular un borrador, decidir conflictos, aplicar o
// descartar, guardar reglas, importar el resultado de la calculadora del estudio y cargar el histórico.
// La app los llama; estudio360 hará lo mismo con sus repositorios (Supabase).
import { sha256Hex } from '../destinos/comun/sha256'
import { ErrorLectura } from '../destinos/comun/xlsx-io'
import { leerS360ControlXlsx, type ResultadoS360Control } from '../lectores/s360-control'
import type { ArchivoHistorico } from './tipos'
import type { CambioNovedad, RepoCalculo, RepoConfig, RepoNomina, RepoNovedades, Reloj, ResultadoGuardado } from '../puertos'
import { planificarAplicacion, claveConflicto } from './conflictos'
import { basesDeControl, detectarPeriodo, type BasesDeControl } from './historico'
import { leerImportacionXlsx } from './importar-resultado'
import { calcularCorrida, hashDeEntradas, type EntradaCorrida } from './motor'
import { reglasVigentes, validarEnConjunto, type ErrorRegla } from './reglas'
import type { CorridaCalculo, DecisionConflicto, ErrorConfiguracion, EventoCalculo, PoliticaHistoria, ReglaCalculo, TipoEventoCalculo } from './tipos'

export interface PuertosCalculo {
  config: Pick<RepoConfig, 'conceptos' | 'mapeos'>
  nomina: Pick<RepoNomina, 'empleados' | 'atributos'>
  novedades: RepoNovedades
  calculo: RepoCalculo
  reloj: Reloj
}

type EntradaSinCorrida = Omit<EntradaCorrida, 'corridaId' | 'ultimaAplicada'>

async function leerEntrada(p: PuertosCalculo, companyId: string, periodo: string): Promise<EntradaSinCorrida> {
  const [empleados, atributos, novedades, tablas, bases, reglas, importaciones, parametros] = await Promise.all([
    p.nomina.empleados(companyId), p.nomina.atributos(companyId), p.novedades.novedadesDelPeriodo(companyId, periodo), p.calculo.tablasValores(),
    p.calculo.bases(companyId), p.calculo.reglas(companyId), p.calculo.importaciones(companyId, periodo), p.calculo.parametrosCalculo(companyId),
  ])
  return { companyId, periodo, empleados, atributos, novedades, tablas, bases, reglas, importaciones, parametros }
}

const ultimaAplicadaDe = (corridas: CorridaCalculo[], excepto?: string) =>
  [...corridas].filter((c) => c.estado === 'aplicada' && c.id !== excepto && c.aplicacion).sort((a, b) => (a.aplicacion!.en < b.aplicacion!.en ? -1 : a.aplicacion!.en > b.aplicacion!.en ? 1 : a.id.localeCompare(b.id))).at(-1) ?? null

function evento(p: PuertosCalculo, tipo: TipoEventoCalculo, d: Omit<EventoCalculo, 'tipo' | 'en'>): EventoCalculo {
  return { tipo, en: p.reloj.ahora().toISOString(), ...d }
}

// --- corridas ---------------------------------------------------------------------------------------------

export type ResultadoBorrador = { ok: true; corrida: CorridaCalculo } | { ok: false; errores: ErrorConfiguracion[] }

/** Calcula y deja una corrida en borrador. Un borrador anterior sin aplicar queda descartado: hay uno solo. */
export async function calcularBorrador(p: PuertosCalculo, a: { companyId: string; periodo: string; usuario: string }): Promise<ResultadoBorrador> {
  const [entrada, corridas] = await Promise.all([leerEntrada(p, a.companyId, a.periodo), p.calculo.corridas(a.companyId, a.periodo)])
  const siguiente = Math.max(0, ...corridas.map((c) => Number(c.id.split('-').at(-1)) || 0)) + 1
  const id = `corrida-${a.periodo}-${String(siguiente).padStart(3, '0')}`
  const ultima = ultimaAplicadaDe(corridas)
  const s = calcularCorrida({ ...entrada, corridaId: id, ultimaAplicada: ultima?.aplicacion ?? null })
  if (!s.ok) return { ok: false, errores: s.errores }
  const corrida: CorridaCalculo = {
    id, companyId: a.companyId, periodo: a.periodo, estado: 'borrador', hashEntradas: s.hashEntradas, creadaEn: p.reloj.ahora().toISOString(), usuario: a.usuario,
    politicas: s.politicas, resultados: s.resultados, trazas: s.trazas, bloqueos: s.bloqueos, avisos: s.avisos, conflictos: s.conflictos, decisiones: [],
    noAplica: s.noAplica, aplicacion: null,
  }
  for (const c of corridas.filter((x) => x.estado === 'borrador')) await p.calculo.guardarCorrida({ ...c, estado: 'descartada' })
  await p.calculo.guardarCorrida(corrida)
  return { ok: true, corrida }
}

export type ResultadoOperacion = { ok: true; corrida: CorridaCalculo } | { ok: false; mensaje: string; motivo?: string }

export async function decidirConflicto(
  p: PuertosCalculo,
  a: { companyId: string; periodo: string; corridaId: string; employeeId: string; concepto: string; elegido: 'calculo' | 'manual'; usuario: string },
): Promise<ResultadoOperacion> {
  const corrida = (await p.calculo.corridas(a.companyId, a.periodo)).find((c) => c.id === a.corridaId)
  if (!corrida || corrida.estado !== 'borrador') return { ok: false, mensaje: 'La corrida no está en borrador.' }
  const conflicto = corrida.conflictos.find((c) => claveConflicto(c.employeeId, c.concepto) === claveConflicto(a.employeeId, a.concepto))
  if (!conflicto) return { ok: false, mensaje: 'Ese empleado y concepto no tienen un conflicto en esta corrida.' }
  const decision: DecisionConflicto = {
    employeeId: a.employeeId, concepto: a.concepto, elegido: a.elegido, valorManual: conflicto.valorManual, valorCalculo: conflicto.valorCalculo, usuario: a.usuario, en: p.reloj.ahora().toISOString(),
  }
  const nueva: CorridaCalculo = { ...corrida, decisiones: [...corrida.decisiones.filter((d) => claveConflicto(d.employeeId, d.concepto) !== claveConflicto(a.employeeId, a.concepto)), decision] }
  await p.calculo.guardarCorrida(nueva)
  await p.calculo.registrarEventoCalculo(evento(p, 'conflicto_decidido', {
    companyId: a.companyId, periodo: a.periodo, corridaId: a.corridaId, usuario: a.usuario,
    detalle: `${a.employeeId} · ${a.concepto}: gana ${a.elegido === 'calculo' ? 'el cálculo' : 'lo cargado a mano'} (manual ${conflicto.valorManual}, cálculo ${conflicto.valorCalculo}).`,
  }))
  return { ok: true, corrida: nueva }
}

export async function aplicarBorrador(
  p: PuertosCalculo,
  a: { companyId: string; periodo: string; corridaId: string; usuario: string; parcial?: boolean },
): Promise<ResultadoOperacion> {
  const corridas = await p.calculo.corridas(a.companyId, a.periodo)
  const corrida = corridas.find((c) => c.id === a.corridaId)
  if (!corrida) return { ok: false, mensaje: 'No existe esa corrida.' }
  const [entrada, version] = await Promise.all([leerEntrada(p, a.companyId, a.periodo), p.novedades.versionDelPeriodo(a.companyId, a.periodo)])
  if (corrida.estado === 'borrador' && hashDeEntradas(entrada) !== corrida.hashEntradas) {
    return { ok: false, motivo: 'desactualizada', mensaje: 'Cambiaron datos (novedades, atributos, historia o reglas) desde que se calculó este borrador. Volvé a calcular.' }
  }
  const ultima = ultimaAplicadaDe(corridas, corrida.id)
  const plan = planificarAplicacion({ corrida, novedades: entrada.novedades, ultimaAplicada: ultima?.aplicacion ?? null, parcial: a.parcial === true })
  if (!plan.ok) return { ok: false, motivo: plan.motivo, mensaje: plan.mensaje }
  const en = p.reloj.ahora().toISOString()
  const aplicada: CorridaCalculo = {
    ...corrida, estado: 'aplicada',
    aplicacion: { en, usuario: a.usuario, parcial: corrida.bloqueos.length > 0, escritos: plan.escritos, retirados: plan.retirados, excluidosPorBloqueo: plan.excluidosPorBloqueo },
  }
  const ev = evento(p, 'calculo_aplicado', {
    companyId: a.companyId, periodo: a.periodo, corridaId: corrida.id, usuario: a.usuario,
    detalle: `${plan.escritos.length} importes en ${new Set(plan.escritos.map((x) => x.employeeId)).size} empleados${plan.retirados.length ? `, ${plan.retirados.length} retirados` : ''}${plan.excluidosPorBloqueo.length ? `, ${plan.excluidosPorBloqueo.length} excluidos por bloqueo` : ''}.`,
  })
  const r: ResultadoGuardado = await p.calculo.aplicarCorrida({ corrida: aplicada, cambios: plan.cambios, versionLeida: version, evento: ev })
  if (!r.ok) return { ok: false, motivo: r.motivo, mensaje: r.motivo === 'version_desactualizada' ? 'Las novedades cambiaron mientras se aplicaba. Volvé a calcular.' : r.detalle }
  return { ok: true, corrida: aplicada }
}

export async function descartarBorrador(p: PuertosCalculo, a: { companyId: string; periodo: string; corridaId: string; usuario: string }): Promise<ResultadoOperacion> {
  const corrida = (await p.calculo.corridas(a.companyId, a.periodo)).find((c) => c.id === a.corridaId)
  if (!corrida || corrida.estado !== 'borrador') return { ok: false, mensaje: 'Solo se descarta un borrador.' }
  const nueva: CorridaCalculo = { ...corrida, estado: 'descartada' }
  await p.calculo.guardarCorrida(nueva)
  await p.calculo.registrarEventoCalculo(evento(p, 'calculo_descartado', { companyId: a.companyId, periodo: a.periodo, corridaId: corrida.id, usuario: a.usuario, detalle: 'Borrador descartado.' }))
  return { ok: true, corrida: nueva }
}

/** Carga a mano un valor de novedad (lo que haría alguien en la grilla). En el boceto sirve para provocar un conflicto. */
export async function cargarNovedadAMano(
  p: Pick<PuertosCalculo, 'novedades'>,
  a: { companyId: string; periodo: string; employeeId: string; concepto: string; valor: number },
): Promise<ResultadoGuardado> {
  const version = await p.novedades.versionDelPeriodo(a.companyId, a.periodo)
  const cambio: CambioNovedad = { companyId: a.companyId, periodo: a.periodo, employeeId: a.employeeId, concepto: a.concepto, valor: a.valor, origen: 'grilla' }
  return p.novedades.guardarConVersion([cambio], version)
}

// --- reglas -------------------------------------------------------------------------------------------------

export type ResultadoRegla = { ok: true; regla: ReglaCalculo } | { ok: false; errores: ErrorRegla[]; configuracion: ErrorConfiguracion[] }

/** Guarda una regla como versión nueva. Una regla con error (de sintaxis, de tipos o que cierra un ciclo) no se guarda. */
export async function guardarReglaNueva(
  p: PuertosCalculo,
  a: { companyId: string; regla: Omit<ReglaCalculo, 'version'>; usuario: string },
): Promise<ResultadoRegla> {
  const [existentes, conceptos, tablas] = await Promise.all([p.calculo.reglas(a.companyId), p.config.conceptos(), p.calculo.tablasValores()])
  const version = Math.max(0, ...existentes.filter((r) => r.clave === a.regla.clave).map((r) => r.version)) + 1
  const regla: ReglaCalculo = { ...a.regla, version }
  const { errores, config } = validarEnConjunto(regla, existentes, { conceptos: conceptos.map((c) => c.codigo), tablas: [...new Set(tablas.map((t) => t.tabla))] })
  if (errores.length > 0 || config.length > 0) return { ok: false, errores, configuracion: config }
  await p.calculo.guardarRegla(a.companyId, regla)
  await p.calculo.registrarEventoCalculo(evento(p, 'regla_guardada', {
    companyId: a.companyId, periodo: null, corridaId: null, usuario: a.usuario, detalle: `${regla.clave} v${regla.version}${regla.activa ? '' : ' (desactivada)'}.`,
  }))
  return { ok: true, regla }
}

// --- importar resultado --------------------------------------------------------------------------------------

export type ResultadoImportar = { ok: true; filas: number; avisos: string[] } | { ok: false; errores: string[] }

export async function importarResultadoExcel(
  p: PuertosCalculo,
  a: { companyId: string; periodo: string; reglaClave: string; nombreArchivo: string; bytes: Uint8Array; usuario: string },
): Promise<ResultadoImportar> {
  const regla = reglasVigentes(await p.calculo.reglas(a.companyId), a.periodo).find((r) => r.clave === a.reglaClave)
  if (!regla || regla.tipo !== 'importar_resultado' || !regla.importar) return { ok: false, errores: [`No hay una regla de importación activa llamada ${a.reglaClave}.`] }
  const r = leerImportacionXlsx(a.bytes, a.nombreArchivo, { reglaClave: regla.clave, periodo: a.periodo, config: regla.importar })
  if (!r.ok) return r
  await p.calculo.guardarImportacion(a.companyId, r.importacion)
  await p.calculo.registrarEventoCalculo(evento(p, 'resultado_importado', {
    companyId: a.companyId, periodo: a.periodo, corridaId: null, usuario: a.usuario, detalle: `${a.nombreArchivo} (sha256 ${r.importacion.sha256.slice(0, 12)}…): ${r.importacion.filas.length} filas para ${regla.clave}.`,
  }))
  return { ok: true, filas: r.importacion.filas.length, avisos: r.avisos }
}

// --- histórico --------------------------------------------------------------------------------------------------

export interface PrevisualizacionControl {
  nombre: string
  sha256: string
  periodo: string | null // null = no se pudo detectar: la persona lo elige
  lectura: ResultadoS360Control
  bases: BasesDeControl | null
}

/** Lee un S360_CONTROL y arma lo que se grabaría, sin grabar nada. */
export async function previsualizarControl(p: PuertosCalculo, a: { companyId: string; nombre: string; bytes: Uint8Array; periodo?: string | null }): Promise<PrevisualizacionControl> {
  const lectura = leerS360ControlXlsx(a.bytes)
  const sha256 = sha256Hex(a.bytes)
  const periodo = a.periodo ?? detectarPeriodo(a.nombre)
  if (!lectura.ok || !periodo) return { nombre: a.nombre, sha256, periodo, lectura, bases: null }
  const [empleados, mapeos] = await Promise.all([p.nomina.empleados(a.companyId), p.config.mapeos(a.companyId)])
  return { nombre: a.nombre, sha256, periodo, lectura, bases: basesDeControl({ periodo, lectura, empleados, mapeos, sha256 }) }
}

export function reemplazarPeriodo(prev: PrevisualizacionControl, periodo: string, empleados: Parameters<typeof basesDeControl>[0]['empleados'], mapeos: Parameters<typeof basesDeControl>[0]['mapeos']): PrevisualizacionControl {
  if (!prev.lectura.ok) return { ...prev, periodo }
  return { ...prev, periodo, bases: basesDeControl({ periodo, lectura: prev.lectura, empleados, mapeos, sha256: prev.sha256 }) }
}

export type ResultadoGrabarHistorico = { ok: true; periodos: string[]; bases: number } | { ok: false; errores: string[] }

/** Graba los archivos previsualizados. Dos archivos del mismo período, o uno ilegible, frenan todo antes de grabar nada. */
export async function grabarHistorico(p: PuertosCalculo, a: { companyId: string; archivos: PrevisualizacionControl[]; usuario: string }): Promise<ResultadoGrabarHistorico> {
  const errores: string[] = []
  const vistos = new Map<string, string>()
  for (const f of a.archivos) {
    if (!f.lectura.ok) errores.push(`${f.nombre}: ${f.lectura.errores.map((e) => e.mensaje).join(' ')}`)
    else if (!f.periodo || !f.bases) errores.push(`${f.nombre}: elegí a qué período corresponde.`)
    else if (vistos.has(f.periodo)) errores.push(`${f.nombre} y ${vistos.get(f.periodo)} son del mismo período (${f.periodo}).`)
    else vistos.set(f.periodo, f.nombre)
  }
  if (errores.length > 0 || a.archivos.length === 0) return { ok: false, errores: errores.length > 0 ? errores : ['No hay archivos para grabar.'] }
  let total = 0
  for (const f of a.archivos) {
    const archivo: ArchivoHistorico = { periodo: f.periodo!, nombre: f.nombre, sha256: f.sha256, filas: f.lectura.ok ? f.lectura.filas.length : 0 }
    await p.calculo.guardarHistorico(a.companyId, f.bases!.bases, archivo)
    total += f.bases!.bases.length
    await p.calculo.registrarEventoCalculo(evento(p, 'historico_cargado', {
      companyId: a.companyId, periodo: f.periodo!, corridaId: null, usuario: a.usuario, detalle: `${f.nombre} (sha256 ${f.sha256.slice(0, 12)}…): ${f.bases!.bases.length} bases.`,
    }))
  }
  return { ok: true, periodos: [...vistos.keys()].sort(), bases: total }
}

export async function quitarHistorico(p: PuertosCalculo, a: { companyId: string; periodos: string[]; usuario: string }): Promise<void> {
  await p.calculo.quitarHistorico(a.companyId, a.periodos)
  await p.calculo.registrarEventoCalculo(evento(p, 'historico_quitado', { companyId: a.companyId, periodo: null, corridaId: null, usuario: a.usuario, detalle: `Se quitó el histórico de ${a.periodos.join(', ')}.` }))
}

export async function guardarPoliticaHistoria(
  p: PuertosCalculo,
  a: { companyId: string; nivel: 'casa' | 'empresa'; valor: PoliticaHistoria | null; usuario: string },
): Promise<void> {
  const actual = await p.calculo.parametrosCalculo(a.companyId)
  const nuevo = { ...actual }
  if (a.valor === null) delete nuevo[a.nivel]
  else nuevo[a.nivel] = a.valor
  await p.calculo.guardarParametrosCalculo(a.companyId, nuevo)
  await p.calculo.registrarEventoCalculo(evento(p, 'parametro_historia', { companyId: a.companyId, periodo: null, corridaId: null, usuario: a.usuario, detalle: `calculo.historia_insuficiente (${a.nivel}) = ${a.valor ?? 'sin definir'}.` }))
}

export { ErrorLectura }
