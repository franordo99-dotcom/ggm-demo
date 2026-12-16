// Lee del repositorio lo que necesitan las pantallas de plantilla y configuración (mapeos, nómina,
// novedades, eventos de planilla). Se vuelve a leer cada vez que el repositorio cambia.
import { useEffect, useState } from 'react'
import type { AtributoEmpleado, ConceptoCanonico, Empleado, FilaNovedadCanonica, Sucursal } from '../../packages/nucleo/src/puertos'
import type { MapeoConcepto } from '../../packages/nucleo/src/destinos/tipos'
import type { EventoPlanilla } from '../../packages/nucleo/src/casa/planilla/tipos'
import { fixture, repo, useRevisionRepo } from './store'

export interface DatosConfig {
  mapeos: MapeoConcepto[]
  empleados: Empleado[]
  atributos: AtributoEmpleado[]
  conceptos: ConceptoCanonico[]
  sucursales: Sucursal[]
  novedades: FilaNovedadCanonica[]
  eventos: EventoPlanilla[]
}

const inicial: DatosConfig = {
  mapeos: fixture.mapeos, empleados: fixture.empleados, atributos: fixture.atributos, conceptos: fixture.conceptos,
  sucursales: fixture.sucursales, novedades: fixture.novedades, eventos: [],
}

export function useConfig(): DatosConfig {
  const rev = useRevisionRepo()
  const [d, setD] = useState(inicial)
  useEffect(() => {
    let vivo = true
    const id = fixture.empresa.id
    void Promise.all([
      repo.mapeos(id), repo.empleados(id), repo.atributos(id), repo.conceptos(), repo.sucursales(id),
      repo.novedadesDelPeriodo(id, fixture.periodo), repo.eventosPlanilla(id),
    ]).then(([mapeos, empleados, atributos, conceptos, sucursales, novedades, eventos]) => {
      if (vivo) setD({ mapeos, empleados, atributos, conceptos, sucursales, novedades, eventos })
    })
    return () => { vivo = false }
  }, [rev])
  return d
}
