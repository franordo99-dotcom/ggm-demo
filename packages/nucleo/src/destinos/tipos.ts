// Contratos del destino de sueldos — ARCH_CASAS_Y_DESTINOS §3.1 (v0.2.1), literal.
// Los tipos de apoyo (DefXlsx, DefAnchoFijo, Hallazgo, ...) salen de §3.3, §4.1, §4.2 y §4.7;
// D2 puede refinarlos cuando escriba los generadores, sin tocar la forma de DestinoSueldos.
import type { TablaPlana } from './comun/tabla'

export type { TablaPlana } from './comun/tabla'

export interface ItemCanonico {
  employeeId: string
  concepto: string // conceptos_canonicos.codigo
  valor: number // en la unidad del concepto canónico
  origen: 'grilla' | 'excel' | 'ia' | 'reloj' | 'calculo' | 'sistema'
  trazaId?: string // calculos_traza.id cuando origen = 'calculo'
}

export interface UnidadEmision {
  // ADR-014
  companyId: string
  periodo: string
  liquidacion: { id: string; tipo: string; orden: number; descripcion: string }
  filtro: { sucursales?: string[] }
}

export interface EmpleadoLote {
  employeeId: string
  legajoDestino: string | null // legajo en Holistor; null = bloqueante
  sucursal: string
}

export interface LoteCanonico {
  estudioId: string
  unidad: UnidadEmision
  empleados: EmpleadoLote[] // ya filtrados por sucursal y asignación
  items: ItemCanonico[]
  filasLegacy?: unknown[] // TRANSITORIO (ADR-004): solo sueldosnet v1
}

// --- Esquemas (ARCH §4.1) ---------------------------------------------------------------------

export type CampoDestino = 'legajo' | 'concepto' | 'porcentaje' | 'cantidad' | 'importe'

export interface DefXlsxColumna {
  campo: CampoDestino
  encabezado: string
  celda: 'texto' | 'numero'
  largo?: number
  relleno?: string
  decimales?: number
}

export interface DefXlsx {
  hoja: string
  fila_encabezado: number
  columnas: DefXlsxColumna[]
  vacio: 'celda_vacia' | 'cero'
}

export interface DefAnchoFijoCampo {
  campo: CampoDestino
  desde: number
  hasta: number
  largo: number
  decimales?: number // implícitos
  relleno: string
  obligatorio: boolean
}

export interface DefAnchoFijo {
  largo_renglon: number
  codificacion: 'windows-1252'
  fin_de_linea: 'CRLF'
  concepto_largo?: number // HOLISTOR_WIN_TXT38: el código se recorta a 4
  campos: DefAnchoFijoCampo[]
}

export type EsquemaDestino =
  | { tipo: 'xlsx'; version: number; definicion: DefXlsx }
  | { tipo: 'ancho_fijo'; version: number; definicion: DefAnchoFijo }

// --- Entrada, mapeo y configuración -----------------------------------------------------------

export interface CtxEmpresa {
  companyId: string
  cuit: string
  sucursales: string[]
  mapeos: MapeoConcepto[]
}

export interface ColumnaPlantilla {
  concepto: string // código canónico = clave de persistencia
  etiqueta: string // la que definió el estudio
  orden: number
  rol: 'destino' | 'entrada_calculo'
}

export interface PlantillaEntrada {
  columnas: ColumnaPlantilla[]
}

/** Fila de la hoja `conceptos` de la planilla de mapeo (ARCH §4.2). */
export interface MapeoConcepto {
  empresaCuit: string | null // null = casa
  concepto: string
  rol: 'destino' | 'entrada_calculo'
  etiquetaEstudio: string | null
  orden: number | null // null = no va en la plantilla (concepto calculado)
  codigoHolistor: string | null // 6 dígitos, como texto
  campoDestino: 'cantidad' | 'importe' | 'porcentaje' | null
  transformacion: 'ninguna' | null
  ficticio?: boolean // código inventado para el boceto (9xxxxx)
}

export interface ConfigDestinoResuelta {
  companyId: string
  empresaCuit: string
  destinoKey: string
  esquema: EsquemaDestino | null
  mapeos: MapeoConcepto[]
  legajos: Record<string, string | null> // employeeId -> legajo_destino
  politicas: {
    nomina: { bajas: 'explicitas'; desconocidos: 'preguntar' }
    reproceso: 'avisar' | 'emitir_en_cero' | 'instruir_borrado'
  }
}

// --- Salidas ----------------------------------------------------------------------------------

export interface Hallazgo {
  severidad: 'bloqueante' | 'aviso'
  codigo: string // p. ej. 'SIN_MAPEO', 'DESBORDE'
  mensaje: string
  employeeId?: string
  concepto?: string
}

export interface ArchivoGenerado {
  nombre: string
  mime: string
  bytes: Uint8Array
  sha256: string
}

/** Entrada mínima de una traza; D5 la completa con variables y fuentes (ARCH §4.4). */
export interface Traza {
  id: string
  employeeId: string
  regla: string
  version: number
  expresion: string
  resultado: number
}

export interface ResumenControl {
  // Hojas del cuadro de control (ARCH §4.7)
  hojas: Array<{ nombre: string; tabla: TablaPlana }>
}

export interface FilaNomina {
  legajo: string
  apellidoNombre: string
  cuil: string
  sucursal: string
  gremio: string
  categoria: string
  ingreso: string
  egreso: string | null
}

export interface LectorSalidaDestino {
  /** Lee S360_NOMINA identificando columnas por encabezado (mapa configurable por casa). */
  leerNomina(tabla: TablaPlana, mapaEncabezados?: Record<string, string>): FilaNomina[]
  /** Lee S360_CONTROL: devuelve celdas legajo × columna con su valor. */
  leerControl(
    tabla: TablaPlana,
    mapaEncabezados?: Record<string, string>,
  ): Array<{ legajo: string; columna: string; valor: number | null }>
}

// --- El contrato ------------------------------------------------------------------------------

export interface DestinoSueldos {
  key: string
  version: string
  formatosSoportados: Array<EsquemaDestino['tipo']> // holistor: ['xlsx', 'ancho_fijo']

  // Entrada
  plantillaEntrada(ctx: CtxEmpresa): PlantillaEntrada // columnas, etiquetas, clave de persistencia
  traducirClavePersistida(clave: string): string | null

  // Catálogo y mapeo
  mapeoBase(): MapeoConcepto[]
  requiereMapeoExplicito: boolean // holistor: true
  normalizarLegajo(raw: string, esquema: EsquemaDestino | null): string

  // Validación, salida y control
  validar(lote: LoteCanonico, cfg: ConfigDestinoResuelta): Hallazgo[]
  generar(lote: LoteCanonico, cfg: ConfigDestinoResuelta): ArchivoGenerado // despacha por esquema.tipo
  resumenControl(lote: LoteCanonico, cfg: ConfigDestinoResuelta, trazas: Traza[]): ResumenControl

  // Opcionales
  guiaConfiguracion?(cfg: ConfigDestinoResuelta): ArchivoGenerado
  lectorSalidas?: LectorSalidaDestino // nómina, comparador, Fase B (ADR-016)
}
