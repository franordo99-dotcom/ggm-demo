// Comparador de la corrida en paralelo (ARCH §4.9): cruza la liquidación real, la de cálculo auxiliar y,
// si se pide, lo que emitió Studio 360, por legajo × concepto, más el NETO por legajo.
// Las columnas se cruzan por «código de Holistor + campo» (no por el texto del encabezado ni por la posición),
// y los importes se comparan en Decimal con una tolerancia explícita. Un vacío vale lo mismo que un cero.
import Decimal from 'decimal.js'
import type { FilaEmitida } from '../puertos'
import type { FilaControl, ResultadoS360Control } from '../lectores'

type ControlLeido = Extract<ResultadoS360Control, { ok: true }>

export type Par = 'real-auxiliar' | 'real-emitido' | 'auxiliar-emitido'
export type MotivoDiferencia = 'distinto' | 'falta_en_real' | 'falta_en_auxiliar' | 'falta_en_emitido'

export interface Diferencia {
  legajo: string
  nombre: string | null
  /** Clave de cruce: `007000|importe`, o `NETO`. */
  clave: string
  /** Encabezado tal como viene en el archivo real (o el auxiliar si no está en el real). */
  columna: string
  esNeto: boolean
  real: number | null
  auxiliar: number | null
  /** `undefined` = esa celda no se compara contra la emisión (columna o legajo no emitidos). */
  emitido: number | null | undefined
  entre: Par[]
  motivo: MotivoDiferencia
  explicacion: string | null
}

export interface FilaNeto {
  legajo: string
  nombre: string | null
  real: number | null
  auxiliar: number | null
  diferencia: number
  explicacion: string | null
}

export interface SinPareja { legajo: string; nombre: string | null; soloEn: 'real' | 'auxiliar' }
export interface ColumnaDispar { clave: string; columna: string; soloEn: 'real' | 'auxiliar' }

export interface Criterio {
  diferenciasConceptos: number
  diferenciasNeto: number
  netoExplicadas: number
  netoSinExplicar: number
  /** Cero diferencias en conceptos de novedad, NETO explicado al 100 %, y nada sin pareja ni columnas dispares (ARCH §4.9 punto 5). */
  cumple: boolean
}

export interface ResumenEmision {
  legajosComparados: number
  legajosFuera: number
  columnasComparadas: string[]
  columnasNoEmitidas: string[]
}

export interface EntradaComparacion {
  real: ControlLeido
  auxiliar: ControlLeido
  /** Filas de la emisión elegida (`EmisionRegistrada.filas`). Sin esto no se compara contra lo emitido. */
  emitido?: FilaEmitida[] | null
  /** Tolerancia absoluta para dar dos valores por iguales. Por defecto, medio centavo. */
  tolerancia?: number
  /** `claveExplicacion(legajo, clave)` → texto. Un texto vacío no explica nada. */
  explicaciones?: Record<string, string>
}

export type ResultadoComparacion = { ok: false; error: string } | {
  ok: true
  diferencias: Diferencia[]
  netos: FilaNeto[]
  sinPareja: SinPareja[]
  columnasDispares: ColumnaDispar[]
  emision: ResumenEmision | null
  criterio: Criterio
  avisos: string[]
  tolerancia: number
}

export const TOLERANCIA_POR_DEFECTO = 0.005
export const CLAVE_NETO = 'NETO'

export const claveExplicacion = (legajo: string, clave: string): string => `${legajo}|${clave}`
const claveDe = (codigo: string, campo: string): string => `${codigo.padStart(6, '0')}|${campo.toLowerCase()}`

/** Legajo para cruzar con lo emitido: el archivo de Holistor lo lleva con relleno del esquema (00001001) y el control sin (1001). */
const legajoClave = (l: string): string => { const t = l.trim(); return /^\d+$/.test(t) ? t.replace(/^0+(?=\d)/, '') : t }
const porNumero = (a: string, b: string): number => a.localeCompare(b, 'es', { numeric: true })

interface Columnas { porClave: Map<string, string> /* clave → encabezado */; avisos: string[] }

function columnasDe(c: ControlLeido, quien: string): Columnas {
  const porClave = new Map<string, string>()
  const avisos: string[] = []
  for (const col of c.columnas) {
    const k = claveDe(col.codigoHolistor, col.campo)
    if (porClave.has(k)) avisos.push(`${quien}: la columna ${k.replace('|', ' ')} aparece dos veces («${porClave.get(k)}» y «${col.encabezado}»); vale la primera.`)
    else porClave.set(k, col.encabezado)
  }
  return { porClave, avisos }
}

const valorDe = (f: FilaControl, clave: string, encabezado: string): number | null => (clave === CLAVE_NETO ? f.neto : f.valores[encabezado] ?? null)

export function compararControles(e: EntradaComparacion): ResultadoComparacion {
  const tolerancia = e.tolerancia ?? TOLERANCIA_POR_DEFECTO
  if (!Number.isFinite(tolerancia) || tolerancia < 0) return { ok: false, error: 'La tolerancia tiene que ser un número mayor o igual a cero.' }
  const tol = new Decimal(tolerancia)
  const iguales = (a: number | null | undefined, b: number | null | undefined): boolean => new Decimal(a ?? 0).minus(b ?? 0).abs().lte(tol)
  const explicacionDe = (legajo: string, clave: string): string | null => {
    const t = e.explicaciones?.[claveExplicacion(legajo, clave)]?.trim()
    return t ? t : null
  }

  const cr = columnasDe(e.real, 'Real')
  const ca = columnasDe(e.auxiliar, 'Auxiliar')
  const avisos = [...cr.avisos, ...ca.avisos, ...e.real.avisos.map((a) => `Real: ${a.mensaje}`), ...e.auxiliar.avisos.map((a) => `Auxiliar: ${a.mensaje}`)]

  // Columnas: se comparan las que están en los dos archivos; las de un solo lado se informan y no se comparan.
  const dispares: ColumnaDispar[] = []
  for (const [k, h] of cr.porClave) if (!ca.porClave.has(k)) dispares.push({ clave: k, columna: h, soloEn: 'real' })
  for (const [k, h] of ca.porClave) if (!cr.porClave.has(k)) dispares.push({ clave: k, columna: h, soloEn: 'auxiliar' })
  const columnasDispares = dispares.sort((x, y) => porNumero(x.clave, y.clave))
  const hayNeto = e.real.tieneNeto && e.auxiliar.tieneNeto
  if (e.real.tieneNeto !== e.auxiliar.tieneNeto) columnasDispares.push({ clave: CLAVE_NETO, columna: 'NETO', soloEn: e.real.tieneNeto ? 'real' : 'auxiliar' })

  // Emisión: columnas y legajos emitidos.
  const emitidos = e.emitido && e.emitido.length > 0 ? e.emitido : null
  const emitidoPor = new Map<string, Decimal>() // legajo|clave → suma (un concepto puede salir en más de una fila)
  const legajosEmitidos = new Set<string>()
  const columnasEmitidas = new Set<string>()
  for (const f of emitidos ?? []) {
    const k = claveDe(f.codigo, f.campo)
    legajosEmitidos.add(legajoClave(f.legajo))
    columnasEmitidas.add(k)
    const kk = `${legajoClave(f.legajo)}\u0000${k}`
    emitidoPor.set(kk, (emitidoPor.get(kk) ?? new Decimal(0)).plus(f.valor))
  }

  const filasReal = new Map(e.real.filas.map((f) => [f.legajo, f]))
  const filasAux = new Map(e.auxiliar.filas.map((f) => [f.legajo, f]))
  const legajos = [...new Set([...filasReal.keys(), ...filasAux.keys()])].sort(porNumero)

  const sinPareja: SinPareja[] = []
  const diferencias: Diferencia[] = []
  const netos: FilaNeto[] = []
  const claves = [...cr.porClave.keys()].filter((k) => ca.porClave.has(k)).sort(porNumero)
  let legajosComparadosEmision = 0

  for (const legajo of legajos) {
    const fr = filasReal.get(legajo)
    const fa = filasAux.get(legajo)
    if (!fr || !fa) {
      const f = (fr ?? fa)!
      sinPareja.push({ legajo, nombre: f.apellidoNombre, soloEn: fr ? 'real' : 'auxiliar' })
      continue
    }
    const nombre = fr.apellidoNombre ?? fa.apellidoNombre
    const enEmision = emitidos !== null && legajosEmitidos.has(legajoClave(legajo))
    if (enEmision) legajosComparadosEmision++
    const celdas = hayNeto ? [...claves, CLAVE_NETO] : claves
    for (const clave of celdas) {
      const esNeto = clave === CLAVE_NETO
      const hr = esNeto ? 'NETO' : cr.porClave.get(clave)!
      const ha = esNeto ? 'NETO' : ca.porClave.get(clave)!
      const vr = valorDe(fr, clave, hr)
      const va = valorDe(fa, clave, ha)
      const comparaEmision = enEmision && !esNeto && columnasEmitidas.has(clave)
      const ve = comparaEmision ? (emitidoPor.get(`${legajoClave(legajo)}\u0000${clave}`)?.toNumber() ?? null) : undefined
      const entre: Par[] = []
      if (!iguales(vr, va)) entre.push('real-auxiliar')
      if (comparaEmision && !iguales(vr, ve)) entre.push('real-emitido')
      if (comparaEmision && !iguales(va, ve)) entre.push('auxiliar-emitido')
      if (esNeto) {
        netos.push({ legajo, nombre, real: vr, auxiliar: va, diferencia: new Decimal(va ?? 0).minus(vr ?? 0).toDecimalPlaces(2).toNumber(), explicacion: entre.length > 0 ? explicacionDe(legajo, clave) : null })
      }
      if (entre.length === 0) continue
      const motivo: MotivoDiferencia =
        entre.includes('real-auxiliar') && vr === null ? 'falta_en_real'
        : entre.includes('real-auxiliar') && va === null ? 'falta_en_auxiliar'
        : !entre.includes('real-auxiliar') && comparaEmision && ve === null ? 'falta_en_emitido'
        : 'distinto'
      diferencias.push({ legajo, nombre, clave, columna: hr, esNeto, real: vr, auxiliar: va, emitido: ve, entre, motivo, explicacion: explicacionDe(legajo, clave) })
    }
  }

  const difNeto = diferencias.filter((d) => d.esNeto)
  const netoExplicadas = difNeto.filter((d) => d.explicacion !== null).length
  const diferenciasConceptos = diferencias.length - difNeto.length
  const criterio: Criterio = {
    diferenciasConceptos,
    diferenciasNeto: difNeto.length,
    netoExplicadas,
    netoSinExplicar: difNeto.length - netoExplicadas,
    cumple: diferenciasConceptos === 0 && difNeto.length === netoExplicadas && sinPareja.length === 0 && columnasDispares.length === 0,
  }

  const emision: ResumenEmision | null = emitidos
    ? {
        legajosComparados: legajosComparadosEmision,
        legajosFuera: legajos.filter((l) => filasReal.has(l) && filasAux.has(l) && !legajosEmitidos.has(legajoClave(l))).length,
        columnasComparadas: claves.filter((k) => columnasEmitidas.has(k)),
        columnasNoEmitidas: claves.filter((k) => !columnasEmitidas.has(k)),
      }
    : null

  if (emision && emision.legajosComparados === 0) avisos.push('La emisión no tiene ningún legajo del control: no se comparó nada contra lo emitido. Revisá que sea la emisión de esta empresa y período.')
  return { ok: true, diferencias, netos, sinPareja, columnasDispares, emision, criterio, avisos, tolerancia }
}
