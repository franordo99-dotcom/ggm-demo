// Puerto de azar: el núcleo no usa Math.random; recibe un generador inyectado.
// `azarSemilla` es un PRNG determinista (mulberry32): misma semilla, misma secuencia.
export interface Azar {
  /** Número en [0, 1). */
  siguiente(): number
}

export function azarSemilla(semilla: number): Azar {
  let estado = semilla >>> 0
  return {
    siguiente() {
      estado = (estado + 0x6d2b79f5) >>> 0
      let t = estado
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    },
  }
}
