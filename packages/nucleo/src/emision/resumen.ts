// Resumen de control de una emisión (ARCH §4.7): las 6 hojas, en este orden.
//   Control · Cálculos · Totales · Diferencias · Hallazgos · Metadatos
// Control y Totales los arma el destino (`resumenControl`); el resto necesita datos de la emisión
// (la anterior, los hallazgos, el sha256 del archivo, usuario y fecha) y los agrega acá.
import type { Celda, TablaPlana } from '../destinos/comun/tabla'
import type { ArchivoGenerado, ConfigDestinoResuelta, Hallazgo, LoteCanonico, ResumenControl } from '../destinos/tipos'
import { destinoHolistor } from '../destinos/holistor'
import { describirFuente } from '../calculo/traza-texto'
import { expresionConValores } from '../calculo/traza-texto'
import type { TrazaCalculo } from '../calculo/tipos'
import type { AltaPendiente } from '../puertos'
import type { DiffEmision, PoliticaReproceso } from './diff'

export const HOJAS_RESUMEN = ['Control', 'Cálculos', 'Totales', 'Diferencias', 'Hallazgos', 'Metadatos'] as const

export interface MetaResumen {
  usuario: string
  fechaIso: string
  versionEmision: number
  archivo: Pick<ArchivoGenerado, 'nombre' | 'sha256'>
  reproceso: PoliticaReproceso
  diff: DiffEmision
  hallazgos: Hallazgo[]
  instrucciones: string[]
  trazas: TrazaCalculo[]
  /** Altas pendientes que había y ya se resolvieron: son bloqueantes resueltos (ARCH §4.7). */
  altasResueltas: AltaPendiente[]
  filasEmitidas: number
  versionNovedades: string
}

const TEXTO_ESTADO = { nuevo: 'nuevo', cambiado: 'cambiado', desaparecido: 'desaparecido' }

/** Las trazas que explican lo que viaja en esta emisión: las de los conceptos emitidos y, transitivamente, las que esas usan. */
export function trazasDeLaEmision(lote: LoteCanonico, trazas: TrazaCalculo[]): TrazaCalculo[] {
  const empleados = new Set(lote.empleados.map((e) => e.employeeId))
  const emitidos = new Set(lote.items.map((i) => `${i.employeeId}|${i.concepto}`))
  const porId = new Map(trazas.map((t) => [t.id, t]))
  const incluidas = new Map<string, TrazaCalculo>()
  const agregar = (t: TrazaCalculo) => {
    if (incluidas.has(t.id)) return
    incluidas.set(t.id, t)
    for (const v of t.variables) if (v.fuente.tipo === 'calculo') { const d = porId.get(v.fuente.trazaId); if (d) agregar(d) }
  }
  for (const t of trazas) if (empleados.has(t.employeeId) && t.conceptoSalida && emitidos.has(`${t.employeeId}|${t.conceptoSalida}`)) agregar(t)
  return [...incluidas.values()].sort((a, b) => a.employeeId.localeCompare(b.employeeId) || a.regla.localeCompare(b.regla))
}

function hojaCalculos(lote: LoteCanonico, trazas: TrazaCalculo[]): TablaPlana {
  const legajo = new Map(lote.empleados.map((e) => [e.employeeId, e.legajoDestino ?? '—']))
  const filas: Celda[][] = []
  for (const t of trazasDeLaEmision(lote, trazas)) {
    const leg = legajo.get(t.employeeId) ?? '—'
    const cabecera: Celda[] = [leg, t.regla, t.version, t.conceptoSalida ?? '(auxiliar)']
    const resultado: Celda[] = [t.resultado, t.resultadoSinRedondear, `${t.redondeo.decimales} decimales, ${t.redondeo.modo}`, t.id]
    const detalle: Array<[string, string, string]> = [
      ...(t.condicion ? [[`condición: ${t.condicion}`, t.condicionCumplida ? 'se cumple' : 'no se cumple', 'Condición de la regla'] as [string, string, string]] : []),
      ...t.variables.map((v): [string, string, string] => [v.nombre, v.valor, describirFuente(v)]),
    ]
    if (detalle.length === 0) detalle.push(['', '', ''])
    detalle.forEach(([variable, valor, fuente], i) => {
      filas.push([...cabecera, i === 0 ? t.expresion : null, i === 0 ? expresionConValores(t) : null, variable, valor, fuente, ...(i === 0 ? resultado : [null, null, null, t.id])])
    })
  }
  return {
    encabezados: ['Legajo', 'Regla', 'Versión', 'Concepto de salida', 'Fórmula', 'Fórmula con valores', 'Variable', 'Valor', 'Fuente', 'Resultado', 'Sin redondear', 'Redondeo', 'Traza'],
    filas,
  }
}

function hojaDiferencias(meta: MetaResumen): TablaPlana {
  const encabezados = ['Estado', 'Legajo', 'Concepto', 'Código Holistor', 'Antes', 'Después', 'Qué pasa']
  const d = meta.diff
  if (!d.hayAnterior) return { encabezados, filas: [['—', null, null, null, null, null, 'Primera emisión de esta unidad: no hay una anterior con la que comparar.']] }
  const accion = (que: 'desaparecido') => ({ avisar: 'Aviso fuerte: no viene en el archivo y Holistor conserva el valor anterior.', emitir_en_cero: 'Se emite en cero.', instruir_borrado: 'Hay que borrarlo a mano en Holistor.' }[meta.reproceso] ?? que)
  const fila = (estado: keyof typeof TEXTO_ESTADO, f: DiffEmision['nuevos'][number], que: string): Celda[] => [TEXTO_ESTADO[estado], f.legajo, f.concepto, f.codigo, f.antes, f.despues, que]
  const filas: Celda[][] = [
    ...d.desaparecidos.map((f) => fila('desaparecido', f, accion('desaparecido'))),
    ...d.cambiados.map((f) => fila('cambiado', f, 'Cambió el valor.')),
    ...d.nuevos.map((f) => fila('nuevo', f, 'No estaba en la emisión anterior.')),
  ]
  if (filas.length === 0) filas.push(['—', null, null, null, null, null, `Sin diferencias: ${d.iguales} fila(s) iguales a la emisión anterior.`])
  return { encabezados, filas }
}

function hojaHallazgos(lote: LoteCanonico, meta: MetaResumen): TablaPlana {
  const legajo = new Map(lote.empleados.map((e) => [e.employeeId, e.legajoDestino ?? '—']))
  const l = (id?: string) => (id ? legajo.get(id) ?? '—' : null)
  const filas: Celda[][] = [
    ...meta.hallazgos.map((h): Celda[] => [h.severidad, h.codigo, h.mensaje, l(h.employeeId), h.concepto ?? null]),
    ...meta.instrucciones.map((t): Celda[] => ['instrucción', 'INSTRUIR_BORRADO', t, null, null]),
    ...meta.altasResueltas.map((a): Celda[] => [
      'resuelto', 'ALTA_PENDIENTE',
      `Alta pendiente (fila ${a.numeroFila} del Excel${a.nombre ? `, ${a.nombre}` : ''}) resuelta: ${a.estado}.`, a.legajo, null,
    ]),
  ]
  return { encabezados: ['Severidad', 'Código', 'Mensaje', 'Legajo', 'Concepto'], filas }
}

function hojaMetadatos(lote: LoteCanonico, cfg: ConfigDestinoResuelta, meta: MetaResumen): TablaPlana {
  const u = lote.unidad
  const e = cfg.esquema
  const nombreEsquema = e ? ((e as { nombre?: string }).nombre ?? (e.tipo === 'xlsx' ? 'xlsx' : 'ancho fijo')) : '—'
  const filas: Celda[][] = [
    ['Empresa (CUIT)', cfg.empresaCuit],
    ['Período', u.periodo],
    ['Liquidación', `${u.liquidacion.descripcion} (${u.liquidacion.tipo}, orden ${u.liquidacion.orden})`],
    ['Sucursales', u.filtro.sucursales && u.filtro.sucursales.length > 0 ? u.filtro.sucursales.join(', ') : 'todas'],
    ['Unidad de emisión', `${u.companyId} · ${u.periodo} · ${u.liquidacion.id} · ${(u.filtro.sucursales ?? []).join('+') || 'todas'}`],
    ['Esquema', nombreEsquema],
    ['Versión del esquema', e ? e.version : '—'],
    ['Formato', e ? e.tipo : '—'],
    ['Archivo', meta.archivo.nombre],
    ['sha256 del archivo', meta.archivo.sha256],
    ['Número de emisión de la unidad', meta.versionEmision],
    ['Filas emitidas', meta.filasEmitidas],
    ['Política de reproceso', meta.reproceso],
    ['Versión de las novedades', meta.versionNovedades],
    ['Generado por', meta.usuario],
    ['Fecha', meta.fechaIso],
    ['Aviso', 'Un concepto que el estudio carga a mano en Holistor no tiene que venir también en este archivo.'],
  ]
  return { encabezados: ['Dato', 'Valor'], filas }
}

export function armarResumenControl(lote: LoteCanonico, cfg: ConfigDestinoResuelta, meta: MetaResumen): ResumenControl {
  const destino = destinoHolistor.resumenControl(lote, cfg, [])
  const de = (n: string) => destino.hojas.find((h) => h.nombre === n)!.tabla
  return {
    hojas: [
      { nombre: 'Control', tabla: de('Control') },
      { nombre: 'Cálculos', tabla: hojaCalculos(lote, meta.trazas) },
      { nombre: 'Totales', tabla: de('Totales') },
      { nombre: 'Diferencias', tabla: hojaDiferencias(meta) },
      { nombre: 'Hallazgos', tabla: hojaHallazgos(lote, meta) },
      { nombre: 'Metadatos', tabla: hojaMetadatos(lote, cfg, meta) },
    ],
  }
}
