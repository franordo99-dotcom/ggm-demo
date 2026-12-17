// Contexto de la emisión (liquidaciones, reparto, altas, cálculo, emisiones) leído una vez por cambio del repositorio.
import { useEffect, useState } from 'react'
import { leerContexto, type ContextoEmision } from '../../packages/nucleo/src/emision'
import { fixture, puertosEmision, useRevisionRepo } from './store'

/** `null` mientras se lee por primera vez. */
export function useContextoEmision(): ContextoEmision | null {
  const rev = useRevisionRepo()
  const [ctx, setCtx] = useState<ContextoEmision | null>(null)
  useEffect(() => {
    let vivo = true
    void leerContexto(puertosEmision, fixture.empresa.id, fixture.periodo).then((c) => { if (vivo) setCtx(c) })
    return () => { vivo = false }
  }, [rev])
  return ctx
}
