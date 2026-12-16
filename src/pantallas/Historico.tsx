import { useMemo, useState } from 'react'
import { AlertTriangle, FileUp, Trash2, Upload } from 'lucide-react'
import {
  coberturaHistorico, grabarHistorico, guardarPoliticaHistoria, periodosAnteriores, previsualizarControl, quitarHistorico, reemplazarPeriodo,
  type EstadoCelda, type PoliticaHistoria, type PrevisualizacionControl,
} from '../../packages/nucleo/src/calculo'
import { LIMITES_LECTURA, escribirTablas } from '../../packages/nucleo/src/destinos/comun/xlsx-io'
import { fixture, puertosCalculo, repo, USUARIO_DEMO } from '../datos/store'
import { useCalculo } from '../datos/useCalculo'
import { hrefDe } from '../router'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'

const FILAS_TABLA = 25
const companyId = fixture.empresa.id
const periodo = fixture.periodo
const N_PEDIDOS = 6

const ESTADO: Record<EstadoCelda, { texto: string; clase: string; ayuda: string }> = {
  ok: { texto: '✓', clase: 'bg-emerald-50 text-emerald-700', ayuda: 'Tiene el dato' },
  sin_archivo: { texto: 'falta archivo', clase: 'bg-red-50 font-medium text-red-700', ayuda: 'Estaba activo y no se cargó el archivo de ese mes' },
  no_figura: { texto: 'no figura', clase: 'bg-amber-50 font-medium text-amber-800', ayuda: 'El archivo de ese mes está cargado pero este empleado no figura' },
  no_corresponde: { texto: '·', clase: 'bg-slate-50 text-slate-400', ayuda: 'Todavía no había ingresado: no le corresponde' },
}
const POLITICAS: Array<{ valor: PoliticaHistoria; texto: string }> = [
  { valor: 'bloquear', texto: 'bloquear (frena y dice qué meses faltan)' },
  { valor: 'calcular_con_disponible', texto: 'calcular con lo disponible (y registrarlo)' },
]

export function Historico() {
  const d = useCalculo()
  const [clave, setClave] = useState('COMISION')
  const [filtro, setFiltro] = useState<'todos' | 'faltantes' | 'recientes'>('todos')
  const [mostrar, setMostrar] = useState(FILAS_TABLA)
  const [previews, setPreviews] = useState<PrevisualizacionControl[]>([])
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [mesAQuitar, setMesAQuitar] = useState('')

  const claves = useMemo(() => [...new Set(['COMISION', ...d.bases.map((b) => b.clave)])].sort(), [d.bases])
  const cob = useMemo(() => coberturaHistorico({ empleados: d.empleados, periodo, n: N_PEDIDOS, clave, bases: d.bases, archivos: d.archivos }), [d.empleados, d.bases, d.archivos, clave])
  const filas = cob.filas.filter((f) => filtro === 'todos' || (filtro === 'faltantes' ? f.conFaltantes : f.ingresoReciente))
  const recientes = cob.filas.filter((f) => f.ingresoReciente).length
  const conFaltantes = cob.filas.filter((f) => f.conFaltantes).length
  const cargados = cob.periodos.filter((p) => !cob.mesesSinArchivo.includes(p))
  const efectiva: PoliticaHistoria = d.parametros.empresa ?? d.parametros.casa ?? 'bloquear'

  async function leerArchivos(files: Array<{ nombre: string; bytes: Uint8Array }>) {
    const leidos: PrevisualizacionControl[] = []
    for (const f of files) leidos.push(await previsualizarControl(puertosCalculo, { companyId, nombre: f.nombre, bytes: f.bytes }))
    setPreviews((p) => [...p.filter((x) => !leidos.some((y) => y.sha256 === x.sha256)), ...leidos])
    setMsg(null)
  }
  async function alElegir(lista: FileList | null) {
    if (!lista) return
    const ok: Array<{ nombre: string; bytes: Uint8Array }> = []
    for (const f of Array.from(lista)) {
      if (f.size > LIMITES_LECTURA.maxBytes) setMsg({ tipo: 'error', texto: `${f.name} es demasiado grande.` })
      else ok.push({ nombre: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })
    }
    await leerArchivos(ok)
  }
  const usarEjemplos = () => leerArchivos(fixture.controlesHistoricos.map((c) => ({ nombre: `S360_CONTROL_${c.periodo}.xlsx`, bytes: escribirTablas([{ nombre: 'S360_CONTROL', tabla: c.tabla }]) })))
  async function cambiarPeriodo(sha: string, nuevo: string) {
    const [empleados, mapeos] = await Promise.all([repo.empleados(companyId), repo.mapeos(companyId)])
    setPreviews((ps) => ps.map((p) => (p.sha256 === sha ? reemplazarPeriodo(p, nuevo, empleados, mapeos) : p)))
  }
  async function grabar() {
    const r = await grabarHistorico(puertosCalculo, { companyId, archivos: previews, usuario: USUARIO_DEMO })
    if (r.ok) {
      setPreviews([])
      setMsg({ tipo: 'ok', texto: `Se grabaron ${r.bases} bases de ${r.periodos.join(', ')} con origen holistor y el sha256 de cada archivo.` })
    } else {
      setMsg({ tipo: 'error', texto: `No se grabó nada. ${r.errores.join(' ')}` })
    }
  }
  async function quitar(periodos: string[]) {
    await quitarHistorico(puertosCalculo, { companyId, periodos, usuario: USUARIO_DEMO })
    setMsg({ tipo: 'ok', texto: `Se quitó el histórico de ${periodos.join(', ')}. Volvé a Cálculo: las reglas que miran la historia (vacaciones) van a reaccionar según la política.` })
  }
  async function fijar(nivel: 'casa' | 'empresa', v: string) {
    await guardarPoliticaHistoria(puertosCalculo, { companyId, nivel, valor: v === '' ? null : (v as PoliticaHistoria), usuario: USUARIO_DEMO })
  }

  return (
    <div className="space-y-4" data-pantalla="/calculo/historico">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold text-slate-900">Histórico de cálculo</h1>
        <Badge variant="verde">D5 · listo</Badge>
        <Badge variant="outline">Los {N_PEDIDOS} meses anteriores a {periodo}</Badge>
      </div>
      <p className="text-sm text-slate-500">
        Una regla como <code className="font-mono">base("COMISION", 6, "promedio")</code> necesita los 6 períodos anteriores. La primera vez hacen falta <strong>6 exportaciones S360_CONTROL</strong> (una por mes, de la Mensual de cada período): se suben, se detecta el período de cada
        una, se ve la cobertura por empleado y recién entonces se graban. <strong>Un ingreso reciente no es un archivo faltante</strong>: no tiene más historia que desde que ingresó, y se distingue por su fecha de ingreso.
        Con los datos listos, <a className="font-medium text-amber-700 underline" href={hrefDe('/calculo')}>volvé a Cálculo</a>.
      </p>

      <Card>
        <CardHeader>
          <CardTitle>Cobertura por empleado y mes</CardTitle>
          <CardDescription>Base <code className="font-mono">{clave}</code> · {cob.filas.length} empleados que estuvieron activos en el rango.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2" data-cobertura={cob.completa ? 'completa' : 'incompleta'}>
            {cob.completa ? <Badge variant="verde">Cobertura completa</Badge> : <Badge variant="rojo">Faltan datos: {conFaltantes} empleados con algo por revisar</Badge>}
            <Badge variant="outline">{recientes} ingresos recientes (no es falta)</Badge>
            {cob.mesesSinArchivo.length > 0 && <Badge variant="rojo">Sin archivo: {cob.mesesSinArchivo.join(', ')}</Badge>}
            <span className="text-xs text-slate-500">✓ {cob.resumen.ok} · falta archivo {cob.resumen.sin_archivo} · no figura {cob.resumen.no_figura} · no corresponde {cob.resumen.no_corresponde}</span>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Base</span>
              <select aria-label="Base" value={clave} onChange={(e) => setClave(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">{claves.map((c) => <option key={c}>{c}</option>)}</select>
            </label>
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Mostrar</span>
              <select aria-label="Filtro" value={filtro} onChange={(e) => { setFiltro(e.target.value as typeof filtro); setMostrar(FILAS_TABLA) }} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                <option value="todos">Todos</option>
                <option value="faltantes">Con datos faltantes</option>
                <option value="recientes">Ingresos recientes</option>
              </select>
            </label>
          </div>
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-2 py-1.5 font-medium">Legajo</th><th className="px-2 py-1.5 font-medium">Empleado</th><th className="px-2 py-1.5 font-medium">Ingreso</th>
                  {cob.periodos.map((p) => <th key={p} className="px-2 py-1.5 text-center font-medium whitespace-nowrap">{p}{cob.mesesSinArchivo.includes(p) ? ' ✗' : ''}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filas.slice(0, mostrar).map((f) => (
                  <tr key={f.employeeId} data-estado={f.conFaltantes ? 'faltantes' : f.ingresoReciente ? 'reciente' : 'ok'}>
                    <td className="px-2 py-1 tabular-nums">{f.legajo}</td>
                    <td className="px-2 py-1 whitespace-nowrap">{f.nombre}{f.ingresoReciente && <Badge variant="outline" className="ml-2">Ingreso reciente</Badge>}</td>
                    <td className="px-2 py-1 whitespace-nowrap tabular-nums">{f.ingreso}</td>
                    {f.celdas.map((c) => <td key={c.periodo} title={ESTADO[c.estado].ayuda} className={`px-2 py-1 text-center whitespace-nowrap ${ESTADO[c.estado].clase}`}>{ESTADO[c.estado].texto}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filas.length > mostrar && <Button variant="outline" size="sm" onClick={() => setMostrar((m) => m + FILAS_TABLA)}>Mostrar más ({filas.length - mostrar} restantes)</Button>}
          {filas.length === 0 && <p className="text-xs text-slate-500">Ningún empleado con ese filtro.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cargar los S360_CONTROL</CardTitle>
          <CardDescription>Subí uno por mes (el período se detecta del nombre del archivo; si no se puede, lo elegís). Se leen por encabezado: <code className="font-mono">007000 Importe</code> es el código de Holistor más el campo.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm font-medium hover:bg-muted">
              <Upload className="size-3.5" /> Elegir .xlsx (varios)
              <input type="file" accept=".xlsx" multiple className="sr-only" aria-label="Archivos S360_CONTROL" onChange={(e) => { void alElegir(e.target.files); e.target.value = '' }} />
            </label>
            <Button variant="outline" onClick={() => void usarEjemplos()}><FileUp className="size-3.5" /> Usar los 6 de ejemplo</Button>
          </div>

          {previews.length > 0 && (
            <div className="space-y-2" data-previews>
              <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 text-xs">
                {previews.map((p) => (
                  <li key={p.sha256} className="space-y-1 px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="font-mono font-medium">{p.nombre}</code>
                      <label className="flex items-center gap-1 text-slate-600">
                        Período
                        <select aria-label={`Período de ${p.nombre}`} value={p.periodo ?? ''} onChange={(e) => void cambiarPeriodo(p.sha256, e.target.value)} className="rounded border border-slate-300 bg-white px-1.5 py-0.5">
                          <option value="">(elegir)</option>
                          {periodosAnteriores(periodo, 12).reverse().map((x) => <option key={x}>{x}</option>)}
                        </select>
                      </label>
                      {p.lectura.ok ? <span className="text-slate-500">{p.lectura.filas.length} filas · {p.bases?.bases.length ?? 0} bases</span> : <Badge variant="rojo">No se puede leer</Badge>}
                      <span className="text-slate-400">sha256 <code className="font-mono">{p.sha256.slice(0, 12)}…</code></span>
                      <button type="button" className="ml-auto text-slate-500 underline" onClick={() => setPreviews((ps) => ps.filter((x) => x.sha256 !== p.sha256))}>Sacar</button>
                    </div>
                    {!p.lectura.ok && <p className="text-red-700">{p.lectura.errores.map((e) => e.mensaje).join(' ')}</p>}
                    {p.lectura.ok && p.lectura.avisos.length > 0 && <p className="text-slate-500">{p.lectura.avisos.slice(0, 3).map((a) => a.mensaje).join(' · ')}</p>}
                    {p.bases && p.bases.legajosDesconocidos.length > 0 && <p className="text-amber-700">Legajos que no son de ningún empleado: {p.bases.legajosDesconocidos.slice(0, 8).join(', ')}.</p>}
                    {p.bases && p.bases.columnasSinMapeo.length > 0 && <p className="text-amber-700">Columnas sin mapeo (no generan base): {p.bases.columnasSinMapeo.join(', ')}.</p>}
                  </li>
                ))}
              </ul>
              <div className="flex gap-2">
                <Button onClick={() => void grabar()}>Grabar {previews.length} {previews.length === 1 ? 'archivo' : 'archivos'} en el histórico</Button>
                <Button variant="outline" onClick={() => setPreviews([])}>Limpiar</Button>
              </div>
            </div>
          )}
          {msg && <p role="status" className={msg.tipo === 'ok' ? 'text-xs text-emerald-700' : 'text-xs text-red-700'}>{msg.texto}</p>}

          <details className="rounded-md border border-slate-200 px-3 py-2 text-xs text-slate-600">
            <summary className="cursor-pointer font-medium">Probar qué pasa cuando falta un archivo</summary>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <label className="space-y-1">
                <span className="block font-medium">Quitar un mes</span>
                <select aria-label="Mes a quitar" value={mesAQuitar || cargados[0] || ''} onChange={(e) => setMesAQuitar(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                  {cargados.map((p) => <option key={p}>{p}</option>)}
                </select>
              </label>
              <Button variant="outline" size="sm" disabled={cargados.length === 0} onClick={() => void quitar([mesAQuitar || cargados[0]])}><Trash2 className="size-3.5" /> Quitar ese mes</Button>
              <Button variant="outline" size="sm" disabled={cargados.length === 0} onClick={() => void quitar(cob.periodos)}><Trash2 className="size-3.5" /> Vaciar el histórico</Button>
            </div>
            <p className="mt-2">Para verlo en el cálculo, cargá días de vacaciones (<code className="font-mono">Días de vacaciones</code>) a un empleado en <a className="underline" href={hrefDe('/carga')}>Carga</a> si hace falta; el fixture ya trae vacaciones para dos empleados.</p>
          </details>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Historia insuficiente (P-18)</CardTitle>
          <CardDescription>
            Qué hace el cálculo cuando una regla pide más períodos de los que hay para algún empleado (<code className="font-mono">calculo.historia_insuficiente</code>). Se resuelve regla, luego empresa, luego casa; por defecto <strong>bloquear</strong>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end gap-4">
            {(['empresa', 'casa'] as const).map((nivel) => (
              <label key={nivel} className="space-y-1 text-xs text-slate-600">
                <span className="block font-medium">{nivel === 'empresa' ? 'Para la empresa' : 'Para la casa'}</span>
                <select aria-label={`Política de la ${nivel}`} value={d.parametros[nivel] ?? ''} onChange={(e) => void fijar(nivel, e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                  <option value="">(sin definir)</option>
                  {POLITICAS.map((p) => <option key={p.valor} value={p.valor}>{p.texto}</option>)}
                </select>
              </label>
            ))}
          </div>
          <p className="flex items-start gap-2 text-xs text-slate-600" data-politica={efectiva}>
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" aria-hidden />
            <span>
              Vale <strong>{efectiva === 'bloquear' ? 'bloquear' : 'calcular con lo disponible'}</strong>.{' '}
              {efectiva === 'bloquear' ? 'Un mes sin archivo frena el importe del empleado, con su nombre y los meses que faltan.' : 'Se calcula con los períodos que hay; la traza registra "usó 5 de 6" y el resumen lo avisa.'}{' '}
              Esto nunca aplica a un ingreso reciente: a ese no le falta nada.
            </span>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
