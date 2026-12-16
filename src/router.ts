import { useEffect, useState } from 'react'
import { RUTA_INICIO } from './rutas'

// Router por hash (#/plantilla): funciona abriendo el .html con doble clic (file://).
function rutaActual(): string {
  const h = window.location.hash.replace(/^#/, '')
  const sinQuery = h.split('?')[0]
  return sinQuery === '' ? RUTA_INICIO : sinQuery
}

export function useRuta(): string {
  const [ruta, setRuta] = useState(rutaActual)
  useEffect(() => {
    const alCambiar = () => setRuta(rutaActual())
    window.addEventListener('hashchange', alCambiar)
    return () => window.removeEventListener('hashchange', alCambiar)
  }, [])
  return ruta
}

export function hrefDe(ruta: string): string {
  return '#' + ruta
}
