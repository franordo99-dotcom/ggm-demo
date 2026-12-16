// Lo que necesitan las pantallas de carga y altas: nómina, novedades del período, altas y cruces.
import { useEffect, useState } from 'react'
import type { AliasCruce, AltaPendiente, ConceptoCanonico, Empleado, FilaNovedadCanonica, Sucursal } from '../../packages/nucleo/src/puertos'
import type { MapeoConcepto } from '../../packages/nucleo/src/destinos/tipos'
import { fixture, repo, useRevisionRepo } from './store'

export interface DatosNomina {
  empleados: Empleado[]
  altas: AltaPendiente[]
  cruces: AliasCruce[]
  novedades: FilaNovedadCanonica[]
  version: string
  mapeos: MapeoConcepto[]
  conceptos: ConceptoCanonico[]
  sucursales: Sucursal[]
}

const inicial: DatosNomina = {
  empleados: fixture.empleados, altas: [], cruces: [], novedades: fixture.novedades, version: '', // '' = todavía no se leyó
  mapeos: fixture.mapeos, conceptos: fixture.conceptos, sucursales: fixture.sucursales,
}

export function useNomina(): DatosNomina {
  const rev = useRevisionRepo()
  const [d, setD] = useState(inicial)
  useEffect(() => {
    let vivo = true
    const { id } = fixture.empresa
    void Promise.all([
      repo.empleados(id), repo.altasPendientes(id, fixture.periodo), repo.cruces(id), repo.novedadesDelPeriodo(id, fixture.periodo),
      repo.versionDelPeriodo(id, fixture.periodo), repo.mapeos(id), repo.conceptos(), repo.sucursales(id),
    ]).then(([empleados, altas, cruces, novedades, version, mapeos, conceptos, sucursales]) => {
      if (vivo) setD({ empleados, altas, cruces, novedades, version, mapeos, conceptos, sucursales })
    })
    return () => { vivo = false }
  }, [rev])
  return d
}
