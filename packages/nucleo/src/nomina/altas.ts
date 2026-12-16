// Resolver una alta pendiente (ARCH §4.6): dar de alta con legajo Holistor, asociar a un empleado
// existente (y aprender el cruce) o descartar. Puro: arma la `ResolucionAlta` que el servicio guarda.
import type { AliasCruce, AltaPendiente, CambioNovedad, Empleado, ResolucionAlta, Sucursal } from '../puertos/tipos'
import { digitoEsperadoCuil } from './cuil'
import { claveLegajo, claveNombre, esFechaValida, normalizarLegajo, normalizarNombre } from './normalizar'

export type AccionAlta =
  | { tipo: 'alta'; legajoHolistor: string; apellidoNombre: string; sucursal: string; ingreso: string; cuil?: string }
  | { tipo: 'asociar'; employeeId: string }
  | { tipo: 'descartar' }

export interface ContextoResolucion {
  empleados: Empleado[]
  sucursales: Sucursal[]
  /** Versión de las novedades del período que leyó quien resuelve (control optimista). */
  versionLeida: string
}

export interface ErrorAlta {
  codigo: string
  mensaje: string
}

export type ResultadoResolucion = { ok: true; resolucion: ResolucionAlta } | { ok: false; errores: ErrorAlta[] }

const mal = (...errores: ErrorAlta[]): ResultadoResolucion => ({ ok: false, errores })
const pad = (n: number, largo: number) => String(n).padStart(largo, '0')

function siguienteNumero(empleados: Empleado[]): number {
  const ns = empleados.flatMap((e) => [/^emp-(\d+)$/.exec(e.id)?.[1], /^\d+$/.test(e.legajoInterno) ? e.legajoInterno : undefined]).filter((x): x is string => !!x).map(Number)
  return (ns.length ? Math.max(...ns) : 0) + 1
}

function cambiosDe(alta: AltaPendiente, employeeId: string): CambioNovedad[] {
  return alta.novedades.map((n) => ({ companyId: alta.companyId, periodo: alta.periodo, employeeId, concepto: n.concepto, valor: n.valor, origen: 'excel' }))
}

function aliasDe(alta: AltaPendiente, employeeId: string): AliasCruce[] {
  const legajo = normalizarLegajo(alta.legajo)
  const nombre = alta.nombre ? normalizarNombre(alta.nombre) : ''
  return [
    ...(legajo ? [{ companyId: alta.companyId, clave: claveLegajo(legajo), employeeId }] : []),
    ...(nombre ? [{ companyId: alta.companyId, clave: claveNombre(nombre), employeeId }] : []),
  ]
}

export function resolverAlta(alta: AltaPendiente, accion: AccionAlta, ctx: ContextoResolucion): ResultadoResolucion {
  if (alta.estado !== 'pendiente') return mal({ codigo: 'ALTA_YA_RESUELTA', mensaje: 'Esta alta ya se resolvió.' })

  if (accion.tipo === 'descartar') {
    return { ok: true, resolucion: { alta: { ...alta, estado: 'descartada', resolucion: null }, empleadoNuevo: null, alias: [], cambios: [], versionLeida: ctx.versionLeida } }
  }

  if (accion.tipo === 'asociar') {
    if (!ctx.empleados.some((e) => e.id === accion.employeeId)) return mal({ codigo: 'EMPLEADO_INEXISTENTE', mensaje: 'El empleado elegido no existe.' })
    return {
      ok: true,
      resolucion: {
        alta: { ...alta, estado: 'asociada', resolucion: { employeeId: accion.employeeId } },
        empleadoNuevo: null,
        alias: aliasDe(alta, accion.employeeId),
        cambios: cambiosDe(alta, accion.employeeId),
        versionLeida: ctx.versionLeida,
      },
    }
  }

  const errores: ErrorAlta[] = []
  const legajo = normalizarLegajo(accion.legajoHolistor)
  const nombre = accion.apellidoNombre.trim()
  if (legajo === null) errores.push({ codigo: 'LEGAJO_OBLIGATORIO', mensaje: 'El legajo de Holistor es obligatorio.' })
  else if (!/^[A-Za-z0-9-]{1,12}$/.test(legajo)) errores.push({ codigo: 'LEGAJO_INVALIDO', mensaje: 'El legajo solo puede tener letras, números y guiones (hasta 12).' })
  else if (ctx.empleados.some((e) => normalizarLegajo(e.legajoDestino) === legajo)) errores.push({ codigo: 'LEGAJO_REPETIDO', mensaje: `El legajo ${legajo} ya lo tiene otro empleado.` })
  if (nombre === '') errores.push({ codigo: 'NOMBRE_OBLIGATORIO', mensaje: 'El apellido y nombre es obligatorio.' })
  else if (ctx.empleados.some((e) => normalizarNombre(e.apellidoNombre) === normalizarNombre(nombre))) errores.push({ codigo: 'NOMBRE_REPETIDO', mensaje: 'Ya hay un empleado con ese nombre: si es la misma persona, asocialo.' })
  if (!ctx.sucursales.some((s) => s.codigo === accion.sucursal)) errores.push({ codigo: 'SUCURSAL_INVALIDA', mensaje: 'La sucursal no existe.' })
  if (!esFechaValida(accion.ingreso)) errores.push({ codigo: 'INGRESO_INVALIDO', mensaje: 'La fecha de ingreso tiene que ser AAAA-MM-DD y real.' })
  let cuil = ''
  if (accion.cuil !== undefined && accion.cuil.trim() !== '') {
    const d = accion.cuil.replace(/\D/g, '')
    // Boceto con datos sintéticos: un CUIL con dígito verificador válido podría ser real.
    if (d.length !== 11 || !d.startsWith('99') || digitoEsperadoCuil(d.slice(0, 10)) === Number(d[10])) {
      errores.push({ codigo: 'CUIL_NO_SINTETICO', mensaje: 'En el boceto el CUIL tiene que ser sintético: 11 dígitos, prefijo 99 y dígito verificador incorrecto.' })
    } else cuil = `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}`
  }
  if (errores.length > 0) return mal(...errores)

  const n = siguienteNumero(ctx.empleados)
  const empleadoNuevo: Empleado = {
    id: `emp-${pad(n, 3)}`,
    companyId: alta.companyId,
    legajoInterno: pad(n, 4),
    legajoDestino: legajo,
    apellidoNombre: nombre,
    cuil,
    sucursal: accion.sucursal,
    ingreso: accion.ingreso,
    egreso: null,
  }
  return {
    ok: true,
    resolucion: {
      alta: { ...alta, estado: 'alta', resolucion: { employeeId: empleadoNuevo.id } },
      empleadoNuevo,
      // Aprende también lo que vino en el Excel: si el legajo o nombre difieren de los confirmados, la próxima carga igual lo reconoce.
      alias: aliasDe(alta, empleadoNuevo.id),
      cambios: cambiosDe(alta, empleadoNuevo.id),
      versionLeida: ctx.versionLeida,
    },
  }
}

/** Baja explícita (ADR-015): alguien la carga con fecha de egreso. */
export function validarEgreso(e: Empleado, fecha: string): ErrorAlta[] {
  const errores: ErrorAlta[] = []
  if (e.egreso !== null) errores.push({ codigo: 'YA_TIENE_EGRESO', mensaje: `${e.apellidoNombre} ya tiene egreso (${e.egreso}).` })
  if (!esFechaValida(fecha)) errores.push({ codigo: 'EGRESO_INVALIDO', mensaje: 'La fecha de egreso tiene que ser AAAA-MM-DD y real.' })
  else if (fecha < e.ingreso) errores.push({ codigo: 'EGRESO_ANTERIOR_A_INGRESO', mensaje: `El egreso no puede ser anterior al ingreso (${e.ingreso}).` })
  return errores
}
