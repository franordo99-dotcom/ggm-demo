// Tipo de regla `importar_resultado` (ARCH §4.4, camino (a) de v0.1): lee el Excel de la calculadora del
// estudio con una configuración de hoja y columnas. La traza registra archivo (sha256), hoja, fila y celda.
// Sirve de transición mientras una regla todavía no está configurada como fórmula.
import type { TablaPlana } from '../destinos/comun/tabla'
import { sha256Hex } from '../destinos/comun/sha256'
import { ErrorLectura, hojaATabla, leerXlsxAcotado } from '../destinos/comun/xlsx-io'
import { leerPorEncabezado, letraDeColumna, numeroDeCelda } from '../lectores/generico'
import { normalizarLegajo } from '../nomina/normalizar'
import type { Empleado, FilaNovedadCanonica } from '../puertos/tipos'
import { D, decimalATexto } from './evaluador'
import type { ConfigImportar, FilaImportada, ImportacionResultado } from './tipos'

export type ResultadoImportacion =
  | { ok: true; importacion: ImportacionResultado; avisos: string[] }
  | { ok: false; errores: string[] }

export interface ArgsImportacion {
  reglaClave: string
  periodo: string
  config: ConfigImportar
  archivo: { nombre: string; sha256: string }
}

/** Lee una hoja ya convertida a tabla. `hoja` es solo el nombre que va a la traza. */
export function leerResultadosImportados(tabla: TablaPlana, hoja: string, a: ArgsImportacion): ResultadoImportacion {
  const r = leerPorEncabezado(tabla, [
    { clave: 'legajo', alias: [a.config.encabezadoLegajo], obligatoria: true },
    { clave: 'valor', alias: [a.config.encabezadoValor], obligatoria: true },
  ])
  if (!r.ok) return { ok: false, errores: r.errores.map((e) => e.mensaje) }
  const filas: FilaImportada[] = []
  const avisos: string[] = []
  const vistos = new Set<string>()
  for (const f of r.filas) {
    const legajo = normalizarLegajo(f.celdas.legajo)
    const n = numeroDeCelda(f.celdas.valor)
    const celda = `${letraDeColumna(r.indices.valor)}${f.fila}`
    if (legajo === null) {
      if (n.tipo !== 'vacio') avisos.push(`Fila ${f.fila}: tiene un valor pero no tiene legajo; se ignora.`)
      continue
    }
    if (n.tipo === 'vacio') continue
    if (n.tipo === 'invalido') {
      avisos.push(`Celda ${celda}: «${n.texto}» no es un número; se ignora.`)
      continue
    }
    if (vistos.has(legajo)) avisos.push(`Fila ${f.fila}: el legajo ${legajo} ya apareció; vale la última.`)
    vistos.add(legajo)
    const previa = filas.findIndex((x) => x.legajo === legajo)
    const fila: FilaImportada = { legajo, valor: decimalATexto(new D(String(n.valor))), fila: f.fila, celda }
    if (previa >= 0) filas[previa] = fila
    else filas.push(fila)
  }
  if (filas.length === 0) return { ok: false, errores: ['El archivo no tiene filas con legajo y valor.'] }
  return {
    ok: true,
    avisos,
    importacion: { id: `imp|${a.periodo}|${a.reglaClave}|${a.archivo.sha256.slice(0, 12)}`, reglaClave: a.reglaClave, periodo: a.periodo, archivo: a.archivo.nombre, sha256: a.archivo.sha256, hoja, filas },
  }
}

export function leerImportacionXlsx(bytes: Uint8Array, nombreArchivo: string, a: Omit<ArgsImportacion, 'archivo'>): ResultadoImportacion {
  try {
    const hojas = leerXlsxAcotado(bytes)
    const hoja = a.config.hoja ? hojas.find((h) => h.nombre === a.config.hoja) : hojas[0]
    if (!hoja) return { ok: false, errores: [a.config.hoja ? `No existe la hoja «${a.config.hoja}» (hojas: ${hojas.map((h) => h.nombre).join(', ')}).` : 'El archivo no tiene hojas.'] }
    return leerResultadosImportados(hojaATabla(hoja), hoja.nombre, { ...a, archivo: { nombre: nombreArchivo, sha256: sha256Hex(bytes) } })
  } catch (e) {
    if (e instanceof ErrorLectura) return { ok: false, errores: [e.message] }
    throw e
  }
}

/** Excel de ejemplo "de la calculadora del estudio": descuento por llegadas tarde calculado aparte. Solo para el boceto. */
export function calculadoraEjemplo(d: {
  periodo: string
  empleados: Empleado[]
  novedades: FilaNovedadCanonica[]
  remuneracion: (employeeId: string) => string | null
}): TablaPlana {
  const filas = d.empleados.flatMap((e) => {
    const min = d.novedades.find((n) => n.employeeId === e.id && n.concepto === 'MIN_TARDE')?.valor
    const rem = d.remuneracion(e.id)
    if (!min || min <= 0 || rem === null || !e.legajoDestino) return []
    const valor = new D(rem).div(30).toDecimalPlaces(2, D.ROUND_HALF_UP).div(8).div(60).times(min).toDecimalPlaces(2, D.ROUND_HALF_UP).toNumber()
    return [[e.legajoDestino, e.apellidoNombre, valor] as Array<string | number | null>]
  })
  return { encabezados: ['Legajo', 'Empleado', 'Descuento tarde'], filas }
}
