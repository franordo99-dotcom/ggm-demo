// Tipos de dominio que cruzan los puertos (DEMO_SPEC §2.2). En estudio360 los puertos se
// implementan con Supabase (M4–M8); en el boceto, con el repositorio en memoria de src/datos/.
import type { MapeoConcepto, UnidadEmision } from '../destinos/tipos'
import type { EstadoPlanilla, EventoPlanilla } from '../casa/planilla/tipos'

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
}

export interface EmisionRegistrada {
  id: string
  unidad: UnidadEmision
  estado: 'vigente' | 'reemplazado'
  nombreArchivo: string
  sha256: string
  creadaEn: string // ISO, viene del Reloj inyectado
}

export interface AltaPendiente {
  id: string
  companyId: string
  periodo: string
  filaOrigen: Record<string, string | number | null>
  estado: 'pendiente' | 'alta' | 'asociada' | 'descartada'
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

export interface RepoNovedades {
  novedadesDelPeriodo(companyId: string, periodo: string): Promise<FilaNovedadCanonica[]>
  versionDelPeriodo(companyId: string, periodo: string): Promise<string>
  /** Control optimista: `version` es la que leyó quien guarda; si cambió, no se guarda nada. */
  guardarConVersion(cambios: CambioNovedad[], version: string): Promise<ResultadoGuardado>
}

export interface RepoNomina {
  empleados(companyId: string): Promise<Empleado[]>
  atributos(companyId: string): Promise<AtributoEmpleado[]>
  altasPendientes(companyId: string, periodo: string): Promise<AltaPendiente[]>
}

export interface RepoEmisiones {
  emisiones(companyId: string, periodo: string): Promise<EmisionRegistrada[]>
  /** La anterior de la misma unidad queda `reemplazado` (ARCH §4.5). */
  registrarEmision(e: Omit<EmisionRegistrada, 'estado'>): Promise<EmisionRegistrada>
}

export interface RepoCalculo {
  tablasValores(): Promise<TablaValor[]>
  bases(companyId: string): Promise<BaseEmpleadoPeriodo[]>
}

export interface RepoPlanilla {
  /** Guarda el estado que dejó una importación confirmada (mapeos, legajos de Holistor, atributos) y su evento. */
  aplicarPlanilla(companyId: string, estado: EstadoPlanilla, evento: EventoPlanilla): Promise<void>
  eventosPlanilla(companyId: string): Promise<EventoPlanilla[]>
}
