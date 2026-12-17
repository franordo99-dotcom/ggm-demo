// Reglas de cálculo: validación al guardar ("una regla con error no se guarda"), orden por dependencias
// (ciclos = error de configuración) y selección de la versión vigente al período (ARCH §4.4).
import { ATRIBUTOS_EMP, dependencias, parsear, type Nodo } from './parser'
import type { ErrorConfiguracion, ReglaCalculo } from './tipos'

export interface CatalogoValidacion {
  conceptos: string[] // códigos canónicos conocidos
  tablas: string[] // nombres de tablas de valores conocidas
  reglas: string[] // claves de las demás reglas (para calc.X)
}

export interface ErrorRegla {
  campo: 'clave' | 'tipo' | 'condicion' | 'expresion' | 'salida' | 'redondeo' | 'vigencia' | 'importar'
  mensaje: string
  posicion?: number
}

const CLAVE_VALIDA = /^[A-Z][A-Z0-9_]{0,39}$/
const PERIODO_VALIDO = /^\d{4}-(0[1-9]|1[0-2])$/
export const CLAVE_REMUNERACION = 'REMUNERACION'

type Tipo = 'numero' | 'texto' | 'booleano'
class ErrorTipos extends Error {
  constructor(m: string, readonly pos: number) {
    super(m)
  }
}

/** Tipos de la fórmula, sin evaluarla: atrapa `emp.convenio + 1` o una expresión que da verdadero/falso al guardar. */
function tipoEstatico(n: Nodo, cat: CatalogoValidacion, propia: string): Tipo {
  const exigir = (t: Tipo, esperado: Tipo, donde: string, pos: number) => {
    if (t !== esperado) throw new ErrorTipos(`${donde}: se esperaba ${esperado === 'numero' ? 'un número' : esperado === 'texto' ? 'un texto' : 'una condición (verdadero/falso)'}.`, pos)
  }
  switch (n.t) {
    case 'num':
      return 'numero'
    case 'str':
      return 'texto'
    case 'var':
      if (n.ns === 'emp') return n.nombre === 'remuneracion' ? 'numero' : 'texto'
      if (n.ns === 'nov' && !cat.conceptos.includes(n.nombre)) throw new ErrorTipos(`El concepto «nov.${n.nombre}» no existe en el catálogo (revisá el nombre: una novedad mal escrita valdría 0 sin avisar).`, n.pos)
      if (n.ns === 'calc') {
        if (n.nombre === propia) throw new ErrorTipos(`La regla no puede usar su propio resultado (calc.${n.nombre}).`, n.pos)
        if (!cat.reglas.includes(n.nombre)) throw new ErrorTipos(`La regla «${n.nombre}» no existe (calc.${n.nombre}).`, n.pos)
      }
      return 'numero'
    case 'unario':
      if (n.op === 'not') {
        exigir(tipoEstatico(n.x, cat, propia), 'booleano', 'not', n.pos)
        return 'booleano'
      }
      exigir(tipoEstatico(n.x, cat, propia), 'numero', 'El signo menos', n.pos)
      return 'numero'
    case 'bin': {
      const a = tipoEstatico(n.a, cat, propia)
      const b = tipoEstatico(n.b, cat, propia)
      if (n.op === 'and' || n.op === 'or') {
        exigir(a, 'booleano', n.op, n.pos)
        exigir(b, 'booleano', n.op, n.pos)
        return 'booleano'
      }
      if (n.op === '==' || n.op === '!=') {
        if (a !== b) throw new ErrorTipos(`No se puede comparar ${a} con ${b}.`, n.pos)
        return 'booleano'
      }
      exigir(a, 'numero', n.op, n.pos)
      exigir(b, 'numero', n.op, n.pos)
      return n.op === '<' || n.op === '<=' || n.op === '>' || n.op === '>=' ? 'booleano' : 'numero'
    }
    case 'llamada': {
      switch (n.fn) {
        case 'base': {
          const clave = (n.args[0] as Extract<Nodo, { t: 'str' }>).v
          if (clave !== CLAVE_REMUNERACION && !cat.conceptos.includes(clave)) throw new ErrorTipos(`La clave «${clave}» de base() no existe (usá un concepto del catálogo o ${CLAVE_REMUNERACION}).`, n.pos)
          return 'numero'
        }
        case 'tabla': {
          const t = (n.args[0] as Extract<Nodo, { t: 'str' }>).v
          if (!cat.tablas.includes(t)) throw new ErrorTipos(`La tabla «${t}» no existe. Tablas: ${cat.tablas.join(', ') || '(ninguna)'}.`, n.pos)
          n.args.slice(1).forEach((a) => tipoEstatico(a, cat, propia))
          return 'numero'
        }
        case 'min':
        case 'max':
          n.args.forEach((a) => exigir(tipoEstatico(a, cat, propia), 'numero', n.fn, n.pos))
          return 'numero'
        case 'round':
          exigir(tipoEstatico(n.args[0], cat, propia), 'numero', 'round', n.pos)
          return 'numero'
        case 'if': {
          exigir(tipoEstatico(n.args[0], cat, propia), 'booleano', 'La condición de if()', n.pos)
          const a = tipoEstatico(n.args[1], cat, propia)
          const b = tipoEstatico(n.args[2], cat, propia)
          if (a !== b) throw new ErrorTipos(`Las dos ramas de if() tienen que ser del mismo tipo (${a} y ${b}).`, n.pos)
          return a
        }
      }
    }
  }
}

function validarTexto(texto: string, esperado: Tipo, campo: 'condicion' | 'expresion', cat: CatalogoValidacion, propia: string, errores: ErrorRegla[]): void {
  const p = parsear(texto)
  if (!p.ok) {
    errores.push({ campo, mensaje: p.error.mensaje, posicion: p.error.posicion })
    return
  }
  try {
    const t = tipoEstatico(p.ast, cat, propia)
    if (t !== esperado) errores.push({ campo, mensaje: esperado === 'booleano' ? 'La condición tiene que dar verdadero o falso (por ejemplo nov.HE_50 > 0).' : 'La expresión tiene que dar un número.' })
  } catch (e) {
    if (e instanceof ErrorTipos) errores.push({ campo, mensaje: e.message, posicion: e.pos })
    else throw e
  }
}

/** Todo lo que impide guardar la regla. Lista vacía = se puede guardar. */
export function validarRegla(r: ReglaCalculo, cat: CatalogoValidacion): ErrorRegla[] {
  const errores: ErrorRegla[] = []
  if (!CLAVE_VALIDA.test(r.clave)) errores.push({ campo: 'clave', mensaje: 'La clave va en mayúsculas, con letras, números y guiones bajos (por ejemplo HE50_IMPORTE).' })
  if (!PERIODO_VALIDO.test(r.vigenteDesde)) errores.push({ campo: 'vigencia', mensaje: 'La vigencia es un mes con formato AAAA-MM.' })
  if (!Number.isInteger(r.redondeo.decimales) || r.redondeo.decimales < 0 || r.redondeo.decimales > 6) errores.push({ campo: 'redondeo', mensaje: 'Los decimales del redondeo son un entero de 0 a 6.' })
  if (!['half_up', 'half_even', 'abajo'].includes(r.redondeo.modo)) errores.push({ campo: 'redondeo', mensaje: 'Modo de redondeo desconocido.' })
  if (r.conceptoSalida !== null && !cat.conceptos.includes(r.conceptoSalida)) errores.push({ campo: 'salida', mensaje: `El concepto de salida «${r.conceptoSalida}» no existe en el catálogo.` })

  if (r.tipo === 'formula') {
    if (r.expresion.trim() === '') errores.push({ campo: 'expresion', mensaje: 'La expresión está vacía.' })
    else validarTexto(r.expresion, 'numero', 'expresion', cat, r.clave, errores)
    if (r.condicion !== null && r.condicion.trim() !== '') validarTexto(r.condicion, 'booleano', 'condicion', cat, r.clave, errores)
  } else if (r.tipo === 'importar_resultado') {
    if (r.conceptoSalida === null) errores.push({ campo: 'salida', mensaje: 'Una regla de importación necesita el concepto de salida donde se escribe el resultado.' })
    if (r.expresion.trim() !== '' || (r.condicion ?? '').trim() !== '') errores.push({ campo: 'expresion', mensaje: 'Una regla de importación no lleva fórmula: el valor sale del Excel de la calculadora.' })
    if (!r.importar || r.importar.encabezadoLegajo.trim() === '' || r.importar.encabezadoValor.trim() === '') {
      errores.push({ campo: 'importar', mensaje: 'Indicá qué columnas del Excel tienen el legajo y el valor.' })
    }
  } else {
    errores.push({ campo: 'tipo', mensaje: 'Tipo de regla desconocido.' })
  }
  return errores
}

/** Reglas que están en efecto en el período: por clave, la de `vigenteDesde` más reciente ≤ período (a igual vigencia, la versión más alta), si está activa. */
export function reglasVigentes(reglas: ReglaCalculo[], periodo: string): ReglaCalculo[] {
  const porClave = new Map<string, ReglaCalculo>()
  for (const r of reglas) {
    if (r.vigenteDesde > periodo) continue
    const previa = porClave.get(r.clave)
    if (!previa || r.vigenteDesde > previa.vigenteDesde || (r.vigenteDesde === previa.vigenteDesde && r.version > previa.version)) porClave.set(r.clave, r)
  }
  return [...porClave.values()].filter((r) => r.activa).sort((a, b) => a.clave.localeCompare(b.clave))
}

export function dependenciasDeRegla(r: ReglaCalculo): string[] {
  const calc = new Set<string>()
  for (const t of [r.condicion, r.expresion]) {
    if (t === null || t.trim() === '') continue
    const p = parsear(t)
    if (p.ok) dependencias(p.ast).calc.forEach((c) => calc.add(c))
  }
  return [...calc].sort()
}

export type ResultadoOrden = { ok: true; orden: ReglaCalculo[] } | { ok: false; errores: ErrorConfiguracion[] }

/** Orden de cálculo: cada regla después de las que usa con calc.X. Un ciclo o una regla inexistente es error de configuración. */
export function ordenarReglas(reglas: ReglaCalculo[]): ResultadoOrden {
  const porClave = new Map(reglas.map((r) => [r.clave, r]))
  const errores: ErrorConfiguracion[] = []
  const deps = new Map<string, string[]>()
  for (const r of reglas) {
    for (const t of [r.condicion, r.expresion]) {
      if (t !== null && t.trim() !== '' && !parsear(t).ok) errores.push({ codigo: 'REGLA_INVALIDA', mensaje: `La regla ${r.clave} no se puede interpretar.`, reglas: [r.clave] })
    }
    const ds = dependenciasDeRegla(r)
    deps.set(r.clave, ds)
    for (const d of ds) {
      if (!porClave.has(d)) errores.push({ codigo: 'REGLA_INEXISTENTE', mensaje: `La regla ${r.clave} usa calc.${d}, pero no hay una regla vigente y activa con esa clave.`, reglas: [r.clave, d] })
    }
  }
  if (errores.length > 0) return { ok: false, errores }

  const pendientes = new Map([...deps].map(([k, v]) => [k, new Set(v)]))
  const orden: ReglaCalculo[] = []
  while (pendientes.size > 0) {
    const listas = [...pendientes].filter(([, v]) => v.size === 0).map(([k]) => k).sort()
    if (listas.length === 0) {
      const ciclo = encontrarCiclo(deps)
      return { ok: false, errores: [{ codigo: 'CICLO_REGLAS', mensaje: `Las reglas se usan entre sí en círculo: ${ciclo.join(' → ')}.`, reglas: ciclo.slice(0, -1) }] }
    }
    for (const k of listas) {
      orden.push(porClave.get(k)!)
      pendientes.delete(k)
    }
    for (const v of pendientes.values()) listas.forEach((k) => v.delete(k))
  }
  return { ok: true, orden }
}

function encontrarCiclo(deps: Map<string, string[]>): string[] {
  const estado = new Map<string, 1 | 2>()
  const camino: string[] = []
  let ciclo: string[] | null = null
  const visitar = (k: string): void => {
    if (ciclo) return
    estado.set(k, 1)
    camino.push(k)
    for (const d of deps.get(k) ?? []) {
      if (ciclo) return
      if (estado.get(d) === 1) {
        ciclo = [...camino.slice(camino.indexOf(d)), d]
        return
      }
      if (!estado.has(d)) visitar(d)
    }
    camino.pop()
    estado.set(k, 2)
  }
  for (const k of [...deps.keys()].sort()) if (!estado.has(k)) visitar(k)
  return ciclo ?? []
}

/** Valida una regla nueva junto con las demás: la regla sola y que el conjunto siga siendo ordenable (sin ciclos). */
export function validarEnConjunto(nueva: ReglaCalculo, existentes: ReglaCalculo[], cat: Omit<CatalogoValidacion, 'reglas'>): { errores: ErrorRegla[]; config: ErrorConfiguracion[] } {
  const otras = reglasVigentes(existentes.filter((r) => r.clave !== nueva.clave), nueva.vigenteDesde)
  const errores = validarRegla(nueva, { ...cat, reglas: otras.map((r) => r.clave) })
  if (errores.length > 0) return { errores, config: [] }
  // Las que ya usaban a esta (calc.<clave>) también entran en el chequeo: dar de baja una regla que otra usa, o cerrar un ciclo, no se guarda.
  const orden = ordenarReglas(nueva.activa ? [...otras, nueva] : otras)
  return { errores, config: orden.ok ? [] : orden.errores }
}

export { ATRIBUTOS_EMP }

/** La regla sin su número de versión: lo que se manda a guardar (el número lo asigna el servicio). */
export function sinVersion(r: ReglaCalculo): Omit<ReglaCalculo, 'version'> {
  const copia: Partial<ReglaCalculo> = { ...r }
  delete copia.version
  return copia as Omit<ReglaCalculo, 'version'>
}
