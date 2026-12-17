// Diff de una emisión contra la anterior de la misma unidad y política de reproceso (ARCH §4.5).
// Se compara lo que se emitió (legajo × concepto), no lo que había en novedades: los conceptos de entrada
// de cálculo no viajan al archivo y no cuentan como cambios.
import { decimal } from '../destinos/comun/numeros'
import type { Hallazgo, LoteCanonico } from '../destinos/tipos'
import type { Empleado, FilaEmitida } from '../puertos'

export type PoliticaReproceso = 'avisar' | 'emitir_en_cero' | 'instruir_borrado'

export interface FilaDiff {
  employeeId: string
  legajo: string
  concepto: string
  codigo: string
  campo: string
  antes: string | null
  despues: string | null
}

export interface DiffEmision {
  hayAnterior: boolean
  nuevos: FilaDiff[]
  cambiados: FilaDiff[]
  /** Estaban en la emisión anterior y ya no están: es un aviso fuerte (P-08). */
  desaparecidos: FilaDiff[]
  iguales: number
}

const clave = (f: Pick<FilaEmitida, 'employeeId' | 'concepto'>) => `${f.employeeId}|${f.concepto}`
const cmp = (a: FilaDiff, b: FilaDiff) => a.legajo.localeCompare(b.legajo, 'es', { numeric: true }) || a.concepto.localeCompare(b.concepto)

export function diffEmision(anterior: FilaEmitida[] | null, actual: FilaEmitida[]): DiffEmision {
  if (anterior === null) {
    return { hayAnterior: false, nuevos: actual.map((f) => aFila(f, null, f.valor)).sort(cmp), cambiados: [], desaparecidos: [], iguales: 0 }
  }
  const previo = new Map(anterior.map((f) => [clave(f), f]))
  const vistos = new Set<string>()
  const nuevos: FilaDiff[] = []
  const cambiados: FilaDiff[] = []
  let iguales = 0
  for (const f of actual) {
    const k = clave(f)
    vistos.add(k)
    const p = previo.get(k)
    if (!p) nuevos.push(aFila(f, null, f.valor))
    else if (decimal(p.valor).eq(decimal(f.valor))) iguales++
    else cambiados.push(aFila(f, p.valor, f.valor))
  }
  // Un valor 0 que ya no viene no pisa nada en Holistor (p. ej. lo emitido en cero por la política): no es un desaparecido.
  const desaparecidos = anterior.filter((f) => !vistos.has(clave(f)) && !decimal(f.valor).isZero()).map((f) => aFila(f, f.valor, null))
  return { hayAnterior: true, nuevos: nuevos.sort(cmp), cambiados: cambiados.sort(cmp), desaparecidos: desaparecidos.sort(cmp), iguales }
}

function aFila(f: FilaEmitida, antes: string | null, despues: string | null): FilaDiff {
  return { employeeId: f.employeeId, legajo: f.legajo, concepto: f.concepto, codigo: f.codigo, campo: f.campo, antes, despues }
}

export interface ResultadoPolitica {
  lote: LoteCanonico
  hallazgos: Hallazgo[]
  /** Qué tiene que hacer el estudio a mano en Holistor (política `instruir_borrado`). */
  instrucciones: string[]
}

const CAUSA = 'El concepto ya no está en esta liquidación (se borró la novedad, se marcó para otra liquidación o el empleado salió del lote).'

/** Qué hacer con lo que desapareció respecto de la emisión anterior. Devuelve un lote nuevo: no muta el que recibe. */
export function aplicarPoliticaReproceso(politica: PoliticaReproceso, lote: LoteCanonico, desaparecidos: FilaDiff[], empleados: Empleado[]): ResultadoPolitica {
  if (desaparecidos.length === 0) return { lote, hallazgos: [], instrucciones: [] }
  const base = (d: FilaDiff) => ({ severidad: 'aviso' as const, employeeId: d.employeeId, concepto: d.concepto })
  if (politica === 'avisar') {
    return {
      lote, instrucciones: [],
      hallazgos: desaparecidos.map((d): Hallazgo => ({
        ...base(d), codigo: 'DESAPARECIDO',
        mensaje: `Aviso fuerte: el legajo ${d.legajo} tenía ${d.concepto} = ${d.antes} en la emisión anterior y ahora no viene. ${CAUSA} Holistor no toca lo que no viene en el archivo: el valor anterior seguiría cargado.`,
      })),
    }
  }
  if (politica === 'emitir_en_cero') {
    const empleadosLote = [...lote.empleados]
    const porId = new Map(empleados.map((x) => [x.id, x]))
    const enLote = new Set(empleadosLote.map((e) => e.employeeId))
    const items = [...lote.items]
    for (const d of desaparecidos) {
      if (!enLote.has(d.employeeId)) {
        const e = porId.get(d.employeeId)
        empleadosLote.push({ employeeId: d.employeeId, legajoDestino: e?.legajoDestino ?? d.legajo, sucursal: e?.sucursal ?? '' })
        enLote.add(d.employeeId)
      }
      items.push({ employeeId: d.employeeId, concepto: d.concepto, valor: 0, origen: 'sistema' })
    }
    return {
      lote: { ...lote, empleados: empleadosLote, items }, instrucciones: [],
      hallazgos: desaparecidos.map((d): Hallazgo => ({ ...base(d), codigo: 'DESAPARECIDO_EN_CERO', mensaje: `El legajo ${d.legajo} tenía ${d.concepto} = ${d.antes} y ya no viene: se emite en cero para pisar el valor anterior. ${CAUSA}` })),
    }
  }
  const instrucciones = desaparecidos.map((d) => `Borrar a mano en Holistor: legajo ${d.legajo}, concepto ${d.codigo} (${d.concepto}), que tenía ${d.antes}.`)
  return {
    lote, instrucciones,
    hallazgos: desaparecidos.map((d, i): Hallazgo => ({ ...base(d), codigo: 'DESAPARECIDO_INSTRUIR_BORRADO', mensaje: `${instrucciones[i]} ${CAUSA} Para el archivo xlsx no está documentado cómo reprocesa Holistor (P-07).` })),
  }
}
