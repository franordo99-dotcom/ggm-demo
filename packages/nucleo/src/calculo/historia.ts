// Períodos y bases históricas (ARCH §4.4, "Bases"): `base("COMISION", 6, "promedio")` mira los 6 meses
// anteriores. "Ingreso reciente" no es "falta el archivo": el empleado que ingresó hace menos de 6 meses
// no tiene historia completa POR DEFINICIÓN, y la traza lo distingue de un mes sin cargar.
import type { BaseEmpleadoPeriodo, Empleado } from '../puertos/tipos'
import { activoEn } from '../nomina/carga'
import { D, type Dec, type Resuelto } from './evaluador'
import type { PoliticaHistoria } from './tipos'

/** Los `n` períodos anteriores a `periodo`, del más reciente al más viejo. */
export function periodosAnteriores(periodo: string, n: number): string[] {
  const [a, m] = periodo.split('-').map(Number)
  const salida: string[] = []
  let indice = a * 12 + (m - 1)
  for (let i = 0; i < n; i++) {
    indice--
    salida.push(`${Math.floor(indice / 12)}-${String((indice % 12) + 1).padStart(2, '0')}`)
  }
  return salida
}

export function diasDelMes(periodo: string): number {
  const [a, m] = periodo.split('-').map(Number)
  return new Date(Date.UTC(a, m, 0)).getUTCDate()
}

export interface ArgsBase {
  empleado: Empleado
  clave: string
  n: number
  agregacion: string
  periodo: string
  bases: BaseEmpleadoPeriodo[]
  politica: PoliticaHistoria
  nombre: string // cómo se escribe la variable en la fórmula
}

export interface ResultadoBase {
  resuelto: Resuelto
  /** El empleado tiene menos historia que la pedida, pero no por faltar archivos. */
  ingresoReciente: boolean
  /** Se calculó con menos de lo pedido por decisión de la política (`calcular_con_disponible`). */
  historiaParcial: boolean
}

export function resolverBase(a: ArgsBase): ResultadoBase {
  const pedidos = periodosAnteriores(a.periodo, a.n)
  const esperados = pedidos.filter((p) => activoEn(a.empleado, p))
  const porPeriodo = new Map(a.bases.filter((b) => b.employeeId === a.empleado.id && b.clave === a.clave).map((b) => [b.periodo, b]))
  const usados = pedidos.filter((p) => porPeriodo.has(p)).sort()
  const faltantes = esperados.filter((p) => !porPeriodo.has(p)).sort()

  if (usados.length === 0) {
    return {
      resuelto: {
        ok: false,
        codigo: 'VARIABLE_FALTANTE',
        mensaje:
          esperados.length === 0
            ? `${a.nombre}: el empleado ingresó el ${a.empleado.ingreso} y todavía no tiene ningún período de historia.`
            : `${a.nombre}: sin historia cargada (faltan ${faltantes.join(', ')}).`,
        mesesFaltantes: faltantes,
      },
      ingresoReciente: false,
      historiaParcial: false,
    }
  }
  if (faltantes.length > 0 && a.politica === 'bloquear') {
    return {
      resuelto: { ok: false, codigo: 'HISTORIA_INSUFICIENTE', mensaje: `${a.nombre}: faltan los períodos ${faltantes.join(', ')} (la política es bloquear).`, mesesFaltantes: faltantes },
      ingresoReciente: false,
      historiaParcial: false,
    }
  }

  const valores = usados.map((p) => new D(String(porPeriodo.get(p)!.valor)))
  let valor: Dec
  if (a.agregacion === 'suma') valor = valores.reduce((x, y) => x.plus(y), new D(0))
  else if (a.agregacion === 'max') valor = D.max(...valores)
  else valor = valores.reduce((x, y) => x.plus(y), new D(0)).div(valores.length)

  const causa = faltantes.length > 0 ? 'faltan_datos' : usados.length < a.n ? 'ingreso_reciente' : 'completa'
  return {
    resuelto: {
      ok: true,
      valor,
      fuente: {
        tipo: 'base',
        clave: a.clave,
        agregacion: a.agregacion,
        periodosPedidos: pedidos,
        periodosEsperados: [...esperados].sort(),
        periodosUsados: usados.map((p) => ({ periodo: p, valor: new D(String(porPeriodo.get(p)!.valor)).toFixed(), origen: porPeriodo.get(p)!.origen })),
        periodosFaltantes: faltantes,
        nPedidos: a.n,
        nUsados: usados.length,
        causa,
      },
    },
    ingresoReciente: causa === 'ingreso_reciente',
    historiaParcial: causa === 'faltan_datos',
  }
}
