// Repositorio en memoria: implementa los puertos del núcleo (DEMO_SPEC §2.2) con los datos del
// fixture `ggm-referencia` y guarda lo que cambia (novedades, versiones, emisiones) en un almacén
// (localStorage en el navegador, un Map en los tests). Si el almacén falla, el demo sigue en memoria.
import type {
  AltaPendiente, AtributoEmpleado, BaseEmpleadoPeriodo, CambioNovedad, Empleado, EmisionRegistrada, FilaNovedadCanonica,
  RepoCalculo, RepoConfig, RepoEmisiones, RepoNomina, RepoNovedades, RepoPlanilla, Reloj, ResultadoGuardado,
} from '../../packages/nucleo/src/puertos'
import type { MapeoConcepto } from '../../packages/nucleo/src/destinos/tipos'
import type { EstadoPlanilla, EventoPlanilla } from '../../packages/nucleo/src/casa/planilla/tipos'
import { aplicarEstadoPlanilla } from '../../packages/nucleo/src/casa/planilla/estado'
import type { FixtureGgm } from '../../packages/nucleo/src/destinos/__fixtures__/ggm-referencia/generar'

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
  planilla?: { mapeos: MapeoConcepto[]; empleados: Empleado[]; atributos: AtributoEmpleado[]; eventos: EventoPlanilla[] }
}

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
      estado = {
        ...estado,
        novedades: { ...estado.novedades, [clavePeriodo(c, p)]: fila },
        versiones: { ...estado.versiones, [clavePeriodo(c, p)]: (estado.versiones[clavePeriodo(c, p)] ?? 0) + 1 },
      }
      guardarEstado()
      return { ok: true, version: version(c, p) }
    },

    // RepoNomina
    async empleados(): Promise<Empleado[]> { return copiar(estado.planilla?.empleados ?? fixture.empleados) },
    async atributos(): Promise<AtributoEmpleado[]> { return copiar(estado.planilla?.atributos ?? fixture.atributos) },
    async altasPendientes(): Promise<AltaPendiente[]> { return [] }, // D4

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
      const { empleados, atributos } = aplicarEstadoPlanilla(nuevo, estado.planilla?.empleados ?? fixture.empleados)
      estado = { ...estado, planilla: { mapeos: copiar(nuevo.mapeos), empleados, atributos, eventos: [...(estado.planilla?.eventos ?? []), copiar(evento)] } }
      guardarEstado()
    },
    async eventosPlanilla() { return copiar(estado.planilla?.eventos ?? []) },

    // RepoCalculo
    async tablasValores() { return copiar(fixture.tablasValores) },
    async bases(): Promise<BaseEmpleadoPeriodo[]> { return copiar(fixture.bases) },
  }
}
