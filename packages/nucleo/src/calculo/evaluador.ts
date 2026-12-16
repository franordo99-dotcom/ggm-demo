// Evaluador de expresiones (ARCH §4.4): aritmética decimal (decimal.js), sin `float` ni `eval`.
// Recibe el árbol que armó `parsear` y un resolutor que trae cada variable con su valor y su fuente.
// Registra cada variable usada: eso es la traza ("por qué llegué a tal número").
import Decimal from 'decimal.js'
import type { CodigoBloqueo, FuenteVariable, Redondeo, VariableTraza } from './tipos'
import { aTexto, type Nodo } from './parser'

/** Decimal propio del motor: 30 dígitos significativos y mitad hacia arriba, sin tocar la configuración global. */
export const D = Decimal.clone({ precision: 30, rounding: Decimal.ROUND_HALF_UP })
export type Dec = InstanceType<typeof D>
export type Valor = Dec | string | boolean

export type Resuelto =
  | { ok: true; valor: Dec | string; fuente: FuenteVariable }
  | { ok: false; codigo: CodigoBloqueo; mensaje: string; mesesFaltantes?: string[] }

export interface Resolutor {
  nov(concepto: string): Resuelto
  emp(atributo: string): Resuelto
  calc(regla: string): Resuelto
  periodo(clave: string): Resuelto
  base(clave: string, n: number, agregacion: string, nombre: string): Resuelto
  tabla(tabla: string, claves: string[], nombre: string): Resuelto
}

export class ErrorEvaluacion extends Error {
  constructor(readonly codigo: CodigoBloqueo, readonly mensaje: string, readonly variable?: string, readonly mesesFaltantes?: string[]) {
    super(mensaje)
    this.name = 'ErrorEvaluacion'
  }
}

export interface Evaluacion {
  valor: Valor
  variables: VariableTraza[]
}

export const esNumero = (v: Valor): v is Dec => typeof v === 'object' && v !== null && Decimal.isDecimal(v)
const tipoDe = (v: Valor) => (esNumero(v) ? 'número' : typeof v === 'string' ? 'texto' : 'verdadero/falso')

export function redondear(v: Dec, r: Redondeo): Dec {
  const modo = r.modo === 'half_up' ? D.ROUND_HALF_UP : r.modo === 'half_even' ? D.ROUND_HALF_EVEN : D.ROUND_DOWN
  return v.toDecimalPlaces(r.decimales, modo)
}

/** Texto decimal exacto, sin notación científica. */
export const decimalATexto = (v: Dec): string => v.toFixed()

export function evaluar(ast: Nodo, resolutor: Resolutor): Evaluacion {
  const variables: VariableTraza[] = []
  const vistas = new Set<string>()

  const registrar = (nombre: string, r: Extract<Resuelto, { ok: true }>): Valor => {
    if (!vistas.has(nombre)) {
      vistas.add(nombre)
      variables.push({ nombre, tipoValor: esNumero(r.valor) ? 'numero' : 'texto', valor: esNumero(r.valor) ? decimalATexto(r.valor) : r.valor, fuente: r.fuente })
    }
    return r.valor
  }
  const usar = (nombre: string, r: Resuelto): Valor => {
    if (!r.ok) throw new ErrorEvaluacion(r.codigo, r.mensaje, nombre, r.mesesFaltantes)
    return registrar(nombre, r)
  }
  const numero = (v: Valor, donde: string): Dec => {
    if (!esNumero(v)) throw new ErrorEvaluacion('ERROR_DE_TIPOS', `${donde}: se esperaba un número y llegó ${tipoDe(v)}.`)
    return v
  }
  const booleano = (v: Valor, donde: string): boolean => {
    if (typeof v !== 'boolean') throw new ErrorEvaluacion('ERROR_DE_TIPOS', `${donde}: se esperaba una condición (verdadero/falso) y llegó ${tipoDe(v)}.`)
    return v
  }

  const ev = (n: Nodo): Valor => {
    switch (n.t) {
      case 'num':
        return new D(n.v)
      case 'str':
        return n.v
      case 'var': {
        const nombre = `${n.ns}.${n.nombre}`
        const r = n.ns === 'nov' ? resolutor.nov(n.nombre) : n.ns === 'emp' ? resolutor.emp(n.nombre) : n.ns === 'calc' ? resolutor.calc(n.nombre) : resolutor.periodo(n.nombre)
        return usar(nombre, r)
      }
      case 'unario': {
        if (n.op === 'not') return !booleano(ev(n.x), 'not')
        return numero(ev(n.x), 'menos unario').neg()
      }
      case 'bin': {
        if (n.op === 'and') return booleano(ev(n.a), 'and') && booleano(ev(n.b), 'and') // corto circuito
        if (n.op === 'or') return booleano(ev(n.a), 'or') || booleano(ev(n.b), 'or')
        const a = ev(n.a)
        const b = ev(n.b)
        switch (n.op) {
          case '+':
            return numero(a, '+').plus(numero(b, '+'))
          case '-':
            return numero(a, '-').minus(numero(b, '-'))
          case '*':
            return numero(a, '*').times(numero(b, '*'))
          case '/': {
            const divisor = numero(b, '/')
            if (divisor.isZero()) throw new ErrorEvaluacion('DIVISION_POR_CERO', `División por cero en ${aTexto(n)}.`)
            return numero(a, '/').div(divisor)
          }
          case '==':
          case '!=': {
            if (tipoDe(a) !== tipoDe(b)) throw new ErrorEvaluacion('ERROR_DE_TIPOS', `No se puede comparar ${tipoDe(a)} con ${tipoDe(b)} en ${aTexto(n)}.`)
            const igual = esNumero(a) && esNumero(b) ? a.eq(b) : a === b
            return n.op === '==' ? igual : !igual
          }
          default: {
            const x = numero(a, n.op)
            const y = numero(b, n.op)
            return n.op === '<' ? x.lt(y) : n.op === '<=' ? x.lte(y) : n.op === '>' ? x.gt(y) : x.gte(y)
          }
        }
      }
      case 'llamada': {
        switch (n.fn) {
          case 'base': {
            const clave = (n.args[0] as Extract<Nodo, { t: 'str' }>).v
            const cant = Number((n.args[1] as Extract<Nodo, { t: 'num' }>).v)
            const agg = (n.args[2] as Extract<Nodo, { t: 'str' }>).v
            const nombre = aTexto(n)
            return usar(nombre, resolutor.base(clave, cant, agg, nombre))
          }
          case 'tabla': {
            const nombreTabla = (n.args[0] as Extract<Nodo, { t: 'str' }>).v
            const claves = n.args.slice(1).map((a) => {
              const v = ev(a)
              return esNumero(v) ? decimalATexto(v) : String(v)
            })
            const nombre = `tabla(${[JSON.stringify(nombreTabla), ...claves.map((c) => JSON.stringify(c))].join(', ')})`
            return usar(nombre, resolutor.tabla(nombreTabla, claves, nombre))
          }
          case 'min':
          case 'max': {
            const xs = n.args.map((a) => numero(ev(a), n.fn))
            return n.fn === 'min' ? D.min(...xs) : D.max(...xs)
          }
          case 'round': {
            const decimales = Number((n.args[1] as Extract<Nodo, { t: 'num' }>).v)
            return redondear(numero(ev(n.args[0]), 'round'), { decimales, modo: 'half_up' })
          }
          case 'if':
            return booleano(ev(n.args[0]), 'if') ? ev(n.args[1]) : ev(n.args[2])
        }
      }
    }
  }
  return { valor: ev(ast), variables }
}
