// Las 6 reglas de ejemplo de ARCH §4.4 como configuración de `ggm_referencia`.
// Son ILUSTRATIVAS (P-10): las fórmulas reales las define el estudio. En particular, el divisor de
// vacaciones de CAMIONEROS (`<divisor P-10>` en el ARCH) está puesto en 30 solo para que la regla corra.
import type { ReglaCalculo } from './tipos'

const base = { version: 1, vigenteDesde: '2026-12', activa: true } as const
const dos = { decimales: 2, modo: 'half_up' } as const

export const REGLAS_GGM: ReglaCalculo[] = [
  {
    ...base,
    clave: 'HE50_IMPORTE',
    tipo: 'formula',
    conceptoSalida: 'HE_50_IMP',
    condicion: 'nov.HE_50 > 0',
    expresion: 'emp.remuneracion / 200 * 1.5 * nov.HE_50',
    redondeo: dos,
    descripcion: 'Horas extra al 50 %: remuneración / 200 × 1,5 × horas.',
  },
  {
    ...base,
    clave: 'VALOR_DIA',
    tipo: 'formula',
    conceptoSalida: null,
    condicion: null,
    expresion: 'emp.remuneracion / 30',
    redondeo: dos,
    descripcion: 'Valor del día (auxiliar: no se escribe en novedades; lo usan otras reglas).',
  },
  {
    ...base,
    clave: 'LLEGADAS_TARDE',
    tipo: 'formula',
    conceptoSalida: 'DESC_TARDE',
    condicion: 'nov.MIN_TARDE > 0',
    expresion: 'calc.VALOR_DIA / 8 / 60 * nov.MIN_TARDE',
    redondeo: dos,
    descripcion: 'Descuento por llegadas tarde: valor del día / 8 hs / 60 min × minutos.',
  },
  {
    ...base,
    clave: 'VAC_COMERCIO',
    tipo: 'formula',
    conceptoSalida: 'VAC_IMP',
    condicion: 'emp.convenio == "COMERCIO" and nov.VAC_DIAS > 0',
    expresion: '(emp.remuneracion + base("COMISION", 6, "promedio")) / 25 * nov.VAC_DIAS',
    redondeo: dos,
    descripcion: 'Vacaciones, comercio: (remuneración + comisión promedio de 6 meses) / 25 × días.',
  },
  {
    ...base,
    clave: 'VAC_CAMIONEROS',
    tipo: 'formula',
    conceptoSalida: 'VAC_IMP',
    condicion: 'emp.convenio == "CAMIONEROS" and nov.VAC_DIAS > 0',
    expresion: '(emp.remuneracion + base("COMISION", 6, "promedio")) / 30 * nov.VAC_DIAS',
    redondeo: dos,
    descripcion: 'Vacaciones, camioneros. El divisor 30 es provisorio: lo define el estudio (P-10).',
  },
  {
    ...base,
    clave: 'BASICO_MES',
    tipo: 'formula',
    conceptoSalida: null,
    condicion: null,
    expresion: 'tabla("BASICOS", emp.convenio, emp.categoria)',
    redondeo: dos,
    descripcion: 'Básico del mes según la tabla de valores (auxiliar: no se escribe en novedades).',
  },
]
