// Instancia única del repositorio del boceto + hook para que React se entere de los cambios.
import { useSyncExternalStore } from 'react'
import { generarGgmReferencia } from '../../packages/nucleo/src/destinos/__fixtures__/ggm-referencia/generar'
import type { PuertosNomina } from '../../packages/nucleo/src/nomina'
import { crearRepositorio, type Almacen } from './repositorio-memoria'
import { guardar, leer, reiniciarTodo } from './persistencia'

const almacenLocal: Almacen = { leer, guardar, reiniciarTodo }

export const fixture = generarGgmReferencia()
// El reloj real vive acá, en la app: el núcleo solo recibe el puerto.
export const reloj = { ahora: () => new Date() }
export const repo = crearRepositorio(fixture, reloj, almacenLocal)

/** Los puertos que usan los casos de uso de carga y altas (el repositorio en memoria los implementa todos). */
export const puertosNomina: PuertosNomina = { nomina: repo, novedades: repo, config: repo }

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
