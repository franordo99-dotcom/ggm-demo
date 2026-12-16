// Importación de la planilla (ARCH §4.2): lee el xlsx, valida TODO y recién después arma el diff.
// Es un upsert por clave natural (idempotente: reimportar el mismo archivo no cambia nada). Si hay
// códigos duplicados o campos inválidos se rechaza el archivo entero. Nunca acepta CUIL ni nombres.
// No escribe nada: devuelve el estado nuevo; confirmar = guardarlo junto con el evento (usuario + sha256).
import type { MapeoConcepto } from '../../destinos/tipos'
import type { ConceptoCanonico, Reloj } from '../../puertos'
import { sha256Hex } from '../../destinos/comun/sha256'
import type { TablaPlana } from '../../destinos/comun/tabla'
import { hojaATabla, leerXlsx } from '../../destinos/comun/xlsx-io'
import { mapeosEfectivos } from '../herencia'
import {
  CLAVES_ATRIBUTO, ENCABEZADOS_ATRIBUTOS, ENCABEZADOS_CONCEPTOS, ENCABEZADOS_LEGAJOS, HOJA_ATRIBUTOS, HOJA_CONCEPTOS,
  HOJA_LEGAJOS, type CambioCampo, type CambioPlanilla, type ClaveAtributo, type ErrorPlanilla, type EstadoPlanilla,
  type EventoPlanilla, type FilaAtributo, type FilaLegajo, type HojaPlanilla, type ResultadoImportacion, type ResumenDiff,
} from './tipos'

export interface ContextoImportar {
  empresaCuit: string
  conceptos: ConceptoCanonico[]
  actual: EstadoPlanilla
}

type Celda = string | number | null

const sinAcentos = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')
const normalizarEncabezado = (s: string) => sinAcentos(s).toLowerCase().trim().replace(/[\s-]+/g, '_')
const vacio = (c: Celda) => c === null || (typeof c === 'string' && ['', '—', '-', '–'].includes(c.trim()))
const texto = (c: Celda) => (c === null ? '' : String(c).trim())

// Encabezados que delatan datos personales: la planilla no los admite ni vacíos.
const ENCABEZADO_PERSONAL = /(^|_)(cuil|dni|documento|nombre|apellido|apellidos|nombres|empleado)(_|$)/
const ENCABEZADO_PERMITIDO = new Set(['nombre_canonico'])
const CUIL_EN_TEXTO = /\b\d{2}-?\d{8}-?\d\b/

// Excel convierte "0001" en 1 al reescribir la celda: si vino un número, se avisa por qué no coincide.
const PISTA_TEXTO = (c: Celda) => (typeof c === 'number' ? ' Vino como número: formateá la columna como texto para no perder los ceros a la izquierda.' : '')
const RE_PERIODO = /^\d{4}-(0[1-9]|1[0-2])$/
const RE_CODIGO = /^\d{6}$/
const CAMPOS_DESTINO = ['cantidad', 'importe', 'porcentaje'] as const

interface FilaLeida {
  n: number // fila de la hoja (1 = encabezados)
  v: Record<string, Celda>
}

function leerHoja(
  tabla: TablaPlana, hoja: HojaPlanilla, esperados: readonly string[], errores: ErrorPlanilla[], avisos: string[],
): FilaLeida[] | null {
  const cab = tabla.encabezados.map(normalizarEncabezado)
  let ok = true
  for (const h of cab) {
    if (!h) continue
    if (ENCABEZADO_PERSONAL.test(h) && !ENCABEZADO_PERMITIDO.has(h)) {
      errores.push({ hoja, fila: 1, codigo: 'DATOS_PERSONALES', mensaje: `La columna "${h}" parece de datos personales: la planilla no lleva CUIL ni nombres (los empleados van por legajo interno).` })
      ok = false
    } else if (!esperados.includes(h)) {
      avisos.push(`Hoja ${hoja}: la columna "${h}" no se conoce y se ignora.`)
    }
  }
  for (const e of esperados) {
    if (!cab.includes(e)) {
      errores.push({ hoja, fila: 1, codigo: 'COLUMNA_FALTANTE', mensaje: `Falta la columna "${e}".` })
      ok = false
    }
  }
  if (!ok) return null
  const filas: FilaLeida[] = []
  tabla.filas.forEach((f, i) => {
    if (f.every(vacio)) return
    const v: Record<string, Celda> = {}
    cab.forEach((h, j) => {
      if (h) v[h] = f[j] ?? null
    })
    // CUIL escrito en cualquier celda (salvo la de la empresa, que es un CUIT)
    for (const [h, c] of Object.entries(v)) {
      if (h !== 'empresa_cuit' && c !== null && CUIL_EN_TEXTO.test(String(c))) {
        errores.push({ hoja, fila: i + 2, codigo: 'DATOS_PERSONALES', mensaje: `La columna "${h}" trae algo con forma de CUIL: la planilla no lleva datos personales.` })
      }
    }
    filas.push({ n: i + 2, v })
  })
  return filas
}

function ordenInvalido(c: Celda): number | null | 'invalido' {
  if (vacio(c)) return null
  const n = typeof c === 'number' ? c : /^\d+$/.test(texto(c)) ? Number(texto(c)) : NaN
  return Number.isInteger(n) && n >= 0 ? n : 'invalido'
}

function cuitDe(c: Celda, ctx: ContextoImportar, hoja: HojaPlanilla, fila: number, errores: ErrorPlanilla[], permiteCasa: boolean): string | null | 'error' {
  const t = texto(c)
  if (t === '') {
    if (permiteCasa) return null
    errores.push({ hoja, fila, codigo: 'EMPRESA_FALTANTE', mensaje: 'Falta empresa_cuit (en esta hoja no hay filas de casa).' })
    return 'error'
  }
  if (t !== ctx.empresaCuit) {
    errores.push({ hoja, fila, codigo: 'EMPRESA_DESCONOCIDA', mensaje: `La empresa ${t} no es la de esta planilla (${ctx.empresaCuit}).` })
    return 'error'
  }
  return t
}

const campos = (pares: Array<[string, Celda, Celda]>): CambioCampo[] =>
  pares.filter(([, a, d]) => a !== d).map(([campo, antes, despues]) => ({ campo, antes, despues }))

function leerConceptos(filas: FilaLeida[], ctx: ContextoImportar, errores: ErrorPlanilla[], avisos: string[]) {
  const catalogo = new Set(ctx.conceptos.map((c) => c.codigo))
  const vistos = new Map<string, number>()
  const nuevos: Array<{ fila: number; mapeo: MapeoConcepto }> = []
  let ignoradas = 0
  for (const { n, v } of filas) {
    const cuit = cuitDe(v.empresa_cuit, ctx, HOJA_CONCEPTOS, n, errores, true)
    const concepto = texto(v.concepto_canonico)
    const pista = [v.rol, v.etiqueta_estudio, v.orden, v.codigo_holistor, v.campo_destino]
    if (concepto && pista.every(vacio) && cuit !== 'error') {
      ignoradas++ // fila prellenada sin completar
      continue
    }
    let fallo = cuit === 'error'
    const err = (codigo: string, mensaje: string) => {
      errores.push({ hoja: HOJA_CONCEPTOS, fila: n, codigo, mensaje })
      fallo = true
    }
    if (!concepto) err('CONCEPTO_FALTANTE', 'Falta concepto_canonico.')
    else if (!catalogo.has(concepto)) err('CONCEPTO_DESCONOCIDO', `El concepto "${concepto}" no está en el catálogo canónico.`)
    const rol = texto(v.rol).toLowerCase()
    if (rol !== 'destino' && rol !== 'entrada_calculo') err('ROL_INVALIDO', `rol tiene que ser "destino" o "entrada_calculo" (vino "${texto(v.rol)}").`)
    const orden = ordenInvalido(v.orden ?? null)
    if (orden === 'invalido') err('ORDEN_INVALIDO', `orden tiene que ser un entero (vino "${texto(v.orden)}").`)
    const etiqueta = vacio(v.etiqueta_estudio ?? null) ? null : texto(v.etiqueta_estudio)
    if (typeof orden === 'number' && etiqueta === null) err('ETIQUETA_FALTANTE', 'Un concepto con orden va en la plantilla y necesita etiqueta_estudio.')
    const transformacion = texto(v.transformacion).toLowerCase()
    if (transformacion !== '' && transformacion !== 'ninguna') err('TRANSFORMACION_INVALIDA', `transformacion "${texto(v.transformacion)}" no existe (por ahora solo "ninguna").`)
    let codigo: string | null = null
    let campo: MapeoConcepto['campoDestino'] = null
    const codigoCrudo = v.codigo_holistor ?? null
    const campoCrudo = texto(v.campo_destino).toLowerCase()
    if (rol === 'destino') {
      if (vacio(codigoCrudo)) err('CODIGO_FALTANTE', 'Un concepto con rol destino necesita codigo_holistor.')
      else if (typeof codigoCrudo === 'number') err('CODIGO_NO_TEXTO', `codigo_holistor tiene que ser texto de 6 dígitos (se perdieron los ceros: ${codigoCrudo}). Formateá la columna como texto.`)
      else if (!RE_CODIGO.test(texto(codigoCrudo))) err('CODIGO_INVALIDO', `codigo_holistor tiene que tener 6 dígitos (vino "${texto(codigoCrudo)}").`)
      else codigo = texto(codigoCrudo)
      if (!(CAMPOS_DESTINO as readonly string[]).includes(campoCrudo)) err('CAMPO_INVALIDO', `campo_destino tiene que ser cantidad, importe o porcentaje (vino "${texto(v.campo_destino)}").`)
      else campo = campoCrudo as MapeoConcepto['campoDestino']
    } else if (rol === 'entrada_calculo') {
      if (!vacio(codigoCrudo) || campoCrudo !== '') err('ENTRADA_CON_MAPEO', 'Un concepto de entrada_calculo solo alimenta reglas: no lleva codigo_holistor ni campo_destino.')
    }
    const clave = `${cuit ?? ''}|${concepto}`
    if (concepto && vistos.has(clave)) err('DUPLICADO_CLAVE', `El concepto ${concepto} aparece dos veces para la misma empresa (también en la fila ${vistos.get(clave)}).`)
    else if (concepto) vistos.set(clave, n)
    if (fallo || cuit === 'error') continue
    nuevos.push({
      fila: n,
      mapeo: {
        empresaCuit: cuit, concepto, rol: rol as MapeoConcepto['rol'], etiquetaEstudio: etiqueta,
        orden: orden as number | null, codigoHolistor: codigo, campoDestino: campo,
        transformacion: rol === 'destino' ? 'ninguna' : null,
      },
    })
  }
  if (ignoradas > 0) avisos.push(`${ignoradas} fila(s) de conceptos sin completar se ignoraron.`)
  return nuevos
}

const igualMapeo = (a: MapeoConcepto, b: MapeoConcepto) =>
  a.rol === b.rol && a.etiquetaEstudio === b.etiquetaEstudio && a.orden === b.orden && a.codigoHolistor === b.codigoHolistor && a.campoDestino === b.campoDestino

function diffMapeos(
  nuevos: Array<{ fila: number; mapeo: MapeoConcepto }>, actual: MapeoConcepto[],
): { diff: CambioPlanilla[]; mapeos: MapeoConcepto[] } {
  const mapeos = actual.map((m) => ({ ...m }))
  const diff: CambioPlanilla[] = []
  for (const { fila, mapeo } of nuevos) {
    const i = mapeos.findIndex((m) => m.empresaCuit === mapeo.empresaCuit && m.concepto === mapeo.concepto)
    const clave = `${mapeo.empresaCuit ?? 'casa'} · ${mapeo.concepto}`
    if (i < 0) {
      const ficticio = mapeo.codigoHolistor?.startsWith('9') ? { ficticio: true as const } : {}
      mapeos.push({ ...mapeo, ...ficticio })
      diff.push({
        hoja: HOJA_CONCEPTOS, clave, fila, tipo: 'alta',
        campos: campos([['rol', null, mapeo.rol], ['etiqueta_estudio', null, mapeo.etiquetaEstudio], ['orden', null, mapeo.orden], ['codigo_holistor', null, mapeo.codigoHolistor], ['campo_destino', null, mapeo.campoDestino]]),
      })
      continue
    }
    const prev = mapeos[i]
    if (igualMapeo(prev, mapeo)) {
      diff.push({ hoja: HOJA_CONCEPTOS, clave, fila, tipo: 'igual', campos: [] })
      continue
    }
    const cambio = campos([
      ['rol', prev.rol, mapeo.rol], ['etiqueta_estudio', prev.etiquetaEstudio, mapeo.etiquetaEstudio], ['orden', prev.orden, mapeo.orden],
      ['codigo_holistor', prev.codigoHolistor, mapeo.codigoHolistor], ['campo_destino', prev.campoDestino, mapeo.campoDestino],
    ])
    const mismoCodigo = prev.codigoHolistor === mapeo.codigoHolistor
    const { ficticio, ...resto } = prev
    mapeos[i] = { ...resto, ...mapeo, ...(mismoCodigo && ficticio ? { ficticio } : mapeo.codigoHolistor?.startsWith('9') ? { ficticio: true as const } : {}) }
    diff.push({ hoja: HOJA_CONCEPTOS, clave, fila, tipo: 'cambio', campos: cambio })
  }
  return { diff, mapeos }
}

function controlesEfectivos(mapeos: MapeoConcepto[], ctx: ContextoImportar, errores: ErrorPlanilla[]) {
  const ef = mapeosEfectivos(mapeos, ctx.empresaCuit)
  const porCodigo = new Map<string, string>()
  const porOrden = new Map<number, string>()
  for (const m of ef) {
    if (m.rol === 'destino' && m.codigoHolistor) {
      const otro = porCodigo.get(m.codigoHolistor)
      if (otro) errores.push({ hoja: HOJA_CONCEPTOS, fila: null, codigo: 'DUPLICADO_CODIGO', mensaje: `El código ${m.codigoHolistor} quedaría en dos conceptos (${otro} y ${m.concepto}): Holistor no admite el mismo concepto dos veces para un legajo.` })
      else porCodigo.set(m.codigoHolistor, m.concepto)
    }
    if (m.orden !== null) {
      const otro = porOrden.get(m.orden)
      if (otro) errores.push({ hoja: HOJA_CONCEPTOS, fila: null, codigo: 'ORDEN_DUPLICADO', mensaje: `El orden ${m.orden} quedaría en dos columnas de la plantilla (${otro} y ${m.concepto}).` })
      else porOrden.set(m.orden, m.concepto)
    }
  }
}

function procesarLegajos(filas: FilaLeida[], ctx: ContextoImportar, errores: ErrorPlanilla[]) {
  const conocidos = new Set(ctx.actual.legajos.map((l) => l.legajoInterno))
  const vistos = new Map<string, number>()
  const legajos: FilaLegajo[] = ctx.actual.legajos.map((l) => ({ ...l }))
  const diff: CambioPlanilla[] = []
  for (const { n, v } of filas) {
    const cuit = cuitDe(v.empresa_cuit, ctx, HOJA_LEGAJOS, n, errores, false)
    const interno = texto(v.legajo_interno)
    let fallo = cuit === 'error'
    const err = (codigo: string, mensaje: string) => { errores.push({ hoja: HOJA_LEGAJOS, fila: n, codigo, mensaje }); fallo = true }
    if (!conocidos.has(interno)) err('LEGAJO_DESCONOCIDO', `El legajo interno "${interno}" no existe (las altas se hacen en Altas pendientes).${PISTA_TEXTO(v.legajo_interno ?? null)}`)
    if (vistos.has(interno)) err('DUPLICADO_CLAVE', `El legajo interno ${interno} aparece dos veces (también en la fila ${vistos.get(interno)}).`)
    else vistos.set(interno, n)
    const crudo = v.legajo_holistor ?? null
    let nuevo: string | null = null
    if (!vacio(crudo)) {
      const t = texto(crudo)
      if (!/^\d{1,8}$/.test(t)) err('LEGAJO_INVALIDO', `legajo_holistor tiene que ser numérico de hasta 8 dígitos (vino "${t}").`)
      else nuevo = t
    }
    if (fallo) continue
    const i = legajos.findIndex((l) => l.legajoInterno === interno)
    const prev = legajos[i].legajoHolistor
    const igual = prev === nuevo || (prev !== null && nuevo !== null && prev.replace(/^0+/, '') === nuevo.replace(/^0+/, ''))
    if (!igual) legajos[i] = { legajoInterno: interno, legajoHolistor: nuevo }
    diff.push({ hoja: HOJA_LEGAJOS, clave: interno, fila: n, tipo: igual ? 'igual' : 'cambio', campos: igual ? [] : campos([['legajo_holistor', prev, nuevo]]) })
  }
  const porLegajo = new Map<string, string>()
  for (const l of legajos) {
    if (l.legajoHolistor === null) continue
    const k = l.legajoHolistor.replace(/^0+/, '')
    const otro = porLegajo.get(k)
    if (otro) errores.push({ hoja: HOJA_LEGAJOS, fila: null, codigo: 'DUPLICADO_LEGAJO_HOLISTOR', mensaje: `El legajo de Holistor ${l.legajoHolistor} quedaría en dos empleados (${otro} y ${l.legajoInterno}).` })
    else porLegajo.set(k, l.legajoInterno)
  }
  return { legajos, diff }
}

function procesarAtributos(filas: FilaLeida[], ctx: ContextoImportar, errores: ErrorPlanilla[]) {
  const conocidos = new Set(ctx.actual.legajos.map((l) => l.legajoInterno))
  const vistos = new Map<string, number>()
  const atributos: FilaAtributo[] = ctx.actual.atributos.map((a) => ({ ...a }))
  const diff: CambioPlanilla[] = []
  for (const { n, v } of filas) {
    const cuit = cuitDe(v.empresa_cuit, ctx, HOJA_ATRIBUTOS, n, errores, false)
    const interno = texto(v.legajo_interno)
    let fallo = cuit === 'error'
    const err = (codigo: string, mensaje: string) => { errores.push({ hoja: HOJA_ATRIBUTOS, fila: n, codigo, mensaje }); fallo = true }
    if (!conocidos.has(interno)) err('LEGAJO_DESCONOCIDO', `El legajo interno "${interno}" no existe.${PISTA_TEXTO(v.legajo_interno ?? null)}`)
    const clave = texto(v.clave).toLowerCase()
    if (!(CLAVES_ATRIBUTO as readonly string[]).includes(clave)) err('CLAVE_INVALIDA', `clave "${texto(v.clave)}" no es válida (${CLAVES_ATRIBUTO.join(', ')}).`)
    const desde = texto(v.vigente_desde)
    if (!RE_PERIODO.test(desde)) err('VIGENCIA_INVALIDA', `vigente_desde tiene que ser AAAA-MM (vino "${desde}").`)
    let valor: string | number = ''
    if (vacio(v.valor ?? null)) err('VALOR_FALTANTE', 'Falta el valor.')
    else if (clave === 'remuneracion') {
      const num = typeof v.valor === 'number' ? v.valor : Number(texto(v.valor ?? null).replace(',', '.'))
      if (!Number.isFinite(num) || num <= 0) err('VALOR_INVALIDO', `La remuneración tiene que ser un número mayor que 0 (vino "${texto(v.valor ?? null)}").`)
      else valor = num
    } else valor = texto(v.valor ?? null)
    const id = `${interno}|${clave}|${desde}`
    if (vistos.has(id)) err('DUPLICADO_CLAVE', `El atributo ${clave} de ${interno} vigente desde ${desde} aparece dos veces (también en la fila ${vistos.get(id)}).`)
    else vistos.set(id, n)
    if (fallo) continue
    const i = atributos.findIndex((a) => a.legajoInterno === interno && a.clave === clave && a.vigenteDesde === desde)
    const etiqueta = `${interno} · ${clave} desde ${desde}`
    if (i < 0) {
      atributos.push({ legajoInterno: interno, clave: clave as ClaveAtributo, valor, vigenteDesde: desde })
      diff.push({ hoja: HOJA_ATRIBUTOS, clave: etiqueta, fila: n, tipo: 'alta', campos: campos([['valor', null, valor]]) })
    } else if (atributos[i].valor === valor) {
      diff.push({ hoja: HOJA_ATRIBUTOS, clave: etiqueta, fila: n, tipo: 'igual', campos: [] })
    } else {
      const antes = atributos[i].valor
      atributos[i] = { ...atributos[i], valor }
      diff.push({ hoja: HOJA_ATRIBUTOS, clave: etiqueta, fila: n, tipo: 'cambio', campos: campos([['valor', antes, valor]]) })
    }
  }
  return { atributos, diff }
}

export function resumirDiff(diff: CambioPlanilla[]): ResumenDiff {
  return {
    altas: diff.filter((d) => d.tipo === 'alta').length,
    cambios: diff.filter((d) => d.tipo === 'cambio').length,
    iguales: diff.filter((d) => d.tipo === 'igual').length,
  }
}

export function importarPlanilla(bytes: Uint8Array, ctx: ContextoImportar): ResultadoImportacion {
  const sha256 = sha256Hex(bytes)
  const errores: ErrorPlanilla[] = []
  const avisos: string[] = []
  let hojas: ReturnType<typeof leerXlsx>
  const ilegible: ResultadoImportacion = { ok: false, sha256, errores: [{ hoja: 'archivo', fila: null, codigo: 'ARCHIVO_ILEGIBLE', mensaje: 'No se pudo leer el archivo: tiene que ser un .xlsx.' }] }
  // SheetJS lee cualquier cosa como texto: un xlsx de verdad es un zip ("PK\x03\x04").
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) return ilegible
  try {
    hojas = leerXlsx(bytes)
  } catch {
    return ilegible
  }
  const hoja = (nombre: string) => hojas.find((h) => h.nombre.trim().toLowerCase() === nombre)
  const hc = hoja(HOJA_CONCEPTOS)
  if (!hc) return { ok: false, sha256, errores: [{ hoja: 'archivo', fila: null, codigo: 'HOJA_FALTANTE', mensaje: `Falta la hoja "${HOJA_CONCEPTOS}".` }] }

  const filasC = leerHoja(hojaATabla(hc), HOJA_CONCEPTOS, ENCABEZADOS_CONCEPTOS, errores, avisos)
  const hl = hoja(HOJA_LEGAJOS)
  if (!hl) avisos.push('Falta la hoja legajos: no se cambia nada de legajos.')
  const filasL = hl ? leerHoja(hojaATabla(hl), HOJA_LEGAJOS, ENCABEZADOS_LEGAJOS, errores, avisos) : []
  const ha = hoja(HOJA_ATRIBUTOS)
  if (!ha) avisos.push('Falta la hoja atributos: no se cambia nada de atributos.')
  const filasA = ha ? leerHoja(hojaATabla(ha), HOJA_ATRIBUTOS, ENCABEZADOS_ATRIBUTOS, errores, avisos) : []

  const nuevos = filasC ? leerConceptos(filasC, ctx, errores, avisos) : []
  const { diff: dm, mapeos } = diffMapeos(nuevos, ctx.actual.mapeos)
  if (filasC) controlesEfectivos(mapeos, ctx, errores)
  const l = filasL ? procesarLegajos(filasL, ctx, errores) : { legajos: ctx.actual.legajos, diff: [] as CambioPlanilla[] }
  const a = filasA ? procesarAtributos(filasA, ctx, errores) : { atributos: ctx.actual.atributos, diff: [] as CambioPlanilla[] }

  if (errores.length > 0) return { ok: false, sha256, errores }
  const diff = [...dm, ...l.diff, ...a.diff]
  const resumen = resumirDiff(diff)
  return {
    ok: true, sha256, diff, resumen, sinCambios: resumen.altas + resumen.cambios === 0,
    estadoNuevo: { mapeos, legajos: l.legajos, atributos: a.atributos }, avisos,
  }
}

/** Evento que deja una importación confirmada: quién, qué archivo (sha256) y cuándo (reloj inyectado). */
export function crearEventoPlanilla(r: Extract<ResultadoImportacion, { ok: true }>, usuario: string, archivo: string, reloj: Reloj): EventoPlanilla {
  return { usuario, sha256: r.sha256, instante: reloj.ahora().toISOString(), archivo, resumen: r.resumen }
}
