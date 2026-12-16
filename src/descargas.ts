// Descargas del navegador: el archivo lo genera el núcleo (bytes), acá solo se entrega con un Blob.
import type { ArchivoGenerado } from '../packages/nucleo/src/destinos/tipos'

export function descargar(a: Pick<ArchivoGenerado, 'nombre' | 'mime' | 'bytes'>): void {
  const mime = a.mime === 'text/plain' ? 'text/plain;charset=windows-1252' : a.mime
  const url = URL.createObjectURL(new Blob([a.bytes as BlobPart], { type: mime }))
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = a.nombre
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
