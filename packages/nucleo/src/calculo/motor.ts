// Motor de cálculo con traza (ARCH §4.4): para cada empleado activo del período y cada regla vigente
// (en orden de dependencias) evalúa la condición y la expresión con aritmética decimal, redondea según la
// regla y guarda la traza completa. Función pura: recibe todo por parámetro, no lee datos ni reloj.
import type { AtributoEmpleado, BaseEmpleadoPeriodo, Empleado, FilaNovedadCanonica, TablaValor } from '../puertos/tipos'
import { sha256Hex } from '../destinos/comun/sha256'
import { activoEn } from '../nomina/carga'
import { normalizarLegajo } from '../nomina/normalizar'
import { D, ErrorEvaluacion, decimalATexto, esNumero, evaluar, redondear, type Dec, type Resolutor, type Resuelto } from './evaluador'
import { detectarConflictos } from './conflictos'
import { diasDelMes, resolverBase } from './historia'
import { parsear } from './parser'
import { ordenarReglas, reglasVigentes } from './reglas'
import type {
  AplicacionCorrida, AvisoCalculo, Bloqueo, ConflictoCalculo, ErrorConfiguracion, ImportacionResultado, ParametrosCalculo, PoliticaHistoria,
  ReglaCalculo, ResultadoRegla, TrazaCalculo, VariableTraza,
} from './tipos'

export interface EntradaCorrida {
  companyId: string
  periodo: string
  corridaId: string
  empleados: Empleado[]
  atributos: AtributoEmpleado[]
  novedades: FilaNovedadCanonica[]
  tablas: TablaValor[]
  bases: BaseEmpleadoPeriodo[]
  reglas: ReglaCalculo[] // todas las versiones; el motor elige las vigentes
  importaciones: ImportacionResultado[]
  parametros: ParametrosCalculo
  /** Lo que dejó la última corrida aplicada del período (para detectar lo cargado a mano). */
  ultimaAplicada: AplicacionCorrida | null
}

export type SalidaCorrida =
  | {
      ok: true
      resultados: ResultadoRegla[]
      trazas: TrazaCalculo[]
      bloqueos: Bloqueo[]
      avisos: AvisoCalculo[]
      conflictos: ConflictoCalculo[]
      noAplica: number
      politicas: Record<string, PoliticaHistoria>
      hashEntradas: string
    }
  | { ok: false; errores: ErrorConfiguracion[] }

export const politicaDe = (r: ReglaCalculo, p: ParametrosCalculo): PoliticaHistoria => r.historiaInsuficiente ?? p.empresa ?? p.casa ?? 'bloquear'

const trazaIdDe = (corridaId: string, employeeId: string, regla: string) => `${corridaId}|${employeeId}|${regla}`

/** Hash de todo lo que influye en el resultado: si cambia algo después de calcular, el borrador queda desactualizado. */
export function hashDeEntradas(e: Omit<EntradaCorrida, 'corridaId' | 'ultimaAplicada'>): string {
  const ord = <T>(xs: T[], clave: (x: T) => string) => [...xs].sort((a, b) => clave(a).localeCompare(clave(b)))
  const vigentes = reglasVigentes(e.reglas, e.periodo)
  const canon = {
    periodo: e.periodo,
    reglas: vigentes.map((r) => [r.clave, r.version, r.tipo, r.expresion, r.condicion, r.conceptoSalida, r.redondeo, r.historiaInsuficiente ?? null, r.importar ?? null]),
    parametros: [e.parametros.casa ?? null, e.parametros.empresa ?? null],
    empleados: ord(e.empleados, (x) => x.id).map((x) => [x.id, x.legajoDestino, x.ingreso, x.egreso]),
    atributos: ord(e.atributos, (x) => `${x.employeeId}|${x.clave}|${x.vigenteDesde}`).map((x) => [x.employeeId, x.clave, x.vigenteDesde, x.valor]),
    novedades: ord(e.novedades, (x) => `${x.employeeId}|${x.concepto}`).map((x) => [x.employeeId, x.concepto, x.valor, x.origen]),
    tablas: ord(e.tablas, (x) => `${x.tabla}|${x.claves.join('|')}|${x.vigenteDesde}`).map((x) => [x.tabla, x.claves, x.vigenteDesde, x.valor]),
    bases: ord(e.bases, (x) => `${x.employeeId}|${x.clave}|${x.periodo}`).map((x) => [x.employeeId, x.clave, x.periodo, x.valor]),
    importaciones: ord(e.importaciones, (x) => x.id).map((x) => [x.id, x.reglaClave, x.sha256, x.filas.length]),
  }
  return sha256Hex(new TextEncoder().encode(JSON.stringify(canon)))
}

function valorAtributo(atributos: AtributoEmpleado[], employeeId: string, clave: string, periodo: string): AtributoEmpleado | null {
  let mejor: AtributoEmpleado | null = null
  for (const a of atributos) {
    if (a.employeeId !== employeeId || a.clave !== clave || a.vigenteDesde > periodo) continue
    if (!mejor || a.vigenteDesde > mejor.vigenteDesde) mejor = a
  }
  return mejor
}

function valorTabla(tablas: TablaValor[], tabla: string, claves: string[], periodo: string): TablaValor | null {
  let mejor: TablaValor | null = null
  for (const t of tablas) {
    if (t.tabla !== tabla || t.vigenteDesde > periodo || t.claves.length !== claves.length || t.claves.some((c, i) => c !== claves[i])) continue
    if (!mejor || t.vigenteDesde > mejor.vigenteDesde) mejor = t
  }
  return mejor
}

type EstadoCalc = { tipo: 'ok'; valor: Dec; version: number; trazaId: string } | { tipo: 'no_aplica' } | { tipo: 'bloqueada' }

export function calcularCorrida(e: EntradaCorrida): SalidaCorrida {
  const vigentes = reglasVigentes(e.reglas, e.periodo)
  const orden = ordenarReglas(vigentes)
  if (!orden.ok) return { ok: false, errores: orden.errores }

  const politicas: Record<string, PoliticaHistoria> = Object.fromEntries(vigentes.map((r) => [r.clave, politicaDe(r, e.parametros)]))
  const activos = e.empleados.filter((x) => activoEn(x, e.periodo)).sort((a, b) => a.legajoInterno.localeCompare(b.legajoInterno))
  const resultados: ResultadoRegla[] = []
  const trazas: TrazaCalculo[] = []
  const bloqueos: Bloqueo[] = []
  const avisos: AvisoCalculo[] = []
  let noAplica = 0

  const novPorEmp = new Map<string, Map<string, FilaNovedadCanonica>>()
  for (const n of e.novedades) {
    if (!novPorEmp.has(n.employeeId)) novPorEmp.set(n.employeeId, new Map())
    novPorEmp.get(n.employeeId)!.set(n.concepto, n)
  }
  const porLegajo = new Map(activos.filter((x) => x.legajoDestino).map((x) => [normalizarLegajo(x.legajoDestino) ?? '', x]))
  const estado = new Map<string, EstadoCalc>() // `${employeeId}|${regla}`

  // Una importación por regla: la más reciente del período.
  const importadas = new Map<string, Map<string, { fila: ImportacionResultado['filas'][number]; imp: ImportacionResultado }>>()
  for (const imp of e.importaciones.filter((x) => x.periodo === e.periodo)) {
    const m = new Map<string, { fila: ImportacionResultado['filas'][number]; imp: ImportacionResultado }>()
    for (const f of imp.filas) {
      const emp = porLegajo.get(normalizarLegajo(f.legajo) ?? '')
      if (emp) m.set(emp.id, { fila: f, imp })
      else avisos.push({ severidad: 'aviso', codigo: 'IMPORTADO_SIN_EMPLEADO', mensaje: `El legajo ${f.legajo} (celda ${f.celda} de ${imp.archivo}) no es de ningún empleado activo del período: se ignora.`, regla: imp.reglaClave })
    }
    importadas.set(imp.reglaClave, m) // la última pisa a las anteriores
  }

  for (const regla of orden.orden) {
    const politica = politicas[regla.clave]
    const condAst = regla.condicion && regla.condicion.trim() !== '' ? parsear(regla.condicion) : null
    const exprAst = regla.tipo === 'formula' ? parsear(regla.expresion) : null
    if ((condAst && !condAst.ok) || (exprAst && !exprAst.ok)) {
      return { ok: false, errores: [{ codigo: 'REGLA_INVALIDA', mensaje: `La regla ${regla.clave} no se puede interpretar.`, reglas: [regla.clave] }] }
    }

    for (const emp of activos) {
      const clave = `${emp.id}|${regla.clave}`
      const trazaId = trazaIdDe(e.corridaId, emp.id, regla.clave)
      const bloquear = (b: Omit<Bloqueo, 'severidad' | 'employeeId' | 'regla'>) => {
        bloqueos.push({ severidad: 'bloqueante', employeeId: emp.id, regla: regla.clave, ...b })
        estado.set(clave, { tipo: 'bloqueada' })
      }

      if (regla.tipo === 'importar_resultado') {
        const hit = importadas.get(regla.clave)?.get(emp.id)
        if (!hit) {
          noAplica++
          estado.set(clave, { tipo: 'no_aplica' })
          continue
        }
        const bruto = new D(hit.fila.valor)
        const final = redondear(bruto, regla.redondeo)
        const variables: VariableTraza[] = [
          { nombre: 'importado', tipoValor: 'numero', valor: decimalATexto(bruto), fuente: { tipo: 'importado', archivo: hit.imp.archivo, sha256: hit.imp.sha256, hoja: hit.imp.hoja, fila: hit.fila.fila, celda: hit.fila.celda } },
        ]
        guardar(emp, regla, trazaId, 'importado de la calculadora del estudio', null, null, variables, bruto, final)
        continue
      }

      const resolutor = armarResolutor(e, emp, politica, novPorEmp.get(emp.id) ?? new Map(), estado)
      try {
        let condicionCumplida: boolean | null = null
        const variablesCond: VariableTraza[] = []
        if (condAst && condAst.ok) {
          const c = evaluar(condAst.ast, resolutor)
          if (typeof c.valor !== 'boolean') throw new ErrorEvaluacion('ERROR_DE_TIPOS', 'La condición no dio verdadero o falso.')
          condicionCumplida = c.valor
          variablesCond.push(...c.variables)
          if (!c.valor) {
            noAplica++
            estado.set(clave, { tipo: 'no_aplica' })
            continue
          }
        }
        const r = evaluar((exprAst as Extract<typeof exprAst, { ok: true }>).ast, resolutor)
        if (!esNumero(r.valor)) throw new ErrorEvaluacion('ERROR_DE_TIPOS', 'La expresión no dio un número.')
        const bruto = r.valor
        const final = redondear(bruto, regla.redondeo)
        const vistos = new Set(variablesCond.map((v) => v.nombre))
        const variables = [...variablesCond, ...r.variables.filter((v) => !vistos.has(v.nombre))]
        guardar(emp, regla, trazaId, regla.expresion, regla.condicion, condicionCumplida, variables, bruto, final)
        avisosDeHistoria(emp, regla, variables)
      } catch (err) {
        if (!(err instanceof ErrorEvaluacion)) throw err
        bloquear({ codigo: err.codigo, mensaje: err.mensaje, ...(err.variable ? { variable: err.variable } : {}), ...(err.mesesFaltantes ? { mesesFaltantes: err.mesesFaltantes } : {}) })
      }
    }
  }

  function guardar(
    emp: Empleado, regla: ReglaCalculo, trazaId: string, expresion: string, condicion: string | null, condicionCumplida: boolean | null,
    variables: VariableTraza[], bruto: Dec, final: Dec,
  ) {
    estado.set(`${emp.id}|${regla.clave}`, { tipo: 'ok', valor: final, version: regla.version, trazaId })
    resultados.push({ employeeId: emp.id, regla: regla.clave, reglaVersion: regla.version, conceptoSalida: regla.conceptoSalida, valor: final.toNumber(), valorTexto: decimalATexto(final), trazaId })
    trazas.push({
      id: trazaId, corridaId: e.corridaId, employeeId: emp.id, regla: regla.clave, version: regla.version, reglaTipo: regla.tipo, expresion, condicion, condicionCumplida,
      variables, resultadoSinRedondear: decimalATexto(bruto), resultadoTexto: decimalATexto(final), resultado: final.toNumber(), redondeo: regla.redondeo, conceptoSalida: regla.conceptoSalida,
    })
  }

  function avisosDeHistoria(emp: Empleado, regla: ReglaCalculo, variables: VariableTraza[]) {
    for (const v of variables) {
      if (v.fuente.tipo !== 'base') continue
      const f = v.fuente
      if (f.causa === 'ingreso_reciente') {
        avisos.push({ severidad: 'info', codigo: 'INGRESO_RECIENTE', employeeId: emp.id, regla: regla.clave, mensaje: `${emp.apellidoNombre}: ingresó el ${emp.ingreso}, así que ${v.nombre} usa ${f.nUsados} de ${f.nPedidos} períodos (es lo que corresponde, no falta ningún archivo).` })
      } else if (f.causa === 'faltan_datos') {
        avisos.push({ severidad: 'aviso', codigo: 'HISTORIA_PARCIAL', employeeId: emp.id, regla: regla.clave, mensaje: `${emp.apellidoNombre}: ${v.nombre} se calculó con ${f.nUsados} de ${f.nPedidos} períodos; faltan ${f.periodosFaltantes.join(', ')}.` })
      }
    }
  }

  // Dos reglas que escriben el mismo concepto para el mismo empleado: ninguna de las dos se aplica.
  const porSalida = new Map<string, ResultadoRegla[]>()
  for (const r of resultados) if (r.conceptoSalida) porSalida.set(`${r.employeeId}|${r.conceptoSalida}`, [...(porSalida.get(`${r.employeeId}|${r.conceptoSalida}`) ?? []), r])
  const duplicados = new Set<string>()
  for (const [k, rs] of porSalida) {
    if (rs.length < 2) continue
    duplicados.add(k)
    for (const r of rs) {
      bloqueos.push({
        severidad: 'bloqueante', codigo: 'SALIDA_DUPLICADA', employeeId: r.employeeId, regla: r.regla, ...(r.conceptoSalida ? { concepto: r.conceptoSalida } : {}),
        mensaje: `Las reglas ${rs.map((x) => x.regla).join(' y ')} escriben las dos en ${r.conceptoSalida} para el mismo empleado: se necesita una sola.`,
      })
    }
  }
  const finales = resultados.filter((r) => !(r.conceptoSalida && duplicados.has(`${r.employeeId}|${r.conceptoSalida}`)))

  const base = { companyId: e.companyId, periodo: e.periodo, empleados: e.empleados, atributos: e.atributos, novedades: e.novedades, tablas: e.tablas, bases: e.bases, reglas: e.reglas, importaciones: e.importaciones, parametros: e.parametros }
  return {
    ok: true,
    resultados: finales,
    trazas,
    bloqueos,
    avisos,
    conflictos: detectarConflictos(finales, e.novedades, e.ultimaAplicada),
    noAplica,
    politicas,
    hashEntradas: hashDeEntradas(base),
  }
}

function armarResolutor(
  e: EntradaCorrida, emp: Empleado, politica: PoliticaHistoria, novs: Map<string, FilaNovedadCanonica>, estado: Map<string, EstadoCalc>,
): Resolutor {
  const faltante = (mensaje: string): Resuelto => ({ ok: false, codigo: 'VARIABLE_FALTANTE', mensaje })
  return {
    nov(concepto) {
      const n = novs.get(concepto)
      // Una novedad sin cargar vale 0, y la traza lo dice ("sin novedad cargada"): no es una variable faltante.
      return { ok: true, valor: new D(String(n?.valor ?? 0)), fuente: { tipo: 'novedad', concepto, periodo: e.periodo, cargada: n !== undefined, origen: n?.origen ?? null } }
    },
    emp(clave) {
      const a = valorAtributo(e.atributos, emp.id, clave, e.periodo)
      if (!a || String(a.valor).trim() === '') return faltante(`emp.${clave}: el empleado no tiene ${clave} cargado para ${e.periodo} (se carga por la planilla de atributos).`)
      if (clave === 'remuneracion') {
        const t = String(a.valor).trim()
        if (!/^-?\d+(\.\d+)?$/.test(t)) return { ok: false, codigo: 'ATRIBUTO_INVALIDO', mensaje: `emp.remuneracion: «${t}» no es un número.` }
        return { ok: true, valor: new D(t), fuente: { tipo: 'atributo', clave, vigenteDesde: a.vigenteDesde } }
      }
      return { ok: true, valor: String(a.valor), fuente: { tipo: 'atributo', clave, vigenteDesde: a.vigenteDesde } }
    },
    calc(clave) {
      const s = estado.get(`${emp.id}|${clave}`)
      if (s?.tipo === 'ok') return { ok: true, valor: s.valor, fuente: { tipo: 'calculo', regla: clave, version: s.version, trazaId: s.trazaId } }
      if (s?.tipo === 'no_aplica') return faltante(`calc.${clave}: la regla ${clave} no se calculó para este empleado (su condición no se cumple).`)
      return faltante(`calc.${clave}: la regla ${clave} está bloqueada para este empleado.`)
    },
    periodo(clave) {
      return { ok: true, valor: new D(clave === 'dias' ? diasDelMes(e.periodo) : Number(e.periodo.slice(5))), fuente: { tipo: 'periodo', clave } }
    },
    base(clave, n, agregacion, nombre) {
      return resolverBase({ empleado: emp, clave, n, agregacion, periodo: e.periodo, bases: e.bases, politica, nombre }).resuelto
    },
    tabla(tabla, claves, nombre) {
      const t = valorTabla(e.tablas, tabla, claves, e.periodo)
      if (!t) return faltante(`${nombre}: la tabla ${tabla} no tiene valor vigente para ${claves.join(' / ')} en ${e.periodo}.`)
      return { ok: true, valor: new D(String(t.valor)), fuente: { tipo: 'tabla', tabla, claves, vigenteDesde: t.vigenteDesde } }
    },
  }
}
