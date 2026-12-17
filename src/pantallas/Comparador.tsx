// Comparador de la corrida en paralelo (D8, ARCH §4.9): real vs. auxiliar vs. emitido por legajo × concepto y NETO.
import { useEffect, useMemo, useState } from 'react'
import { Download, FileUp, Upload } from 'lucide-react'
import { useContextoEmision } from '../datos/useEmision'
import { fixture, repo, useRevisionRepo } from '../datos/store'
import { descargar } from '../descargas'
import { hrefDe } from '../router'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'
import { escribirTablas } from '../../packages/nucleo/src/destinos/comun/xlsx-io'
import { MIME_XLSX } from '../../packages/nucleo/src/destinos/holistor'
import { claveExplicacion, compararControles, reporteComparador, type Par } from '../../packages/nucleo/src/comparador'
import { leerS360ControlXlsx, type ResultadoS360Control } from '../../packages/nucleo/src/lectores'

const FILAS_TABLA = 25
const ENTRE: Record<Par, string> = { 'real-auxiliar': 'real ≠ auxiliar', 'real-emitido': 'real ≠ emitido', 'auxiliar-emitido': 'auxiliar ≠ emitido' }
const MOTIVO = { distinto: 'valor distinto', falta_en_real: 'falta en la real', falta_en_auxiliar: 'falta en la auxiliar', falta_en_emitido: 'falta en lo emitido' } as const

interface Cargado { nombre: string; lectura: ResultadoS360Control }
const num = (v: number | null | undefined) => (v === undefined ? '—' : v === null ? '(vacío)' : String(v))

function xlsxDe(t: { encabezados: string[]; filas: Array<Array<string | number | null>> }): Uint8Array {
  return escribirTablas([{ nombre: 'S360_CONTROL', tabla: t }])
}

function Subida({ rotulo, cargado, alElegir }: { rotulo: string; cargado: Cargado | null; alElegir: (f: File | undefined) => void }) {
  return (
    <div className="space-y-1.5 rounded-lg border border-slate-200 p-3">
      <p className="text-sm font-medium text-slate-800">{rotulo}</p>
      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm font-medium hover:bg-muted">
        <Upload className="size-3.5" /> Elegir .xlsx
        <input type="file" accept=".xlsx" className="sr-only" aria-label={`Archivo ${rotulo}`} onChange={(e) => { alElegir(e.target.files?.[0]); e.target.value = '' }} />
      </label>
      {cargado && (cargado.lectura.ok
        ? <p className="text-xs text-slate-500"><code className="font-mono">{cargado.nombre}</code>: {cargado.lectura.filas.length} legajo(s), {cargado.lectura.columnas.length} concepto(s){cargado.lectura.tieneNeto ? ' y NETO' : ''}.</p>
        : <p role="alert" className="text-xs text-red-700"><code className="font-mono">{cargado.nombre}</code>: {cargado.lectura.errores.map((e) => e.mensaje).join(' ')}</p>)}
    </div>
  )
}

export function Comparador() {
  const ctx = useContextoEmision()
  const [real, setReal] = useState<Cargado | null>(null)
  const [aux, setAux] = useState<Cargado | null>(null)
  const [emisionId, setEmisionId] = useState('')
  const [tolerancia, setTolerancia] = useState('0.005')
  // Las explicaciones viven en el repositorio (persisten al recargar y "Reiniciar demo" las borra).
  const rev = useRevisionRepo()
  const [explicaciones, setExplicaciones] = useState<Record<string, string>>({})
  useEffect(() => {
    let vivo = true
    void repo.explicacionesComparador(fixture.empresa.id, fixture.periodo).then((g) => { if (vivo) setExplicaciones((x) => (JSON.stringify(x) === JSON.stringify(g) ? x : g)) })
    return () => { vivo = false }
  }, [rev])
  const explicar = (k: string, texto: string) => {
    const nuevo = { ...explicaciones, [k]: texto }
    setExplicaciones(nuevo)
    void repo.guardarExplicacionesComparador(fixture.empresa.id, fixture.periodo, nuevo)
  }
  const [mostrar, setMostrar] = useState(FILAS_TABLA)
  const [mostrarNeto, setMostrarNeto] = useState(60)

  async function leer(f: File | undefined, poner: (c: Cargado) => void) {
    if (!f) return
    poner({ nombre: f.name, lectura: leerS360ControlXlsx(new Uint8Array(await f.arrayBuffer())) })
    setMostrar(FILAS_TABLA)
  }
  function ejemplo() {
    const { real: r, auxiliar: a } = fixture.controlPeriodo
    setReal({ nombre: 'S360_CONTROL_real.xlsx', lectura: leerS360ControlXlsx(xlsxDe(r)) })
    setAux({ nombre: 'S360_CONTROL_auxiliar.xlsx', lectura: leerS360ControlXlsx(xlsxDe(a)) })
    setMostrar(FILAS_TABLA)
  }
  function bajarEjemplos() {
    descargar({ nombre: 'S360_CONTROL_real_ejemplo.xlsx', mime: MIME_XLSX, bytes: xlsxDe(fixture.controlPeriodo.real) })
    window.setTimeout(() => descargar({ nombre: 'S360_CONTROL_auxiliar_ejemplo.xlsx', mime: MIME_XLSX, bytes: xlsxDe(fixture.controlPeriodo.auxiliar) }), 300)
  }

  const emisiones = ctx ? [...ctx.emisiones].filter((e) => e.filas && e.filas.length > 0).sort((a, b) => (a.creadaEn < b.creadaEn ? 1 : -1)) : []
  const emision = emisiones.find((e) => e.id === emisionId)
  const tolNum = Number(tolerancia.replace(',', '.'))
  const tolOk = Number.isFinite(tolNum) && tolNum >= 0

  const resultado = useMemo(() => {
    if (!real?.lectura.ok || !aux?.lectura.ok || !tolOk) return null
    const r = compararControles({ real: real.lectura, auxiliar: aux.lectura, emitido: emision?.filas ?? null, tolerancia: tolNum, explicaciones })
    return r.ok ? r : null
  }, [real, aux, emision, tolNum, tolOk, explicaciones])

  function bajar() {
    if (resultado) descargar({ nombre: 'COMPARADOR_real_vs_auxiliar.xlsx', mime: MIME_XLSX, bytes: escribirTablas(reporteComparador(resultado)) })
  }

  return (
    <div className="space-y-4" data-pantalla="/comparador">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold text-slate-900">Comparador</h1>
        <Badge variant="verde">D8 · listo</Badge>
      </div>
      <p className="text-sm text-slate-500">
        Corrida en paralelo: cruza la liquidación real con la de cálculo auxiliar (dos <code className="font-mono">S360_CONTROL</code> de Holistor) y, si querés, con lo que emitió Studio 360.
        Las columnas se cruzan por código de Holistor + campo, no por posición: el orden de los encabezados no importa. Un vacío vale lo mismo que un cero.
      </p>

      <Card>
        <CardHeader><CardTitle>Archivos</CardTitle><CardDescription>Subí los dos .xlsx o usá los de ejemplo del fixture (la auxiliar trae 5 diferencias sembradas).</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Subida rotulo="Liquidación real" cargado={real} alElegir={(f) => void leer(f, setReal)} />
            <Subida rotulo="Cálculo auxiliar" cargado={aux} alElegir={(f) => void leer(f, setAux)} />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Button variant="outline" onClick={ejemplo}><FileUp className="size-3.5" /> Usar los de ejemplo</Button>
            <Button variant="outline" onClick={bajarEjemplos}><Download className="size-3.5" /> Descargar los de ejemplo</Button>
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Contra la emisión</span>
              <select aria-label="Emisión" value={emisionId} onChange={(e) => setEmisionId(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                <option value="">No comparar con lo emitido</option>
                {emisiones.map((e) => <option key={e.id} value={e.id}>{e.unidad.liquidacion.descripcion} · {e.unidad.filtro.sucursales?.join('+') || 'todas'} · n.º {e.version ?? '—'}{e.estado === 'reemplazado' ? ' (reemplazada)' : ''}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Tolerancia ($ / unidades)</span>
              <input aria-label="Tolerancia" value={tolerancia} onChange={(e) => setTolerancia(e.target.value)} className={`w-24 rounded-md border bg-white px-2 py-1.5 text-sm ${tolOk ? 'border-slate-300' : 'border-red-400'}`} />
            </label>
          </div>
          {emisiones.length === 0 && <p className="text-xs text-slate-500">Todavía no hay emisiones para comparar. Generá una en <a className="text-amber-700 underline" href={hrefDe('/emision')}>Emisión</a>.</p>}
          {!tolOk && <p role="alert" className="text-xs text-red-700">La tolerancia tiene que ser un número mayor o igual a cero.</p>}
        </CardContent>
      </Card>

      {!resultado ? (
        <Card><CardContent className="py-8 text-center text-sm text-slate-500">Cargá los dos archivos para ver las diferencias.</CardContent></Card>
      ) : (
        <>
          <Card data-testid="criterio">
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>Criterio de éxito</CardTitle>
                <Badge variant={resultado.criterio.cumple ? 'verde' : 'ambar'}>{resultado.criterio.cumple ? 'Cumple' : 'No cumple todavía'}</Badge>
              </div>
              <CardDescription>Cero diferencias en los conceptos de novedad y diferencias de NETO explicadas al 100 %.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-700">
              <ul className="list-disc space-y-0.5 pl-5">
                <li>Diferencias en conceptos: <strong>{resultado.criterio.diferenciasConceptos}</strong></li>
                <li>Diferencias de NETO: <strong>{resultado.criterio.diferenciasNeto}</strong> ({resultado.criterio.netoExplicadas} explicadas, {resultado.criterio.netoSinExplicar} sin explicar)</li>
                <li>Legajos que están en un solo archivo: <strong>{resultado.sinPareja.length}</strong> · columnas en un solo archivo: <strong>{resultado.columnasDispares.length}</strong></li>
                {resultado.emision && <li>Contra la emisión: {resultado.emision.legajosComparados} legajo(s) comparados, {resultado.emision.legajosFuera} fuera de la emisión; {resultado.emision.columnasNoEmitidas.length} columna(s) del control no se emiten y no se comparan.</li>}
              </ul>
              <Button variant="outline" onClick={bajar}><Download className="size-3.5" /> Descargar reporte (.xlsx)</Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Diferencias por legajo × concepto</CardTitle><CardDescription>La explicación se escribe acá, se guarda en este navegador (sobrevive a recargar) y viaja en el reporte. Las del NETO son las que cuentan para el criterio.</CardDescription></CardHeader>
            <CardContent className="space-y-2">
              {resultado.diferencias.length === 0 ? <p className="text-sm text-slate-500">Sin diferencias.</p> : (
                <>
                  <div className="overflow-x-auto rounded-md border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500"><tr>{['Legajo', 'Nombre', 'Columna', 'Real', 'Auxiliar', 'Emitido', 'Dónde difiere', 'Explicación'].map((h) => <th key={h} className="px-2 py-1.5 font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
                      <tbody className="divide-y divide-slate-100">
                        {resultado.diferencias.slice(0, mostrar).map((d) => {
                          const k = claveExplicacion(d.legajo, d.clave)
                          return (
                            <tr key={k}>
                              <td className="px-2 py-1 font-mono">{d.legajo}</td>
                              <td className="px-2 py-1">{d.nombre ?? ''}</td>
                              <td className="px-2 py-1 whitespace-nowrap">{d.columna} {d.esNeto && <Badge variant="ambar">NETO</Badge>}</td>
                              <td className="px-2 py-1 text-right">{num(d.real)}</td>
                              <td className="px-2 py-1 text-right">{num(d.auxiliar)}</td>
                              <td className="px-2 py-1 text-right">{num(d.emitido)}</td>
                              <td className="px-2 py-1">{d.entre.map((p) => ENTRE[p]).join(' · ')}<span className="block text-slate-400">{MOTIVO[d.motivo]}</span></td>
                              <td className="px-2 py-1"><input aria-label={`Explicación ${d.legajo} ${d.columna}`} value={explicaciones[k] ?? ''} onChange={(e) => explicar(k, e.target.value)} className="w-56 rounded-md border border-slate-300 px-2 py-1 text-xs" placeholder="¿Por qué difiere?" /></td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-xs text-slate-500">{resultado.diferencias.length} diferencia(s)</p>
                  {resultado.diferencias.length > mostrar && <Button variant="outline" size="sm" onClick={() => setMostrar((m) => m + FILAS_TABLA)}>Mostrar más ({resultado.diferencias.length - mostrar} restantes)</Button>}
                </>
              )}
            </CardContent>
          </Card>

          {(resultado.sinPareja.length > 0 || resultado.columnasDispares.length > 0 || resultado.avisos.length > 0) && (
            <Card>
              <CardHeader><CardTitle>Sin pareja y avisos</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm text-slate-700">
                {resultado.sinPareja.map((s) => <p key={s.legajo}>Legajo <code className="font-mono">{s.legajo}</code> {s.nombre ?? ''}: solo está en la {s.soloEn}.</p>)}
                {resultado.columnasDispares.map((c) => <p key={c.clave}>Columna «{c.columna}»: solo está en la {c.soloEn}; no se compara.</p>)}
                {resultado.avisos.map((a, i) => <p key={i} className="text-slate-500">{a}</p>)}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle>NETO por legajo</CardTitle><CardDescription>{resultado.netos.length} legajo(s); las filas con diferencia van primero.</CardDescription></CardHeader>
            <CardContent>
              <div className="max-h-80 overflow-auto rounded-md border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-500"><tr>{['Legajo', 'Nombre', 'Real', 'Auxiliar', 'Diferencia'].map((h) => <th key={h} className="px-2 py-1.5 font-medium">{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {[...resultado.netos].sort((a, b) => Number(b.diferencia !== 0) - Number(a.diferencia !== 0)).slice(0, mostrarNeto).map((n) => (
                      <tr key={n.legajo} className={n.diferencia !== 0 ? 'bg-amber-50' : ''}>
                        <td className="px-2 py-1 font-mono">{n.legajo}</td><td className="px-2 py-1">{n.nombre ?? ''}</td>
                        <td className="px-2 py-1 text-right">{num(n.real)}</td><td className="px-2 py-1 text-right">{num(n.auxiliar)}</td>
                        <td className="px-2 py-1 text-right font-medium">{n.diferencia}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {resultado.netos.length > mostrarNeto && <Button variant="outline" size="sm" className="mt-2" onClick={() => setMostrarNeto((m) => m + 60)}>Mostrar más ({resultado.netos.length - mostrarNeto} restantes)</Button>}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
