// Casos de uso de la emisión sobre los puertos: contexto del período → reparto entre liquidaciones →
// lote de la unidad → hallazgos → archivo + resumen de control → registro. La app los llama; estudio360
// hará lo mismo con sus repositorios.
//
// Regla 2 del repo (ninguna consulta dentro de un ciclo sobre registros): todo se lee UNA vez en
// `leerContexto`; las unidades (una por sucursal, por ejemplo) se preparan sin volver a la base.
import { sha256Hex } from '../destinos/comun/sha256'
import { escribirTablas } from '../destinos/comun/xlsx-io'
import type { ArchivoGenerado, ConfigDestinoResuelta, EsquemaDestino, Hallazgo, LoteCanonico, UnidadEmision } from '../destinos/tipos'
import { construirFilas, destinoHolistor, generarHolistor, MIME_XLSX } from '../destinos/holistor'
import { hallazgosAltasPendientes } from '../nomina/bloqueos'
import type { CorridaCalculo, TrazaCalculo } from '../calculo/tipos'
import type {
  AltaPendiente, Asignacion, Empleado, EmisionRegistrada, FilaEmitida, FilaNovedadCanonica, Liquidacion, RepoCalculo, RepoConfig, RepoEmisiones,
  RepoLiquidaciones, RepoNomina, RepoNovedades, Reloj,
} from '../puertos'
import { aplicarPoliticaReproceso, diffEmision, type DiffEmision, type PoliticaReproceso } from './diff'
import { armarLoteEmision, claveUnidad } from './lote'
import { liquidacionesConMensual, repartirNovedades, verificarInvariante, type Reparto } from './reparto'
import { armarResumenControl } from './resumen'

export interface PuertosEmision {
  config: Pick<RepoConfig, 'casa' | 'empresa' | 'mapeos' | 'liquidaciones' | 'asignaciones'>
  liquidaciones: Pick<RepoLiquidaciones, 'guardarLiquidacion'>
  nomina: Pick<RepoNomina, 'empleados' | 'altasPendientes'>
  novedades: Pick<RepoNovedades, 'novedadesDelPeriodo' | 'versionDelPeriodo'>
  calculo: Pick<RepoCalculo, 'corridas'>
  emisiones: RepoEmisiones
  reloj: Reloj
}

export class ErrorEmision extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ErrorEmision'
  }
}

export interface ContextoEmision {
  estudioId: string
  companyId: string
  periodo: string
  cuit: string
  empleados: Empleado[]
  mapeos: Awaited<ReturnType<RepoConfig['mapeos']>>
  novedades: FilaNovedadCanonica[]
  versionNovedades: string
  liquidaciones: Liquidacion[] // con la Mensual (la que se crea sola, si falta)
  asignaciones: Asignacion[]
  altas: AltaPendiente[]
  emisiones: EmisionRegistrada[]
  reparto: Reparto
  /** Bloqueantes que valen para todas las unidades del período: conflictos de asignación, invariante, altas, cálculo. */
  globales: Hallazgo[]
  /** Trazas de la última corrida aplicada (para explicar los importes calculados en el resumen). */
  trazas: TrazaCalculo[]
  trazaPorPar: Map<string, string>
}

/** Hallazgos del cálculo: un borrador con bloqueos o conflictos sin decidir frena; uno sin aplicar o una aplicación parcial avisan. */
export function hallazgosDeCalculo(corridas: CorridaCalculo[]): Hallazgo[] {
  const h: Hallazgo[] = []
  const borrador = corridas.find((c) => c.estado === 'borrador')
  if (borrador) {
    const sinDecidir = borrador.conflictos.filter((c) => !borrador.decisiones.some((d) => d.employeeId === c.employeeId && d.concepto === c.concepto))
    if (borrador.bloqueos.length > 0) {
      h.push({ severidad: 'bloqueante', codigo: 'CALCULO_CON_BLOQUEOS', mensaje: `Hay un cálculo en borrador con ${borrador.bloqueos.length} bloqueo(s) (${[...new Set(borrador.bloqueos.map((b) => b.codigo))].join(', ')}). Resolvelos en Cálculo o descartá el borrador antes de emitir.` })
    }
    if (sinDecidir.length > 0) {
      h.push({ severidad: 'bloqueante', codigo: 'CALCULO_CON_CONFLICTOS', mensaje: `Hay un cálculo en borrador con ${sinDecidir.length} conflicto(s) entre lo cargado a mano y lo calculado sin decidir. Decidilos en Cálculo o descartá el borrador antes de emitir.` })
    }
    if (borrador.bloqueos.length === 0 && sinDecidir.length === 0) {
      h.push({ severidad: 'aviso', codigo: 'CALCULO_SIN_APLICAR', mensaje: 'Hay un cálculo en borrador sin aplicar: sus importes todavía no están en las novedades y no viajan en el archivo.' })
    }
  }
  const aplicada = ultimaAplicada(corridas)
  if (aplicada?.aplicacion?.parcial) {
    h.push({ severidad: 'aviso', codigo: 'CALCULO_PARCIAL', mensaje: `La última aplicación del cálculo fue parcial: ${aplicada.aplicacion.excluidosPorBloqueo.length} empleado(s) quedaron fuera por un bloqueo y no tienen sus importes calculados.` })
  }
  return h
}

const ultimaAplicada = (corridas: CorridaCalculo[]): CorridaCalculo | null =>
  [...corridas].filter((c) => c.estado === 'aplicada' && c.aplicacion).sort((a, b) => (a.aplicacion!.en < b.aplicacion!.en ? -1 : a.aplicacion!.en > b.aplicacion!.en ? 1 : a.id.localeCompare(b.id))).at(-1) ?? null

/** La Mensual de orden 1 se crea sola con el primer guardado del período (ARCH §4.5). */
export async function asegurarMensual(p: Pick<PuertosEmision, 'config' | 'liquidaciones'>, companyId: string, periodo: string): Promise<Liquidacion[]> {
  const existentes = await p.config.liquidaciones(companyId, periodo)
  const todas = liquidacionesConMensual(existentes, companyId, periodo)
  for (const l of todas) if (!existentes.some((e) => e.id === l.id)) await p.liquidaciones.guardarLiquidacion({ ...l, companyId })
  return todas
}

export async function leerContexto(p: PuertosEmision, companyId: string, periodo: string): Promise<ContextoEmision> {
  const [casa, empresa, mapeos, empleados, novedades, versionNovedades, liquidaciones, asignaciones, altas, corridas, emisiones] = await Promise.all([
    p.config.casa(), p.config.empresa(companyId), p.config.mapeos(companyId), p.nomina.empleados(companyId), p.novedades.novedadesDelPeriodo(companyId, periodo),
    p.novedades.versionDelPeriodo(companyId, periodo), p.config.liquidaciones(companyId, periodo), p.config.asignaciones(companyId, periodo),
    p.nomina.altasPendientes(companyId, periodo), p.calculo.corridas(companyId, periodo), p.emisiones.emisiones(companyId, periodo),
  ])
  const todas = liquidacionesConMensual(liquidaciones, companyId, periodo).map((l) => ({ ...l, companyId }))
  const reparto = repartirNovedades(novedades, todas, asignaciones, periodo)
  const aplicada = ultimaAplicada(corridas)
  const trazaPorPar = new Map((aplicada?.aplicacion?.escritos ?? []).map((e) => [`${e.employeeId}|${e.concepto}`, e.trazaId]))
  const globales: Hallazgo[] = [
    ...reparto.hallazgos.filter((h) => h.severidad === 'bloqueante'),
    ...verificarInvariante(novedades, reparto),
    ...hallazgosAltasPendientes(altas),
    ...hallazgosDeCalculo(corridas),
  ]
  return {
    estudioId: casa.id, companyId, periodo, cuit: empresa.cuit, empleados, mapeos, novedades, versionNovedades, liquidaciones: todas, asignaciones, altas, emisiones,
    reparto, globales, trazas: aplicada?.trazas ?? [], trazaPorPar,
  }
}

export interface ArgsUnidad {
  liquidacionId: string
  /** Vacío = todas las sucursales. */
  sucursales: string[]
  esquema: EsquemaDestino
  reproceso: PoliticaReproceso
}

export interface Preparacion {
  unidad: UnidadEmision
  lote: LoteCanonico
  cfg: ConfigDestinoResuelta
  hallazgos: Hallazgo[]
  bloqueada: boolean
  diff: DiffEmision
  instrucciones: string[]
  versionEmision: number
  anterior: EmisionRegistrada | null
  /** Lo que viajaría en el archivo (legajo × concepto), ya con la política de reproceso aplicada. */
  filas: FilaEmitida[]
  /** Desaparecidos sin resolver que la próxima emisión tiene que volver a avisar. */
  arrastrados: FilaEmitida[]
}

function configDe(ctx: ContextoEmision, esquema: EsquemaDestino, reproceso: PoliticaReproceso): ConfigDestinoResuelta {
  return {
    companyId: ctx.companyId, empresaCuit: ctx.cuit, destinoKey: 'destino.holistor', esquema, mapeos: ctx.mapeos,
    legajos: Object.fromEntries(ctx.empleados.map((e) => [e.id, e.legajoDestino])),
    politicas: { nomina: { bajas: 'explicitas', desconocidos: 'preguntar' }, reproceso },
  }
}

function filasEmitidas(lote: LoteCanonico, cfg: ConfigDestinoResuelta): FilaEmitida[] {
  const { filas, detalle } = construirFilas(lote, cfg)
  return detalle.map((d, i): FilaEmitida => ({ employeeId: d.employeeId, legajo: filas[i].legajo, concepto: d.conceptoCanonico, codigo: d.codigo, campo: d.campo, valor: d.valor.toString() }))
}

/** Prepara una unidad sin tocar nada: sirve para mostrar hallazgos y diff antes de generar. No consulta la base. */
export function prepararUnidad(ctx: ContextoEmision, a: ArgsUnidad): Preparacion {
  const liq = ctx.liquidaciones.find((l) => l.id === a.liquidacionId)
  if (!liq) throw new ErrorEmision(`La liquidación ${a.liquidacionId} no existe en el período ${ctx.periodo}.`)
  const esMensual = liq.id === ctx.reparto.mensualId
  const cfg = configDe(ctx, a.esquema, a.reproceso)
  const lote0 = armarLoteEmision({
    estudioId: ctx.estudioId, companyId: ctx.companyId, periodo: ctx.periodo, liquidacion: liq, esMensual, sucursales: a.sucursales,
    empleados: ctx.empleados, novedades: ctx.reparto.porLiquidacion.get(liq.id) ?? [], trazas: ctx.trazaPorPar,
  })
  const unidad = lote0.unidad
  const clave = claveUnidad(unidad)
  const delaUnidad = ctx.emisiones.filter((e) => claveUnidad(e.unidad) === clave)
  const anterior = delaUnidad.find((e) => e.estado === 'vigente') ?? null
  // Línea base: lo emitido más los desaparecidos que la emisión anterior no resolvió (siguen cargados en Holistor).
  const base = anterior?.filas ? [...anterior.filas, ...(anterior.arrastrados ?? [])] : null
  const diff = diffEmision(base, filasEmitidas(lote0, cfg))
  const pol = aplicarPoliticaReproceso(a.reproceso, lote0, diff.desaparecidos, ctx.empleados)
  const lote = pol.lote
  const filas = filasEmitidas(lote, cfg)
  const arrastrados: FilaEmitida[] = a.reproceso === 'emitir_en_cero' ? [] : diff.desaparecidos.map((d) => ({ employeeId: d.employeeId, legajo: d.legajo, concepto: d.concepto, codigo: d.codigo, campo: d.campo, valor: d.antes ?? '0' }))

  const enLote = new Set(lote.empleados.map((e) => e.employeeId))
  const hallazgos: Hallazgo[] = [
    ...ctx.globales,
    ...(esMensual ? ctx.reparto.hallazgos.filter((h) => h.severidad === 'aviso' && h.employeeId && enLote.has(h.employeeId)) : []),
    ...(esMensual ? calculadosConMarcas(ctx, enLote) : []),
    ...destinoHolistor.validar(lote, cfg),
    ...pol.hallazgos,
  ]
  if (filas.length === 0) {
    hallazgos.push({ severidad: 'bloqueante', codigo: 'SIN_FILAS', mensaje: 'Esta unidad no tiene filas para el archivo (los conceptos de entrada de cálculo, como VAC_DIAS, no viajan a Holistor). Cargá o calculá y marcá los importes que tienen que ir en esta liquidación.' })
  } else if (anterior?.filas && diff.hayAnterior && diff.nuevos.length + diff.cambiados.length + diff.desaparecidos.length === 0) {
    hallazgos.push({ severidad: 'aviso', codigo: 'SIN_CAMBIOS', mensaje: `Nada cambió respecto de la emisión anterior (${diff.iguales} fila(s) iguales). Reemitir deja la anterior como reemplazada.` })
  }
  return {
    unidad, lote, cfg, hallazgos, bloqueada: hallazgos.some((h) => h.severidad === 'bloqueante'), diff, instrucciones: pol.instrucciones,
    versionEmision: delaUnidad.length + 1, anterior, filas, arrastrados,
  }
}

/** Importes calculados que viajan en la Mensual de un empleado que tiene marcas para otra liquidación: puede que le falte llevarlos. */
function calculadosConMarcas(ctx: ContextoEmision, enLote: Set<string>): Hallazgo[] {
  const conMarcas = new Set(ctx.asignaciones.filter((a) => a.liquidacionId !== ctx.reparto.mensualId && ctx.liquidaciones.some((l) => l.id === a.liquidacionId)).map((a) => a.employeeId))
  return (ctx.reparto.porLiquidacion.get(ctx.reparto.mensualId) ?? [])
    .filter((n) => n.origen === 'calculo' && conMarcas.has(n.employeeId) && enLote.has(n.employeeId))
    .map((n): Hallazgo => ({ severidad: 'aviso', codigo: 'CALCULADO_EN_MENSUAL_CON_MARCAS', employeeId: n.employeeId, concepto: n.concepto, mensaje: `${n.concepto} es un importe calculado y viaja en la Mensual, pero este empleado tiene otros conceptos marcados para otra liquidación. Si le corresponde a esa liquidación, marcalo en Liquidaciones.` }))
}

/** Una unidad por sucursal que tenga filas para esta liquidación (ARCH §4.5: el estudio puede pedir uno por sucursal). */
export function sucursalesConFilas(ctx: ContextoEmision, liquidacionId: string): string[] {
  const liq = ctx.liquidaciones.find((l) => l.id === liquidacionId)
  if (!liq) return []
  const esMensual = liq.id === ctx.reparto.mensualId
  const lote = armarLoteEmision({
    estudioId: ctx.estudioId, companyId: ctx.companyId, periodo: ctx.periodo, liquidacion: liq, esMensual, sucursales: [],
    empleados: ctx.empleados, novedades: ctx.reparto.porLiquidacion.get(liq.id) ?? [],
  })
  const conItems = new Set(lote.items.map((i) => i.employeeId))
  const conFilas = lote.empleados.filter((e) => conItems.has(e.employeeId)).map((e) => e.sucursal)
  // También las que ya tenían una emisión vigente de esta liquidación: si perdieron todas sus filas hay que cerrarla (diff y política).
  const conEmision = ctx.emisiones.filter((e) => e.estado === 'vigente' && e.unidad.liquidacion.id === liquidacionId && (e.unidad.filtro.sucursales?.length ?? 0) === 1).map((e) => e.unidad.filtro.sucursales![0])
  return [...new Set([...conFilas, ...conEmision])].sort()
}

export interface EmisionGenerada {
  emision: EmisionRegistrada
  archivo: ArchivoGenerado
  resumen: ArchivoGenerado
  guia: ArchivoGenerado | null
  preparacion: Preparacion
}

export type ResultadoEmitir = { ok: true; generada: EmisionGenerada } | { ok: false; preparacion: Preparacion }

const sinExtension = (n: string) => n.replace(/\.[^.]+$/, '')

async function generarYRegistrar(p: PuertosEmision, ctx: ContextoEmision, prep: Preparacion, usuario: string): Promise<EmisionGenerada> {
  const archivo = generarHolistor(prep.lote, prep.cfg, { versionEmision: prep.versionEmision })
  const fechaIso = p.reloj.ahora().toISOString()
  const resumen = armarResumenControl(prep.lote, prep.cfg, {
    usuario, fechaIso, versionEmision: prep.versionEmision, archivo, reproceso: prep.cfg.politicas.reproceso, diff: prep.diff, hallazgos: prep.hallazgos,
    instrucciones: prep.instrucciones, trazas: ctx.trazas, altasResueltas: ctx.altas.filter((x) => x.estado !== 'pendiente'), filasEmitidas: prep.filas.length,
    versionNovedades: ctx.versionNovedades,
  })
  const bytes = escribirTablas(resumen.hojas)
  const archivoResumen: ArchivoGenerado = { nombre: `RESUMEN_${sinExtension(archivo.nombre)}.xlsx`, mime: MIME_XLSX, bytes, sha256: sha256Hex(bytes) }
  const guia = prep.cfg.esquema?.tipo === 'ancho_fijo' ? destinoHolistor.guiaConfiguracion!(prep.cfg) : null
  const u = prep.unidad
  const emision = await p.emisiones.registrarEmision({
    id: `emi-${u.periodo}-${u.liquidacion.id}-${(u.filtro.sucursales ?? []).join('+') || 'todas'}-v${prep.versionEmision}`,
    unidad: u, nombreArchivo: archivo.nombre, sha256: archivo.sha256, creadaEn: fechaIso, version: prep.versionEmision, usuario,
    reproceso: prep.cfg.politicas.reproceso, filas: prep.filas, arrastrados: prep.arrastrados, resumen: resumen.hojas,
  })
  return { emision, archivo, resumen: archivoResumen, guia, preparacion: prep }
}

export async function emitir(p: PuertosEmision, a: ArgsUnidad & { companyId: string; periodo: string; usuario: string }): Promise<ResultadoEmitir> {
  await asegurarMensual(p, a.companyId, a.periodo)
  const ctx = await leerContexto(p, a.companyId, a.periodo)
  const prep = prepararUnidad(ctx, a)
  if (prep.bloqueada) return { ok: false, preparacion: prep }
  return { ok: true, generada: await generarYRegistrar(p, ctx, prep, a.usuario) }
}

export interface ResultadoPorSucursal {
  sucursal: string
  resultado: ResultadoEmitir
}

/** Emite una unidad por cada sucursal con filas. Cada una es independiente: una bloqueada no frena a las otras. */
export async function emitirPorSucursal(p: PuertosEmision, a: Omit<ArgsUnidad, 'sucursales'> & { companyId: string; periodo: string; usuario: string }): Promise<ResultadoPorSucursal[]> {
  await asegurarMensual(p, a.companyId, a.periodo)
  const ctx = await leerContexto(p, a.companyId, a.periodo)
  const salida: ResultadoPorSucursal[] = []
  for (const sucursal of sucursalesConFilas(ctx, a.liquidacionId)) {
    const prep = prepararUnidad(ctx, { ...a, sucursales: [sucursal] })
    salida.push({ sucursal, resultado: prep.bloqueada ? { ok: false, preparacion: prep } : { ok: true, generada: await generarYRegistrar(p, ctx, prep, a.usuario) } })
  }
  return salida
}
