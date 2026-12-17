// Parser de expresiones de las reglas de cálculo (ARCH §4.4, "Evaluador"). Descenso recursivo sobre una
// gramática CERRADA: no hay `eval`, ni `Function`, ni acceso a objetos de JavaScript. Lo que no está en la
// lista blanca (operadores, funciones, espacios de nombres) no parsea, así que una regla con algo raro no se guarda.
//
//   expresion  := o
//   o          := y ('or' y)*
//   y          := no ('and' no)*
//   no         := 'not' no | comparacion
//   comparacion:= suma (('==' | '!=' | '<' | '<=' | '>' | '>=') suma)?
//   suma       := producto (('+' | '-') producto)*
//   producto   := unario (('*' | '/') unario)*
//   unario     := '-' unario | primario
//   primario   := número | "texto" | '(' expresion ')' | nov.X | emp.x | calc.X | periodo.x | funcion '(' args ')'
//
// Funciones permitidas: base, tabla, min, max, round, if.

export const FUNCIONES_PERMITIDAS = ['base', 'tabla', 'min', 'max', 'round', 'if'] as const
export type NombreFuncion = (typeof FUNCIONES_PERMITIDAS)[number]
export const ESPACIOS_PERMITIDOS = ['nov', 'emp', 'calc', 'periodo'] as const
export type Espacio = (typeof ESPACIOS_PERMITIDOS)[number]
export const ATRIBUTOS_EMP = ['convenio', 'categoria', 'remuneracion', 'jornada'] as const
export const CLAVES_PERIODO = ['dias', 'mes'] as const
export const AGREGACIONES = ['promedio', 'suma', 'max'] as const
export type Agregacion = (typeof AGREGACIONES)[number]

const MAX_LARGO = 600
const MAX_PROFUNDIDAD = 24
const MAX_TEXTO = 60
/** Nombres que nunca se aceptan detrás de un punto, aunque tengan forma de identificador. */
const PROHIBIDOS = new Set(['constructor', 'prototype', '__proto__', 'tostring', 'valueof', 'hasownproperty', 'globalthis', 'eval', 'function', 'window', 'process', 'require', 'import'])

export type Nodo =
  | { t: 'num'; v: string; pos: number }
  | { t: 'str'; v: string; pos: number }
  | { t: 'var'; ns: Espacio; nombre: string; pos: number }
  | { t: 'llamada'; fn: NombreFuncion; args: Nodo[]; pos: number }
  | { t: 'unario'; op: '-' | 'not'; x: Nodo; pos: number }
  | { t: 'bin'; op: '+' | '-' | '*' | '/' | '==' | '!=' | '<' | '<=' | '>' | '>=' | 'and' | 'or'; a: Nodo; b: Nodo; pos: number }

export interface ErrorSintaxis {
  mensaje: string
  posicion: number // índice en el texto (0 = primer carácter)
}

export type ResultadoParseo = { ok: true; ast: Nodo } | { ok: false; error: ErrorSintaxis }

class FalloParseo extends Error {
  constructor(readonly mensaje: string, readonly posicion: number) {
    super(mensaje)
  }
}

type Token =
  | { k: 'num'; v: string; pos: number }
  | { k: 'str'; v: string; pos: number }
  | { k: 'id'; v: string; pos: number }
  | { k: 'op'; v: string; pos: number } // + - * / ( ) , . == != < <= > >=
  | { k: 'fin'; v: ''; pos: number }

const esDigito = (c: string) => c >= '0' && c <= '9'
const esInicioId = (c: string) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_'
const esCuerpoId = (c: string) => esInicioId(c) || esDigito(c)

function motivoCaracter(c: string): string {
  if (c === '[' || c === ']') return `Los corchetes («${c}») no están permitidos: no se puede indexar ni acceder a propiedades por nombre.`
  if (c === '{' || c === '}') return `Las llaves («${c}») no están permitidas.`
  if (c === "'") return 'Usá comillas dobles ("texto") para los textos.'
  if (c === '`') return 'Las plantillas con comillas invertidas no están permitidas.'
  if (c === '%' || c === '^' || c === '&' || c === '|' || c === '?' || c === ':' || c === ';' || c === '\\' || c === '=' || c === '!' || c === '$' || c === '@' || c === '#' || c === '~') {
    return `El carácter «${c}» no es un operador permitido. Operadores: + - * / ( ) and or not == != < <= > >=.`
  }
  return `Carácter no permitido: «${c}».`
}

function tokenizar(texto: string): Token[] {
  if (texto.length > MAX_LARGO) throw new FalloParseo(`La expresión es demasiado larga (máximo ${MAX_LARGO} caracteres).`, MAX_LARGO)
  const tokens: Token[] = []
  let i = 0
  while (i < texto.length) {
    const c = texto[i]
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      i++
      continue
    }
    if (esDigito(c)) {
      let j = i
      while (j < texto.length && esDigito(texto[j])) j++
      if (texto[j] === '.' && esDigito(texto[j + 1] ?? '')) {
        j++
        while (j < texto.length && esDigito(texto[j])) j++
      }
      if (j < texto.length && esCuerpoId(texto[j])) throw new FalloParseo(`Número mal formado: «${texto.slice(i, j + 1)}».`, i)
      tokens.push({ k: 'num', v: texto.slice(i, j), pos: i })
      i = j
      continue
    }
    if (esInicioId(c)) {
      let j = i
      while (j < texto.length && esCuerpoId(texto[j])) j++
      tokens.push({ k: 'id', v: texto.slice(i, j), pos: i })
      i = j
      continue
    }
    if (c === '"') {
      let j = i + 1
      while (j < texto.length && texto[j] !== '"') {
        if (texto[j] === '\\') throw new FalloParseo('Las barras invertidas no están permitidas en los textos.', j)
        j++
      }
      if (j >= texto.length) throw new FalloParseo('Falta cerrar las comillas del texto.', i)
      const v = texto.slice(i + 1, j)
      if (v.length > MAX_TEXTO) throw new FalloParseo(`Un texto de la fórmula no puede pasar de ${MAX_TEXTO} caracteres.`, i)
      tokens.push({ k: 'str', v, pos: i })
      i = j + 1
      continue
    }
    const dos = texto.slice(i, i + 2)
    if (dos === '==' || dos === '!=' || dos === '<=' || dos === '>=') {
      tokens.push({ k: 'op', v: dos, pos: i })
      i += 2
      continue
    }
    if ('+-*/(),.<>'.includes(c)) {
      tokens.push({ k: 'op', v: c, pos: i })
      i++
      continue
    }
    throw new FalloParseo(motivoCaracter(c), i)
  }
  tokens.push({ k: 'fin', v: '', pos: texto.length })
  return tokens
}

class Parser {
  private i = 0
  private profundidad = 0
  constructor(private readonly tokens: Token[]) {}

  private get actual(): Token {
    return this.tokens[this.i]
  }
  private avanzar(): Token {
    return this.tokens[this.i++]
  }
  private esOp(v: string): boolean {
    return this.actual.k === 'op' && this.actual.v === v
  }
  private esPalabra(v: string): boolean {
    return this.actual.k === 'id' && this.actual.v === v
  }
  private esperarOp(v: string, contexto: string): void {
    if (!this.esOp(v)) throw new FalloParseo(`Se esperaba «${v}» ${contexto}.`, this.actual.pos)
    this.i++
  }

  parsearTodo(): Nodo {
    if (this.tokens[0].k === 'fin') throw new FalloParseo('La expresión está vacía.', 0)
    const n = this.o()
    const resto: Token = this.actual
    if (resto.k !== 'fin') throw new FalloParseo(`No se esperaba «${resto.v}» acá.`, resto.pos)
    return n
  }

  private anidar<T>(f: () => T): T {
    if (++this.profundidad > MAX_PROFUNDIDAD) throw new FalloParseo('La expresión tiene demasiados niveles anidados.', this.actual.pos)
    try {
      return f()
    } finally {
      this.profundidad--
    }
  }

  private o(): Nodo {
    let a = this.y()
    while (this.esPalabra('or')) {
      const pos = this.avanzar().pos
      a = { t: 'bin', op: 'or', a, b: this.y(), pos }
    }
    return a
  }
  private y(): Nodo {
    let a = this.no()
    while (this.esPalabra('and')) {
      const pos = this.avanzar().pos
      a = { t: 'bin', op: 'and', a, b: this.no(), pos }
    }
    return a
  }
  private no(): Nodo {
    if (this.esPalabra('not')) {
      const pos = this.avanzar().pos
      return { t: 'unario', op: 'not', x: this.anidar(() => this.no()), pos }
    }
    return this.comparacion()
  }
  private comparacion(): Nodo {
    const a = this.suma()
    const t = this.actual
    if (t.k === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(t.v)) {
      this.i++
      const b = this.suma()
      if (this.actual.k === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(this.actual.v)) {
        throw new FalloParseo('No se pueden encadenar comparaciones: usá «and» (a < b and b < c).', this.actual.pos)
      }
      return { t: 'bin', op: t.v as Extract<Nodo, { t: 'bin' }>['op'], a, b, pos: t.pos }
    }
    return a
  }
  private suma(): Nodo {
    let a = this.producto()
    while (this.esOp('+') || this.esOp('-')) {
      const t = this.avanzar()
      a = { t: 'bin', op: t.v as '+' | '-', a, b: this.producto(), pos: t.pos }
    }
    return a
  }
  private producto(): Nodo {
    let a = this.unario()
    while (this.esOp('*') || this.esOp('/')) {
      const t = this.avanzar()
      a = { t: 'bin', op: t.v as '*' | '/', a, b: this.unario(), pos: t.pos }
    }
    return a
  }
  private unario(): Nodo {
    if (this.esOp('-')) {
      const pos = this.avanzar().pos
      return { t: 'unario', op: '-', x: this.anidar(() => this.unario()), pos }
    }
    return this.primario()
  }

  private primario(): Nodo {
    const t = this.actual
    if (t.k === 'num') {
      this.i++
      return { t: 'num', v: t.v, pos: t.pos }
    }
    if (t.k === 'str') {
      this.i++
      return { t: 'str', v: t.v, pos: t.pos }
    }
    if (t.k === 'op' && t.v === '(') {
      this.i++
      const n = this.anidar(() => this.o())
      this.esperarOp(')', 'para cerrar el paréntesis')
      return n
    }
    if (t.k === 'id') return this.identificador(t)
    if (t.k === 'fin') throw new FalloParseo('La expresión termina antes de tiempo.', t.pos)
    throw new FalloParseo(`No se esperaba «${t.v}» acá.`, t.pos)
  }

  private identificador(t: Extract<Token, { k: 'id' }>): Nodo {
    this.i++
    // funcion(...)
    if (this.esOp('(')) {
      if (!(FUNCIONES_PERMITIDAS as readonly string[]).includes(t.v)) {
        throw new FalloParseo(`La función «${t.v}» no está permitida. Funciones permitidas: ${FUNCIONES_PERMITIDAS.join(', ')}.`, t.pos)
      }
      this.i++
      const args: Nodo[] = []
      if (!this.esOp(')')) {
        for (;;) {
          args.push(this.anidar(() => this.o()))
          if (this.esOp(',')) {
            this.i++
            continue
          }
          break
        }
      }
      this.esperarOp(')', `al final de los argumentos de ${t.v}()`)
      return validarLlamada({ t: 'llamada', fn: t.v as NombreFuncion, args, pos: t.pos })
    }
    // espacio.nombre
    if (!(ESPACIOS_PERMITIDOS as readonly string[]).includes(t.v)) {
      throw new FalloParseo(
        `«${t.v}» no está permitido. Se pueden usar ${ESPACIOS_PERMITIDOS.map((e) => e + '.…').join(', ')} y las funciones ${FUNCIONES_PERMITIDAS.join(', ')}.`,
        t.pos,
      )
    }
    if (!this.esOp('.')) throw new FalloParseo(`Falta el nombre después de «${t.v}» (por ejemplo ${t.v}.NOMBRE).`, this.actual.pos)
    this.i++
    const nombre = this.actual
    if (nombre.k !== 'id') throw new FalloParseo(`Falta el nombre después de «${t.v}.».`, nombre.pos)
    this.i++
    if (PROHIBIDOS.has(nombre.v.toLowerCase()) || nombre.v.startsWith('__')) {
      throw new FalloParseo(`El nombre «${nombre.v}» no está permitido.`, nombre.pos)
    }
    if (this.esOp('.')) throw new FalloParseo('No se pueden encadenar propiedades: usá un solo nivel (por ejemplo nov.HE_50).', this.actual.pos)
    const ns = t.v as Espacio
    if (ns === 'emp' && !(ATRIBUTOS_EMP as readonly string[]).includes(nombre.v)) {
      throw new FalloParseo(`El atributo «emp.${nombre.v}» no existe. Atributos: ${ATRIBUTOS_EMP.join(', ')}.`, nombre.pos)
    }
    if (ns === 'periodo' && !(CLAVES_PERIODO as readonly string[]).includes(nombre.v)) {
      throw new FalloParseo(`«periodo.${nombre.v}» no existe. Datos del período: ${CLAVES_PERIODO.join(', ')}.`, nombre.pos)
    }
    return { t: 'var', ns, nombre: nombre.v, pos: t.pos }
  }
}

function validarLlamada(n: Extract<Nodo, { t: 'llamada' }>): Nodo {
  const { fn, args, pos } = n
  const falla = (m: string) => {
    throw new FalloParseo(m, pos)
  }
  switch (fn) {
    case 'base': {
      if (args.length !== 3) falla('base() lleva 3 argumentos: base("CLAVE", n, "promedio" | "suma" | "max").')
      const [c, cant, agg] = args
      if (c.t !== 'str') falla('El primer argumento de base() tiene que ser un texto entre comillas (la clave).')
      if (cant.t !== 'num' || !/^\d+$/.test(cant.v) || Number(cant.v) < 1 || Number(cant.v) > 24) falla('El segundo argumento de base() es la cantidad de períodos: un entero de 1 a 24.')
      if (agg.t !== 'str' || !(AGREGACIONES as readonly string[]).includes(agg.v)) falla(`El tercer argumento de base() es la agregación: ${AGREGACIONES.map((a) => `"${a}"`).join(', ')}.`)
      break
    }
    case 'tabla': {
      if (args.length < 2) falla('tabla() lleva el nombre de la tabla y al menos una clave: tabla("BASICOS", emp.convenio, emp.categoria).')
      if (args[0].t !== 'str') falla('El primer argumento de tabla() tiene que ser el nombre de la tabla entre comillas.')
      break
    }
    case 'min':
    case 'max':
      if (args.length < 2) falla(`${fn}() necesita al menos 2 argumentos.`)
      break
    case 'round': {
      if (args.length !== 2) falla('round() lleva 2 argumentos: round(valor, decimales).')
      const d = args[1]
      if (d.t !== 'num' || !/^\d+$/.test(d.v) || Number(d.v) > 8) falla('Los decimales de round() son un entero de 0 a 8.')
      break
    }
    case 'if':
      if (args.length !== 3) falla('if() lleva 3 argumentos: if(condición, si_cumple, si_no).')
      break
  }
  return n
}

/** Parsea una expresión. Nunca ejecuta nada: devuelve el árbol o el primer error con su posición. */
export function parsear(texto: string): ResultadoParseo {
  if (typeof texto !== 'string') return { ok: false, error: { mensaje: 'La fórmula tiene que ser un texto.', posicion: 0 } }
  try {
    const ast = new Parser(tokenizar(texto)).parsearTodo()
    return { ok: true, ast }
  } catch (e) {
    if (e instanceof FalloParseo) return { ok: false, error: { mensaje: e.mensaje, posicion: e.posicion } }
    throw e
  }
}

// --- Utilidades sobre el árbol -------------------------------------------------------------------------

export interface Dependencias {
  calc: string[]
  nov: string[]
  emp: string[]
  bases: Array<{ clave: string; n: number; agregacion: Agregacion }>
  tablas: string[]
}

export function dependencias(ast: Nodo): Dependencias {
  const calc = new Set<string>()
  const nov = new Set<string>()
  const emp = new Set<string>()
  const tablas = new Set<string>()
  const bases = new Map<string, { clave: string; n: number; agregacion: Agregacion }>()
  const visitar = (n: Nodo): void => {
    switch (n.t) {
      case 'var':
        if (n.ns === 'calc') calc.add(n.nombre)
        else if (n.ns === 'nov') nov.add(n.nombre)
        else if (n.ns === 'emp') emp.add(n.nombre)
        return
      case 'llamada':
        if (n.fn === 'base') {
          const clave = (n.args[0] as Extract<Nodo, { t: 'str' }>).v
          const cant = Number((n.args[1] as Extract<Nodo, { t: 'num' }>).v)
          const agregacion = (n.args[2] as Extract<Nodo, { t: 'str' }>).v as Agregacion
          bases.set(`${clave}|${cant}|${agregacion}`, { clave, n: cant, agregacion })
        } else if (n.fn === 'tabla') {
          tablas.add((n.args[0] as Extract<Nodo, { t: 'str' }>).v)
        }
        n.args.forEach(visitar)
        return
      case 'unario':
        visitar(n.x)
        return
      case 'bin':
        visitar(n.a)
        visitar(n.b)
        return
      default:
        return
    }
  }
  visitar(ast)
  return { calc: [...calc].sort(), nov: [...nov].sort(), emp: [...emp].sort(), bases: [...bases.values()], tablas: [...tablas].sort() }
}

/** Vuelve a escribir un nodo como texto de fórmula (para nombrar variables en la traza). */
export function aTexto(n: Nodo): string {
  switch (n.t) {
    case 'num':
      return n.v
    case 'str':
      return `"${n.v}"`
    case 'var':
      return `${n.ns}.${n.nombre}`
    case 'llamada':
      return `${n.fn}(${n.args.map(aTexto).join(', ')})`
    case 'unario':
      return n.op === 'not' ? `not ${aTexto(n.x)}` : `-${aTexto(n.x)}`
    case 'bin':
      return `(${aTexto(n.a)} ${n.op} ${aTexto(n.b)})`
  }
}
