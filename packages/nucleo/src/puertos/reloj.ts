// Puerto de reloj: el núcleo nunca lee la hora del sistema; la recibe inyectada.
// La app (o estudio360) implementa `Reloj` con la hora real; los tests, con `relojFijo`.
export interface Reloj {
  ahora(): Date
}

/** Reloj de pruebas: devuelve siempre el mismo instante (copia, para que nadie lo mute). */
export function relojFijo(iso: string): Reloj {
  const instante = new Date(iso)
  if (Number.isNaN(instante.getTime())) {
    throw new Error(`relojFijo: fecha inválida "${iso}"`)
  }
  return { ahora: () => new Date(instante.getTime()) }
}
