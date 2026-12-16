import { Fragment, useMemo, useState } from 'react'
import { AlertTriangle, Calculator, Check, ChevronDown, ChevronRight, Hand, Play, Trash2 } from 'lucide-react'
import {
  aplicarBorrador, calcularBorrador, cargarNovedadAMano, decidirConflicto, descartarBorrador, hashDeEntradas,
  type CorridaCalculo, type ErrorConfiguracion,
} from '../../packages/nucleo/src/calculo'
import { fixture, puertosCalculo, USUARIO_DEMO } from '../datos/store'
import { useCalculo } from '../datos/useCalculo'
import { hrefDe } from '../router'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'
import { PanelReglas } from './CalculoReglas'
import { TrazaDetalle } from './TrazaDetalle'

const FILAS_TABLA = 25
const companyId = fixture.empresa.id
const periodo = fixture.periodo
const money = (n: number) => n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

type Mensaje = { tipo: 'ok' | 'error'; texto: string }

export function Calculo() {
  const d = useCalculo()
  const [mensaje, setMensaje] = useState<Mensaje | null>(null)
  const [erroresConfig, setErroresConfig] = useState<ErrorConfiguracion[]>([])
  const [ocupado, setOcupado] = useState(false)
  const [filtroRegla, setFiltroRegla] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [mostrar, setMostrar] = useState(FILAS_TABLA)
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set())

  const porEmpleado = useMemo(() => new Map(d.empleados.map((e) => [e.id, e])), [d.empleados])
  const borrador = d.corridas.find((c) => c.estado === 'borrador') ?? null
  const ultimaAplicada = [...d.corridas].filter((c) => c.estado === 'aplicada').sort((a, b) => (a.aplicacion!.en < b.aplicacion!.en ? -1 : 1)).at(-1) ?? null
  const vista: CorridaCalculo | null = borrador ?? ultimaAplicada
  const desactualizada = useMemo(
    () => borrador !== null && d.cargado && hashDeEntradas({ companyId, periodo, empleados: d.empleados, atributos: d.atributos, novedades: d.novedades, tablas: d.tablas, bases: d.bases, reglas: d.reglas, importaciones: d.importaciones, parametros: d.parametros }) !== borrador.hashEntradas,
    [borrador, d],
  )

  async function ejecutar(f: () => Promise<Mensaje | null>) {
    setOcupado(true)
    try {
      setMensaje(await f())
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'Algo falló.' })
    } finally {
      setOcupado(false)
    }
  }
  const calcular = () => ejecutar(async () => {
    const r = await calcularBorrador(puertosCalculo, { companyId, periodo, usuario: USUARIO_DEMO })
    setErroresConfig(r.ok ? [] : r.errores)
    setMostrar(FILAS_TABLA)
    setAbiertas(new Set())
    return r.ok ? { tipo: 'ok', texto: `Borrador ${r.corrida.id}: ${r.corrida.resultados.length} importes, ${r.corrida.bloqueos.length} bloqueos, ${r.corrida.conflictos.length} conflictos. Todavía no se escribió nada en las novedades.` } : { tipo: 'error', texto: 'Hay un error de configuración en las reglas: no se pudo calcular.' }
  })
  const aplicar = (parcial: boolean) => ejecutar(async () => {
    const r = await aplicarBorrador(puertosCalculo, { companyId, periodo, corridaId: borrador!.id, usuario: USUARIO_DEMO, parcial })
    return r.ok ? { tipo: 'ok', texto: `Corrida aplicada: ${r.corrida.aplicacion!.escritos.length} importes escritos en las novedades${r.corrida.aplicacion!.retirados.length ? `, ${r.corrida.aplicacion!.retirados.length} retirados` : ''}.` } : { tipo: 'error', texto: r.mensaje }
  })
  const descartar = () => ejecutar(async () => {
    const r = await descartarBorrador(puertosCalculo, { companyId, periodo, corridaId: borrador!.id, usuario: USUARIO_DEMO })
    return r.ok ? { tipo: 'ok', texto: 'Borrador descartado.' } : { tipo: 'error', texto: r.mensaje }
  })
  const decidir = (employeeId: string, concepto: string, elegido: 'calculo' | 'manual') => ejecutar(async () => {
    const r = await decidirConflicto(puertosCalculo, { companyId, periodo, corridaId: borrador!.id, employeeId, concepto, elegido, usuario: USUARIO_DEMO })
    return r.ok ? null : { tipo: 'error', texto: r.mensaje }
  })

  const filas = useMemo(() => {
    if (!vista) return []
    const q = busqueda.trim().toLowerCase()
    return vista.resultados.filter((r) => {
      if (filtroRegla && r.regla !== filtroRegla) return false
      if (!q) return true
      const e = porEmpleado.get(r.employeeId)
      return !!e && (e.apellidoNombre.toLowerCase().includes(q) || (e.legajoDestino ?? '').includes(q))
    })
  }, [vista, filtroRegla, busqueda, porEmpleado])
  const trazaPorId = useMemo(() => new Map((vista?.trazas ?? []).map((t) => [t.id, t])), [vista])
  const reglasEnCorrida = useMemo(() => [...new Set((vista?.resultados ?? []).map((r) => r.regla))].sort(), [vista])
  const nombreDe = (id: string) => porEmpleado.get(id)?.apellidoNombre ?? id
  const sinDecidir = borrador ? borrador.conflictos.filter((c) => !borrador.decisiones.some((x) => x.employeeId === c.employeeId && x.concepto === c.concepto)) : []
  const empleadosBloqueados = new Set((borrador?.bloqueos ?? []).map((b) => b.employeeId))
  const salidas = vista ? vista.resultados.filter((r) => r.conceptoSalida) : []

  return (
    <div className="space-y-4" data-pantalla="/calculo">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold text-slate-900">Calculadora con traza</h1>
        <Badge variant="verde">D5 · listo</Badge>
        <Badge variant="outline">Período {periodo}</Badge>
        <Badge variant="outline">Aritmética decimal · sin eval</Badge>
      </div>
      <p className="text-sm text-slate-500">
        Reemplaza el armado previo al recibo que hoy hace la calculadora Excel. <strong>Calcular</strong> deja un <em>borrador</em> sin tocar las novedades; recién al <strong>aplicar</strong> los importes se escriben, y cada uno guarda su traza: la regla y su versión,
        cada variable con su valor y su fuente, y el resultado antes y después del redondeo. La liquidación sigue siendo de Holistor. Las fórmulas son <strong>de ejemplo</strong> (P-10): las reales las define el estudio.
        El historial de comisiones que usan las vacaciones se carga en <a className="font-medium text-amber-700 underline" href={hrefDe('/calculo/historico')}>Histórico</a>.
      </p>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Calculator className="size-4" /> Corrida del período</CardTitle>
          <CardDescription>
            {borrador ? <>Hay un borrador (<code className="font-mono">{borrador.id}</code>) sin aplicar.</> : ultimaAplicada ? <>Última corrida aplicada: <code className="font-mono">{ultimaAplicada.id}</code>.</> : 'Todavía no se calculó este período.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void calcular()} disabled={ocupado || !d.cargado}><Play className="size-3.5" /> {borrador ? 'Volver a calcular' : 'Calcular (borrador)'}</Button>
            {borrador && (
              <>
                <Button variant="outline" onClick={() => void aplicar(false)} disabled={ocupado || desactualizada || borrador.bloqueos.length > 0 || sinDecidir.length > 0}><Check className="size-3.5" /> Aplicar a las novedades</Button>
                {borrador.bloqueos.length > 0 && (
                  <Button variant="outline" onClick={() => void aplicar(true)} disabled={ocupado || desactualizada || sinDecidir.length > 0} title="Los empleados con bloqueos quedan sin importe y la corrida lo registra">
                    Aplicar solo lo calculable ({empleadosBloqueados.size} {empleadosBloqueados.size === 1 ? 'empleado queda' : 'empleados quedan'} afuera)
                  </Button>
                )}
                <Button variant="outline" onClick={() => void descartar()} disabled={ocupado}><Trash2 className="size-3.5" /> Descartar</Button>
              </>
            )}
          </div>

          {mensaje && <p role="status" className={mensaje.tipo === 'ok' ? 'text-xs text-emerald-700' : 'text-xs text-red-700'}>{mensaje.texto}</p>}
          {erroresConfig.length > 0 && (
            <div role="alert" className="space-y-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <p className="font-medium">Error de configuración de las reglas</p>
              <ul className="list-disc pl-5 text-xs">{erroresConfig.map((e, i) => <li key={i}><code className="font-mono">{e.codigo}</code> · {e.mensaje}</li>)}</ul>
            </div>
          )}
          {desactualizada && (
            <p role="alert" className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertTriangle className="size-4" aria-hidden /> Cambiaron datos (novedades, atributos, historia o reglas) desde que se calculó este borrador. Volvé a calcular antes de aplicar.
            </p>
          )}

          {vista && (
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3 lg:grid-cols-6" data-resumen-corrida>
              <Dato t="Importes calculados" v={vista.resultados.length} />
              <Dato t="A escribir en novedades" v={salidas.length} />
              <Dato t="Bloqueos" v={vista.bloqueos.length} mal={vista.bloqueos.length > 0} />
              <Dato t="Conflictos" v={vista.conflictos.length} mal={vista.estado === 'borrador' && sinDecidir.length > 0} />
              <Dato t="Avisos" v={vista.avisos.filter((a) => a.severidad !== 'info').length} />
              <Dato t="Reglas sin aplicar (condición)" v={vista.noAplica} />
            </div>
          )}
          {vista?.estado === 'aplicada' && vista.aplicacion && (
            <p className="text-xs text-slate-600">
              Aplicada {new Date(vista.aplicacion.en).toLocaleString('es-AR')} por {vista.aplicacion.usuario}{vista.aplicacion.parcial ? ' · parcial' : ''}: {vista.aplicacion.escritos.length} importes escritos
              {vista.aplicacion.retirados.length > 0 && `, ${vista.aplicacion.retirados.length} retirados`}{vista.aplicacion.excluidosPorBloqueo.length > 0 && `, ${vista.aplicacion.excluidosPorBloqueo.length} empleados excluidos por bloqueo`}. Evento <code className="font-mono">calculo_aplicado</code> registrado.
            </p>
          )}
        </CardContent>
      </Card>

      {borrador && borrador.conflictos.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Hand className="size-4" /> Conflictos: carga manual contra cálculo</CardTitle>
            <CardDescription>El concepto ya tiene un valor que no escribió la última corrida aplicada. Es bloqueante: elegí cuál gana. La decisión queda registrada.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-slate-100 text-sm">
              {borrador.conflictos.map((c) => {
                const dec = borrador.decisiones.find((x) => x.employeeId === c.employeeId && x.concepto === c.concepto)
                return (
                  <li key={c.employeeId + c.concepto} className="flex flex-wrap items-center gap-2 py-2">
                    <span className="min-w-48 font-medium">{nombreDe(c.employeeId)}</span>
                    <code className="font-mono text-xs">{c.concepto}</code>
                    <span className="text-xs text-slate-600">a mano: <strong className="tabular-nums">{money(c.valorManual)}</strong> ({c.origenManual}) · cálculo: <strong className="tabular-nums">{money(c.valorCalculo)}</strong></span>
                    <span className="ml-auto flex items-center gap-2">
                      {dec && <Badge variant="verde">Gana {dec.elegido === 'manual' ? 'lo manual' : 'el cálculo'}</Badge>}
                      <Button size="sm" variant={dec?.elegido === 'manual' ? 'default' : 'outline'} disabled={ocupado} onClick={() => void decidir(c.employeeId, c.concepto, 'manual')}>Gana lo manual</Button>
                      <Button size="sm" variant={dec?.elegido === 'calculo' ? 'default' : 'outline'} disabled={ocupado} onClick={() => void decidir(c.employeeId, c.concepto, 'calculo')}>Gana el cálculo</Button>
                    </span>
                  </li>
                )
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      {vista && vista.bloqueos.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-red-800">Bloqueos ({vista.bloqueos.length})</CardTitle>
            <CardDescription>Una variable que falta nunca vale 0: frena ese importe y dice cuál es. Se resuelve cargando el dato (atributos por la planilla, historia en Histórico) y volviendo a calcular.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500"><tr><th className="px-2 py-1.5 font-medium">Empleado</th><th className="px-2 py-1.5 font-medium">Regla</th><th className="px-2 py-1.5 font-medium">Variable</th><th className="px-2 py-1.5 font-medium">Qué pasa</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {vista.bloqueos.slice(0, 40).map((b, i) => (
                  <tr key={i}>
                    <td className="px-2 py-1 whitespace-nowrap">{nombreDe(b.employeeId)}</td>
                    <td className="px-2 py-1 font-mono">{b.regla}</td>
                    <td className="px-2 py-1 font-mono">{b.variable ?? b.concepto ?? '—'}</td>
                    <td className="px-2 py-1"><Badge variant="rojo" className="mr-1">{b.codigo}</Badge>{b.mensaje}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {vista.bloqueos.length > 40 && <p className="mt-2 text-xs text-slate-500">… y {vista.bloqueos.length - 40} más.</p>}
          </CardContent>
        </Card>
      )}

      {vista && vista.avisos.length > 0 && <Avisos corrida={vista} nombreDe={nombreDe} />}

      <Card>
        <CardHeader>
          <CardTitle>Importes y traza</CardTitle>
          <CardDescription>{vista ? `${filas.length} de ${vista.resultados.length} importes de ${vista.id}. Abrí una fila para ver por qué da ese número.` : 'Calculá para ver los importes.'}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {!vista ? (
            <p className="text-sm text-slate-500">Todavía no hay una corrida. Tocá <strong>Calcular (borrador)</strong>.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <label className="space-y-1 text-xs text-slate-600">
                  <span className="block font-medium">Regla</span>
                  <select aria-label="Regla" value={filtroRegla} onChange={(e) => { setFiltroRegla(e.target.value); setMostrar(FILAS_TABLA) }} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                    <option value="">Todas</option>
                    {reglasEnCorrida.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </label>
                <label className="space-y-1 text-xs text-slate-600">
                  <span className="block font-medium">Buscar</span>
                  <input aria-label="Buscar empleado" value={busqueda} onChange={(e) => { setBusqueda(e.target.value); setMostrar(FILAS_TABLA) }} placeholder="Nombre o legajo" className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" />
                </label>
              </div>
              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr><th className="w-6 px-2 py-1.5" /><th className="px-2 py-1.5 font-medium">Legajo</th><th className="px-2 py-1.5 font-medium">Empleado</th><th className="px-2 py-1.5 font-medium">Regla</th><th className="px-2 py-1.5 text-right font-medium">Importe</th><th className="px-2 py-1.5 font-medium">Va a</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filas.slice(0, mostrar).map((r) => {
                      const abierta = abiertas.has(r.trazaId)
                      const traza = trazaPorId.get(r.trazaId)
                      const e = porEmpleado.get(r.employeeId)
                      return (
                        <Fragment key={r.trazaId}>
                          <tr className="hover:bg-slate-50">
                            <td className="px-2 py-1">
                              <button type="button" aria-expanded={abierta} aria-label={`Traza de ${nombreDe(r.employeeId)} · ${r.regla}`} className="text-slate-500 hover:text-slate-800" onClick={() => setAbiertas((s) => { const n = new Set(s); if (n.has(r.trazaId)) n.delete(r.trazaId); else n.add(r.trazaId); return n })}>
                                {abierta ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                              </button>
                            </td>
                            <td className="px-2 py-1 tabular-nums">{e?.legajoDestino}</td>
                            <td className="px-2 py-1 whitespace-nowrap">{nombreDe(r.employeeId)}</td>
                            <td className="px-2 py-1 font-mono">{r.regla}</td>
                            <td className="px-2 py-1 text-right font-medium tabular-nums">{money(r.valor)}</td>
                            <td className="px-2 py-1">{r.conceptoSalida ? <code className="font-mono">{r.conceptoSalida}</code> : <span className="text-slate-400">auxiliar</span>}</td>
                          </tr>
                          {abierta && traza && <tr><td /><td colSpan={5} className="px-2 pb-2"><TrazaDetalle traza={traza} /></td></tr>}
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {filas.length > mostrar && <Button variant="outline" size="sm" onClick={() => setMostrar((m) => m + FILAS_TABLA)}>Mostrar más ({filas.length - mostrar} restantes)</Button>}
            </>
          )}
        </CardContent>
      </Card>

      <PanelReglas d={d} />

      <ProvocarConflicto d={d} onMensaje={setMensaje} />

      <Historial d={d} />
    </div>
  )
}

function Dato({ t, v, mal }: { t: string; v: number; mal?: boolean }) {
  return (
    <div className={`rounded-md border px-2 py-1.5 ${mal ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-slate-50'}`}>
      <p className="text-[10px] text-slate-500">{t}</p>
      <p className={`text-lg font-semibold tabular-nums ${mal ? 'text-red-700' : 'text-slate-900'}`}>{v}</p>
    </div>
  )
}

function Avisos({ corrida, nombreDe }: { corrida: CorridaCalculo; nombreDe: (id: string) => string }) {
  const [verInfo, setVerInfo] = useState(true)
  const avisos = corrida.avisos.filter((a) => verInfo || a.severidad !== 'info')
  return (
    <Card>
      <CardHeader>
        <CardTitle>Avisos ({corrida.avisos.length})</CardTitle>
        <CardDescription>Un ingreso reciente con menos de 6 meses de historia <strong>no es</strong> un archivo faltante: se calcula con los meses que tuvo y la traza lo dice.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <ul className="space-y-1 text-xs">
          {avisos.slice(0, 20).map((a, i) => (
            <li key={i} className="flex flex-wrap items-start gap-2">
              <Badge variant={a.severidad === 'info' ? 'outline' : 'ambar'}>{a.codigo}</Badge>
              <span className="min-w-0 flex-1">{a.employeeId ? <><strong>{nombreDe(a.employeeId)}</strong>: </> : null}{a.mensaje}</span>
            </li>
          ))}
        </ul>
        {avisos.length > 20 && <p className="text-xs text-slate-500">… y {avisos.length - 20} más.</p>}
        <button type="button" className="text-xs text-slate-500 underline" onClick={() => setVerInfo((v) => !v)}>{verInfo ? 'Ocultar las notas informativas' : 'Mostrar también las notas informativas'}</button>
      </CardContent>
    </Card>
  )
}

/** Atajo del boceto: carga a mano un importe en un concepto de salida para ver el conflicto entre carga manual y cálculo. */
function ProvocarConflicto({ d, onMensaje }: { d: ReturnType<typeof useCalculo>; onMensaje: (m: Mensaje) => void }) {
  const conHe = useMemo(() => {
    const ids = new Set(d.novedades.filter((n) => n.concepto === 'HE_50' && n.valor > 0).map((n) => n.employeeId))
    return d.empleados.filter((e) => ids.has(e.id))
  }, [d.novedades, d.empleados])
  const [emp, setEmp] = useState('')
  const elegido = emp || conHe[0]?.id || ''
  async function cargar() {
    const r = await cargarNovedadAMano(puertosCalculo, { companyId, periodo, employeeId: elegido, concepto: 'HE_50_IMP', valor: 1 })
    onMensaje(r.ok ? { tipo: 'ok', texto: 'Se cargó a mano HE_50_IMP = 1,00 (como si alguien lo hubiera tipeado). Volvé a calcular: el borrador va a marcar el conflicto.' } : { tipo: 'error', texto: 'No se pudo cargar.' })
  }
  return (
    <details className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium text-slate-800">Probar el conflicto entre carga manual y cálculo (atajo del boceto)</summary>
      <div className="mt-3 flex flex-wrap items-end gap-3 text-xs text-slate-600">
        <label className="space-y-1">
          <span className="block font-medium">Empleado con horas extra al 50 %</span>
          <select aria-label="Empleado para el conflicto" value={elegido} onChange={(e) => setEmp(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
            {conHe.map((e) => <option key={e.id} value={e.id}>{e.legajoDestino} · {e.apellidoNombre}</option>)}
          </select>
        </label>
        <Button variant="outline" size="sm" onClick={() => void cargar()} disabled={!elegido}>Cargar a mano HE_50_IMP = 1,00</Button>
        <p className="basis-full text-slate-500">Después tocá <strong>Calcular</strong>: aparece el conflicto y no se puede aplicar hasta elegir quién gana.</p>
      </div>
    </details>
  )
}

function Historial({ d }: { d: ReturnType<typeof useCalculo> }) {
  const corridas = [...d.corridas].sort((a, b) => (a.creadaEn < b.creadaEn ? 1 : -1))
  const eventos = [...d.eventos].reverse().slice(0, 10)
  return (
    <Card>
      <CardHeader>
        <CardTitle>Corridas y eventos</CardTitle>
        <CardDescription>Se guardan las últimas 10 corridas por período. Los eventos dejan constancia de quién aplicó, descartó o decidió.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 lg:grid-cols-2">
        <ul className="space-y-1 text-xs">
          {corridas.length === 0 && <li className="text-slate-500">Sin corridas.</li>}
          {corridas.slice(0, 10).map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2">
              <code className="font-mono">{c.id}</code>
              <Badge variant={c.estado === 'aplicada' ? 'verde' : c.estado === 'borrador' ? 'ambar' : 'outline'}>{c.estado}</Badge>
              <span className="text-slate-500">{c.resultados.length} importes · {c.bloqueos.length} bloqueos</span>
            </li>
          ))}
        </ul>
        <ul className="space-y-1 text-xs">
          {eventos.length === 0 && <li className="text-slate-500">Sin eventos.</li>}
          {eventos.map((e, i) => (
            <li key={i}><code className="font-mono">{e.tipo}</code> <span className="text-slate-500">· {e.detalle}</span></li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
