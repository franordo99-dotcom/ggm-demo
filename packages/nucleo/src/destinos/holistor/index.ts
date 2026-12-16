// destino.holistor (ARCH §3.3): un solo módulo que elige el formato por `esquema.tipo`.
import type { ColumnaPlantilla, ConfigDestinoResuelta, CtxEmpresa, DestinoSueldos, EsquemaDestino, LoteCanonico, PlantillaEntrada, Traza } from '../tipos'
import { validarEsquema } from '../comun/esquema'
import { normalizarLegajoHolistor, validarHolistor } from './filas'
import { generarHolistor } from './generar'
import { guiaConfiguracionHolistor } from './guia'
import { mapeosPorConcepto } from './mapeos'
import { resumenControlHolistor } from './resumen'

export { ESQUEMAS_SEMILLA, HOLISTOR_WEB_XLSX_V1, HOLISTOR_WEB_TXT40_V1, HOLISTOR_WIN_TXT38_V1 } from './esquemas'
export type { EsquemaNombrado } from './esquemas'
export { construirFilas, ajustarCodigo, perfilDe } from './filas'
export { ErrorGeneracion, generarHolistor, nombreArchivo, MIME_TXT, MIME_XLSX } from './generar'
export { tablasGuia } from './guia'
export { vocabularioProhibido } from './vocabulario'

const CLAVE_CANONICA = /^[A-Z][A-Z0-9_]*$/

export const destinoHolistor: DestinoSueldos = {
  key: 'holistor',
  version: '1',
  formatosSoportados: ['xlsx', 'ancho_fijo'],

  plantillaEntrada(ctx: CtxEmpresa): PlantillaEntrada {
    const columnas: ColumnaPlantilla[] = [...mapeosPorConcepto(ctx.mapeos, ctx.cuit).values()]
      .filter((m) => m.orden !== null)
      .sort((a, b) => a.orden! - b.orden!)
      .map((m) => ({ concepto: m.concepto, etiqueta: m.etiquetaEstudio ?? m.concepto, orden: m.orden!, rol: m.rol }))
    return { columnas }
  },
  traducirClavePersistida: (clave: string) => (CLAVE_CANONICA.test(clave) ? clave : null),

  mapeoBase: () => [],
  requiereMapeoExplicito: true,
  normalizarLegajo: (raw: string, esquema: EsquemaDestino | null) => normalizarLegajoHolistor(raw, esquema),

  validar: (lote: LoteCanonico, cfg: ConfigDestinoResuelta) => validarHolistor(lote, cfg),
  generar: (lote: LoteCanonico, cfg: ConfigDestinoResuelta) => generarHolistor(lote, cfg),
  resumenControl: (lote: LoteCanonico, cfg: ConfigDestinoResuelta, trazas: Traza[]) => resumenControlHolistor(lote, cfg, trazas),
  guiaConfiguracion: (cfg: ConfigDestinoResuelta) => guiaConfiguracionHolistor(cfg),
}

export { validarEsquema }

export { columnasPlantilla, construirPlantillaCarga, empleadosDePlantilla, generarPlantillaCarga, nombrePlantillaCarga, ENCABEZADOS_FIJOS, HOJA_NOVEDADES, HOJA_COLUMNAS } from './plantilla-carga'
export type { ContextoPlantillaCarga, OpcionesPlantillaCarga } from './plantilla-carga'
