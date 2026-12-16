// Carga inicial del histórico (ARCH §4.4): N archivos S360_CONTROL (uno por mes) se leen, se les detecta el
// período, se muestra la cobertura por empleado × período y recién ahí se graban como bases con origen
// 'holistor' y el sha256 de cada archivo.
import { activoEn } from '../nomina/carga'
import { normalizarLegajo } from '../nomina/normalizar'
import type { MapeoConcepto } from '../destinos/tipos'
import type { ResultadoS360Control } from '../lectores/s360-control'
import type { BaseEmpleadoPeriodo, Empleado } from '../puertos/tipos'
import { periodosAnteriores } from './historia'
import type { ArchivoHistorico } from './tipos'

const MESES: Record<string, string> = { ene: '01', feb: '02', mar: '03', abr: '04', may: '05', jun: '06', jul: '07', ago: '08', sep: '09', set: '09', oct: '10', nov: '11', dic: '12' }

/** Período (AAAA-MM) que dice el nombre de un archivo u hoja: 2026-06, 2026_06, 202606, 06-2026, jun 2026. null si no se puede. */
export function detectarPeriodo(texto: string): string | null {
  const t = texto.toLowerCase()
  const valido = (a: string, m: string) => (Number(a) >= 2000 && Number(a) <= 2100 && Number(m) >= 1 && Number(m) <= 12 ? `${a}-${m.padStart(2, '0')}` : null)
  let m = /(?<!\d)(20\d{2})[-_. /]?(0[1-9]|1[0-2])(?!\d)/.exec(t)
  if (m) return valido(m[1], m[2])
  m = /(?<!\d)(0[1-9]|1[0-2])[-_. /](20\d{2})(?!\d)/.exec(t)
  if (m) return valido(m[2], m[1])
  m = /(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*[-_. /]*(20\d{2})/.exec(t)
  if (m) return valido(m[2], MESES[m[1]])
  return null
}

const claveColumna = (codigo: string, campo: string) => `${codigo}|${campo}`

export interface BasesDeControl {
  bases: BaseEmpleadoPeriodo[]
  /** Legajos del archivo que no son de ningún empleado conocido. */
  legajosDesconocidos: string[]
  /** Columnas de concepto sin mapeo (no se pueden convertir en base). */
  columnasSinMapeo: string[]
}

/** Convierte un S360_CONTROL de un período en bases por empleado y concepto (las celdas vacías no generan base). */
export function basesDeControl(a: {
  periodo: string
  lectura: Extract<ResultadoS360Control, { ok: true }>
  empleados: Empleado[]
  mapeos: MapeoConcepto[]
  sha256: string
}): BasesDeControl {
  const conceptoDe = new Map<string, string>()
  for (const m of a.mapeos) if (m.rol === 'destino' && m.codigoHolistor && m.campoDestino) conceptoDe.set(claveColumna(m.codigoHolistor, m.campoDestino), m.concepto)
  const porLegajo = new Map(a.empleados.filter((e) => e.legajoDestino).map((e) => [normalizarLegajo(e.legajoDestino) ?? '', e]))
  const columnasSinMapeo = a.lectura.columnas.filter((c) => !conceptoDe.has(claveColumna(c.codigoHolistor, c.campo))).map((c) => c.encabezado)
  const bases: BaseEmpleadoPeriodo[] = []
  const desconocidos: string[] = []
  for (const f of a.lectura.filas) {
    const e = porLegajo.get(f.legajo)
    if (!e) {
      desconocidos.push(f.legajo)
      continue
    }
    for (const c of a.lectura.columnas) {
      const concepto = conceptoDe.get(claveColumna(c.codigoHolistor, c.campo))
      const valor = f.valores[c.encabezado]
      if (!concepto || valor === null || valor === undefined) continue
      bases.push({ employeeId: e.id, periodo: a.periodo, clave: concepto, valor, origen: 'holistor', archivoSha256: a.sha256 })
    }
  }
  return { bases, legajosDesconocidos: desconocidos, columnasSinMapeo }
}

export type EstadoCelda = 'ok' | 'sin_archivo' | 'no_figura' | 'no_corresponde'

export interface FilaCobertura {
  employeeId: string
  legajo: string | null
  nombre: string
  ingreso: string
  celdas: Array<{ periodo: string; estado: EstadoCelda }>
  /** Le falta algo que le correspondía (archivo sin cargar o no figura en el archivo). */
  conFaltantes: boolean
  /** Tiene menos de n períodos solo porque ingresó hace poco. */
  ingresoReciente: boolean
}

export interface CoberturaHistorico {
  clave: string
  periodos: string[] // los n anteriores, del más viejo al más reciente
  mesesSinArchivo: string[]
  filas: FilaCobertura[]
  resumen: Record<EstadoCelda, number>
  /** Ningún empleado tiene faltantes. */
  completa: boolean
}

export function coberturaHistorico(a: {
  empleados: Empleado[]
  periodo: string // el período que se va a calcular
  n: number
  clave: string
  bases: BaseEmpleadoPeriodo[]
  archivos: ArchivoHistorico[]
}): CoberturaHistorico {
  const periodos = periodosAnteriores(a.periodo, a.n).reverse()
  const cargado = new Set([...a.archivos.map((x) => x.periodo), ...a.bases.map((b) => b.periodo)])
  const tiene = new Set(a.bases.filter((b) => b.clave === a.clave).map((b) => `${b.employeeId}|${b.periodo}`))
  const resumen: Record<EstadoCelda, number> = { ok: 0, sin_archivo: 0, no_figura: 0, no_corresponde: 0 }
  // Solo cuentan los que estuvieron activos en algún período del rango.
  const filas: FilaCobertura[] = a.empleados
    .filter((e) => periodos.some((p) => activoEn(e, p)))
    .sort((x, y) => x.legajoInterno.localeCompare(y.legajoInterno))
    .map((e) => {
      const celdas = periodos.map((p) => {
        const estado: EstadoCelda = !activoEn(e, p) ? 'no_corresponde' : tiene.has(`${e.id}|${p}`) ? 'ok' : cargado.has(p) ? 'no_figura' : 'sin_archivo'
        resumen[estado]++
        return { periodo: p, estado }
      })
      return {
        employeeId: e.id, legajo: e.legajoDestino, nombre: e.apellidoNombre, ingreso: e.ingreso, celdas,
        conFaltantes: celdas.some((c) => c.estado === 'sin_archivo' || c.estado === 'no_figura'),
        ingresoReciente: celdas.some((c) => c.estado === 'no_corresponde') && !celdas.some((c) => c.estado === 'sin_archivo' || c.estado === 'no_figura'),
      }
    })
  return {
    clave: a.clave, periodos, mesesSinArchivo: periodos.filter((p) => !cargado.has(p)), filas, resumen,
    completa: filas.every((f) => !f.conFaltantes),
  }
}
