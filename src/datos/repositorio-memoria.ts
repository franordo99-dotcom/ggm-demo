// Repositorio en memoria: implementa los puertos del núcleo (DEMO_SPEC §2.2) con los datos del
// fixture `ggm-referencia` y guarda lo que cambia (novedades, versiones, emisiones) en un almacén
// (localStorage en el navegador, un Map en los tests). Si el almacén falla, el demo sigue en memoria.
import type {
  AliasCruce, AltaPendiente, AtributoEmpleado, BaseEmpleadoPeriodo, CambioNovedad, Empleado, EmisionRegistrada, FilaNovedadCanonica,
  RepoCalculo, RepoConfig, RepoEmisiones, RepoNomina, RepoNovedades, RepoPlanilla, Reloj, ResolucionAlta, ResultadoGuardado,
} from '../../packages/nucleo/src/puertos'
import type { MapeoConcepto } from '../../packages/nucleo/src/destinos/tipos'
import type { EstadoPlanilla, EventoPlanilla } from '../../packages/nucleo/src/casa/planilla/tipos'
import { aplicarEstadoPlanilla } from '../../packages/nucleo/src/casa/planilla/estado'
import type { FixtureGgm } from '../../packages/nucleo/src/destinos/__fixtures__/ggm-referencia/generar'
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
}

/** Corridas que se conservan por período: las descartadas más viejas se van, las aplicadas y el borrador no. */
const MAX_CORRIDAS_POR_PERIODO = 10

const CLAVE_ESTADO = 'repositorio'
const clavePeriodo = (companyId: string, periodo: string) => `${companyId}|${periodo}`
const copiar = <T>(x: T): T => structuredClone(x)

export interface RepositorioDemo extends RepoConfig, RepoNovedades, RepoNomina, RepoEmisiones, RepoCalculo, RepoPlanilla {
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
    async liquidaciones(_c, periodo) { return copiar(fixture.liquidaciones.filter((l) => l.periodo === periodo)) },
    async asignaciones(_c, periodo) {
      const ids = new Set(fixture.liquidaciones.filter((l) => l.periodo === periodo).map((l) => l.id))
      return copiar(fixture.asignaciones.filter((a) => ids.has(a.liquidacionId)))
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
        emisiones: [...estado.emisiones.map((x) => (misma(x) && x.estado === 'vigente' ? { ...x, estado: 'reemplazado' as const } : x)), nueva],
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
