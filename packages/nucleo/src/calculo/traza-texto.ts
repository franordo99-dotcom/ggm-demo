// La traza en palabras: de dónde salió cada variable y la fórmula con los valores puestos.
// Lo usan la pantalla de cálculo y (D6) la hoja "Cálculos" del resumen de control.
import type { TrazaCalculo, VariableTraza } from './tipos'

const CAUSA: Record<string, string> = {
  completa: 'historia completa',
  ingreso_reciente: 'ingreso reciente: no tiene más historia por definición',
  faltan_datos: 'FALTAN datos de períodos que le correspondían',
}

export function describirFuente(v: VariableTraza): string {
  const f = v.fuente
  switch (f.tipo) {
    case 'novedad':
      return f.cargada ? `Novedad ${f.concepto} de ${f.periodo} (origen: ${f.origen ?? 'sin dato'})` : `Sin novedad ${f.concepto} cargada en ${f.periodo}: vale 0`
    case 'atributo':
      return `Atributo ${f.clave} del empleado, vigente desde ${f.vigenteDesde}`
    case 'tabla':
      return `Tabla ${f.tabla} [${f.claves.join(' / ')}], vigente desde ${f.vigenteDesde}`
    case 'base': {
      const usados = f.periodosUsados.map((p) => `${p.periodo}: ${p.valor}`).join('; ')
      const falta = f.periodosFaltantes.length > 0 ? ` · faltan ${f.periodosFaltantes.join(', ')}` : ''
      return `${f.agregacion} de ${f.clave} con ${f.nUsados} de ${f.nPedidos} períodos (${CAUSA[f.causa]}) · ${usados}${falta}`
    }
    case 'calculo':
      return `Resultado de la regla ${f.regla} v${f.version} (traza ${f.trazaId})`
    case 'periodo':
      return `Dato del período (${f.clave})`
    case 'importado':
      return `Archivo ${f.archivo} (sha256 ${f.sha256.slice(0, 12)}…) · hoja ${f.hoja} · fila ${f.fila} · celda ${f.celda}`
  }
}

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** La fórmula con cada variable reemplazada por su valor: `1396000 / 200 * 1.5 * 10`. Los textos quedan entre comillas. */
export function expresionConValores(t: Pick<TrazaCalculo, 'expresion' | 'variables'>): string {
  let r = t.expresion
  // base(...) tal cual; las variables simples; y al final tabla(...), que en la traza lleva las claves ya resueltas.
  const rango = (n: string) => (n.startsWith('base(') ? 0 : n.startsWith('tabla(') ? 2 : 1)
  for (const v of [...t.variables].sort((a, b) => rango(a.nombre) - rango(b.nombre) || b.nombre.length - a.nombre.length)) {
    const valor = v.tipoValor === 'numero' ? v.valor : JSON.stringify(v.valor)
    r = r.replace(new RegExp(`${escapar(v.nombre)}(?![A-Za-z0-9_])`, 'g'), () => valor)
  }
  return r
}

/** Texto plano de una traza, una línea por dato. */
export function describirTraza(t: TrazaCalculo): string[] {
  const lineas = [
    `${t.regla} v${t.version}${t.reglaTipo === 'importar_resultado' ? ' (importada de la calculadora del estudio)' : ''}`,
    ...(t.condicion ? [`Condición: ${t.condicion} → ${t.condicionCumplida ? 'se cumple' : 'no se cumple'}`] : []),
    `Fórmula: ${t.expresion}`,
    ...t.variables.map((v) => `  ${v.nombre} = ${v.valor} · ${describirFuente(v)}`),
    `Con valores: ${expresionConValores(t)}`,
    `Resultado sin redondear: ${t.resultadoSinRedondear}`,
    `Resultado (${t.redondeo.decimales} decimales, ${t.redondeo.modo}): ${t.resultadoTexto}`,
  ]
  return lineas
}
