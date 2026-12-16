// Cruce de una fila del Excel con la nómina: CUIL → nombre → legajo (ARCH §4.6). Con IA apagada y sin
// CUIL en el Excel, el cruce es por legajo y nombre. Si las pistas se contradicen, no se adivina:
// queda "ambiguo" y lo resuelve una persona.
import type { AliasCruce, Empleado } from '../puertos/tipos'
import { claveLegajo, claveNombre, normalizarCuil, normalizarLegajo, normalizarNombre } from './normalizar'

export interface IndiceNomina {
  porId: Map<string, Empleado>
  porCuil: Map<string, Empleado[]>
  porNombre: Map<string, Empleado[]>
  porLegajo: Map<string, Empleado[]> // legajo Holistor o interno
  alias: Map<string, string> // clave → employeeId
}

export interface PistasFila {
  legajo: string | null
  nombre: string | null
  cuil: string | null
}

export type ResultadoCruce =
  | { tipo: 'empleado'; empleado: Empleado; por: 'alias' | 'cuil' | 'nombre' | 'legajo'; avisos: string[] }
  | { tipo: 'ambiguo'; candidatos: Empleado[]; detalle: string }
  | { tipo: 'desconocido' }

function agregar(m: Map<string, Empleado[]>, k: string | null, e: Empleado) {
  if (k === null || k === '') return
  const lista = m.get(k)
  if (lista) {
    if (!lista.includes(e)) lista.push(e)
  } else m.set(k, [e])
}

export function indexarEmpleados(empleados: Empleado[], cruces: AliasCruce[]): IndiceNomina {
  const ix: IndiceNomina = { porId: new Map(), porCuil: new Map(), porNombre: new Map(), porLegajo: new Map(), alias: new Map() }
  for (const e of empleados) {
    ix.porId.set(e.id, e)
    agregar(ix.porCuil, normalizarCuil(e.cuil), e)
    agregar(ix.porNombre, normalizarNombre(e.apellidoNombre), e)
    agregar(ix.porLegajo, normalizarLegajo(e.legajoDestino), e)
    agregar(ix.porLegajo, normalizarLegajo(e.legajoInterno), e)
  }
  for (const c of cruces) ix.alias.set(c.clave, c.employeeId)
  return ix
}

export function emparejarFila(p: PistasFila, ix: IndiceNomina): ResultadoCruce {
  const legajo = normalizarLegajo(p.legajo)
  const nombre = p.nombre ? normalizarNombre(p.nombre) : null
  const cuil = normalizarCuil(p.cuil)

  // 1. Corrección aprendida (el usuario ya dijo a quién corresponde).
  const idAlias = (legajo !== null ? ix.alias.get(claveLegajo(legajo)) : undefined) ?? (nombre ? ix.alias.get(claveNombre(nombre)) : undefined)
  const porAlias = idAlias ? ix.porId.get(idAlias) : undefined
  if (porAlias) return { tipo: 'empleado', empleado: porAlias, por: 'alias', avisos: [] }

  // 2. CUIL, nombre y legajo, en ese orden.
  const hits: Array<{ por: 'cuil' | 'nombre' | 'legajo'; lista: Empleado[] }> = []
  if (cuil) hits.push({ por: 'cuil', lista: ix.porCuil.get(cuil) ?? [] })
  if (nombre) hits.push({ por: 'nombre', lista: ix.porNombre.get(nombre) ?? [] })
  if (legajo) hits.push({ por: 'legajo', lista: ix.porLegajo.get(legajo) ?? [] })
  const conHit = hits.filter((h) => h.lista.length > 0)
  if (conHit.length === 0) return { tipo: 'desconocido' }

  const candidatos = [...new Map(conHit.flatMap((h) => h.lista).map((e) => [e.id, e])).values()]
  if (conHit.some((h) => h.lista.length > 1) || candidatos.length > 1) {
    return { tipo: 'ambiguo', candidatos, detalle: 'Los datos de la fila apuntan a más de un empleado.' }
  }
  const empleado = candidatos[0]
  const por = conHit[0].por
  const avisos: string[] = []
  if (nombre && !hits.some((h) => h.por === 'nombre' && h.lista.length > 0)) avisos.push(`El nombre del Excel ("${p.nombre}") no coincide con el de la nómina ("${empleado.apellidoNombre}"): se cruzó por ${por}.`)
  if (legajo && !hits.some((h) => h.por === 'legajo' && h.lista.length > 0)) avisos.push(`El legajo del Excel ("${legajo}") no coincide con el de la nómina ("${empleado.legajoDestino ?? empleado.legajoInterno}"): se cruzó por ${por}.`)
  return { tipo: 'empleado', empleado, por, avisos }
}
