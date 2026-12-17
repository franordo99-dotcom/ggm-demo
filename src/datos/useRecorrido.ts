// Estado del recorrido guiado (qué pasos están hechos), leído del repositorio cada vez que cambia.
import { useEffect, useState } from 'react'
import { ESTADO_INICIAL, leerEstadoRecorrido, type EstadoRecorrido } from '../../packages/nucleo/src/recorrido'
import { fixture, repo, useRevisionRepo } from './store'

export function useEstadoRecorrido(): EstadoRecorrido {
  const rev = useRevisionRepo()
  const [estado, setEstado] = useState<EstadoRecorrido>(ESTADO_INICIAL)
  useEffect(() => {
    let vivo = true
    void leerEstadoRecorrido({ nomina: repo, calculo: repo, emisiones: repo, esquemas: repo, explicaciones: repo }, fixture.empresa.id, fixture.periodo)
      .then((e) => { if (vivo) setEstado(e) })
    return () => { vivo = false }
  }, [rev])
  return estado
}
