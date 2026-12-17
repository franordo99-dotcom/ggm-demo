// Arma el `EstadoRecorrido` leyendo los puertos (lo usa la app para el stepper y el test de recorrido).
import type { RepoCalculo, RepoEmisiones, RepoEsquemas, RepoExplicaciones, RepoNomina } from '../puertos/tipos'
import { HOJAS_RESUMEN } from '../emision/resumen'
import type { EstadoRecorrido } from './pasos'

export interface PuertosRecorrido {
  nomina: Pick<RepoNomina, 'altasPendientes'>
  calculo: Pick<RepoCalculo, 'corridas'>
  emisiones: Pick<RepoEmisiones, 'emisiones'>
  esquemas: Pick<RepoEsquemas, 'registrosEsquema'>
  explicaciones: Pick<RepoExplicaciones, 'explicacionesComparador'>
}

export async function leerEstadoRecorrido(p: PuertosRecorrido, companyId: string, periodo: string): Promise<EstadoRecorrido> {
  const [altas, corridas, emisiones, registros, explicaciones] = await Promise.all([
    p.nomina.altasPendientes(companyId, periodo), p.calculo.corridas(companyId, periodo), p.emisiones.emisiones(companyId, periodo),
    p.esquemas.registrosEsquema(), p.explicaciones.explicacionesComparador(companyId, periodo),
  ])
  const vigentes = emisiones.filter((e) => e.estado === 'vigente')
  return {
    altasTotal: altas.length,
    altasPendientes: altas.filter((a) => a.estado === 'pendiente').length,
    corridaAplicada: corridas.some((c) => c.estado === 'aplicada'),
    emisionesVigentes: vigentes.length,
    emisionVigenteConResumen: vigentes.some((e) => (e.resumen?.length ?? 0) === HOJAS_RESUMEN.length),
    versionesEsquemaCreadas: registros.length,
    explicacionesComparador: Object.keys(explicaciones).filter((k) => explicaciones[k].trim() !== '').length,
  }
}
