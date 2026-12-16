// Vocabulario propio de Holistor, para el test simétrico: ningún otro destino (Kaspar / Sueldos.net) puede
// contenerlo (M3 de estudio360). `patrones` son fuentes de RegExp (se prueban con la bandera `u`).
import { ESQUEMAS_SEMILLA } from './esquemas'

export interface VocabularioProhibido {
  literales: string[]
  patrones: string[]
}

export function vocabularioProhibido(): VocabularioProhibido {
  return {
    literales: ['Holistor', 'HOLISTOR', '.prn', 'Conc', 'Porcen', ...ESQUEMAS_SEMILLA.map((e) => e.nombre)],
    patrones: ['(?<![0-9])[0-9]{6}(?![0-9])'], // código de concepto de 6 dígitos
  }
}
