// Exporta la planilla prellenada con el catálogo canónico y lo configurado hoy (ARCH §4.2).
// Los códigos, legajos y valores van como texto (los ceros a la izquierda no se pueden perder).
import type { ConceptoCanonico } from '../../puertos/tipos'
import type { MapeoConcepto } from '../../destinos/tipos'
import type { Celda, TablaPlana } from '../../destinos/comun/tabla'
import { escribirTablas } from '../../destinos/comun/xlsx-io'
import {
  ENCABEZADOS_ATRIBUTOS, ENCABEZADOS_CONCEPTOS, ENCABEZADOS_LEGAJOS, HOJA_ATRIBUTOS, HOJA_CONCEPTOS, HOJA_LEGAJOS,
  type EstadoPlanilla,
} from './tipos'

export interface ContextoExportar {
  empresaCuit: string
  conceptos: ConceptoCanonico[]
  estado: EstadoPlanilla
}

export interface PlanillaExportada {
  hojas: Array<{ nombre: string; tabla: TablaPlana }>
}

const fila = (m: MapeoConcepto | null, c: ConceptoCanonico): Celda[] => [
  m ? m.empresaCuit : null, c.codigo, c.nombre, c.unidad, m ? m.rol : null, m?.etiquetaEstudio ?? null, m?.orden ?? null,
  m?.codigoHolistor ?? null, m?.campoDestino ?? null, m?.transformacion ?? null,
]

export function exportarPlanilla(ctx: ContextoExportar): PlanillaExportada {
  const filas: Celda[][] = []
  for (const c of ctx.conceptos) {
    const propios = ctx.estado.mapeos.filter((m) => m.concepto === c.codigo && (m.empresaCuit === null || m.empresaCuit === ctx.empresaCuit))
    if (propios.length === 0) {
      filas.push(fila(null, c)) // sin configurar: fila vacía para que el estudio la complete
      continue
    }
    // casa primero, después la empresa
    for (const m of [...propios].sort((a, b) => Number(a.empresaCuit !== null) - Number(b.empresaCuit !== null))) filas.push(fila(m, c))
  }
  const legajos = ctx.estado.legajos.map((l): Celda[] => [ctx.empresaCuit, l.legajoInterno, l.legajoHolistor])
  const atributos = ctx.estado.atributos.map((a): Celda[] => [ctx.empresaCuit, a.legajoInterno, a.clave, a.valor, a.vigenteDesde])
  return {
    hojas: [
      { nombre: HOJA_CONCEPTOS, tabla: { encabezados: [...ENCABEZADOS_CONCEPTOS], filas } },
      { nombre: HOJA_LEGAJOS, tabla: { encabezados: [...ENCABEZADOS_LEGAJOS], filas: legajos } },
      { nombre: HOJA_ATRIBUTOS, tabla: { encabezados: [...ENCABEZADOS_ATRIBUTOS], filas: atributos } },
    ],
  }
}

export function planillaABytes(p: PlanillaExportada): Uint8Array {
  return escribirTablas(p.hojas)
}
