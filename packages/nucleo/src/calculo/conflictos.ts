// Conflicto entre cálculo y carga manual (ARCH §4.4): si el concepto de salida ya tiene un valor que NO
// escribió la última corrida aplicada (alguien lo cargó a mano, o vino de un Excel), es bloqueante y el
// usuario elige cuál gana. La decisión queda registrada en la corrida.
import type { CambioNovedad, FilaNovedadCanonica } from '../puertos/tipos'
import { D } from './evaluador'
import type { AplicacionCorrida, ConflictoCalculo, CorridaCalculo, DecisionConflicto, EscritoCalculo, ResultadoRegla } from './tipos'

export const claveConflicto = (employeeId: string, concepto: string) => `${employeeId}|${concepto}`

export function detectarConflictos(resultados: ResultadoRegla[], novedades: FilaNovedadCanonica[], ultima: AplicacionCorrida | null): ConflictoCalculo[] {
  const actuales = new Map(novedades.map((n) => [claveConflicto(n.employeeId, n.concepto), n]))
  const escritos = new Map((ultima?.escritos ?? []).map((x) => [claveConflicto(x.employeeId, x.concepto), x]))
  const conflictos: ConflictoCalculo[] = []
  for (const r of resultados) {
    if (!r.conceptoSalida) continue
    const k = claveConflicto(r.employeeId, r.conceptoSalida)
    const actual = actuales.get(k)
    if (!actual) continue
    if (new D(String(actual.valor)).eq(new D(r.valorTexto))) continue // ya vale lo mismo: no hay nada que pisar
    const mio = escritos.get(k)
    if (actual.origen === 'calculo' && mio && new D(String(mio.valor)).eq(new D(String(actual.valor)))) continue // lo escribió la última corrida: se actualiza
    conflictos.push({ employeeId: r.employeeId, concepto: r.conceptoSalida, valorManual: actual.valor, origenManual: actual.origen, valorCalculo: r.valor, trazaId: r.trazaId })
  }
  return conflictos
}

export type MotivoNoAplicable = 'estado' | 'bloqueos' | 'conflictos_sin_decidir'

export type PlanAplicacion =
  | {
      ok: true
      cambios: CambioNovedad[]
      escritos: EscritoCalculo[]
      retirados: AplicacionCorrida['retirados']
      excluidosPorBloqueo: string[]
    }
  | { ok: false; motivo: MotivoNoAplicable; mensaje: string }

export interface ArgsPlan {
  corrida: CorridaCalculo
  novedades: FilaNovedadCanonica[]
  ultimaAplicada: AplicacionCorrida | null
  parcial: boolean
}

/** Qué hay que escribir en `novedades` para aplicar la corrida. Función pura: el servicio es el que guarda. */
export function planificarAplicacion({ corrida, novedades, ultimaAplicada, parcial }: ArgsPlan): PlanAplicacion {
  if (corrida.estado !== 'borrador') return { ok: false, motivo: 'estado', mensaje: `La corrida está ${corrida.estado}: solo se aplica un borrador.` }
  if (corrida.bloqueos.length > 0 && !parcial) {
    return { ok: false, motivo: 'bloqueos', mensaje: `La corrida tiene ${corrida.bloqueos.length} bloqueo${corrida.bloqueos.length === 1 ? '' : 's'}: resolvelos o aplicá solo lo calculable.` }
  }
  const decididos = new Set(corrida.decisiones.map((d) => claveConflicto(d.employeeId, d.concepto)))
  const excluidos = new Set(corrida.bloqueos.map((b) => b.employeeId))
  const pendientes = corrida.conflictos.filter((c) => !excluidos.has(c.employeeId) && !decididos.has(claveConflicto(c.employeeId, c.concepto)))
  if (pendientes.length > 0) {
    return { ok: false, motivo: 'conflictos_sin_decidir', mensaje: `Hay ${pendientes.length} conflicto${pendientes.length === 1 ? '' : 's'} sin decidir (carga manual contra cálculo).` }
  }

  const actuales = new Map(novedades.map((n) => [claveConflicto(n.employeeId, n.concepto), n]))
  const cambios: CambioNovedad[] = []
  const escritos: EscritoCalculo[] = []
  const hayResultado = new Set<string>()
  for (const r of corrida.resultados) {
    if (!r.conceptoSalida) continue
    hayResultado.add(claveConflicto(r.employeeId, r.conceptoSalida))
    if (excluidos.has(r.employeeId)) continue
    const k = claveConflicto(r.employeeId, r.conceptoSalida)
    const d: DecisionConflicto | undefined = corrida.decisiones.find((x) => claveConflicto(x.employeeId, x.concepto) === k)
    if (d?.elegido === 'manual') continue // gana lo cargado a mano: el cálculo no escribe
    const actual = actuales.get(k)
    const igual = actual !== undefined && new D(String(actual.valor)).eq(new D(r.valorTexto))
    if (!(igual && actual!.origen === 'calculo')) {
      cambios.push({ companyId: corrida.companyId, periodo: corrida.periodo, employeeId: r.employeeId, concepto: r.conceptoSalida, valor: r.valor, origen: 'calculo' })
    }
    escritos.push({ employeeId: r.employeeId, concepto: r.conceptoSalida, valor: r.valor, trazaId: r.trazaId })
  }

  // Aplicación parcial: los empleados bloqueados no se tocan, y lo que la corrida anterior les escribió sigue siendo
  // «de cálculo» (si no, en la próxima corrida su valor se vería como carga manual y daría un conflicto falso).
  for (const x of ultimaAplicada?.escritos ?? []) {
    if (excluidos.has(x.employeeId)) escritos.push(x)
  }

  // Lo que la corrida anterior escribió y esta ya no calcula (cambió la condición, se quitó la novedad) se retira,
  // salvo que alguien lo haya tocado a mano desde entonces.
  const retirados: AplicacionCorrida['retirados'] = []
  for (const x of ultimaAplicada?.escritos ?? []) {
    const k = claveConflicto(x.employeeId, x.concepto)
    if (hayResultado.has(k) || excluidos.has(x.employeeId)) continue
    const actual = actuales.get(k)
    if (!actual || actual.origen !== 'calculo') continue
    cambios.push({ companyId: corrida.companyId, periodo: corrida.periodo, employeeId: x.employeeId, concepto: x.concepto, valor: null, origen: 'calculo' })
    retirados.push({ employeeId: x.employeeId, concepto: x.concepto, valorAnterior: actual.valor })
  }
  return { ok: true, cambios, escritos, retirados, excluidosPorBloqueo: [...excluidos].sort() }
}
