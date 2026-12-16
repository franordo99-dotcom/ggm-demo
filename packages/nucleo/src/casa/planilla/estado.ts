// Puente entre la planilla (legajo interno) y los datos de nómina (employeeId). Puro: no guarda nada.
import type { AtributoEmpleado, Empleado } from '../../puertos/tipos'
import type { MapeoConcepto } from '../../destinos/tipos'
import type { EstadoPlanilla, FilaAtributo } from './tipos'

export function estadoPlanilla(mapeos: MapeoConcepto[], empleados: Empleado[], atributos: AtributoEmpleado[]): EstadoPlanilla {
  const interno = new Map(empleados.map((e) => [e.id, e.legajoInterno]))
  return {
    mapeos: mapeos.map((m) => ({ ...m })),
    legajos: empleados.map((e) => ({ legajoInterno: e.legajoInterno, legajoHolistor: e.legajoDestino })),
    atributos: atributos.flatMap((a): FilaAtributo[] => {
      const li = interno.get(a.employeeId)
      return li ? [{ legajoInterno: li, clave: a.clave, valor: a.valor, vigenteDesde: a.vigenteDesde }] : []
    }),
  }
}

/** Traslada legajos y atributos de la planilla a los empleados y atributos (los mapeos se guardan aparte). */
export function aplicarEstadoPlanilla(
  estado: EstadoPlanilla, empleados: Empleado[],
): { empleados: Empleado[]; atributos: AtributoEmpleado[] } {
  const legajo = new Map(estado.legajos.map((l) => [l.legajoInterno, l.legajoHolistor]))
  const porInterno = new Map(empleados.map((e) => [e.legajoInterno, e.id]))
  const nuevosEmpleados = empleados.map((e) => (legajo.has(e.legajoInterno) ? { ...e, legajoDestino: legajo.get(e.legajoInterno) ?? null } : { ...e }))
  const nuevosAtributos: AtributoEmpleado[] = estado.atributos.flatMap((a) => {
    const id = porInterno.get(a.legajoInterno)
    return id ? [{ employeeId: id, clave: a.clave, valor: a.valor, vigenteDesde: a.vigenteDesde }] : []
  })
  return { empleados: nuevosEmpleados, atributos: nuevosAtributos }
}
