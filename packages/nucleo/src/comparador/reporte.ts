// Reporte descargable del comparador: hojas como TablaPlana (la app las pasa a xlsx con escribirTablas).
import type { Celda, TablaPlana } from '../destinos/comun/tabla'
import type { Diferencia, ResultadoComparacion } from './comparar'

const ENTRE: Record<string, string> = { 'real-auxiliar': 'real ≠ auxiliar', 'real-emitido': 'real ≠ emitido', 'auxiliar-emitido': 'auxiliar ≠ emitido' }
const MOTIVO: Record<Diferencia['motivo'], string> = { distinto: 'valor distinto', falta_en_real: 'falta en la real', falta_en_auxiliar: 'falta en la auxiliar', falta_en_emitido: 'falta en lo emitido' }

export function reporteComparador(r: Extract<ResultadoComparacion, { ok: true }>): Array<{ nombre: string; tabla: TablaPlana }> {
  const c = r.criterio
  const resumen: Celda[][] = [
    ['Criterio de éxito', c.cumple ? 'CUMPLE' : 'NO CUMPLE'],
    ['Diferencias en conceptos de novedad', c.diferenciasConceptos],
    ['Diferencias de NETO', c.diferenciasNeto],
    ['  explicadas', c.netoExplicadas],
    ['  sin explicar', c.netoSinExplicar],
    ['Legajos en un solo archivo', r.sinPareja.length],
    ['Columnas en un solo archivo', r.columnasDispares.length],
    ['Tolerancia', r.tolerancia],
    ['Contra la emisión', r.emision ? `${r.emision.legajosComparados} legajo(s) comparados, ${r.emision.legajosFuera} fuera de la emisión` : 'no se comparó'],
  ]
  return [
    { nombre: 'Resumen', tabla: { encabezados: ['Dato', 'Valor'], filas: resumen } },
    {
      nombre: 'Diferencias',
      tabla: {
        encabezados: ['Legajo', 'Apellido y Nombre', 'Columna', 'Real', 'Auxiliar', 'Emitido', 'Dónde difiere', 'Motivo', 'Explicación'],
        filas: r.diferencias.map((d): Celda[] => [d.legajo, d.nombre, d.columna, d.real, d.auxiliar, d.emitido ?? null, d.entre.map((p) => ENTRE[p]).join(' · '), MOTIVO[d.motivo], d.explicacion]),
      },
    },
    {
      nombre: 'NETO',
      tabla: { encabezados: ['Legajo', 'Apellido y Nombre', 'NETO real', 'NETO auxiliar', 'Diferencia', 'Explicación'], filas: r.netos.map((n): Celda[] => [n.legajo, n.nombre, n.real, n.auxiliar, n.diferencia, n.explicacion]) },
    },
    {
      nombre: 'Sin pareja',
      tabla: {
        encabezados: ['Tipo', 'Clave', 'Detalle', 'Solo en'],
        filas: [
          ...r.sinPareja.map((s): Celda[] => ['legajo', s.legajo, s.nombre, s.soloEn]),
          ...r.columnasDispares.map((s): Celda[] => ['columna', s.clave, s.columna, s.soloEn]),
        ],
      },
    },
    { nombre: 'Avisos', tabla: { encabezados: ['Aviso'], filas: r.avisos.map((a): Celda[] => [a]) } },
  ]
}
