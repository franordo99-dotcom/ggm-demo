// Repositorio en memoria: implementa los puertos del núcleo (DEMO_SPEC §2.2) con los datos del
// fixture `ggm-referencia` y guarda lo que cambia (novedades, versiones, emisiones) en un almacén
// (localStorage en el navegador, un Map en los tests). Si el almacén falla, el demo sigue en memoria.
import type {
  Asignacion, AliasCruce, AltaPendiente, AtributoEmpleado, BaseEmpleadoPeriodo, CambioNovedad, Empleado, EmisionRegistrada, FilaNovedadCanonica, Liquidacion,
  RepoCalculo, RepoConfig, RepoEmisiones, RepoEsquemas, RepoLiquidaciones, RepoNomina, RepoNovedades, RepoPlanilla, RepoExplicaciones, Reloj, ResolucionAlta, ResultadoGuardado, RegistroVersionEsquema,
} from '../../packages/nucleo/src/puertos'
import type { MapeoConcepto } from '../../packages/nucleo/src/destinos/tipos'
import type { EstadoPlanilla, EventoPlanilla } from '../../packages/nucleo/src/casa/planilla/tipos'
import { aplicarEstadoPlanilla } from '../../packages/nucleo/src/casa/planilla/estado'
import type { FixtureGgm } from '../../packages/nucleo/src/destinos/__fixtures__/ggm-referencia/generar'
import type { EsquemaConNombre } from '../../packages/nucleo/src/destinos/comun/esquema-version'
import { ESQUEMAS_SEMILLA } from '../../packages/nucleo/src/destinos/holistor/esquemas'
import { REGLAS_GGM } from '../../packages/nucleo/src/calculo/reglas-ggm'
import type { ArchivoHistorico, CorridaCalculo, EventoCalculo, ImportacionResultado, ParametrosCalculo, ReglaCalculo } from '../../packages/nucleo/src/calculo/tipos'

export interface Almacen {
  leer<T>(clave: string, porDefecto: T): T
  guardar(clave: string, valor: unknown): boolean
  reiniciarTodo(): boolean
}

interface EstadoPersistido {
  novedades: Record<string, FilaNovedadCanonica[]> // clave: companyId|periodo
  versiones: Record<string, number>
  emisiones: EmisionRegistrada[]
  /** Lo que cambió una planilla importada (D3). Ausente = rige el fixture (estados guardados antes de D3). */
  planilla?: { mapeos: MapeoConcepto[]; empleados?: Empleado[]; atributos: AtributoEmpleado[]; eventos: EventoPlanilla[] }
  /** Nómina que cambió desde el fixture (altas, bajas, legajos de planilla). Ausente = rige `planilla.empleados` o el fixture. */
  empleados?: Empleado[]
  /** Altas pendientes y ya resueltas (D4). */
  altas?: AltaPendiente[]
  /** Correcciones del cruce aprendidas al asociar (D4). */
  cruces?: AliasCruce[]
  /** Calculadora (D5). Ausente = rigen las reglas semilla y las bases del fixture. */
  reglas?: ReglaCalculo[]
  parametrosCalculo?: ParametrosCalculo
  corridas?: CorridaCalculo[]
  importaciones?: ImportacionResultado[]
  bases?: BaseEmpleadoPeriodo[]
  archivosHistorico?: ArchivoHistorico[]
  eventosCalculo?: EventoCalculo[]
  /** Liquidaciones y marcas que cambiaron desde el fixture (D6), por empresa|período. Ausente = rige el fixture. */
  liquidaciones?: Record<string, Liquidacion[]>
  asignaciones?: Record<string, Asignacion[]>
  /** Versiones de esquema creadas desde las semillas (D7) y quién las creó. Ausente = rigen solo las semillas. */
  versionesEsquema?: EsquemaConNombre[]
  registrosEsquema?: RegistroVersionEsquema[]
  /** Explicaciones del comparador (D9), por empresa|período. */
  explicaciones?: Record<string, Record<string, string>>
}

/** Corridas que se conservan por período: las descartadas más viejas se van, las aplicadas y el borrador no. */
const MAX_CORRIDAS_POR_PERIODO = 10

const CLAVE_ESTADO = 'repositorio'
const clavePeriodo = (companyId: string, periodo: string) => `${companyId}|${periodo}`
const copiar = <T>(x: T): T => structuredClone(x)

export interface RepositorioDemo extends RepoConfig, RepoLiquidaciones, RepoNovedades, RepoNomina, RepoEmisiones, RepoCalculo, RepoPlanilla, RepoEsquemas, RepoExplicaciones {
  readonly fixture: FixtureGgm
  /** Se pudo escribir la última vez en el almacén (false = el navegador lo bloquea; el demo sigue en memoria). */
  readonly persistente: boolean
  /** Vuelve a los datos del fixture y borra la copia guardada. */
  reiniciar(): boolean
  /** Avisa cada vez que cambia algo; devuelve la función para desuscribirse. */
  suscribir(fn: () => void): () => void
}

/** Aplica cambios de novedad a un estado y sube la versión del período. No guarda. */
function conCambios(estado: EstadoPersistido, c: string, p: string, cambios: CambioNovedad[]): EstadoPersistido {
  const fila = copiar(estado.novedades[clavePeriodo(c, p)] ?? [])
  for (const cambio of cambios) {
    const i = fila.findIndex((n) => n.employeeId === cambio.employeeId && n.concepto === cambio.concepto)
    if (cambio.valor === null) {
      if (i >= 0) fila.splice(i, 1)
    } else if (i >= 0) {
      fila[i] = { ...fila[i], valor: cambio.valor, origen: cambio.origen }
    } else {
      fila.push({ employeeId: cambio.employeeId, concepto: cambio.concepto, valor: cambio.valor, origen: cambio.origen })
    }
  }
  return {
    ...estado,
    novedades: { ...estado.novedades, [clavePeriodo(c, p)]: fila },
    versiones: { ...estado.versiones, [clavePeriodo(c, p)]: (estado.versiones[clavePeriodo(c, p)] ?? 0) + 1 },
  }
}

const mismaAsignacion = (a: Asignacion, b: Asignacion) => a.liquidacionId === b.liquidacionId && a.employeeId === b.employeeId && a.concepto === b.concepto

const conCorrida = (corridas: CorridaCalculo[], c: CorridaCalculo): CorridaCalculo[] => [...corridas.filter((x) => x.id !== c.id), copiar(c)]

function acotarCorridas(corridas: CorridaCalculo[]): CorridaCalculo[] {
  let r = corridas
  const clave = (c: CorridaCalculo) => `${c.companyId}|${c.periodo}`
  for (const k of new Set(corridas.map(clave))) {
    const grupo = r.filter((c) => clave(c) === k)
    const sobran = grupo.length - MAX_CORRIDAS_POR_PERIODO
    if (sobran <= 0) continue
    const sacar = new Set(grupo.filter((c) => c.estado === 'descartada').slice(0, sobran).map((c) => c.id))
    r = r.filter((c) => !sacar.has(c.id))
  }
  return r
}

export function crearRepositorio(fixture: FixtureGgm, reloj: Reloj, almacen: Almacen): RepositorioDemo {
  const companyId = fixture.empresa.id
  const semilla = (): EstadoPersistido => ({
    novedades: { [clavePeriodo(companyId, fixture.periodo)]: copiar(fixture.novedades) },
    versiones: { [clavePeriodo(companyId, fixture.periodo)]: 1 },
    emisiones: [],
  })
  let estado: EstadoPersistido = almacen.leer<EstadoPersistido | null>(CLAVE_ESTADO, null) ?? semilla()
  let persistente = true
  const oyentes = new Set<() => void>()

  const guardarEstado = () => {
    persistente = almacen.guardar(CLAVE_ESTADO, estado)
    oyentes.forEach((f) => f())
  }
  const version = (c: string, p: string) => `v${estado.versiones[clavePeriodo(c, p)] ?? 0}`
  const empleadosActuales = (): Empleado[] => estado.empleados ?? estado.planilla?.empleados ?? fixture.empleados
  // Antes de que alguien toque las liquidaciones rige el fixture; después, lo guardado para esa empresa y período.
  const liquidacionesActuales = (c: string, p: string): Liquidacion[] => estado.liquidaciones?.[clavePeriodo(c, p)] ?? fixture.liquidaciones.filter((l) => l.periodo === p)
  const asignacionesActuales = (c: string, p: string): Asignacion[] => {
    const guardadas = estado.asignaciones?.[clavePeriodo(c, p)]
    if (guardadas) return guardadas
    const ids = new Set(fixture.liquidaciones.filter((l) => l.periodo === p).map((l) => l.id))
    return fixture.asignaciones.filter((a) => ids.has(a.liquidacionId))
  }
  const basesActuales = (): BaseEmpleadoPeriodo[] => estado.bases ?? fixture.bases

  return {
    fixture,
    get persistente() {
      return persistente
    },
    reiniciar() {
      estado = semilla()
      const ok = almacen.reiniciarTodo()
      persistente = ok
      oyentes.forEach((f) => f())
      return ok
    },
    suscribir(fn) {
      oyentes.add(fn)
      return () => void oyentes.delete(fn)
    },

    // RepoConfig
    async casa() { return copiar(fixture.casa) },
    async empresa() { return copiar(fixture.empresa) },
    async sucursales() { return copiar(fixture.sucursales) },
    async conceptos() { return copiar(fixture.conceptos) },
    async mapeos() { return copiar(estado.planilla?.mapeos ?? fixture.mapeos) },
    async liquidaciones(c, periodo) { return copiar(liquidacionesActuales(c, periodo)) },
    async asignaciones(c, periodo) { return copiar(asignacionesActuales(c, periodo)) },

    // RepoLiquidaciones
    async guardarLiquidacion(l) {
      const k = clavePeriodo(l.companyId, l.periodo)
      const otras = liquidacionesActuales(l.companyId, l.periodo).filter((x) => x.id !== l.id)
      estado = { ...estado, liquidaciones: { ...estado.liquidaciones, [k]: copiar([...otras, l].sort((a, b) => a.orden - b.orden)) }, asignaciones: { ...estado.asignaciones, [k]: copiar(asignacionesActuales(l.companyId, l.periodo)) } }
      guardarEstado()
    },
    async quitarLiquidacion(c, periodo, id) {
      // Las asignaciones quedan huérfanas a propósito: la emisión las devuelve a la Mensual con un aviso (ARCH §4.5).
      const k = clavePeriodo(c, periodo)
      estado = { ...estado, liquidaciones: { ...estado.liquidaciones, [k]: liquidacionesActuales(c, periodo).filter((x) => x.id !== id) }, asignaciones: { ...estado.asignaciones, [k]: copiar(asignacionesActuales(c, periodo)) } }
      guardarEstado()
    },
    async marcarAsignacion(c, periodo, a) {
      const k = clavePeriodo(c, periodo)
      const actuales = asignacionesActuales(c, periodo)
      if (actuales.some((x) => mismaAsignacion(x, a))) return
      estado = { ...estado, liquidaciones: { ...estado.liquidaciones, [k]: copiar(liquidacionesActuales(c, periodo)) }, asignaciones: { ...estado.asignaciones, [k]: [...copiar(actuales), copiar(a)] } }
      guardarEstado()
    },
    async desmarcarAsignacion(c, periodo, a) {
      const k = clavePeriodo(c, periodo)
      estado = { ...estado, liquidaciones: { ...estado.liquidaciones, [k]: copiar(liquidacionesActuales(c, periodo)) }, asignaciones: { ...estado.asignaciones, [k]: asignacionesActuales(c, periodo).filter((x) => !mismaAsignacion(x, a)) } }
      guardarEstado()
    },

    // RepoNovedades
    async novedadesDelPeriodo(c, p) { return copiar(estado.novedades[clavePeriodo(c, p)] ?? []) },
    async versionDelPeriodo(c, p) { return version(c, p) },
    async guardarConVersion(cambios: CambioNovedad[], versionLeida: string): Promise<ResultadoGuardado> {
      if (cambios.length === 0) return { ok: false, motivo: 'cambios_invalidos', detalle: 'No hay cambios para guardar.' }
      const { companyId: c, periodo: p } = cambios[0]
      if (cambios.some((x) => x.companyId !== c || x.periodo !== p)) {
        return { ok: false, motivo: 'cambios_invalidos', detalle: 'Todos los cambios tienen que ser de la misma empresa y período.' }
      }
      const actual = version(c, p)
      if (actual !== versionLeida) return { ok: false, motivo: 'version_desactualizada', versionActual: actual }
      estado = conCambios(estado, c, p, cambios)
      guardarEstado()
      return { ok: true, version: version(c, p) }
    },

    // RepoNomina
    async empleados(): Promise<Empleado[]> { return copiar(empleadosActuales()) },
    async atributos(): Promise<AtributoEmpleado[]> { return copiar(estado.planilla?.atributos ?? fixture.atributos) },
    async altasPendientes(c, p): Promise<AltaPendiente[]> { return copiar((estado.altas ?? []).filter((a) => a.companyId === c && a.periodo === p)) },
    async cruces(c): Promise<AliasCruce[]> { return copiar((estado.cruces ?? []).filter((x) => x.companyId === c)) },
    async guardarAltasPendientes(nuevas) {
      const altas = copiar(estado.altas ?? [])
      for (const a of nuevas) {
        const i = altas.findIndex((x) => x.id === a.id)
        if (i < 0) altas.push(copiar(a))
        else if (altas[i].estado === 'pendiente') altas[i] = copiar(a) // una alta ya resuelta no se degrada
      }
      estado = { ...estado, altas }
      guardarEstado()
    },
    async aplicarResolucionAlta(r: ResolucionAlta): Promise<ResultadoGuardado> {
      const { companyId: c, periodo: p } = r.alta
      const actual = version(c, p)
      if (actual !== r.versionLeida) return { ok: false, motivo: 'version_desactualizada', versionActual: actual }
      if (!(estado.altas ?? []).some((a) => a.id === r.alta.id && a.estado === 'pendiente')) {
        return { ok: false, motivo: 'cambios_invalidos', detalle: 'La alta ya no está pendiente.' }
      }
      // Todo o nada: se arma el estado nuevo completo y recién después se guarda.
      let nuevo: EstadoPersistido = { ...estado, altas: (estado.altas ?? []).map((a) => (a.id === r.alta.id ? copiar(r.alta) : a)) }
      if (r.empleadoNuevo) nuevo = { ...nuevo, empleados: [...copiar(empleadosActuales()), copiar(r.empleadoNuevo)] }
      if (r.alias.length > 0) nuevo = { ...nuevo, cruces: [...(estado.cruces ?? []).filter((x) => !r.alias.some((y) => y.clave === x.clave)), ...copiar(r.alias)] }
      estado = r.cambios.length > 0 ? conCambios(nuevo, c, p, r.cambios) : nuevo
      guardarEstado()
      return { ok: true, version: version(c, p) }
    },
    async registrarEgreso(_c, employeeId, fecha) {
      estado = { ...estado, empleados: copiar(empleadosActuales()).map((e) => (e.id === employeeId ? { ...e, egreso: fecha } : e)) }
      guardarEstado()
    },

    // RepoEmisiones
    async emisiones(c, p) { return copiar(estado.emisiones.filter((e) => e.unidad.companyId === c && e.unidad.periodo === p)) },
    async registrarEmision(e) {
      const misma = (x: EmisionRegistrada) =>
        x.unidad.companyId === e.unidad.companyId && x.unidad.periodo === e.unidad.periodo &&
        x.unidad.liquidacion.id === e.unidad.liquidacion.id &&
        JSON.stringify(x.unidad.filtro.sucursales ?? []) === JSON.stringify(e.unidad.filtro.sucursales ?? [])
      const nueva: EmisionRegistrada = { ...copiar(e), estado: 'vigente', creadaEn: e.creadaEn || reloj.ahora().toISOString() }
      estado = {
        ...estado,
        // La reemplazada suelta el resumen (pesa y ya no es el vigente): conserva sus filas para el historial.
        emisiones: [...estado.emisiones.map((x) => (misma(x) && x.estado === 'vigente' ? { ...x, estado: 'reemplazado' as const, resumen: undefined } : x)), nueva],
      }
      guardarEstado()
      return copiar(nueva)
    },

    // RepoPlanilla
    async aplicarPlanilla(_c: string, nuevo: EstadoPlanilla, evento: EventoPlanilla) {
      const { empleados, atributos } = aplicarEstadoPlanilla(nuevo, empleadosActuales())
      estado = { ...estado, empleados, planilla: { mapeos: copiar(nuevo.mapeos), atributos, eventos: [...(estado.planilla?.eventos ?? []), copiar(evento)] } }
      guardarEstado()
    },
    async eventosPlanilla() { return copiar(estado.planilla?.eventos ?? []) },

    // RepoEsquemas (D7): las semillas de Holistor más las versiones creadas; nunca se pisa una versión.
    async esquemas() { return copiar([...ESQUEMAS_SEMILLA, ...(estado.versionesEsquema ?? [])]) },
    async guardarVersionEsquema(e, registro) {
      const todas = [...ESQUEMAS_SEMILLA, ...(estado.versionesEsquema ?? [])].filter((x) => x.nombre === e.nombre)
      const vigente = todas.reduce((m, x) => Math.max(m, x.version), 0)
      if (e.version !== vigente + 1) return { ok: false as const, motivo: 'version_no_consecutiva' as const, versionVigente: vigente }
      estado = {
        ...estado,
        versionesEsquema: [...(estado.versionesEsquema ?? []), copiar(e)],
        registrosEsquema: [...(estado.registrosEsquema ?? []), { nombre: e.nombre, version: e.version, ...copiar(registro) }],
      }
      guardarEstado()
      return { ok: true as const }
    },
    async registrosEsquema() { return copiar(estado.registrosEsquema ?? []) },

    // RepoExplicaciones (D9)
    async explicacionesComparador(c, p) { return copiar(estado.explicaciones?.[clavePeriodo(c, p)] ?? {}) },
    async guardarExplicacionesComparador(c, p, explicaciones) {
      const limpias = Object.fromEntries(Object.entries(explicaciones).filter(([, v]) => v.trim() !== ''))
      estado = { ...estado, explicaciones: { ...(estado.explicaciones ?? {}), [clavePeriodo(c, p)]: copiar(limpias) } }
      guardarEstado()
    },

    // RepoCalculo
    async tablasValores() { return copiar(fixture.tablasValores) },
    async bases(): Promise<BaseEmpleadoPeriodo[]> { return copiar(basesActuales()) },
    async reglas() { return copiar(estado.reglas ?? REGLAS_GGM) },
    async guardarRegla(_c, regla) {
      const otras = (estado.reglas ?? REGLAS_GGM).filter((r) => !(r.clave === regla.clave && r.version === regla.version))
      estado = { ...estado, reglas: [...copiar(otras), copiar(regla)] }
      guardarEstado()
    },
    async parametrosCalculo() { return copiar(estado.parametrosCalculo ?? {}) },
    async guardarParametrosCalculo(_c, p) {
      estado = { ...estado, parametrosCalculo: copiar(p) }
      guardarEstado()
    },
    async corridas(c, p) { return copiar((estado.corridas ?? []).filter((x) => x.companyId === c && x.periodo === p)) },
    async guardarCorrida(corrida) {
      estado = { ...estado, corridas: acotarCorridas(conCorrida(estado.corridas ?? [], corrida)) }
      guardarEstado()
    },
    async aplicarCorrida(r): Promise<ResultadoGuardado> {
      const { companyId: c, periodo: p } = r.corrida
      const actual = version(c, p)
      if (actual !== r.versionLeida) return { ok: false, motivo: 'version_desactualizada', versionActual: actual }
      const guardada = (estado.corridas ?? []).find((x) => x.id === r.corrida.id)
      if (guardada && guardada.estado !== 'borrador') return { ok: false, motivo: 'cambios_invalidos', detalle: `La corrida ${guardada.id} ya está ${guardada.estado}.` }
      // Todo o nada: novedades, corrida y evento se arman juntos y se guardan una sola vez.
      let nuevo: EstadoPersistido = { ...estado, corridas: acotarCorridas(conCorrida(estado.corridas ?? [], r.corrida)), eventosCalculo: [...(estado.eventosCalculo ?? []), copiar(r.evento)] }
      if (r.cambios.length > 0) nuevo = conCambios(nuevo, c, p, r.cambios)
      estado = nuevo
      guardarEstado()
      return { ok: true, version: version(c, p) }
    },
    async importaciones(_c, p) { return copiar((estado.importaciones ?? []).filter((x) => x.periodo === p)) },
    async guardarImportacion(_c, i) {
      estado = { ...estado, importaciones: [...(estado.importaciones ?? []).filter((x) => x.id !== i.id), copiar(i)] }
      guardarEstado()
    },
    async archivosHistorico() { return copiar(estado.archivosHistorico ?? []) },
    async guardarHistorico(_c, nuevas, archivo) {
      const bases = basesActuales().filter((b) => b.periodo !== archivo.periodo)
      estado = {
        ...estado,
        bases: [...copiar(bases), ...copiar(nuevas)],
        archivosHistorico: [...(estado.archivosHistorico ?? []).filter((a) => a.periodo !== archivo.periodo), copiar(archivo)],
      }
      guardarEstado()
    },
    async quitarHistorico(_c, periodos) {
      const fuera = new Set(periodos)
      estado = {
        ...estado,
        bases: copiar(basesActuales().filter((b) => !fuera.has(b.periodo))),
        archivosHistorico: (estado.archivosHistorico ?? []).filter((a) => !fuera.has(a.periodo)),
      }
      guardarEstado()
    },
    async eventosCalculo() { return copiar(estado.eventosCalculo ?? []) },
    async registrarEventoCalculo(e) {
      estado = { ...estado, eventosCalculo: [...(estado.eventosCalculo ?? []), copiar(e)] }
      guardarEstado()
    },
  }
}
