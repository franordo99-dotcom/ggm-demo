// Versionado de esquemas (ADR-005): un esquema no se modifica, se crea una versión nueva. Acá viven las
// reglas puras (validar, sumar versión, detectar "sin cambios", describir el cambio) y los reordenamientos
// que usa el editor. Guardar es de un puerto (`RepoEsquemas`); este módulo no toca datos.
import type { CampoDestino, DefAnchoFijo, DefXlsx, EsquemaDestino, Hallazgo } from '../tipos'
import { validarEsquema } from './esquema'

/** Una fila de `esquemas_destino`: el esquema más el nombre que comparten todas sus versiones. */
export type EsquemaConNombre = EsquemaDestino & { nombre: string }

const NOMBRE_VALIDO = /^[A-Za-z0-9_-]{3,60}$/

const copiar = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T

/** Comparación profunda que no depende del orden de las claves del objeto (sí del orden de las listas). */
function ordenado(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(ordenado)
  if (x !== null && typeof x === 'object') {
    return Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => [k, ordenado(v)]))
  }
  return x
}
const iguales = (a: unknown, b: unknown) => JSON.stringify(ordenado(a)) === JSON.stringify(ordenado(b))

export function versionesDe(historial: EsquemaConNombre[], nombre: string): EsquemaConNombre[] {
  return historial.filter((e) => e.nombre === nombre).sort((a, b) => a.version - b.version)
}

/** La mayor versión del nombre: la que rige para emitir salvo que se elija otra. */
export function versionVigente(historial: EsquemaConNombre[], nombre: string): EsquemaConNombre | null {
  const v = versionesDe(historial, nombre)
  return v.length > 0 ? v[v.length - 1] : null
}

export type ResultadoNuevaVersion =
  | { ok: true; esquema: EsquemaConNombre; cambios: string[] }
  | { ok: false; motivo: 'nombre_invalido' | 'tipo_distinto' | 'invalido' | 'sin_cambios'; hallazgos: Hallazgo[] }

const bloqueante = (codigo: string, mensaje: string): Hallazgo => ({ severidad: 'bloqueante', codigo, mensaje })

/**
 * Arma la versión siguiente de `nombre` con `definicion`. No guarda ni modifica `historial`.
 * Se rechaza: un nombre inválido, cambiar el tipo de un esquema que ya existe, una definición inválida
 * (los mismos bloqueantes que `validarEsquema`) y una definición idéntica a la vigente.
 */
export function crearVersionEsquema(historial: EsquemaConNombre[], nombre: string, tipo: EsquemaDestino['tipo'], definicion: DefXlsx | DefAnchoFijo): ResultadoNuevaVersion {
  const n = nombre.trim()
  if (!NOMBRE_VALIDO.test(n)) {
    return { ok: false, motivo: 'nombre_invalido', hallazgos: [bloqueante('ESQUEMA_NOMBRE', 'El nombre del esquema tiene que tener entre 3 y 60 caracteres: letras, números, guion y guion bajo.')] }
  }
  const vigente = versionVigente(historial, n)
  if (vigente && vigente.tipo !== tipo) {
    return { ok: false, motivo: 'tipo_distinto', hallazgos: [bloqueante('ESQUEMA_TIPO', `${n} es de tipo ${vigente.tipo}: una versión nueva no puede cambiar el tipo. Creá otro esquema.`)] }
  }
  const candidato = { nombre: n, tipo, version: (vigente?.version ?? 0) + 1, definicion: copiar(definicion) } as EsquemaConNombre
  const hallazgos = validarEsquema(candidato)
  if (hallazgos.length > 0) return { ok: false, motivo: 'invalido', hallazgos }
  if (vigente && iguales(vigente.definicion, candidato.definicion)) {
    return { ok: false, motivo: 'sin_cambios', hallazgos: [bloqueante('ESQUEMA_SIN_CAMBIOS', `La definición es igual a la v${vigente.version}: no hay nada que versionar.`)] }
  }
  return { ok: true, esquema: candidato, cambios: vigente ? diffEsquemas(vigente, candidato) : [] }
}

function mover<T>(lista: T[], i: number, delta: number): T[] {
  const j = i + delta
  if (i < 0 || i >= lista.length || j < 0 || j >= lista.length || delta === 0) return [...lista]
  const r = [...lista]
  const [x] = r.splice(i, 1)
  r.splice(j, 0, x)
  return r
}

/** Mueve la columna `i` `delta` lugares. Devuelve una definición nueva; fuera de rango no cambia nada. */
export function moverColumnaXlsx(def: DefXlsx, i: number, delta: number): DefXlsx {
  return { ...copiar(def), columnas: mover(copiar(def.columnas), i, delta) }
}

/** Mueve el campo `i` y vuelve a ubicar todos los campos uno a continuación del otro, con sus mismos largos. */
export function moverCampoAnchoFijo(def: DefAnchoFijo, i: number, delta: number): DefAnchoFijo {
  // Se parte del orden por posición, que es el que se ve en pantalla aunque el arreglo haya quedado desordenado.
  const porPosicion = copiar(def.campos).sort((a, b) => a.desde - b.desde)
  const campos = mover(porPosicion, i, delta)
  const inicio = Math.min(...def.campos.map((c) => c.desde))
  let pos = Number.isFinite(inicio) ? inicio : 1
  for (const c of campos) {
    c.desde = pos
    c.hasta = pos + c.largo - 1
    pos = c.hasta + 1
  }
  return { ...copiar(def), campos }
}

const lista = (xs: string[]) => xs.join(', ')

/** Qué cambió entre dos versiones, en frases (para mostrar antes de guardar y para el historial). */
export function diffEsquemas(a: EsquemaDestino, b: EsquemaDestino): string[] {
  if (a.tipo !== b.tipo) return [`El tipo cambió de ${a.tipo} a ${b.tipo}.`]
  const c: string[] = []
  if (a.tipo === 'xlsx' && b.tipo === 'xlsx') {
    const x = a.definicion
    const y = b.definicion
    if (x.hoja !== y.hoja) c.push(`Hoja: "${x.hoja}" → "${y.hoja}".`)
    if (x.fila_encabezado !== y.fila_encabezado) c.push(`Fila del encabezado: ${x.fila_encabezado} → ${y.fila_encabezado}.`)
    if (x.vacio !== y.vacio) c.push(`Valor vacío: ${x.vacio} → ${y.vacio}.`)
    const antes = x.columnas.map((k) => k.campo)
    const despues = y.columnas.map((k) => k.campo)
    for (const k of despues.filter((k) => !antes.includes(k))) c.push(`Columna agregada: ${k}.`)
    for (const k of antes.filter((k) => !despues.includes(k))) c.push(`Columna quitada: ${k}.`)
    const comunes = antes.filter((k) => despues.includes(k))
    if (lista(comunes) !== lista(despues.filter((k) => antes.includes(k)))) {
      c.push(`Orden de las columnas: ${lista(x.columnas.map((k) => k.encabezado))} → ${lista(y.columnas.map((k) => k.encabezado))}.`)
    }
    for (const k of comunes) {
      const p = x.columnas.find((z) => z.campo === k)!
      const q = y.columnas.find((z) => z.campo === k)!
      if (p.encabezado !== q.encabezado) c.push(`Encabezado de ${k}: "${p.encabezado}" → "${q.encabezado}".`)
      if (p.celda !== q.celda) c.push(`Tipo de celda de ${k}: ${p.celda} → ${q.celda}.`)
      if (p.largo !== q.largo) c.push(`Largo de ${k}: ${p.largo ?? 'sin largo'} → ${q.largo ?? 'sin largo'}.`)
      if (p.relleno !== q.relleno) c.push(`Relleno de ${k}: ${p.relleno ?? 'ninguno'} → ${q.relleno ?? 'ninguno'}.`)
      if (p.decimales !== q.decimales) c.push(`Decimales de ${k}: ${p.decimales ?? 'por defecto'} → ${q.decimales ?? 'por defecto'}.`)
    }
  } else if (a.tipo === 'ancho_fijo' && b.tipo === 'ancho_fijo') {
    const x = a.definicion
    const y = b.definicion
    if (x.largo_renglon !== y.largo_renglon) c.push(`Largo del renglón: ${x.largo_renglon} → ${y.largo_renglon}.`)
    if (x.concepto_largo !== y.concepto_largo) c.push(`Largo del código de concepto: ${x.concepto_largo ?? 'sin recorte'} → ${y.concepto_largo ?? 'sin recorte'}.`)
    const orden = (d: DefAnchoFijo): CampoDestino[] => [...d.campos].sort((p, q) => p.desde - q.desde).map((k) => k.campo)
    const antes = orden(x)
    const despues = orden(y)
    for (const k of despues.filter((k) => !antes.includes(k))) c.push(`Campo agregado: ${k}.`)
    for (const k of antes.filter((k) => !despues.includes(k))) c.push(`Campo quitado: ${k}.`)
    const comunes = antes.filter((k) => despues.includes(k))
    if (lista(comunes) !== lista(despues.filter((k) => antes.includes(k)))) c.push(`Orden de los campos: ${lista(antes)} → ${lista(despues)}.`)
    for (const k of comunes) {
      const p = x.campos.find((z) => z.campo === k)!
      const q = y.campos.find((z) => z.campo === k)!
      if (p.desde !== q.desde || p.hasta !== q.hasta) c.push(`Posición de ${k}: ${p.desde}–${p.hasta} → ${q.desde}–${q.hasta}.`)
      if (p.largo !== q.largo) c.push(`Largo de ${k}: ${p.largo} → ${q.largo}.`)
      if (p.decimales !== q.decimales) c.push(`Decimales de ${k}: ${p.decimales ?? 'por defecto'} → ${q.decimales ?? 'por defecto'}.`)
      if (p.relleno !== q.relleno) c.push(`Relleno de ${k}: "${p.relleno}" → "${q.relleno}".`)
      if (p.obligatorio !== q.obligatorio) c.push(`${k}: obligatorio ${p.obligatorio ? 'sí' : 'no'} → ${q.obligatorio ? 'sí' : 'no'}.`)
    }
  }
  return c
}
