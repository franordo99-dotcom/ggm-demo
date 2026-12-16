// Validación de la `definicion` de un esquema (ARCH §3.3, ADR-005): un esquema inválido no se guarda
// y, al emitir, es un hallazgo bloqueante. Los datos pueden venir de jsonb, así que se revisa el tipo
// de cada campo en ejecución, no solo en compilación.
import type { CampoDestino, DefAnchoFijo, DefXlsx, EsquemaDestino, Hallazgo } from '../tipos'
import { LIMITES_CAMPO } from './numeros'

const CAMPOS: CampoDestino[] = ['legajo', 'concepto', 'porcentaje', 'cantidad', 'importe']
const CAMPOS_VALOR: CampoDestino[] = ['porcentaje', 'cantidad', 'importe']
const MAX_DECIMALES = 4

const entero = (x: unknown, min: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= min
const cadena = (x: unknown): x is string => typeof x === 'string'

function bloqueante(mensaje: string): Hallazgo {
  return { severidad: 'bloqueante', codigo: 'ESQUEMA_INVALIDO', mensaje }
}

export function validarEsquema(esquema: EsquemaDestino | null | undefined): Hallazgo[] {
  if (!esquema) return [bloqueante('No hay un esquema configurado para esta empresa.')]
  const errores: string[] = []
  if (!entero(esquema.version, 1)) errores.push('La versión del esquema tiene que ser un entero ≥ 1.')
  if (esquema.tipo === 'xlsx') errores.push(...erroresXlsx(esquema.definicion))
  else if (esquema.tipo === 'ancho_fijo') errores.push(...erroresAnchoFijo(esquema.definicion))
  else errores.push(`Tipo de esquema desconocido: "${String((esquema as { tipo?: unknown }).tipo)}".`)
  return errores.map(bloqueante)
}

function erroresXlsx(def: DefXlsx | undefined): string[] {
  if (!def || typeof def !== 'object') return ['Falta la definición del esquema xlsx.']
  const e: string[] = []
  if (!cadena(def.hoja) || def.hoja.trim() === '') e.push('La hoja tiene que tener nombre.')
  else if (def.hoja.length > 31 || /[[\]:*?/\\]/.test(def.hoja)) e.push(`El nombre de hoja "${def.hoja}" no es válido en Excel (hasta 31 caracteres, sin []:*?/\\).`)
  if (!entero(def.fila_encabezado, 1)) e.push('La fila del encabezado tiene que ser un entero ≥ 1.')
  if (def.vacio !== 'celda_vacia' && def.vacio !== 'cero') e.push('"vacio" tiene que ser "celda_vacia" o "cero".')
  if (!Array.isArray(def.columnas) || def.columnas.length === 0) return [...e, 'El esquema xlsx no tiene columnas.']

  const campos = new Set<string>()
  const encabezados = new Set<string>()
  for (const [i, c] of def.columnas.entries()) {
    const nombre = `Columna ${i + 1}`
    if (c === null || typeof c !== 'object') { e.push(`${nombre}: no es una definición de columna.`); continue }
    if (!CAMPOS.includes(c.campo)) { e.push(`${nombre}: campo desconocido "${String(c.campo)}".`); continue }
    if (campos.has(c.campo)) e.push(`${nombre}: el campo "${c.campo}" está repetido.`)
    campos.add(c.campo)
    if (!cadena(c.encabezado) || c.encabezado.trim() === '') e.push(`${nombre} (${c.campo}): falta el encabezado.`)
    else {
      const clave = c.encabezado.trim().toLowerCase()
      if (encabezados.has(clave)) e.push(`${nombre}: el encabezado "${c.encabezado}" está repetido (las columnas se identifican por encabezado).`)
      encabezados.add(clave)
    }
    if (c.celda !== 'texto' && c.celda !== 'numero') e.push(`${nombre} (${c.campo}): el tipo de celda tiene que ser "texto" o "numero".`)
    if (c.largo !== undefined) {
      if (!entero(c.largo, 1)) e.push(`${nombre} (${c.campo}): el largo tiene que ser un entero ≥ 1.`)
      else if (c.largo > LIMITES_CAMPO[c.campo]) e.push(`${nombre} (${c.campo}): el largo ${c.largo} supera el máximo de Holistor (${LIMITES_CAMPO[c.campo]}).`)
    }
    if (c.relleno !== undefined && (!cadena(c.relleno) || [...c.relleno].length !== 1)) e.push(`${nombre} (${c.campo}): el relleno tiene que ser un solo carácter.`)
    if (CAMPOS_VALOR.includes(c.campo) && c.decimales !== undefined && !(entero(c.decimales, 0) && c.decimales <= MAX_DECIMALES)) {
      e.push(`${nombre} (${c.campo}): los decimales tienen que ser un entero entre 0 y ${MAX_DECIMALES}.`)
    }
  }
  for (const obligatorio of ['legajo', 'concepto'] as const) {
    if (!campos.has(obligatorio)) e.push(`Falta la columna obligatoria "${obligatorio}".`)
  }
  return e
}

function erroresAnchoFijo(def: DefAnchoFijo | undefined): string[] {
  if (!def || typeof def !== 'object') return ['Falta la definición del esquema de ancho fijo.']
  const e: string[] = []
  if (!entero(def.largo_renglon, 1)) e.push('El largo del renglón tiene que ser un entero ≥ 1.')
  if (def.codificacion !== 'windows-1252') e.push('La codificación tiene que ser windows-1252.')
  if (def.fin_de_linea !== 'CRLF') e.push('El fin de línea tiene que ser CRLF.')
  if (def.concepto_largo !== undefined && !entero(def.concepto_largo, 1)) e.push('"concepto_largo" tiene que ser un entero ≥ 1.')
  if (!Array.isArray(def.campos) || def.campos.length === 0) return [...e, 'El esquema de ancho fijo no tiene campos.']

  const vistos = new Set<string>()
  const validos: Array<{ campo: CampoDestino; desde: number; hasta: number }> = []
  for (const [i, c] of def.campos.entries()) {
    if (c === null || typeof c !== 'object') { e.push(`Campo ${i + 1}: no es una definición de campo.`); continue }
    if (!CAMPOS.includes(c.campo)) { e.push(`Campo desconocido "${String(c.campo)}".`); continue }
    if (vistos.has(c.campo)) e.push(`El campo "${c.campo}" está repetido.`)
    vistos.add(c.campo)
    if (!entero(c.desde, 1) || !entero(c.hasta, 1) || c.hasta < c.desde) { e.push(`${c.campo}: Desde/Hasta inválidos (${String(c.desde)}–${String(c.hasta)}).`); continue }
    if (c.largo !== c.hasta - c.desde + 1) e.push(`${c.campo}: el largo ${String(c.largo)} no coincide con Desde ${c.desde} y Hasta ${c.hasta} (serían ${c.hasta - c.desde + 1}).`)
    const maximo = c.campo === 'concepto' && def.concepto_largo !== undefined ? def.concepto_largo : LIMITES_CAMPO[c.campo]
    if (c.hasta - c.desde + 1 > maximo) e.push(`${c.campo}: ocupa ${c.hasta - c.desde + 1} posiciones y el máximo es ${maximo}.`)
    if (entero(def.largo_renglon, 1) && c.hasta > def.largo_renglon) e.push(`${c.campo}: llega hasta la posición ${c.hasta}, fuera del renglón de ${def.largo_renglon}.`)
    if (!cadena(c.relleno) || [...c.relleno].length !== 1) e.push(`${c.campo}: el relleno tiene que ser un solo carácter.`)
    if (typeof c.obligatorio !== 'boolean') e.push(`${c.campo}: falta indicar si es obligatorio.`)
    if (CAMPOS_VALOR.includes(c.campo) && c.decimales !== undefined && !(entero(c.decimales, 0) && c.decimales <= MAX_DECIMALES)) {
      e.push(`${c.campo}: los decimales implícitos tienen que ser un entero entre 0 y ${MAX_DECIMALES}.`)
    }
    validos.push({ campo: c.campo, desde: c.desde, hasta: c.hasta })
  }
  const ordenados = [...validos].sort((a, b) => a.desde - b.desde)
  for (let i = 1; i < ordenados.length; i++) {
    if (ordenados[i].desde <= ordenados[i - 1].hasta) e.push(`Los campos "${ordenados[i - 1].campo}" y "${ordenados[i].campo}" se solapan.`)
  }
  for (const obligatorio of ['legajo', 'concepto'] as const) {
    const c = def.campos.find((x) => x && x.campo === obligatorio)
    if (!c) e.push(`Falta el campo obligatorio "${obligatorio}".`)
    else if (c.obligatorio !== true) e.push(`El campo "${obligatorio}" tiene que ser obligatorio.`)
  }
  if (def.concepto_largo !== undefined) {
    const c = def.campos.find((x) => x && x.campo === 'concepto')
    if (c && c.largo !== def.concepto_largo) e.push(`"concepto_largo" (${def.concepto_largo}) no coincide con el largo del campo concepto (${c.largo}).`)
  }
  return e
}
