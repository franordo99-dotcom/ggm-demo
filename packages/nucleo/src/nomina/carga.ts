// Carga del Excel de entrada contra la nómina (ARCH §4.6, ADR-015). Puro: decide qué se guarda y qué
// queda pendiente; guardar es del servicio.
//   - fila de un empleado conocido → cambios de novedad (solo los que difieren de lo ya cargado);
//   - fila desconocida o ambigua → alta pendiente con la fila de origen, y sus novedades NO se guardan;
//   - empleado sin fila → no pasa nada: sin novedades no es una baja (política `bajas: explicitas`).
import type { AltaPendiente, AliasCruce, CambioNovedad, Empleado, FilaNovedadCanonica } from '../puertos/tipos'
import type { AvisoCarga, FilaEntrada } from './entrada'
import { emparejarFila, indexarEmpleados } from './emparejar'
import { normalizarLegajo, normalizarNombre } from './normalizar'
import type { PoliticaNomina } from './politica'

export interface ContextoCarga {
  companyId: string
  periodo: string
  empleados: Empleado[]
  cruces: AliasCruce[]
  /** Todas las altas del período, también las ya resueltas. */
  altas: AltaPendiente[]
  novedadesActuales: FilaNovedadCanonica[]
  /** Solo GGM (`explicitas` + `preguntar`): el tipo impide pasar la política de otra casa. */
  politica: PoliticaNomina
}

export interface ResumenCarga {
  filas: number
  empleadosConNovedades: number
  celdasNuevas: number
  celdasModificadas: number
  celdasIguales: number
  pendientesNuevas: number
  descartadasAntes: number
  /** Empleados activos en el período que no vinieron en el Excel. Informativo: NO son bajas. */
  sinNovedades: string[]
}

export interface ResultadoCarga {
  cambios: CambioNovedad[]
  pendientes: AltaPendiente[] // todas las que quedan pendientes en el período (nuevas y las de antes)
  avisos: AvisoCarga[]
  resumen: ResumenCarga
}

const mesDe = (fecha: string) => fecha.slice(0, 7)
export const activoEn = (e: Empleado, periodo: string) => mesDe(e.ingreso) <= periodo && (e.egreso === null || mesDe(e.egreso) >= periodo)

export function idAlta(periodo: string, legajo: string | null, nombre: string | null): string {
  return `alta|${periodo}|${legajo ?? ''}|${nombre ? normalizarNombre(nombre) : ''}`
}

export function procesarCarga(filas: FilaEntrada[], ctx: ContextoCarga): ResultadoCarga {
  const ix = indexarEmpleados(ctx.empleados, ctx.cruces)
  const avisos: AvisoCarga[] = []
  const actuales = new Map(ctx.novedadesActuales.map((n) => [`${n.employeeId}|${n.concepto}`, n.valor]))
  const altasPrevias = new Map(ctx.altas.map((a) => [a.id, a]))

  const porEmpleado = new Map<string, FilaEntrada>()
  const pendientesDeEstaCarga = new Map<string, AltaPendiente>()
  let descartadasAntes = 0

  for (const f of filas) {
    if (f.legajo === null && f.nombre === null && f.cuil === null) {
      avisos.push({ severidad: 'error', codigo: 'FILA_SIN_IDENTIFICAR', fila: f.numeroFila, mensaje: `Fila ${f.numeroFila}: no tiene legajo, nombre ni CUIL; no se puede saber de quién es. Se ignora.` })
      continue
    }
    const cruce = emparejarFila(f, ix)
    if (cruce.tipo === 'empleado') {
      for (const a of cruce.avisos) avisos.push({ severidad: 'aviso', codigo: 'CRUCE_CON_DIFERENCIAS', fila: f.numeroFila, mensaje: `Fila ${f.numeroFila}: ${a}` })
      if (!activoEn(cruce.empleado, ctx.periodo)) {
        avisos.push({ severidad: 'aviso', codigo: 'EMPLEADO_INACTIVO', fila: f.numeroFila, mensaje: `Fila ${f.numeroFila}: ${cruce.empleado.apellidoNombre} no está activo en ${ctx.periodo} (ingreso ${cruce.empleado.ingreso}, egreso ${cruce.empleado.egreso ?? '—'}).` })
      }
      if (porEmpleado.has(cruce.empleado.id)) {
        avisos.push({ severidad: 'aviso', codigo: 'FILA_DUPLICADA', fila: f.numeroFila, mensaje: `Fila ${f.numeroFila}: ${cruce.empleado.apellidoNombre} ya vino en la fila ${porEmpleado.get(cruce.empleado.id)!.numeroFila}; vale la última.` })
      }
      porEmpleado.set(cruce.empleado.id, f)
      continue
    }
    // Desconocido o ambiguo: se pregunta (política `preguntar`), nunca se da un alta por hecha.
    const id = idAlta(ctx.periodo, normalizarLegajo(f.legajo), f.nombre)
    const previa = altasPrevias.get(id)
    const destino = previa && (previa.estado === 'alta' || previa.estado === 'asociada') && previa.resolucion ? ix.porId.get(previa.resolucion.employeeId) : undefined
    if (destino) {
      porEmpleado.set(destino.id, f) // ya resuelta antes: va al empleado que quedó, no se vuelve a preguntar
      continue
    }
    if (previa && previa.estado === 'descartada') {
      descartadasAntes++
      avisos.push({ severidad: 'info', codigo: 'DESCARTADA_ANTES', fila: f.numeroFila, mensaje: `Fila ${f.numeroFila}: ${f.nombre ?? f.legajo} se descartó antes; no se vuelve a preguntar.` })
      continue
    }
    if (pendientesDeEstaCarga.has(id)) {
      avisos.push({ severidad: 'aviso', codigo: 'FILA_DUPLICADA', fila: f.numeroFila, mensaje: `Fila ${f.numeroFila}: ${f.nombre ?? f.legajo} ya vino antes en este archivo; vale la última.` })
    }
    pendientesDeEstaCarga.set(id, {
      id,
      companyId: ctx.companyId,
      periodo: ctx.periodo,
      filaOrigen: { ...f.origen },
      numeroFila: f.numeroFila,
      legajo: normalizarLegajo(f.legajo),
      nombre: f.nombre,
      motivo: cruce.tipo === 'ambiguo' ? 'ambiguo' : 'desconocido',
      candidatos: cruce.tipo === 'ambiguo' ? cruce.candidatos.map((e) => e.id) : [],
      novedades: f.valores.map((v) => ({ ...v })),
      estado: 'pendiente',
      resolucion: null,
    })
  }

  const cambios: CambioNovedad[] = []
  let nuevas = 0, modificadas = 0, iguales = 0
  for (const [employeeId, f] of porEmpleado) {
    for (const v of f.valores) {
      const actual = actuales.get(`${employeeId}|${v.concepto}`)
      if (actual === undefined) nuevas++
      else if (actual === v.valor) { iguales++; continue }
      else modificadas++
      cambios.push({ companyId: ctx.companyId, periodo: ctx.periodo, employeeId, concepto: v.concepto, valor: v.valor, origen: 'excel' })
    }
  }

  // Pendientes que siguen abiertas de cargas anteriores y que este archivo no mencionó.
  const abiertasAntes = ctx.altas.filter((a) => a.estado === 'pendiente' && !pendientesDeEstaCarga.has(a.id))
  const pendientes = [...abiertasAntes, ...pendientesDeEstaCarga.values()].sort((a, b) => a.numeroFila - b.numeroFila || a.id.localeCompare(b.id))
  const pendientesNuevas = [...pendientesDeEstaCarga.keys()].filter((id) => altasPrevias.get(id)?.estado !== 'pendiente').length

  const conFila = new Set(porEmpleado.keys())
  const sinNovedades = ctx.empleados.filter((e) => activoEn(e, ctx.periodo) && !conFila.has(e.id)).map((e) => e.id)

  return {
    cambios,
    pendientes,
    avisos,
    resumen: {
      filas: filas.length,
      empleadosConNovedades: porEmpleado.size,
      celdasNuevas: nuevas,
      celdasModificadas: modificadas,
      celdasIguales: iguales,
      pendientesNuevas,
      descartadasAntes,
      sinNovedades,
    },
  }
}
