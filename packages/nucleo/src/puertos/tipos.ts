// Tipos de dominio que cruzan los puertos (DEMO_SPEC §2.2). En estudio360 los puertos se
// implementan con Supabase (M4–M8); en el boceto, con el repositorio en memoria de src/datos/.
import type { MapeoConcepto, TablaPlana, UnidadEmision } from '../destinos/tipos'
import type { EsquemaConNombre } from '../destinos/comun/esquema-version'
import type { EstadoPlanilla, EventoPlanilla } from '../casa/planilla/tipos'
import type { ArchivoHistorico, CorridaCalculo, EventoCalculo, ImportacionResultado, ParametrosCalculo, ReglaCalculo } from '../calculo/tipos'

export interface Casa {
  id: string
  nombre: string
  iaHabilitada: boolean
}

export interface Empresa {
  id: string
  casaId: string
  cuit: string
  razonSocial: string
}

export interface Sucursal {
  codigo: string // '01'..'09'
  nombre: string
}

export interface ConceptoCanonico {
  codigo: string
  nombre: string
  unidad: 'horas' | 'minutos' | 'dias' | 'importe' | 'porcentaje'
}

export interface Empleado {
  id: string
  companyId: string
  legajoInterno: string
  legajoDestino: string | null
  apellidoNombre: string
  cuil: string // sintético e inválido a propósito
  sucursal: string
  ingreso: string // AAAA-MM-DD
  egreso: string | null // solo cuando alguien lo carga (bajas explícitas, ADR-015)
}

/** Atributo con vigencia: vale desde `vigenteDesde` (AAAA-MM) hasta el siguiente valor de la misma clave. */
export interface AtributoEmpleado {
  employeeId: string
  clave: 'convenio' | 'categoria' | 'remuneracion' | 'jornada'
  valor: string | number
  vigenteDesde: string
}

export interface FilaNovedadCanonica {
  employeeId: string
  concepto: string
  valor: number
  origen: 'grilla' | 'excel' | 'ia' | 'reloj' | 'calculo' | 'sistema'
}

export interface CambioNovedad {
  companyId: string
  periodo: string
  employeeId: string
  concepto: string
  valor: number | null // null = borrar la novedad
  origen: FilaNovedadCanonica['origen']
}

export type ResultadoGuardado =
  | { ok: true; version: string }
  | { ok: false; motivo: 'version_desactualizada'; versionActual: string }
  | { ok: false; motivo: 'cambios_invalidos'; detalle: string }

export interface Liquidacion {
  id: string
  companyId: string
  periodo: string
  tipo: 'mensual' | 'vacaciones' | 'liq_final' | 'calculo_auxiliar'
  orden: number
  descripcion: string
}

/** Saca un empleado (concepto = null: todos sus conceptos) o un par empleado + concepto de la Mensual. */
export interface Asignacion {
  liquidacionId: string
  employeeId: string
  concepto: string | null
}

export interface TablaValor {
  tabla: string
  claves: string[] // p. ej. [convenio, categoría]
  vigenteDesde: string // AAAA-MM
  valor: number
}

export interface BaseEmpleadoPeriodo {
  employeeId: string
  periodo: string
  clave: string // p. ej. 'COMISION'
  valor: number
  origen: 'novedades' | 'holistor' | 'excel_inicial'
  /** Archivo del que salió (histórico cargado desde S360_CONTROL). */
  archivoSha256?: string
}

/** Una fila de lo que se emitió (legajo × concepto): sirve para el diff de la reemisión (ARCH §4.5). Valor en texto decimal. */
export interface FilaEmitida {
  employeeId: string
  legajo: string
  concepto: string // canónico
  codigo: string // código de Holistor
  campo: string
  valor: string
}

export interface EmisionRegistrada {
  id: string
  unidad: UnidadEmision
  estado: 'vigente' | 'reemplazado'
  nombreArchivo: string
  sha256: string
  creadaEn: string // ISO, viene del Reloj inyectado
  /** Número de emisión de la unidad (1, 2, ...). Ausente en emisiones registradas antes de D6. */
  version?: number
  usuario?: string
  reproceso?: 'avisar' | 'emitir_en_cero' | 'instruir_borrado'
  /** Lo que se emitió, para comparar la reemisión. */
  filas?: FilaEmitida[]
  /** Desaparecidos que esta emisión NO resolvió (políticas avisar e instruir_borrado): siguen cargados en Holistor y la próxima emisión los vuelve a avisar. */
  arrastrados?: FilaEmitida[]
  /** Hojas del resumen de control; solo se conservan en la emisión vigente (las reemplazadas lo sueltan). */
  resumen?: Array<{ nombre: string; tabla: TablaPlana }>
}

/** Un desconocido del Excel de entrada: la fila de origen queda guardada y las novedades NO se guardan hasta resolverlo (ADR-015). */
export interface AltaPendiente {
  id: string // determinista: la misma fila subida dos veces no duplica la pendiente
  companyId: string
  periodo: string
  filaOrigen: Record<string, string | number | null> // celdas tal cual vinieron, por encabezado
  numeroFila: number // fila en la hoja (la 1 es el encabezado)
  legajo: string | null // el que vino en el Excel
  nombre: string | null // el que vino en el Excel
  motivo: 'desconocido' | 'ambiguo'
  candidatos: string[] // employeeId posibles cuando el cruce es ambiguo
  novedades: Array<{ concepto: string; valor: number }> // lo que traía la fila, sin guardar
  estado: 'pendiente' | 'alta' | 'asociada' | 'descartada'
  resolucion: { employeeId: string } | null // alta o asociada: a quién quedó
}

/** Corrección del cruce: "este legajo / este nombre del Excel es este empleado". Se aprende al asociar. */
export interface AliasCruce {
  companyId: string
  clave: string // 'L:<legajo>' o 'N:<nombre normalizado>'
  employeeId: string
}

/** Todo lo que cambia al resolver una alta, para guardarlo junto (en estudio360, una transacción). */
export interface ResolucionAlta {
  alta: AltaPendiente // ya con el estado nuevo
  empleadoNuevo: Empleado | null
  alias: AliasCruce[]
  cambios: CambioNovedad[]
  versionLeida: string
}

// --- Puertos ---------------------------------------------------------------------------------

export interface RepoConfig {
  casa(): Promise<Casa>
  empresa(companyId: string): Promise<Empresa>
  sucursales(companyId: string): Promise<Sucursal[]>
  conceptos(): Promise<ConceptoCanonico[]>
  /** Mapeos de la casa (empresaCuit null) y de la empresa. La herencia se resuelve en casa/ (D3). */
  mapeos(companyId: string): Promise<MapeoConcepto[]>
  liquidaciones(companyId: string, periodo: string): Promise<Liquidacion[]>
  asignaciones(companyId: string, periodo: string): Promise<Asignacion[]>
}

/** Liquidaciones del período y qué se marca para otra liquidación (ARCH §4.5). Escribe lo que `RepoConfig` solo lee. */
export interface RepoLiquidaciones {
  /** Upsert por id. La Mensual de orden 1 se crea sola con el primer guardado del período. */
  guardarLiquidacion(l: Liquidacion): Promise<void>
  /** No borra las asignaciones: quedan huérfanas y la emisión las devuelve a la Mensual con un aviso. */
  quitarLiquidacion(companyId: string, periodo: string, liquidacionId: string): Promise<void>
  /** Idempotente: la misma marca dos veces es una. */
  marcarAsignacion(companyId: string, periodo: string, a: Asignacion): Promise<void>
  desmarcarAsignacion(companyId: string, periodo: string, a: Asignacion): Promise<void>
}

export interface RepoNovedades {
  novedadesDelPeriodo(companyId: string, periodo: string): Promise<FilaNovedadCanonica[]>
  versionDelPeriodo(companyId: string, periodo: string): Promise<string>
  /** Control optimista: `version` es la que leyó quien guarda; si cambió, no se guarda nada. */
  guardarConVersion(cambios: CambioNovedad[], version: string): Promise<ResultadoGuardado>
}

export interface RepoNomina {
  empleados(companyId: string): Promise<Empleado[]>
  atributos(companyId: string): Promise<AtributoEmpleado[]>
  /** Todas las altas del período (pendientes y ya resueltas): hace falta para no volver a preguntar lo descartado. */
  altasPendientes(companyId: string, periodo: string): Promise<AltaPendiente[]>
  cruces(companyId: string): Promise<AliasCruce[]>
  /** Upsert por id. Idempotente. */
  guardarAltasPendientes(altas: AltaPendiente[]): Promise<void>
  /** Todo o nada: empleado nuevo, alias, estado de la alta y novedades, con control de versión de las novedades. */
  aplicarResolucionAlta(r: ResolucionAlta): Promise<ResultadoGuardado>
  /** Baja explícita (ADR-015): solo cuando alguien la carga, con fecha de egreso. */
  registrarEgreso(companyId: string, employeeId: string, fecha: string): Promise<void>
}

export interface RepoEmisiones {
  emisiones(companyId: string, periodo: string): Promise<EmisionRegistrada[]>
  /** La anterior de la misma unidad queda `reemplazado` (ARCH §4.5). */
  registrarEmision(e: Omit<EmisionRegistrada, 'estado'>): Promise<EmisionRegistrada>
}

export interface RepoCalculo {
  tablasValores(): Promise<TablaValor[]>
  bases(companyId: string): Promise<BaseEmpleadoPeriodo[]>

  /** Todas las versiones de todas las reglas (el motor elige las vigentes al período). */
  reglas(companyId: string): Promise<ReglaCalculo[]>
  /** Upsert por (clave, versión). */
  guardarRegla(companyId: string, regla: ReglaCalculo): Promise<void>
  parametrosCalculo(companyId: string): Promise<ParametrosCalculo>
  guardarParametrosCalculo(companyId: string, p: ParametrosCalculo): Promise<void>

  corridas(companyId: string, periodo: string): Promise<CorridaCalculo[]>
  /** Upsert por id. */
  guardarCorrida(c: CorridaCalculo): Promise<void>
  /**
   * Aplicar una corrida: escribe los importes en novedades (con control de versión), deja la corrida como aplicada y
   * registra el evento `calculo_aplicado`. Todo o nada (en estudio360, una transacción).
   */
  aplicarCorrida(r: { corrida: CorridaCalculo; cambios: CambioNovedad[]; versionLeida: string; evento: EventoCalculo }): Promise<ResultadoGuardado>

  importaciones(companyId: string, periodo: string): Promise<ImportacionResultado[]>
  /** Upsert por id. */
  guardarImportacion(companyId: string, i: ImportacionResultado): Promise<void>

  archivosHistorico(companyId: string): Promise<ArchivoHistorico[]>
  /** Reemplaza las bases de ese período (todas las claves) y registra el archivo. Idempotente. */
  guardarHistorico(companyId: string, bases: BaseEmpleadoPeriodo[], archivo: ArchivoHistorico): Promise<void>
  /** Quita las bases y los archivos de esos períodos. */
  quitarHistorico(companyId: string, periodos: string[]): Promise<void>

  eventosCalculo(companyId: string): Promise<EventoCalculo[]>
  registrarEventoCalculo(e: EventoCalculo): Promise<void>
}

export interface RepoPlanilla {
  /** Guarda el estado que dejó una importación confirmada (mapeos, legajos de Holistor, atributos) y su evento. */
  aplicarPlanilla(companyId: string, estado: EstadoPlanilla, evento: EventoPlanilla): Promise<void>
  eventosPlanilla(companyId: string): Promise<EventoPlanilla[]>
}

/** Quién creó una versión de esquema y qué cambió respecto de la anterior (las semillas no tienen registro). */
export interface RegistroVersionEsquema {
  nombre: string
  version: number
  creadoEn: string
  usuario: string
  cambios: string[]
}

export type ResultadoEsquema =
  | { ok: true }
  | { ok: false; motivo: 'version_no_consecutiva'; versionVigente: number }

export interface RepoEsquemas {
  /** Todas las versiones de todos los esquemas (las semillas de Holistor y las creadas). */
  esquemas(): Promise<EsquemaConNombre[]>
  /**
   * Agrega una versión. Nunca modifica una existente: la versión tiene que ser la siguiente a la mayor del nombre
   * (o 1 si es un nombre nuevo); si no, no guarda nada.
   */
  guardarVersionEsquema(e: EsquemaConNombre, registro: Omit<RegistroVersionEsquema, 'nombre' | 'version'>): Promise<ResultadoEsquema>
  registrosEsquema(): Promise<RegistroVersionEsquema[]>
}

/** Explicaciones que escribe el estudio en el comparador (D9): clave = `claveExplicacion(legajo, columna)`. Sobreviven a recargar la página. */
export interface RepoExplicaciones {
  explicacionesComparador(companyId: string, periodo: string): Promise<Record<string, string>>
  /** Reemplaza todas las explicaciones del período. Una explicación vacía se descarta. */
  guardarExplicacionesComparador(companyId: string, periodo: string, explicaciones: Record<string, string>): Promise<void>
}
