// Reparto de las novedades del período entre las liquidaciones (ARCH §4.5, ADR-014).
//   - Toda novedad va a la Mensual, salvo que el estudio la marque para otra liquidación.
//   - Ninguna novedad queda sin liquidación: una asignación inválida la devuelve a la Mensual y avisa.
//   - Un mismo concepto de un mismo empleado no puede ir a dos liquidaciones (bloqueante, P-12): queda en
//     la Mensual, una sola vez, hasta que se corrija la marca.
//   - Invariante: por cada empleado y concepto, la suma sobre todas las liquidaciones es el valor de
//     `novedades`, y cada par está en exactamente una.
// Todo en Decimal: nunca se suman importes en punto flotante.
import { decimal } from '../destinos/comun/numeros'
import type { Hallazgo } from '../destinos/tipos'
import type { Asignacion, FilaNovedadCanonica, Liquidacion } from '../puertos'

export interface VueltaAMensual {
  asignacion: Asignacion
  motivo: string
  /** Las novedades que esa asignación inválida tocaba y que terminaron en la Mensual. */
  novedades: Array<{ employeeId: string; concepto: string }>
}

export interface ConflictoLiquidacion {
  employeeId: string
  concepto: string
  liquidaciones: string[] // ids
}

export interface Reparto {
  mensualId: string
  /** liquidacionId → sus novedades. Toda liquidación válida del período tiene entrada (puede ser vacía). */
  porLiquidacion: Map<string, FilaNovedadCanonica[]>
  vueltas: VueltaAMensual[]
  conflictos: ConflictoLiquidacion[]
  hallazgos: Hallazgo[]
}

/** La Mensual del período: la de tipo `mensual` con el orden más bajo. */
export function mensualDe(liquidaciones: Liquidacion[]): Liquidacion | null {
  return [...liquidaciones].filter((l) => l.tipo === 'mensual').sort((a, b) => a.orden - b.orden || a.id.localeCompare(b.id))[0] ?? null
}

/** Las liquidaciones del período; si falta la Mensual de orden 1, se agrega la que se crea sola con el primer guardado. */
export function liquidacionesConMensual(liquidaciones: Liquidacion[], companyId: string, periodo: string): Liquidacion[] {
  const delPeriodo = liquidaciones.filter((l) => l.periodo === periodo)
  if (mensualDe(delPeriodo)) return delPeriodo
  return [{ id: `liq-mensual-${periodo}`, companyId, periodo, tipo: 'mensual', orden: 1, descripcion: 'Mensual' }, ...delPeriodo]
}

const par = (employeeId: string, concepto: string) => `${employeeId}|${concepto}`

export function repartirNovedades(novedades: FilaNovedadCanonica[], liquidaciones: Liquidacion[], asignaciones: Asignacion[], periodo: string): Reparto {
  const todas = liquidacionesConMensual(liquidaciones, '', periodo)
  const mensual = mensualDe(todas)!
  const validas = new Set(todas.map((l) => l.id))
  const porLiquidacion = new Map<string, FilaNovedadCanonica[]>(todas.map((l) => [l.id, []]))

  const porEmpleado = new Map<string, Asignacion[]>()
  for (const a of asignaciones) porEmpleado.set(a.employeeId, [...(porEmpleado.get(a.employeeId) ?? []), a])

  const hallazgos: Hallazgo[] = []
  const conflictos: ConflictoLiquidacion[] = []
  const conflictoVisto = new Set<string>()
  // asignación inválida → novedades suyas que no tuvieron otro destino válido
  const devueltas = new Map<Asignacion, Array<{ employeeId: string; concepto: string }>>()

  for (const n of novedades) {
    const delEmpleado = porEmpleado.get(n.employeeId) ?? []
    const aplicables = delEmpleado.filter((a) => a.concepto === null || a.concepto === n.concepto)
    const destinos = new Set(aplicables.filter((a) => validas.has(a.liquidacionId) && a.liquidacionId !== mensual.id).map((a) => a.liquidacionId))
    let destino = mensual.id
    if (destinos.size === 1) destino = [...destinos][0]
    else if (destinos.size > 1) {
      const k = par(n.employeeId, n.concepto)
      if (!conflictoVisto.has(k)) {
        conflictoVisto.add(k)
        const liquidacionesEnConflicto = [...destinos].sort()
        conflictos.push({ employeeId: n.employeeId, concepto: n.concepto, liquidaciones: liquidacionesEnConflicto })
        hallazgos.push({
          severidad: 'bloqueante', codigo: 'CONCEPTO_EN_DOS_LIQUIDACIONES', employeeId: n.employeeId, concepto: n.concepto,
          mensaje: `El concepto ${n.concepto} del empleado está marcado para ${liquidacionesEnConflicto.length} liquidaciones (${liquidacionesEnConflicto.join(', ')}): tiene que ir a una sola. Mientras tanto queda en la Mensual.`,
        })
      }
    }
    porLiquidacion.get(destino)!.push(n)
    if (destinos.size === 0) {
      for (const a of aplicables.filter((x) => !validas.has(x.liquidacionId))) devueltas.set(a, [...(devueltas.get(a) ?? []), { employeeId: n.employeeId, concepto: n.concepto }])
    }
  }

  const vueltas: VueltaAMensual[] = []
  for (const [asignacion, nov] of devueltas) {
    const motivo = 'La liquidación a la que estaba asignada no existe en este período (se borró o es de otro período).'
    vueltas.push({ asignacion, motivo, novedades: nov })
    const conceptos = [...new Set(nov.map((x) => x.concepto))].sort()
    hallazgos.push({
      severidad: 'aviso', codigo: 'ASIGNACION_INVALIDA', employeeId: asignacion.employeeId, ...(asignacion.concepto ? { concepto: asignacion.concepto } : {}),
      mensaje: `${motivo} ${nov.length} novedad(es) (${conceptos.join(', ')}) volvieron a la Mensual.`,
    })
  }

  return { mensualId: mensual.id, porLiquidacion, vueltas, conflictos, hallazgos }
}

/** Comprueba el invariante del reparto. Vacío = se cumple. */
export function verificarInvariante(novedades: FilaNovedadCanonica[], reparto: Reparto): Hallazgo[] {
  const esperado = new Map<string, ReturnType<typeof decimal>>()
  for (const n of novedades) esperado.set(par(n.employeeId, n.concepto), (esperado.get(par(n.employeeId, n.concepto)) ?? decimal(0)).plus(decimal(n.valor)))
  const real = new Map<string, ReturnType<typeof decimal>>()
  const enLiquidaciones = new Map<string, Set<string>>()
  for (const [liqId, filas] of reparto.porLiquidacion) {
    for (const n of filas) {
      const k = par(n.employeeId, n.concepto)
      real.set(k, (real.get(k) ?? decimal(0)).plus(decimal(n.valor)))
      enLiquidaciones.set(k, (enLiquidaciones.get(k) ?? new Set()).add(liqId))
    }
  }
  const h: Hallazgo[] = []
  const roto = (k: string, detalle: string) => {
    const [employeeId, concepto] = k.split('|')
    h.push({ severidad: 'bloqueante', codigo: 'INVARIANTE_ROTO', employeeId, concepto, mensaje: `El reparto entre liquidaciones no cuadra para ${concepto}: ${detalle}.` })
  }
  for (const [k, v] of esperado) {
    const r = real.get(k)
    if (!r) roto(k, 'no quedó en ninguna liquidación')
    else if (!r.eq(v)) roto(k, `suma ${r.toString()} entre liquidaciones y las novedades dicen ${v.toString()}`)
    else if ((enLiquidaciones.get(k)?.size ?? 0) !== 1) roto(k, `está en ${enLiquidaciones.get(k)?.size ?? 0} liquidaciones y tiene que estar en una`)
  }
  for (const k of real.keys()) if (!esperado.has(k)) roto(k, 'aparece en una liquidación y no está en las novedades')
  return h
}
