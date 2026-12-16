// Del lote canónico a las filas del archivo, con todos los bloqueantes y avisos de ARCH §3.3 que no
// dependen de tablas de M4/M5. Una sola pasada: `validar` y `generar` usan exactamente el mismo cálculo,
// así que lo que se valida es lo que se escribe.
import Decimal from 'decimal.js'
import type {
  CampoDestino, ConfigDestinoResuelta, DefAnchoFijo, DefXlsx, EsquemaDestino, Hallazgo, ItemCanonico, LoteCanonico,
} from '../tipos'
import { byteCp1252 } from '../comun/cp1252'
import { validarEsquema } from '../comun/esquema'
import type { FilaDestino } from '../comun/filas'
import { decimal, entraEnDigitos, LIMITES_CAMPO, redondear } from '../comun/numeros'
import { decimalesDe } from '../comun/xlsx-destino'
import { decimalesImplicitos } from '../comun/ancho-fijo'
import { mapeosPorConcepto } from './mapeos'

type CampoValor = 'porcentaje' | 'cantidad' | 'importe'

interface PerfilValor { decimales: number; digitos: number; obligatorio: boolean }
export interface PerfilEsquema {
  tipo: EsquemaDestino['tipo']
  legajo: { largo: number; relleno: string | null }
  concepto: { largo: number; relleno: string }
  /** xlsx con Legajo o Conc como celda numérica: solo admiten dígitos. */
  legajoNumerico: boolean
  valores: Partial<Record<CampoValor, PerfilValor>>
}

/** Resumen de lo que importa del esquema para validar. Se asume ya validado con `validarEsquema`. */
export function perfilDe(esquema: EsquemaDestino): PerfilEsquema {
  if (esquema.tipo === 'xlsx') {
    const def: DefXlsx = esquema.definicion
    const col = (c: CampoDestino) => def.columnas.find((x) => x.campo === c)
    const leg = col('legajo')!
    const con = col('concepto')!
    const valores: PerfilEsquema['valores'] = {}
    for (const c of ['porcentaje', 'cantidad', 'importe'] as const) {
      const x = col(c)
      if (x) valores[c] = { decimales: decimalesDe(x), digitos: LIMITES_CAMPO[c], obligatorio: false }
    }
    return {
      tipo: 'xlsx',
      legajo: { largo: leg.largo ?? LIMITES_CAMPO.legajo, relleno: leg.largo !== undefined ? (leg.relleno ?? ' ') : null },
      concepto: { largo: con.largo ?? LIMITES_CAMPO.concepto, relleno: con.relleno ?? '0' },
      legajoNumerico: leg.celda === 'numero',
      valores,
    }
  }
  const def: DefAnchoFijo = esquema.definicion
  const campo = (c: CampoDestino) => def.campos.find((x) => x.campo === c)
  const leg = campo('legajo')!
  const con = campo('concepto')!
  const valores: PerfilEsquema['valores'] = {}
  for (const c of ['porcentaje', 'cantidad', 'importe'] as const) {
    const x = campo(c)
    if (x) valores[c] = { decimales: decimalesImplicitos(x), digitos: x.largo, obligatorio: x.obligatorio }
  }
  return { tipo: 'ancho_fijo', legajo: { largo: leg.largo, relleno: leg.relleno }, concepto: { largo: con.largo, relleno: con.relleno }, legajoNumerico: false, valores }
}

/** `normalizarLegajo` (§3.3): recorta espacios y, si el esquema lo pide, completa a su largo. Sin padding a 5. */
export function normalizarLegajoHolistor(raw: string, esquema: EsquemaDestino | null): string {
  const t = raw.trim()
  if (!esquema || validarEsquema(esquema).length > 0) return t
  const p = perfilDe(esquema).legajo
  return p.relleno !== null && t.length <= p.largo ? t.padStart(p.largo, p.relleno) : t
}

/** Código de concepto en el largo del esquema: se completa con ceros, o se recorta SOLO si lo que se pierde son ceros. */
export function ajustarCodigo(codigo: string, largo: number, relleno: string): string | null {
  if (codigo.length <= largo) return codigo.padStart(largo, relleno)
  const sobrante = codigo.slice(0, codigo.length - largo)
  return /^0+$/.test(sobrante) ? codigo.slice(codigo.length - largo) : null
}

/** Qué se emitió por cada fila: lo necesitan el resumen de control (§4.7) y la guía. */
export interface DetalleFila {
  employeeId: string
  conceptoCanonico: string
  codigo: string
  campo: CampoValor
  valor: Decimal // ya redondeado a los decimales de la columna
  decimales: number
  origen: ItemCanonico['origen']
  trazaId?: string
}

export interface ResultadoFilas {
  filas: FilaDestino[]
  detalle: DetalleFila[] // detalle[i] corresponde a filas[i]
  hallazgos: Hallazgo[]
}

const bloq = (codigo: string, mensaje: string, extra: Partial<Hallazgo> = {}): Hallazgo => ({ severidad: 'bloqueante', codigo, mensaje, ...extra })
const CARACTER_ARCHIVO_OK = (c: string) => { const b = byteCp1252(c); return b !== null && b >= 0x20 && b !== 0x7f && !(b >= 0x80 && b < 0xa0) }

export function construirFilas(lote: LoteCanonico, cfg: ConfigDestinoResuelta): ResultadoFilas {
  const esquema = cfg.esquema
  const hEsquema = validarEsquema(esquema)
  if (hEsquema.length > 0 || !esquema) return { filas: [], detalle: [], hallazgos: hEsquema }

  const perfil = perfilDe(esquema)
  const mapeos = mapeosPorConcepto(cfg.mapeos, cfg.empresaCuit)
  const empleados = new Map(lote.empleados.map((e, i) => [e.employeeId, { ...e, orden: i }]))
  const hallazgos: Hallazgo[] = []
  const sinLegajoAvisado = new Set<string>()
  const vistos = new Map<string, string>() // legajo|código → concepto canónico que lo ocupó
  const emitidas: Array<{ fila: FilaDestino; det: DetalleFila; orden: number }> = []

  for (const item of lote.items) {
    const m = mapeos.get(item.concepto)
    if (m?.rol === 'entrada_calculo') continue // solo alimenta reglas: no va al archivo
    const emp = empleados.get(item.employeeId)
    if (!emp) {
      hallazgos.push(bloq('EMPLEADO_FUERA_DEL_LOTE', `El concepto ${item.concepto} es de un empleado que no está en el lote de esta emisión.`, { employeeId: item.employeeId, concepto: item.concepto }))
      continue
    }
    const valor = decimal(Number.isFinite(item.valor) ? item.valor : NaN)
    if (valor.isNaN()) {
      hallazgos.push(bloq('VALOR_INVALIDO', `El valor de ${item.concepto} no es un número.`, { employeeId: item.employeeId, concepto: item.concepto }))
      continue
    }
    if (!m || !m.codigoHolistor || !m.campoDestino) {
      if (!valor.isZero()) hallazgos.push(bloq('SIN_MAPEO', `El concepto ${item.concepto} tiene valor ${valor.toString()} y no tiene código de Holistor ni campo de destino en el mapeo.`, { employeeId: item.employeeId, concepto: item.concepto }))
      continue
    }
    if (emp.legajoDestino === null || normalizarLegajoHolistor(emp.legajoDestino, null) === '') {
      if (!sinLegajoAvisado.has(emp.employeeId)) {
        sinLegajoAvisado.add(emp.employeeId)
        hallazgos.push(bloq('LEGAJO_SIN_DESTINO', 'El empleado no tiene legajo de Holistor.', { employeeId: emp.employeeId }))
      }
      continue
    }
    const legajoTexto = normalizarLegajoHolistor(emp.legajoDestino, esquema) // ya con el relleno del esquema: así se detectan legajos que terminan iguales
    const campo = m.campoDestino
    const pv = perfil.valores[campo]
    if (!pv) {
      hallazgos.push(bloq('CAMPO_SIN_COLUMNA', `El mapeo de ${item.concepto} usa el campo "${campo}" y el esquema no tiene esa columna.`, { employeeId: item.employeeId, concepto: item.concepto }))
      continue
    }
    if (!/^\d+$/.test(m.codigoHolistor)) {
      hallazgos.push(bloq('MAPEO_INVALIDO', `El código "${m.codigoHolistor}" de ${item.concepto} no es numérico.`, { employeeId: item.employeeId, concepto: item.concepto }))
      continue
    }
    const codigo = ajustarCodigo(m.codigoHolistor, perfil.concepto.largo, perfil.concepto.relleno)
    if (codigo === null) {
      hallazgos.push(bloq('DESBORDE', `El código ${m.codigoHolistor} de ${item.concepto} no entra en ${perfil.concepto.largo} posiciones sin perder dígitos.`, { employeeId: item.employeeId, concepto: item.concepto }))
      continue
    }
    if (legajoTexto.length > perfil.legajo.largo) {
      hallazgos.push(bloq('DESBORDE', `El legajo ${legajoTexto} supera los ${perfil.legajo.largo} caracteres del esquema.`, { employeeId: emp.employeeId }))
      continue
    }
    if (perfil.legajoNumerico && !/^\d+$/.test(legajoTexto)) {
      hallazgos.push(bloq('CARACTER_INVALIDO', `El legajo "${legajoTexto}" no es numérico y el esquema escribe el Legajo como número.`, { employeeId: emp.employeeId }))
      continue
    }
    if (esquema.tipo === 'ancho_fijo' && ![...legajoTexto].every(CARACTER_ARCHIVO_OK)) {
      hallazgos.push(bloq('CARACTER_INVALIDO', `El legajo "${legajoTexto}" tiene caracteres que no se pueden escribir en windows-1252.`, { employeeId: emp.employeeId }))
      continue
    }
    if (!entraEnDigitos(valor, pv.decimales, pv.digitos)) {
      hallazgos.push(bloq('DESBORDE', `${item.concepto}: ${valor.toString()} no entra en ${pv.digitos} dígitos con ${pv.decimales} decimales.`, { employeeId: item.employeeId, concepto: item.concepto }))
      continue
    }
    const redondeado = redondear(valor, pv.decimales)
    if (redondeado.isNegative() && !redondeado.isZero()) {
      if (esquema.tipo === 'ancho_fijo') {
        hallazgos.push(bloq('NEGATIVO', `${item.concepto} es negativo (${redondeado.toString()}) y el ancho fijo no tiene dónde escribir el signo.`, { employeeId: item.employeeId, concepto: item.concepto }))
        continue
      }
      hallazgos.push({ severidad: 'aviso', codigo: 'NEGATIVO', mensaje: `${item.concepto} es negativo (${redondeado.toString()}): Holistor puede no aceptarlo (P-09).`, employeeId: item.employeeId, concepto: item.concepto })
    }
    const clave = `${legajoTexto}|${codigo}`
    const previo = vistos.get(clave)
    if (previo !== undefined) {
      hallazgos.push(bloq('DUPLICADO', `El legajo ${legajoTexto} ya tiene el código ${codigo} (de ${previo}); ${item.concepto} lo repetiría y Holistor no admite el mismo concepto dos veces.`, { employeeId: item.employeeId, concepto: item.concepto }))
      continue
    }
    vistos.set(clave, item.concepto)
    const fila: FilaDestino = { legajo: legajoTexto, concepto: codigo, porcentaje: null, cantidad: null, importe: null }
    fila[campo] = redondeado
    emitidas.push({
      fila,
      det: { employeeId: emp.employeeId, conceptoCanonico: item.concepto, codigo, campo, valor: redondeado, decimales: pv.decimales, origen: item.origen, ...(item.trazaId ? { trazaId: item.trazaId } : {}) },
      orden: emp.orden,
    })
  }

  // Campos que el esquema marca como obligatorios (ancho fijo) y la fila no trae.
  for (const { fila, det } of emitidas) {
    for (const c of ['porcentaje', 'cantidad', 'importe'] as const) {
      if (perfil.valores[c]?.obligatorio && fila[c] === null) {
        hallazgos.push(bloq('CAMPO_OBLIGATORIO_VACIO', `El esquema exige "${c}" y ${det.conceptoCanonico} no lo trae.`, { employeeId: det.employeeId, concepto: det.conceptoCanonico }))
      }
    }
  }

  // Orden estable: empleados en el orden del lote, y por código dentro de cada uno.
  emitidas.sort((a, b) => a.orden - b.orden || (a.fila.concepto < b.fila.concepto ? -1 : a.fila.concepto > b.fila.concepto ? 1 : 0))
  return { filas: emitidas.map((e) => e.fila), detalle: emitidas.map((e) => e.det), hallazgos }
}

/** `validar` del contrato: esquema, mapeos, legajos, duplicados, desbordes y negativos. */
export function validarHolistor(lote: LoteCanonico, cfg: ConfigDestinoResuelta): Hallazgo[] {
  return construirFilas(lote, cfg).hallazgos
}
