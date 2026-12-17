// Recorrido guiado de punta a punta (DEMO_SPEC §4, D9): qué pasos tiene y cómo se sabe si cada uno está hecho.
// Puro: recibe un resumen del estado (lo arma la app leyendo los puertos) y las pantallas ya visitadas.

export interface PasoRecorrido {
  id: string
  ruta: string
  titulo: string
  /** Qué hacer en la pantalla (una frase, en imperativo). */
  hacer: string
  /** Qué tiene que pasar para que el paso quede hecho. */
  criterio: string
  /** Un paso opcional no frena el "siguiente paso" ni cuenta para completar el recorrido. */
  opcional?: boolean
}

export const PASOS_RECORRIDO: readonly PasoRecorrido[] = [
  { id: 'plantilla', ruta: '/plantilla', titulo: 'Plantilla del cliente', hacer: 'Mirá las columnas que definió el estudio y bajá la plantilla completa o la de una sucursal.', criterio: 'Visitar la pantalla.' },
  { id: 'carga', ruta: '/carga', titulo: 'Carga de novedades', hacer: 'Subí el Excel de entrada del fixture (botón de ejemplo): trae 2 nombres que no están en la nómina.', criterio: 'Hay altas pendientes registradas por la carga.' },
  { id: 'altas', ruta: '/altas', titulo: 'Altas pendientes', hacer: 'Resolvé los 2 desconocidos. Descartarlos alcanza para seguir; si das de alta a uno, el cálculo lo va a bloquear hasta que le cargues convenio y remuneración por la planilla.', criterio: 'Hubo carga y no queda ninguna alta pendiente.' },
  { id: 'calculo', ruta: '/calculo', titulo: 'Cálculo con traza', hacer: 'Calculá en borrador, abrí la traza de un importe y aplicá la corrida.', criterio: 'Hay una corrida aplicada del período.' },
  { id: 'liquidaciones', ruta: '/liquidaciones', titulo: 'Liquidaciones', hacer: 'Revisá la Mensual, Vacaciones y Liq. final y el invariante del reparto.', criterio: 'Visitar la pantalla.' },
  { id: 'emision', ruta: '/emision', titulo: 'Emisión', hacer: 'Emití la Mensual con el esquema vigente y descargá el xlsx de Holistor.', criterio: 'Hay una emisión vigente.' },
  { id: 'resumen', ruta: '/resumen', titulo: 'Resumen de control', hacer: 'Abrí el resumen de la emisión vigente y descargá sus 6 hojas.', criterio: 'La emisión vigente trae su resumen.' },
  { id: 'comparador', ruta: '/comparador', titulo: 'Comparador', hacer: 'Cargá los ejemplos real y auxiliar y explicá las diferencias de NETO.', criterio: 'Hay al menos una explicación escrita.' },
  { id: 'esquemas', ruta: '/configuracion', titulo: 'Esquemas y versiones', hacer: 'Cambiá el orden de una columna y guardá la versión nueva, o creá un esquema nuevo.', criterio: 'Se creó una versión o un esquema nuevo.', opcional: true },
] as const

/** Lo que la app lee de los puertos para saber en qué punto está el recorrido. */
export interface EstadoRecorrido {
  /** Altas registradas del período (pendientes y ya resueltas). */
  altasTotal: number
  altasPendientes: number
  corridaAplicada: boolean
  emisionesVigentes: number
  emisionVigenteConResumen: boolean
  /** Versiones o esquemas creados desde la pantalla (no las semillas). */
  versionesEsquemaCreadas: number
  explicacionesComparador: number
}

export const ESTADO_INICIAL: EstadoRecorrido = {
  altasTotal: 0, altasPendientes: 0, corridaAplicada: false, emisionesVigentes: 0, emisionVigenteConResumen: false, versionesEsquemaCreadas: 0, explicacionesComparador: 0,
}

export type EstadoPaso = 'hecho' | 'pendiente' | 'opcional'

export interface PasoEvaluado extends PasoRecorrido {
  estado: EstadoPaso
  /** `true` en el primer paso obligatorio sin hacer: lo que sigue. */
  esSiguiente: boolean
}

export interface ResultadoRecorrido {
  pasos: PasoEvaluado[]
  hechos: number
  obligatorios: number
  completo: boolean
  siguiente: PasoEvaluado | null
}

function hecho(id: string, e: EstadoRecorrido, visitadas: ReadonlySet<string>, ruta: string): boolean {
  switch (id) {
    case 'carga': return e.altasTotal > 0
    case 'altas': return e.altasTotal > 0 && e.altasPendientes === 0
    case 'calculo': return e.corridaAplicada
    case 'emision': return e.emisionesVigentes > 0
    case 'resumen': return e.emisionVigenteConResumen
    case 'comparador': return e.explicacionesComparador > 0
    case 'esquemas': return e.versionesEsquemaCreadas > 0
    default: return visitadas.has(ruta)
  }
}

export function evaluarRecorrido(e: EstadoRecorrido, visitadas: Iterable<string>): ResultadoRecorrido {
  const vistas = new Set(visitadas)
  let siguienteMarcado = false
  const pasos: PasoEvaluado[] = PASOS_RECORRIDO.map((p) => {
    const ok = hecho(p.id, e, vistas, p.ruta)
    const estado: EstadoPaso = ok ? 'hecho' : p.opcional ? 'opcional' : 'pendiente'
    const esSiguiente = !ok && !p.opcional && !siguienteMarcado
    if (esSiguiente) siguienteMarcado = true
    return { ...p, estado, esSiguiente }
  })
  const obligatorios = pasos.filter((p) => !p.opcional).length
  const hechos = pasos.filter((p) => !p.opcional && p.estado === 'hecho').length
  return { pasos, hechos, obligatorios, completo: hechos === obligatorios, siguiente: pasos.find((p) => p.esSiguiente) ?? null }
}
