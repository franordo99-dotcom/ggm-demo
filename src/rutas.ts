// Pantallas del recorrido (DEMO_SPEC §3). `etapa` = la etapa del boceto que la llena.
export interface RutaDemo {
  ruta: string
  etiqueta: string
  titulo: string
  descripcion: string
  modulos: string[]
  etapa: string
  /** Etapa en que ya hay una parte usable de la pantalla, antes de `etapa` (la pantalla completa). */
  etapaParcial?: string
  parcial?: string
}

export const RUTAS: RutaDemo[] = [
  {
    ruta: '/',
    etiqueta: 'Inicio',
    titulo: 'Casa GGM',
    descripcion: 'Casa sintética con su empresa de referencia y el recorrido guiado paso a paso, con el estado de cada paso.',
    modulos: [],
    etapa: 'D9',
  },
  {
    ruta: '/datos',
    etiqueta: 'Datos',
    titulo: 'Datos de referencia',
    descripcion: 'Fixture ggm-referencia: empleados, sucursales, novedades del período y salidas sintéticas, servidos por el repositorio en memoria.',
    modulos: ['puertos/', 'destinos/__fixtures__'],
    etapa: 'D1',
  },
  {
    ruta: '/holistor',
    etiqueta: 'Holistor',
    titulo: 'Destino Holistor',
    descripcion: 'Genera el xlsx y los txt de ancho fijo (40 y 38) del fixture, con hallazgos bloqueantes, vista previa y descargas.',
    modulos: ['destinos/comun', 'destinos/holistor'],
    etapa: 'D2',
  },
  {
    ruta: '/plantilla',
    etiqueta: 'Plantilla',
    titulo: 'Plantilla por cliente',
    descripcion: 'Columnas definidas por el estudio (etiqueta y orden por concepto); descarga de la plantilla completa o por sucursal.',
    modulos: ['casa/', 'destinos/holistor'],
    etapa: 'D3',
  },
  {
    ruta: '/carga',
    etiqueta: 'Carga',
    titulo: 'Carga de novedades',
    descripcion: 'Grilla con las columnas de la plantilla, subida de Excel y marcado de empleado o celda para otra liquidación.',
    modulos: ['nomina/', 'emision/'],
    etapa: 'D4',
  },
  {
    ruta: '/altas',
    etiqueta: 'Altas',
    titulo: 'Altas pendientes',
    descripcion: 'Dar de alta, asociar o descartar desconocidos; un empleado sin novedades no es una baja; lectura de S360_NOMINA.',
    modulos: ['nomina/'],
    etapa: 'D4',
  },
  {
    ruta: '/calculo',
    etiqueta: 'Cálculo',
    titulo: 'Calculadora con traza',
    descripcion: 'Reglas con expresión editable y validada, corrida en borrador, traza expandible, conflictos y aplicar o descartar.',
    modulos: ['calculo/'],
    etapa: 'D5',
  },
  {
    ruta: '/calculo/historico',
    etiqueta: 'Histórico',
    titulo: 'Histórico de cálculo',
    descripcion: 'Carga inicial de 6 S360_CONTROL, cobertura por empleado × mes y parámetro de historia insuficiente.',
    modulos: ['calculo/', 'lectores/'],
    etapa: 'D5',
  },
  {
    ruta: '/liquidaciones',
    etiqueta: 'Liquidaciones',
    titulo: 'Liquidaciones del período',
    descripcion: 'Mensual automática, Vacaciones y Liq. final; asignaciones e invariante.',
    modulos: ['emision/'],
    etapa: 'D6',
  },
  {
    ruta: '/emision',
    etiqueta: 'Emisión',
    titulo: 'Emisión',
    descripcion: 'Elegir liquidación y sucursales, ver hallazgos, generar xlsx o txt y descargar; reemisión con diff.',
    modulos: ['emision/', 'destinos/'],
    etapa: 'D6',
  },
  {
    ruta: '/resumen',
    etiqueta: 'Resumen',
    titulo: 'Resumen de control',
    descripcion: 'Control, Cálculos, Totales, Diferencias, Hallazgos y Metadatos.',
    modulos: ['emision/'],
    etapa: 'D6',
  },
  {
    ruta: '/configuracion',
    etiqueta: 'Configuración',
    titulo: 'Configuración de esquema y mapeos',
    descripcion: 'Esquemas y versiones (xlsx, txt40, txt38) con vista previa; planilla de mapeos; herencia casa → empresa.',
    modulos: ['destinos/comun', 'casa/'],
    etapa: 'D7',
    etapaParcial: 'D3',
    parcial: 'Mapeos y herencia (D3). Los esquemas con vista previa llegan en D7.',
  },
  {
    ruta: '/comparador',
    etiqueta: 'Comparador',
    titulo: 'Comparador',
    descripcion: 'Dos S360_CONTROL sintéticos más una emisión: diferencias y NETO, con explicación.',
    modulos: ['comparador/'],
    etapa: 'D8',
  },
]

export const RUTA_INICIO = '/'

export function buscarRuta(ruta: string): RutaDemo | undefined {
  return RUTAS.find((r) => r.ruta === ruta)
}

/** Última etapa entregada: las pantallas de etapas posteriores son vacías. */
export const ETAPA_ACTUAL = 3

export function estaLista(r: RutaDemo): boolean {
  return Number(r.etapa.slice(1)) <= ETAPA_ACTUAL
}

/** Pantalla con una parte ya usable aunque su etapa completa no haya llegado. */
export function estaParcial(r: RutaDemo): boolean {
  return !estaLista(r) && r.etapaParcial !== undefined && Number(r.etapaParcial.slice(1)) <= ETAPA_ACTUAL
}
