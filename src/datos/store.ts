// Instancia única del repositorio del boceto + hook para que React se entere de los cambios.
import { useSyncExternalStore } from 'react'
import { generarGgmReferencia } from '../../packages/nucleo/src/destinos/__fixtures__/ggm-referencia/generar'
import type { PuertosNomina } from '../../packages/nucleo/src/nomina'
import type { PuertosCalculo } from '../../packages/nucleo/src/calculo'
import type { PuertosEmision } from '../../packages/nucleo/src/emision'
import type { PuertosEsquemas } from '../../packages/nucleo/src/destinos/comun/esquema-servicio'
import { crearRepositorio, type Almacen } from './repositorio-memoria'
import { guardar, leer, reiniciarTodo } from './persistencia'

const almacenLocal: Almacen = { leer, guardar, reiniciarTodo }

export const fixture = generarGgmReferencia()
// El reloj real vive acá, en la app: el núcleo solo recibe el puerto.
export const reloj = { ahora: () => new Date() }
export const repo = crearRepositorio(fixture, reloj, almacenLocal)

/** Los puertos que usan los casos de uso de carga y altas (el repositorio en memoria los implementa todos). */
export const puertosNomina: PuertosNomina = { nomina: repo, novedades: repo, config: repo }

/** Los puertos que usa la calculadora (D5). */
export const puertosCalculo: PuertosCalculo = { config: repo, nomina: repo, novedades: repo, calculo: repo, reloj }
/** Los puertos de la emisión (D6). */
export const puertosEmision: PuertosEmision = { config: repo, liquidaciones: repo, nomina: repo, novedades: repo, calculo: repo, emisiones: repo, reloj }
/** Los puertos de la configuración de esquemas (D7). */
export const puertosEsquemas: PuertosEsquemas = { esquemas: repo, reloj }
/** Quién figura en las decisiones y eventos del boceto (no hay autenticación real). */
export const USUARIO_DEMO = 'demo@ggm (sintético)'

let revision = 0
repo.suscribir(() => {
  revision++
})

/** Devuelve un número que cambia cada vez que el repositorio guarda o se reinicia. */
export function useRevisionRepo(): number {
  return useSyncExternalStore(
    (fn) => repo.suscribir(fn),
    () => revision,
  )
}
