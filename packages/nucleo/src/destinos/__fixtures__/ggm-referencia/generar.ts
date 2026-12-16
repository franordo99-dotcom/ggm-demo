// Generador del fixture `ggm-referencia` (DEMO_SPEC §4.1). Todo es sintético y determinista:
// el azar viene inyectado (PRNG con semilla), no hay Math.random ni Date.now.
import { azarSemilla, type Azar } from '../../../puertos/azar'
import type {
  AtributoEmpleado, BaseEmpleadoPeriodo, Asignacion, Casa, ConceptoCanonico, Empleado, Empresa,
  FilaNovedadCanonica, Liquidacion, Sucursal, TablaValor,
} from '../../../puertos/tipos'
import { digitoEsperadoCuil } from '../../../nomina/cuil'
import type { Celda, TablaPlana } from '../../comun/tabla'
import type { MapeoConcepto } from '../../tipos'
import { APELLIDOS, CATEGORIAS, DESCONOCIDOS, NOMBRES, SUCURSALES, SUCURSALES_CAMIONEROS } from './listas'

export const SEMILLA_GGM = 360
export const PERIODO = '2026-12'
export const PERIODOS_HISTORICOS = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']
export const CUIT_EMPRESA = '30-00000000-0'
export const EMPRESA_ID = 'emp-ggm-ref'
export const CASA_ID = 'casa-ggm'
export const N_EMPLEADOS = 38

export interface DiferenciaSembrada {
  legajo: string
  columna: string
  real: number | null
  auxiliar: number | null
  motivo: string
}

export interface FixtureGgm {
  semilla: number
  periodo: string
  periodosHistoricos: string[]
  casa: Casa
  empresa: Empresa
  sucursales: Sucursal[]
  conceptos: ConceptoCanonico[]
  mapeos: MapeoConcepto[]
  empleados: Empleado[]
  atributos: AtributoEmpleado[]
  novedades: FilaNovedadCanonica[]
  bases: BaseEmpleadoPeriodo[] // 6 meses de comisiones
  tablasValores: TablaValor[] // 2 tablas de básicos (2 períodos) por convenio y categoría
  liquidaciones: Liquidacion[]
  asignaciones: Asignacion[]
  sinNovedades: string[] // employeeId
  desconocidos: Array<{ apellidoNombre: string; legajo: string; sucursal: string; ingreso: string; enNominaLeida: boolean }>
  entradaExcel: TablaPlana
  controlesHistoricos: Array<{ periodo: string; tabla: TablaPlana }>
  controlPeriodo: { real: TablaPlana; auxiliar: TablaPlana; diferenciasSembradas: DiferenciaSembrada[] }
  nomina: { liquidacionOrigen: string; tabla: TablaPlana }
}

// --- utilidades con azar inyectado ---------------------------------------------------------------

const entero = (az: Azar, min: number, max: number) => min + Math.floor(az.siguiente() * (max - min + 1))
const elegir = <T>(az: Azar, xs: readonly T[]): T => xs[Math.floor(az.siguiente() * xs.length)]
const redondear = (n: number, paso: number) => Math.round(n / paso) * paso
const dos = (n: number) => Math.round(n * 100) / 100
const pad = (n: number, largo: number) => String(n).padStart(largo, '0')

function barajar<T>(az: Azar, xs: T[]): T[] {
  const r = [...xs]
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(az.siguiente() * (i + 1))
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

/** CUIL sintético inválido: prefijo 99 (no existe) y dígito verificador distinto del esperado. */
function cuilInvalido(az: Azar): string {
  const dni = pad(entero(az, 10_000_000, 49_999_999), 8)
  const esperado = digitoEsperadoCuil(`99${dni}`)
  let d = entero(az, 0, 9)
  if (d === esperado) d = (d + 1) % 10
  return `99-${dni}-${d}`
}

// --- catálogo y mapeos ---------------------------------------------------------------------------

const CONCEPTOS: ConceptoCanonico[] = [
  { codigo: 'HE_50', nombre: 'Horas extra 50 %', unidad: 'horas' },
  { codigo: 'HE_100', nombre: 'Horas extra 100 %', unidad: 'horas' },
  { codigo: 'MIN_TARDE', nombre: 'Minutos de llegada tarde', unidad: 'minutos' },
  { codigo: 'VAC_DIAS', nombre: 'Días de vacaciones', unidad: 'dias' },
  { codigo: 'COMISION', nombre: 'Comisión', unidad: 'importe' },
  { codigo: 'FALTAS_INJ', nombre: 'Faltas injustificadas', unidad: 'dias' },
  { codigo: 'PRESENTISMO', nombre: 'Presentismo', unidad: 'porcentaje' },
  { codigo: 'HE_50_IMP', nombre: 'Importe horas extra 50 %', unidad: 'importe' },
  { codigo: 'VAC_IMP', nombre: 'Importe de vacaciones', unidad: 'importe' },
  { codigo: 'DESC_TARDE', nombre: 'Descuento por llegadas tarde', unidad: 'importe' },
]

function mapeo(
  empresaCuit: string | null, concepto: string, rol: MapeoConcepto['rol'], etiqueta: string | null,
  orden: number | null, codigo: string | null, campo: MapeoConcepto['campoDestino'], ficticio = false,
): MapeoConcepto {
  return {
    empresaCuit, concepto, rol, etiquetaEstudio: etiqueta, orden, codigoHolistor: codigo, campoDestino: campo,
    transformacion: rol === 'destino' ? 'ninguna' : null, ...(ficticio ? { ficticio: true } : {}),
  }
}

// Códigos del wiki a nivel casa; los de la empresa y los calculados (9xxxxx, ficticios) a nivel empresa.
const MAPEOS: MapeoConcepto[] = [
  mapeo(null, 'HE_50', 'destino', 'Hs. extras 50 %', 10, '002000', 'cantidad'),
  mapeo(null, 'HE_100', 'destino', 'Hs. extras 100 %', 20, '002100', 'cantidad'),
  mapeo(null, 'COMISION', 'destino', 'Comisiones', 50, '007000', 'importe'),
  mapeo(null, 'FALTAS_INJ', 'destino', 'Inasistencias (días)', 60, '010000', 'cantidad'),
  mapeo(null, 'PRESENTISMO', 'destino', 'Presentismo (%)', 70, '019000', 'porcentaje'),
  mapeo(CUIT_EMPRESA, 'MIN_TARDE', 'entrada_calculo', 'Llegadas tarde (min)', 30, null, null),
  mapeo(CUIT_EMPRESA, 'VAC_DIAS', 'entrada_calculo', 'Días de vacaciones', 40, null, null),
  mapeo(CUIT_EMPRESA, 'HE_50_IMP', 'destino', null, null, '900001', 'importe', true),
  mapeo(CUIT_EMPRESA, 'VAC_IMP', 'destino', null, null, '900002', 'importe', true),
  mapeo(CUIT_EMPRESA, 'DESC_TARDE', 'destino', null, null, '900003', 'importe', true),
]

// --- generación ----------------------------------------------------------------------------------

const mesDe = (fecha: string) => fecha.slice(0, 7)

function activoEn(e: Empleado, periodo: string): boolean {
  return mesDe(e.ingreso) <= periodo && (e.egreso === null || mesDe(e.egreso) >= periodo)
}

export function generarGgmReferencia(semilla: number = SEMILLA_GGM): FixtureGgm {
  const az = azarSemilla(semilla)

  // Nombres únicos: apellido y nombre sin repetir.
  const apellidos = barajar(az, APELLIDOS)
  const nombres = barajar(az, NOMBRES)
  const empleados: Empleado[] = []
  const atributos: AtributoEmpleado[] = []
  const INGRESOS_RECIENTES: Record<number, string> = { 5: '2026-09-14', 17: '2026-11-02' }

  for (let i = 0; i < N_EMPLEADOS; i++) {
    const sucursal = SUCURSALES[i % SUCURSALES.length].codigo
    const conv = SUCURSALES_CAMIONEROS.includes(sucursal) ? 'CAMIONEROS' : 'COMERCIO'
    const categoria = elegir(az, CATEGORIAS[conv])
    const base = conv === 'COMERCIO' ? entero(az, 900, 1400) * 1000 : entero(az, 1200, 1700) * 1000
    const ingreso = INGRESOS_RECIENTES[i] ?? `${entero(az, 2015, 2025)}-${pad(entero(az, 1, 12), 2)}-${pad(entero(az, 1, 28), 2)}`
    const id = `emp-${pad(i + 1, 3)}`
    empleados.push({
      id,
      companyId: EMPRESA_ID,
      legajoInterno: pad(i + 1, 4),
      legajoDestino: String(1001 + i),
      apellidoNombre: `${apellidos[i]}, ${nombres[i % nombres.length]}`,
      cuil: cuilInvalido(az),
      sucursal,
      ingreso,
      egreso: null,
    })
    const desde = mesDe(ingreso) > '2026-01' ? mesDe(ingreso) : '2026-01'
    atributos.push(
      { employeeId: id, clave: 'convenio', valor: conv, vigenteDesde: desde },
      { employeeId: id, clave: 'categoria', valor: categoria, vigenteDesde: desde },
      { employeeId: id, clave: 'remuneracion', valor: base, vigenteDesde: desde },
      { employeeId: id, clave: 'jornada', valor: 'completa', vigenteDesde: desde },
    )
    // ~1 de cada 4 con aumento en 2026-10: dos valores con vigencia para la misma clave.
    if (az.siguiente() < 0.25 && desde < '2026-10') {
      atributos.push({ employeeId: id, clave: 'remuneracion', valor: redondear(base * 1.08, 1000), vigenteDesde: '2026-10' })
    }
  }
  // Un egreso dentro del mes (Liq. final): lo carga alguien explícitamente.
  const idxEgreso = 11
  empleados[idxEgreso].egreso = `${PERIODO}-18`

  const idxVacaciones = [3, 24]
  const idxSinNovedades = 30
  const sinNovedades = [empleados[idxSinNovedades].id]
  const remuneracionVigente = (id: string, periodo: string) =>
    atributos.filter((a) => a.employeeId === id && a.clave === 'remuneracion' && a.vigenteDesde <= periodo)
      .sort((a, b) => a.vigenteDesde.localeCompare(b.vigenteDesde)).at(-1)!.valor as number

  // --- novedades del período
  const novedades: FilaNovedadCanonica[] = []
  const nov = (employeeId: string, concepto: string, valor: number) =>
    novedades.push({ employeeId, concepto, valor: dos(valor), origen: 'excel' })
  const novedadesDeFila = (id: string, vacaciones: boolean) => {
    if (az.siguiente() < 0.55) nov(id, 'HE_50', entero(az, 4, 48) / 2)
    if (az.siguiente() < 0.25) nov(id, 'HE_100', entero(az, 2, 20) / 2)
    if (az.siguiente() < 0.35) nov(id, 'MIN_TARDE', entero(az, 5, 90))
    const faltas = az.siguiente() < 0.2
    if (faltas) nov(id, 'FALTAS_INJ', entero(az, 1, 3))
    else if (az.siguiente() < 0.7) nov(id, 'PRESENTISMO', 10)
    nov(id, 'COMISION', redondear(entero(az, 80_000, 450_000), 100))
    if (vacaciones) nov(id, 'VAC_DIAS', entero(az, 7, 14))
  }
  empleados.forEach((e, i) => {
    if (i === idxSinNovedades) return
    novedadesDeFila(e.id, idxVacaciones.includes(i))
  })

  // --- historia de comisiones (bases) desde el ingreso, si fue después de junio
  const bases: BaseEmpleadoPeriodo[] = []
  for (const e of empleados) {
    for (const p of PERIODOS_HISTORICOS) {
      if (!activoEn(e, p)) continue
      bases.push({ employeeId: e.id, periodo: p, clave: 'COMISION', valor: redondear(entero(az, 70_000, 430_000), 100), origen: 'holistor' })
    }
  }

  // --- tablas de básicos: 2 períodos × convenio × categoría
  const tablasValores: TablaValor[] = []
  for (const [convenio, cats] of Object.entries(CATEGORIAS)) {
    for (const categoria of cats) {
      const b0 = convenio === 'COMERCIO' ? entero(az, 850, 1300) * 1000 : entero(az, 1100, 1600) * 1000
      tablasValores.push({ tabla: 'BASICOS', claves: [convenio, categoria], vigenteDesde: '2026-06', valor: b0 })
      tablasValores.push({ tabla: 'BASICOS', claves: [convenio, categoria], vigenteDesde: '2026-12', valor: redondear(b0 * 1.1, 1000) })
    }
  }

  // --- liquidaciones y asignaciones
  const liquidaciones: Liquidacion[] = [
    { id: `liq-mensual-${PERIODO}`, companyId: EMPRESA_ID, periodo: PERIODO, tipo: 'mensual', orden: 1, descripcion: 'Mensual' },
    { id: `liq-vac-${PERIODO}`, companyId: EMPRESA_ID, periodo: PERIODO, tipo: 'vacaciones', orden: 2, descripcion: 'Vacaciones' },
    { id: `liq-final-${PERIODO}`, companyId: EMPRESA_ID, periodo: PERIODO, tipo: 'liq_final', orden: 3, descripcion: 'Liquidación final' },
  ]
  const asignaciones: Asignacion[] = [
    ...idxVacaciones.map((i) => ({ liquidacionId: liquidaciones[1].id, employeeId: empleados[i].id, concepto: 'VAC_DIAS' })),
    { liquidacionId: liquidaciones[2].id, employeeId: empleados[idxEgreso].id, concepto: null },
  ]

  // --- tablas de entrada y de salida de Holistor
  const plantilla = MAPEOS.filter((m) => m.orden !== null).sort((a, b) => a.orden! - b.orden!)
  const valorNov = (id: string, c: string) => novedades.find((n) => n.employeeId === id && n.concepto === c)?.valor ?? null
  const desconocidos = DESCONOCIDOS.map((d) => ({ ...d }))

  const filaExcel = (legajo: string, nombre: string, sucursal: string, id: string | null, azExtra: Azar): Celda[] => {
    const celdas = plantilla.map((m): Celda => (id ? valorNov(id, m.concepto) : desconocidoNov(azExtra, m.concepto)))
    return [legajo, nombre, sucursal, ...celdas]
  }
  const desconocidoNov = (a: Azar, c: string): Celda => {
    if (c === 'HE_50') return entero(a, 2, 12)
    if (c === 'COMISION') return redondear(entero(a, 80_000, 300_000), 100)
    if (c === 'PRESENTISMO') return 10
    return null
  }
  const entradaExcel: TablaPlana = {
    encabezados: ['Legajo', 'Apellido y Nombre', 'Sucursal', ...plantilla.map((m) => m.etiquetaEstudio!)],
    filas: [
      ...empleados.filter((e) => !sinNovedades.includes(e.id)).map((e) => filaExcel(e.legajoDestino!, e.apellidoNombre, e.sucursal, e.id, az)),
      ...desconocidos.map((d) => filaExcel(d.legajo, d.apellidoNombre, d.sucursal, null, az)),
    ],
  }

  const columnasControl = ['002000 Cantidad', '002100 Cantidad', '007000 Importe', '010000 Cantidad', '019000 Porcen']
  const conceptoDeColumna = ['HE_50', 'HE_100', 'COMISION', 'FALTAS_INJ', 'PRESENTISMO']
  const encabezadosControl = ['Legajo', 'Apellido y Nombre', ...columnasControl, 'NETO']
  const neto = (id: string, periodo: string, comision: number | null) =>
    Math.round(((remuneracionVigente(id, periodo) + (comision ?? 0)) * 0.83) * 100) / 100

  const controlesHistoricos = PERIODOS_HISTORICOS.map((periodo) => ({
    periodo,
    tabla: {
      encabezados: encabezadosControl,
      filas: empleados.filter((e) => activoEn(e, periodo)).map((e): Celda[] => {
        const com = bases.find((b) => b.employeeId === e.id && b.periodo === periodo)?.valor ?? null
        const he = az.siguiente() < 0.5 ? entero(az, 4, 48) / 2 : null
        return [e.legajoDestino!, e.apellidoNombre, he, null, com, null, null, neto(e.id, periodo, com)]
      }),
    } satisfies TablaPlana,
  }))

  const real: TablaPlana = {
    encabezados: encabezadosControl,
    filas: empleados.filter((e) => !sinNovedades.includes(e.id)).map((e): Celda[] => [
      e.legajoDestino!, e.apellidoNombre,
      ...conceptoDeColumna.map((c) => valorNov(e.id, c)),
      neto(e.id, PERIODO, valorNov(e.id, 'COMISION')),
    ]),
  }
  // Cálculo auxiliar: copia de la real con diferencias sembradas y documentadas.
  const auxiliar: TablaPlana = { encabezados: real.encabezados, filas: real.filas.map((f) => [...f]) }
  const diferenciasSembradas: DiferenciaSembrada[] = []
  const sembrar = (filaIdx: number, col: number, nuevo: number | null, motivo: string) => {
    const fila = auxiliar.filas[filaIdx]
    diferenciasSembradas.push({
      legajo: String(fila[0]), columna: auxiliar.encabezados[col],
      real: real.filas[filaIdx][col] as number | null, auxiliar: nuevo, motivo,
    })
    fila[col] = nuevo
  }
  const filaConHe = real.filas.findIndex((f) => f[2] !== null)
  sembrar(filaConHe, 2, dos((real.filas[filaConHe][2] as number) + 1.5), 'Horas extra 50 % distintas en el cálculo auxiliar')
  const filaConCom = (n: number) => 2 + n * 5
  sembrar(filaConCom(1), 4, redondear((real.filas[filaConCom(1)][4] as number) * 1.1, 100), 'Comisión con otro valor en el auxiliar')
  sembrar(filaConCom(2), 4, null, 'Comisión ausente en el auxiliar')
  const filaPres = real.filas.findIndex((f, i) => f[6] !== null && i > 10)
  sembrar(filaPres, 6, 0, 'Presentismo en cero en el auxiliar')
  sembrar(filaConCom(3), 7, dos((real.filas[filaConCom(3)][7] as number) + 1234.56), 'NETO distinto por diferencia en un concepto no emitido')

  // S360_NOMINA: listado de la Mensual más reciente (noviembre). Falta el ingreso de este mes.
  const nominaFilas: Celda[][] = empleados.filter((e) => activoEn(e, '2026-11')).map((e): Celda[] => {
    const get = (k: string) => atributos.filter((a) => a.employeeId === e.id && a.clave === k).sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde))[0].valor
    return [e.legajoDestino!, e.apellidoNombre, e.cuil, e.sucursal, String(get('convenio')), String(get('categoria')), e.ingreso, e.egreso]
  })
  for (const d of desconocidos.filter((x) => x.enNominaLeida)) {
    nominaFilas.push([d.legajo, d.apellidoNombre, cuilInvalido(az), d.sucursal, 'COMERCIO', 'VEND_B', d.ingreso, null])
  }
  const nomina = {
    liquidacionOrigen: 'Mensual 2026-11',
    tabla: {
      encabezados: ['Legajo', 'Apellido y Nombre', 'CUIL', 'Sucursal', 'Gremio', 'Categoría', 'Ingreso', 'Egreso'],
      filas: nominaFilas,
    } satisfies TablaPlana,
  }

  return {
    semilla,
    periodo: PERIODO,
    periodosHistoricos: [...PERIODOS_HISTORICOS],
    casa: { id: CASA_ID, nombre: 'Casa GGM (sintética)', iaHabilitada: false },
    empresa: { id: EMPRESA_ID, casaId: CASA_ID, cuit: CUIT_EMPRESA, razonSocial: 'GGM Referencia S.A. (ficticia)' },
    sucursales: SUCURSALES.map((s) => ({ ...s })),
    conceptos: CONCEPTOS.map((c) => ({ ...c })),
    mapeos: MAPEOS.map((m) => ({ ...m })),
    empleados, atributos, novedades, bases, tablasValores, liquidaciones, asignaciones,
    sinNovedades, desconocidos, entradaExcel, controlesHistoricos,
    controlPeriodo: { real, auxiliar, diferenciasSembradas },
    nomina,
  }
}
