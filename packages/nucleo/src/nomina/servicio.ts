// Casos de uso de la carga y las altas, sobre los puertos. La app los llama; estudio360 hará lo mismo
// con sus repositorios (Supabase).
import { columnasPlantilla } from '../destinos/holistor/plantilla-carga'
import type { RepoConfig, RepoNomina, RepoNovedades } from '../puertos/tipos'
import { resolverAlta, validarEgreso, type AccionAlta, type ErrorAlta } from './altas'
import { procesarCarga, type ResumenCarga } from './carga'
import { leerEntradaXlsx, type AliasEntrada, type AvisoCarga } from './entrada'
import { POLITICA_GGM } from './politica'
import type { AltaPendiente, ResolucionAlta } from '../puertos/tipos'

export interface PuertosNomina {
  nomina: RepoNomina
  novedades: RepoNovedades
  config: Pick<RepoConfig, 'mapeos' | 'conceptos' | 'sucursales'>
}

export interface ArgsCarga {
  companyId: string
  periodo: string
  empresaCuit: string
  bytes: Uint8Array
  alias?: AliasEntrada
}

export type ResultadoCargaExcel =
  | { ok: true; resumen: ResumenCarga; avisos: AvisoCarga[]; pendientes: AltaPendiente[]; columnas: Array<{ encabezado: string; campo: string }> }
  | { ok: false; errores: AvisoCarga[] }

export async function cargarEntradaExcel(p: PuertosNomina, a: ArgsCarga): Promise<ResultadoCargaExcel> {
  const [mapeos, conceptos, empleados, cruces, altas, actuales, version] = await Promise.all([
    p.config.mapeos(a.companyId), p.config.conceptos(), p.nomina.empleados(a.companyId), p.nomina.cruces(a.companyId),
    p.nomina.altasPendientes(a.companyId, a.periodo), p.novedades.novedadesDelPeriodo(a.companyId, a.periodo), p.novedades.versionDelPeriodo(a.companyId, a.periodo),
  ])
  const entrada = leerEntradaXlsx(a.bytes, { columnas: columnasPlantilla({ empresaCuit: a.empresaCuit, mapeos }), conceptos, alias: a.alias })
  if (!entrada.ok) return { ok: false, errores: entrada.errores }

  const r = procesarCarga(entrada.filas, { companyId: a.companyId, periodo: a.periodo, empleados, cruces, altas, novedadesActuales: actuales, politica: POLITICA_GGM })
  // Primero las novedades (con control de versión): si alguien cambió algo en el medio, no se guarda nada.
  if (r.cambios.length > 0) {
    const g = await p.novedades.guardarConVersion(r.cambios, version)
    if (!g.ok) {
      const mensaje = g.motivo === 'version_desactualizada' ? 'Las novedades cambiaron mientras se leía el archivo. Volvé a subirlo.' : g.detalle
      return { ok: false, errores: [{ severidad: 'error', codigo: g.motivo.toUpperCase(), mensaje }] }
    }
  }
  await p.nomina.guardarAltasPendientes(r.pendientes)
  return { ok: true, resumen: r.resumen, avisos: [...entrada.avisos, ...r.avisos], pendientes: r.pendientes, columnas: entrada.columnas }
}

export interface ArgsResolver {
  companyId: string
  periodo: string
  altaId: string
  accion: AccionAlta
}

export type ResultadoResolver = { ok: true; resolucion: ResolucionAlta } | { ok: false; errores: ErrorAlta[] }

export async function resolverAltaPendiente(p: PuertosNomina, a: ArgsResolver): Promise<ResultadoResolver> {
  const [altas, empleados, sucursales, versionLeida] = await Promise.all([
    p.nomina.altasPendientes(a.companyId, a.periodo), p.nomina.empleados(a.companyId), p.config.sucursales(a.companyId), p.novedades.versionDelPeriodo(a.companyId, a.periodo),
  ])
  const alta = altas.find((x) => x.id === a.altaId)
  if (!alta) return { ok: false, errores: [{ codigo: 'ALTA_INEXISTENTE', mensaje: 'No existe esa alta pendiente.' }] }
  const r = resolverAlta(alta, a.accion, { empleados, sucursales, versionLeida })
  if (!r.ok) return r
  const g = await p.nomina.aplicarResolucionAlta(r.resolucion)
  if (!g.ok) {
    const mensaje = g.motivo === 'version_desactualizada' ? 'Las novedades cambiaron mientras tanto. Volvé a intentarlo.' : g.detalle
    return { ok: false, errores: [{ codigo: g.motivo.toUpperCase(), mensaje }] }
  }
  return { ok: true, resolucion: r.resolucion }
}

export async function registrarBaja(
  p: PuertosNomina,
  a: { companyId: string; employeeId: string; fecha: string },
): Promise<{ ok: true } | { ok: false; errores: ErrorAlta[] }> {
  const empleado = (await p.nomina.empleados(a.companyId)).find((e) => e.id === a.employeeId)
  if (!empleado) return { ok: false, errores: [{ codigo: 'EMPLEADO_INEXISTENTE', mensaje: 'El empleado no existe.' }] }
  const errores = validarEgreso(empleado, a.fecha)
  if (errores.length > 0) return { ok: false, errores }
  await p.nomina.registrarEgreso(a.companyId, a.employeeId, a.fecha)
  return { ok: true }
}
