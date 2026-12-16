// Planilla de mapeo y de plantilla (ARCH §4.2). Nunca lleva CUIL ni nombres: los empleados se
// identifican por legajo interno.
import type { MapeoConcepto } from '../../destinos/tipos'

export const HOJA_CONCEPTOS = 'conceptos'
export const HOJA_LEGAJOS = 'legajos'
export const HOJA_ATRIBUTOS = 'atributos'

export const ENCABEZADOS_CONCEPTOS = [
  'empresa_cuit', 'concepto_canonico', 'nombre_canonico', 'unidad', 'rol', 'etiqueta_estudio', 'orden',
  'codigo_holistor', 'campo_destino', 'transformacion',
] as const
export const ENCABEZADOS_LEGAJOS = ['empresa_cuit', 'legajo_interno', 'legajo_holistor'] as const
export const ENCABEZADOS_ATRIBUTOS = ['empresa_cuit', 'legajo_interno', 'clave', 'valor', 'vigente_desde'] as const

export const CLAVES_ATRIBUTO = ['convenio', 'categoria', 'remuneracion', 'jornada'] as const
export type ClaveAtributo = (typeof CLAVES_ATRIBUTO)[number]

export interface FilaLegajo {
  legajoInterno: string
  legajoHolistor: string | null
}

export interface FilaAtributo {
  legajoInterno: string
  clave: ClaveAtributo
  valor: string | number
  vigenteDesde: string // AAAA-MM
}

/** Lo que la planilla puede cambiar de una empresa. */
export interface EstadoPlanilla {
  mapeos: MapeoConcepto[]
  legajos: FilaLegajo[]
  atributos: FilaAtributo[]
}

export type HojaPlanilla = typeof HOJA_CONCEPTOS | typeof HOJA_LEGAJOS | typeof HOJA_ATRIBUTOS

export interface ErrorPlanilla {
  hoja: HojaPlanilla | 'archivo'
  fila: number | null // número de fila de la hoja (1 = encabezados)
  codigo: string
  mensaje: string
}

export interface CambioCampo {
  campo: string
  antes: string | number | null
  despues: string | number | null
}

export interface CambioPlanilla {
  hoja: HojaPlanilla
  clave: string
  fila: number
  tipo: 'alta' | 'cambio' | 'igual'
  campos: CambioCampo[]
}

export interface ResumenDiff {
  altas: number
  cambios: number
  iguales: number
}

export type ResultadoImportacion =
  | { ok: false; errores: ErrorPlanilla[]; sha256: string }
  | {
      ok: true
      sha256: string
      diff: CambioPlanilla[]
      resumen: ResumenDiff
      sinCambios: boolean
      estadoNuevo: EstadoPlanilla
      avisos: string[]
    }

export interface EventoPlanilla {
  usuario: string
  sha256: string
  instante: string // ISO, del Reloj inyectado
  archivo: string
  resumen: ResumenDiff
}
