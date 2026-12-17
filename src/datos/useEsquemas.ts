// Versiones de esquema del repositorio (semillas de Holistor + las que se crearon en /configuracion).
import { useEffect, useState } from 'react'
import type { RegistroVersionEsquema } from '../../packages/nucleo/src/puertos'
import { ESQUEMAS_SEMILLA } from '../../packages/nucleo/src/destinos/holistor/esquemas'
import type { EsquemaConNombre } from '../../packages/nucleo/src/destinos/comun/esquema-version'
import { repo, useRevisionRepo } from './store'

export interface DatosEsquemas {
  esquemas: EsquemaConNombre[]
  registros: RegistroVersionEsquema[]
}

export function useEsquemas(): DatosEsquemas {
  const rev = useRevisionRepo()
  const [d, setD] = useState<DatosEsquemas>({ esquemas: ESQUEMAS_SEMILLA, registros: [] })
  useEffect(() => {
    let vivo = true
    void Promise.all([repo.esquemas(), repo.registrosEsquema()]).then(([esquemas, registros]) => { if (vivo) setD({ esquemas, registros }) })
    return () => { vivo = false }
  }, [rev])
  return d
}

export const claveEsquema = (e: Pick<EsquemaConNombre, 'nombre' | 'version'>) => `${e.nombre}@${e.version}`

/** Para un selector: por nombre (en el orden de las semillas) y, dentro de cada uno, la versión más nueva primero. */
export function ordenarParaSelector(esquemas: EsquemaConNombre[]): EsquemaConNombre[] {
  const nombres = [...new Set(esquemas.map((e) => e.nombre))]
  return nombres.flatMap((n) => esquemas.filter((e) => e.nombre === n).sort((a, b) => b.version - a.version))
}
