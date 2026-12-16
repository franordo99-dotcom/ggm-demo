// Tipos del motor de cálculo con traza (ARCH §4.4). Sin dependencias del resto del núcleo: los números
// que viajan en trazas y resultados son texto decimal (para que se guarden y se reproduzcan igual).
import type { Traza } from '../destinos/tipos'

export type ModoRedondeo = 'half_up' | 'half_even' | 'abajo'
export interface Redondeo {
  decimales: number
  modo: ModoRedondeo
}

export type PoliticaHistoria = 'bloquear' | 'calcular_con_disponible'

/** `calculo.historia_insuficiente` (P-18): por regla, por empresa o por casa; por defecto `bloquear`. */
export interface ParametrosCalculo {
  casa?: PoliticaHistoria
  empresa?: PoliticaHistoria
}

/** Cómo leer el Excel de la calculadora del estudio (tipo `importar_resultado`). */
export interface ConfigImportar {
  hoja: string | null // null = la primera
  encabezadoLegajo: string
  encabezadoValor: string
}

export interface ReglaCalculo {
  clave: string // CANONICA_EN_MAYUSCULAS
  tipo: 'formula' | 'importar_resultado'
  version: number
  vigenteDesde: string // AAAA-MM
  activa: boolean
  conceptoSalida: string | null // null = auxiliar: otras reglas la usan con calc.<CLAVE>, no se escribe en novedades
  condicion: string | null
  expresion: string // '' en importar_resultado
  redondeo: Redondeo
  descripcion?: string
  historiaInsuficiente?: PoliticaHistoria
  importar?: ConfigImportar
}

// --- Variables de una traza ----------------------------------------------------------------------

export type FuenteVariable =
  | { tipo: 'novedad'; concepto: string; periodo: string; cargada: boolean; origen: string | null }
  | { tipo: 'atributo'; clave: string; vigenteDesde: string }
  | { tipo: 'tabla'; tabla: string; claves: string[]; vigenteDesde: string }
  | {
      tipo: 'base'
      clave: string
      agregacion: string
      periodosPedidos: string[] // los n anteriores al período
      periodosEsperados: string[] // los que el empleado tenía que tener (estaba activo)
      periodosUsados: Array<{ periodo: string; valor: string; origen: string }>
      periodosFaltantes: string[] // esperados y sin dato
      nPedidos: number
      nUsados: number
      causa: 'completa' | 'ingreso_reciente' | 'faltan_datos'
    }
  | { tipo: 'calculo'; regla: string; version: number; trazaId: string }
  | { tipo: 'periodo'; clave: string }
  | { tipo: 'importado'; archivo: string; sha256: string; hoja: string; fila: number; celda: string }

export interface VariableTraza {
  nombre: string // tal como se lee en la fórmula: nov.HE_50, base("COMISION", 6, "promedio")
  tipoValor: 'numero' | 'texto'
  valor: string
  fuente: FuenteVariable
}

/** Traza completa de un importe (ARCH §4.4): extiende la mínima del contrato `DestinoSueldos`. */
export interface TrazaCalculo extends Traza {
  corridaId: string
  reglaTipo: ReglaCalculo['tipo']
  condicion: string | null
  condicionCumplida: boolean | null // null = la regla no tiene condición
  variables: VariableTraza[]
  resultadoSinRedondear: string
  resultadoTexto: string // ya redondeado, exacto
  redondeo: Redondeo
  conceptoSalida: string | null
}

export interface ResultadoRegla {
  employeeId: string
  regla: string
  reglaVersion: number
  conceptoSalida: string | null
  valor: number // redondeado según la regla
  valorTexto: string
  trazaId: string
}

// --- Bloqueos y avisos -----------------------------------------------------------------------------

export type CodigoBloqueo =
  | 'VARIABLE_FALTANTE'
  | 'HISTORIA_INSUFICIENTE'
  | 'DIVISION_POR_CERO'
  | 'ERROR_DE_TIPOS'
  | 'ATRIBUTO_INVALIDO'
  | 'SALIDA_DUPLICADA'

export interface Bloqueo {
  severidad: 'bloqueante'
  codigo: CodigoBloqueo
  mensaje: string
  employeeId: string
  regla: string
  variable?: string // nombre exacto de la variable que falta
  concepto?: string // concepto de salida (SALIDA_DUPLICADA)
  mesesFaltantes?: string[]
}

export interface AvisoCalculo {
  severidad: 'aviso' | 'info'
  codigo: 'HISTORIA_PARCIAL' | 'INGRESO_RECIENTE' | 'IMPORTADO_SIN_EMPLEADO' | 'RETIRO_SIN_APLICAR'
  mensaje: string
  employeeId?: string
  regla?: string
}

export interface ErrorConfiguracion {
  codigo: 'CICLO_REGLAS' | 'REGLA_INEXISTENTE' | 'REGLA_INVALIDA'
  mensaje: string
  reglas: string[]
}

// --- Conflictos, decisiones y corridas ----------------------------------------------------------------

/** El concepto de salida ya tiene un valor que no escribió la última corrida aplicada (lo cargó alguien a mano). */
export interface ConflictoCalculo {
  employeeId: string
  concepto: string
  valorManual: number
  origenManual: string
  valorCalculo: number
  trazaId: string
}

export interface DecisionConflicto {
  employeeId: string
  concepto: string
  elegido: 'calculo' | 'manual'
  valorManual: number
  valorCalculo: number
  usuario: string
  en: string // ISO, del Reloj inyectado
}

export interface EscritoCalculo {
  employeeId: string
  concepto: string
  valor: number
  trazaId: string
}

export interface AplicacionCorrida {
  en: string
  usuario: string
  parcial: boolean
  escritos: EscritoCalculo[] // lo que dejó esta corrida en novedades (incluye lo que ya estaba igual)
  retirados: Array<{ employeeId: string; concepto: string; valorAnterior: number }>
  excluidosPorBloqueo: string[] // employeeId
}

export interface CorridaCalculo {
  id: string
  companyId: string
  periodo: string
  estado: 'borrador' | 'aplicada' | 'descartada'
  hashEntradas: string
  creadaEn: string
  usuario: string
  /** Política de historia insuficiente que se usó, por regla (P-18). */
  politicas: Record<string, PoliticaHistoria>
  resultados: ResultadoRegla[]
  trazas: TrazaCalculo[]
  bloqueos: Bloqueo[]
  avisos: AvisoCalculo[]
  conflictos: ConflictoCalculo[]
  decisiones: DecisionConflicto[]
  noAplica: number // pares empleado × regla cuya condición no se cumplió
  aplicacion: AplicacionCorrida | null
}

export type TipoEventoCalculo =
  | 'calculo_aplicado'
  | 'calculo_descartado'
  | 'conflicto_decidido'
  | 'regla_guardada'
  | 'historico_cargado'
  | 'historico_quitado'
  | 'resultado_importado'
  | 'parametro_historia'

export interface EventoCalculo {
  tipo: TipoEventoCalculo
  companyId: string
  periodo: string | null
  corridaId: string | null
  usuario: string
  en: string
  detalle: string
}

// --- Importar resultado de la calculadora del estudio ---------------------------------------------------

export interface FilaImportada {
  legajo: string
  valor: string // decimal
  fila: number // fila de la hoja (la 1 es el encabezado)
  celda: string // p. ej. "C7"
}

export interface ImportacionResultado {
  id: string
  reglaClave: string
  periodo: string
  archivo: string
  sha256: string
  hoja: string
  filas: FilaImportada[]
}

// --- Histórico (bases) -------------------------------------------------------------------------------------

export interface ArchivoHistorico {
  periodo: string
  nombre: string
  sha256: string
  filas: number
}
