// Hojas del resumen de control (ARCH §4.7) que se pueden armar con (lote, config, trazas): Control, Cálculos,
// Totales y Hallazgos. Diferencias (contra la emisión anterior) y Metadatos (usuario, fecha, sha256 del
// archivo) necesitan datos de la emisión: las agrega `emision/` en D6.
import Decimal from 'decimal.js'
import type { Celda, TablaPlana } from '../comun/tabla'
import type { ConfigDestinoResuelta, LoteCanonico, ResumenControl, Traza } from '../tipos'
import { digitosImplicitos, textoConComa } from '../comun/numeros'
import { decimal } from '../comun/numeros'
import { construirFilas, perfilDe } from './filas'
import { mapeosPorConcepto } from './mapeos'

const ORIGEN_LEGIBLE: Record<string, string> = { grilla: 'carga', excel: 'carga', ia: 'carga', reloj: 'carga', calculo: 'cálculo', sistema: 'importado' }

export function resumenControlHolistor(lote: LoteCanonico, cfg: ConfigDestinoResuelta, trazas: Traza[]): ResumenControl {
  const { filas, detalle, hallazgos } = construirFilas(lote, cfg)
  const mapeos = mapeosPorConcepto(cfg.mapeos, cfg.empresaCuit)
  const emp = new Map(lote.empleados.map((e) => [e.employeeId, e]))

  const control: TablaPlana = {
    encabezados: ['Legajo', 'Código Holistor', 'Concepto', 'Etiqueta del estudio', 'Campo', 'Valor legible', 'Valor emitido', 'Origen'],
    filas: detalle.map((d, i): Celda[] => [
      filas[i].legajo, d.codigo, d.conceptoCanonico, mapeos.get(d.conceptoCanonico)?.etiquetaEstudio ?? '—', d.campo,
      d.valor.toNumber(),
      cfg.esquema?.tipo === 'ancho_fijo' ? digitosImplicitos(d.valor, d.decimales).padStart(perfilDe(cfg.esquema).valores[d.campo]!.digitos, '0') : textoConComa(d.valor, d.decimales),
      ORIGEN_LEGIBLE[d.origen] ?? d.origen,
    ]),
  }

  const legajoDe = (id: string) => emp.get(id)?.legajoDestino ?? '—'
  const calculos: TablaPlana = {
    encabezados: ['Legajo', 'Regla', 'Versión', 'Fórmula', 'Resultado', 'Traza'],
    filas: trazas.filter((t) => emp.has(t.employeeId)).map((t): Celda[] => [legajoDe(t.employeeId), t.regla, t.version, t.expresion, t.resultado, t.id]),
  }

  const porConcepto = new Map<string, { filas: number; total: Decimal; campo: string; concepto: string }>()
  const porSucursal = new Map<string, { filas: number; empleados: Set<string> }>()
  detalle.forEach((d, i) => {
    const c = porConcepto.get(d.codigo) ?? { filas: 0, total: decimal(0), campo: d.campo, concepto: d.conceptoCanonico }
    c.filas++; c.total = c.total.plus(d.valor); porConcepto.set(d.codigo, c)
    const s = emp.get(d.employeeId)?.sucursal ?? '—'
    const x = porSucursal.get(s) ?? { filas: 0, empleados: new Set<string>() }
    x.filas++; x.empleados.add(filas[i].legajo); porSucursal.set(s, x)
  })
  const totales: TablaPlana = {
    encabezados: ['Agrupación', 'Clave', 'Descripción', 'Campo', 'Filas', 'Total'],
    filas: [
      ...[...porConcepto.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([cod, c]): Celda[] => ['concepto', cod, c.concepto, c.campo, c.filas, c.total.toNumber()]),
      ...[...porSucursal.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([s, x]): Celda[] => ['sucursal', s, `${x.empleados.size} empleado(s)`, '', x.filas, null]),
    ],
  }

  const hojaHallazgos: TablaPlana = {
    encabezados: ['Severidad', 'Código', 'Mensaje', 'Legajo', 'Concepto'],
    filas: hallazgos.map((h): Celda[] => [h.severidad, h.codigo, h.mensaje, h.employeeId ? legajoDe(h.employeeId) : null, h.concepto ?? null]),
  }

  return { hojas: [{ nombre: 'Control', tabla: control }, { nombre: 'Cálculos', tabla: calculos }, { nombre: 'Totales', tabla: totales }, { nombre: 'Hallazgos', tabla: hojaHallazgos }] }
}
