import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, FileText, Files } from 'lucide-react'
import { fixture, puertosEmision, useRevisionRepo, USUARIO_DEMO } from '../datos/store'
import { useContextoEmision } from '../datos/useEmision'
import { useConfig } from '../datos/useConfig'
import { descargar } from '../descargas'
import { hrefDe } from '../router'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'
import { claveEsquema, ordenarParaSelector, useEsquemas } from '../datos/useEsquemas'
import type { Hallazgo } from '../../packages/nucleo/src/destinos/tipos'
import { emitir, emitirPorSucursal, prepararUnidad, sucursalesConFilas, type EmisionGenerada, type Preparacion, type PoliticaReproceso } from '../../packages/nucleo/src/emision'

const C = fixture.empresa.id
const P = fixture.periodo
// ARCH §4.1: el camino principal es el xlsx; el ancho fijo (txt40) es la alternativa. El txt38 de escritorio se prueba en /holistor.
const POLITICAS: Array<{ id: PoliticaReproceso; titulo: string; nota: string }> = [
  { id: 'avisar', titulo: 'Avisar (por defecto)', nota: 'Los conceptos que ya no vienen se avisan con un aviso fuerte; Holistor no toca lo que no viene en el archivo, así que el valor anterior seguiría cargado.' },
  { id: 'emitir_en_cero', titulo: 'Emitir en cero', nota: 'Los conceptos que desaparecieron viajan con valor 0 para pisar el anterior.' },
  { id: 'instruir_borrado', titulo: 'Instruir borrado', nota: 'No se emiten; el resumen lista qué borrar a mano en Holistor. En el camino xlsx no está documentado cómo reprocesa Holistor (P-07).' },
]
const SELECT = 'w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm'
const TOPE = 8
const CADA = '__cada'

interface Resultado {
  etiqueta: string
  generada: EmisionGenerada | null
  bloqueada: Preparacion | null
}

export function Emision() {
  useRevisionRepo()
  const ctx = useContextoEmision()
  const cfg = useConfig()
  const [liq, setLiq] = useState('')
  const [suc, setSuc] = useState('')
  const [claveSel, setClaveSel] = useState('')
  const { esquemas } = useEsquemas()
  const ESQUEMAS = useMemo(() => ordenarParaSelector(esquemas.filter((e) => e.nombre !== 'HOLISTOR_WIN_TXT38')), [esquemas])
  const [reproceso, setReproceso] = useState<PoliticaReproceso>('avisar')
  const [resultados, setResultados] = useState<Resultado[]>([])
  const [verTodo, setVerTodo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const esquema = ESQUEMAS.find((e) => claveEsquema(e) === claveSel) ?? ESQUEMAS[0]
  const nombres = useMemo(() => new Map(cfg.empleados.map((e) => [e.id, `${e.legajoDestino ?? e.legajoInterno} · ${e.apellidoNombre}`])), [cfg.empleados])

  const liquidacionId = liq && ctx?.liquidaciones.some((l) => l.id === liq) ? liq : ctx?.reparto.mensualId ?? ''
  const prep = useMemo(() => {
    if (!ctx || !liquidacionId || suc === CADA) return null
    try { return prepararUnidad(ctx, { liquidacionId, sucursales: suc ? [suc] : [], esquema, reproceso }) } catch { return null }
  }, [ctx, liquidacionId, suc, esquema, reproceso])
  const porSucursal = useMemo(() => {
    if (!ctx || !liquidacionId || suc !== CADA) return []
    return sucursalesConFilas(ctx, liquidacionId).map((s) => ({ sucursal: s, prep: prepararUnidad(ctx, { liquidacionId, sucursales: [s], esquema, reproceso }) }))
  }, [ctx, liquidacionId, suc, esquema, reproceso])

  if (!ctx) return <p className="text-sm text-slate-500">Leyendo el período…</p>
  const liqActual = ctx.liquidaciones.find((l) => l.id === liquidacionId)
  const nombre = (h: Hallazgo) => (h.employeeId ? `${nombres.get(h.employeeId) ?? h.employeeId}: ` : '')

  async function generar() {
    if (ocupado) return
    setOcupado(true)
    setError(null)
    try {
      if (suc === CADA) {
        const r = await emitirPorSucursal(puertosEmision, { companyId: C, periodo: P, usuario: USUARIO_DEMO, liquidacionId, esquema, reproceso })
        setResultados(r.map((x) => ({ etiqueta: `Sucursal ${x.sucursal}`, generada: x.resultado.ok ? x.resultado.generada : null, bloqueada: x.resultado.ok ? null : x.resultado.preparacion })))
      } else {
        const r = await emitir(puertosEmision, { companyId: C, periodo: P, usuario: USUARIO_DEMO, liquidacionId, sucursales: suc ? [suc] : [], esquema, reproceso })
        setResultados([{ etiqueta: suc ? `Sucursal ${suc}` : 'Todas las sucursales', generada: r.ok ? r.generada : null, bloqueada: r.ok ? null : r.preparacion }])
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setOcupado(false)
    }
  }

  const bloqueada = suc === CADA ? porSucursal.length === 0 || porSucursal.every((x) => x.prep.bloqueada) : prep === null || prep.bloqueada
  const mostrar = prep ?? porSucursal[0]?.prep ?? null
  const bloqueantes = mostrar?.hallazgos.filter((h) => h.severidad === 'bloqueante') ?? []
  const avisos = mostrar?.hallazgos.filter((h) => h.severidad === 'aviso') ?? []
  const vistos = verTodo ? avisos : avisos.slice(0, TOPE)
  const historial = [...ctx.emisiones].sort((a, b) => (a.creadaEn < b.creadaEn ? 1 : a.creadaEn > b.creadaEn ? -1 : b.id.localeCompare(a.id)))

  return (
    <div className="space-y-4" data-pantalla="/emision">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold text-slate-900">Emisión</h1>
        <Badge variant="verde">D6 · listo</Badge>
      </div>
      <p className="text-sm text-slate-500">
        Una emisión es una <strong>unidad</strong>: empresa + período + liquidación + sucursales. Cada emisión es la unidad completa: la anterior de la misma unidad queda <em>reemplazada</em>. Antes de generar se compara contra la anterior y se juntan los hallazgos de nómina, cálculo, reparto y destino.
      </p>

      <Card>
        <CardHeader><CardTitle>Qué emitir</CardTitle><CardDescription>{P} · {fixture.empresa.razonSocial}</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Liquidación</span>
              <select aria-label="Liquidación" value={liquidacionId} onChange={(e) => setLiq(e.target.value)} className={SELECT}>
                {ctx.liquidaciones.map((l) => <option key={l.id} value={l.id}>{l.orden} · {l.descripcion}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Sucursales</span>
              <select aria-label="Sucursales" value={suc} onChange={(e) => setSuc(e.target.value)} className={SELECT}>
                <option value="">Todas (un solo archivo)</option>
                <option value={CADA}>Una por sucursal (un archivo cada una)</option>
                {fixture.sucursales.map((s) => <option key={s.codigo} value={s.codigo}>{s.codigo} · {s.nombre}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Formato</span>
              <select aria-label="Formato" value={claveEsquema(esquema)} onChange={(e) => setClaveSel(e.target.value)} className={SELECT}>
                {ESQUEMAS.map((e) => <option key={claveEsquema(e)} value={claveEsquema(e)}>{e.nombre} v{e.version}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Si algo desaparece de la emisión anterior</span>
              <select aria-label="Política de reproceso" value={reproceso} onChange={(e) => setReproceso(e.target.value as PoliticaReproceso)} className={SELECT}>
                {POLITICAS.map((p) => <option key={p.id} value={p.id}>{p.titulo}</option>)}
              </select>
            </label>
          </div>
          <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">{POLITICAS.find((p) => p.id === reproceso)!.nota}</p>
        </CardContent>
      </Card>

      {suc === CADA ? (
        <Card>
          <CardHeader><CardTitle>Unidades por sucursal</CardTitle><CardDescription>{liqActual?.descripcion}: {porSucursal.length} sucursal(es) con filas. Cada una es independiente.</CardDescription></CardHeader>
          <CardContent>
            {porSucursal.length === 0 && <p className="mb-2 text-xs text-slate-600">Ninguna sucursal tiene filas para esta liquidación: no hay nada que emitir.</p>}
            {porSucursal[0] && <div className="mb-2"><HallazgosVista bloqueantes={porSucursal[0].prep.hallazgos.filter((h) => h.severidad === 'bloqueante' && ctx.globales.includes(h))} avisos={[]} nombre={nombre} /></div>}
            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 text-xs">
              {porSucursal.map(({ sucursal, prep: p }) => (
                <li key={sucursal} className="flex flex-wrap items-center gap-2 px-2 py-1.5">
                  <span className="w-24 font-medium">Sucursal {sucursal}</span>
                  <span className="text-slate-600">{p.filas.length} filas</span>
                  {p.bloqueada ? <Badge variant="rojo">{p.hallazgos.filter((h) => h.severidad === 'bloqueante').length} bloqueante(s)</Badge> : <Badge variant="verde">lista</Badge>}
                  {p.anterior && <Badge variant="ambar">reemisión n.º {p.versionEmision}</Badge>}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : mostrar && (
        <Card>
          <CardHeader>
            <CardTitle>Antes de generar</CardTitle>
            <CardDescription>{mostrar.filas.length} filas para Holistor · {mostrar.lote.empleados.length} empleados en el lote · emisión n.º {mostrar.versionEmision}{mostrar.anterior ? ' (reemplaza a la vigente)' : ' (primera de esta unidad)'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <HallazgosVista bloqueantes={bloqueantes} avisos={vistos} nombre={nombre} />
            {avisos.length > TOPE && <Button variant="outline" size="sm" onClick={() => setVerTodo((v) => !v)}>{verTodo ? 'Mostrar menos' : `Mostrar más (${avisos.length - TOPE} avisos)`}</Button>}
            <DiffVista p={mostrar} nombres={nombres} />
            {mostrar.instrucciones.length > 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <p className="font-medium">Instrucciones para hacer a mano en Holistor</p>
                <ul className="list-disc pl-5">{mostrar.instrucciones.map((t, i) => <li key={i}>{t}</li>)}</ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={bloqueada || ocupado} onClick={() => void generar()}><Files className="size-4" /> {suc === CADA ? 'Generar uno por sucursal' : 'Generar emisión'}</Button>
        {bloqueada && <span className="text-xs text-red-700">No se puede generar mientras haya bloqueantes.</span>}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {resultados.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Emisiones generadas</CardTitle><CardDescription>Se generaron en este navegador. El resumen de control de cada una está en <a className="text-amber-700 underline" href={hrefDe('/resumen')}>Resumen</a>.</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {resultados.map((r, i) => (
              <div key={i} className="space-y-1 rounded-md border border-slate-200 px-3 py-2 text-xs">
                <p className="font-medium">{r.etiqueta}</p>
                {r.generada ? (
                  <>
                    <p className="flex items-center gap-1 text-emerald-700"><CheckCircle2 className="size-3.5" /> Emisión n.º {r.generada.emision.version} · {r.generada.preparacion.filas.length} filas · <code className="font-mono">{r.generada.archivo.nombre}</code></p>
                    <p className="text-slate-500">sha256 <code className="font-mono">{r.generada.archivo.sha256.slice(0, 16)}…</code></p>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => descargar(r.generada!.archivo)}>{r.generada.archivo.mime === 'text/plain' ? <FileText className="size-3.5" /> : <FileSpreadsheet className="size-3.5" />} Archivo para Holistor</Button>
                      <Button size="sm" variant="outline" onClick={() => descargar(r.generada!.resumen)}><Download className="size-3.5" /> Resumen de control</Button>
                      {r.generada.guia && <Button size="sm" variant="outline" onClick={() => descargar(r.generada!.guia!)}><Download className="size-3.5" /> Guía de configuración</Button>}
                    </div>
                  </>
                ) : (
                  <HallazgosVista bloqueantes={r.bloqueada!.hallazgos.filter((h) => h.severidad === 'bloqueante')} avisos={[]} nombre={nombre} />
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Historial de emisiones</CardTitle><CardDescription>Probá una reemisión: emití, después cambiá o borrá una celda en <a className="text-amber-700 underline" href={hrefDe('/carga')}>Carga</a> y volvé a emitir con cada política.</CardDescription></CardHeader>
        <CardContent>
          {historial.length === 0 ? <p className="text-sm text-slate-500">Todavía no se emitió nada en este período.</p> : (
            <div className="overflow-x-auto rounded-md border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500"><tr><th className="px-2 py-1.5 font-medium">N.º</th><th className="px-2 py-1.5 font-medium">Unidad</th><th className="px-2 py-1.5 font-medium">Archivo</th><th className="px-2 py-1.5 text-right font-medium">Filas</th><th className="px-2 py-1.5 font-medium">Estado</th><th className="px-2 py-1.5 font-medium">sha256</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {historial.slice(0, 20).map((e) => (
                    <tr key={e.id}>
                      <td className="px-2 py-1 tabular-nums">{e.version ?? '—'}</td>
                      <td className="px-2 py-1">{e.unidad.liquidacion.descripcion} · {e.unidad.filtro.sucursales?.join('+') || 'todas'}</td>
                      <td className="px-2 py-1 font-mono">{e.nombreArchivo}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{e.filas?.length ?? '—'}</td>
                      <td className="px-2 py-1"><Badge variant={e.estado === 'vigente' ? 'verde' : 'ambar'}>{e.estado}</Badge></td>
                      <td className="px-2 py-1 font-mono">{e.sha256.slice(0, 10)}…</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function HallazgosVista({ bloqueantes, avisos, nombre }: { bloqueantes: Hallazgo[]; avisos: Hallazgo[]; nombre: (h: Hallazgo) => string }) {
  if (bloqueantes.length === 0 && avisos.length === 0) return <p className="flex items-center gap-2 text-emerald-700"><CheckCircle2 className="size-4" /> Sin hallazgos.</p>
  return (
    <div className="space-y-1.5">
      {bloqueantes.slice(0, 12).map((h, i) => <p key={`b${i}`} role="alert" className="flex gap-2 rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-800"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" /><span><strong>{h.codigo}</strong> · {nombre(h)}{h.mensaje}</span></p>)}
      {bloqueantes.length > 12 && <p className="text-xs text-red-700">… y {bloqueantes.length - 12} bloqueantes más.</p>}
      {avisos.map((h, i) => <p key={`a${i}`} className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-900"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" /><span><strong>{h.codigo}</strong> · {nombre(h)}{h.mensaje}</span></p>)}
    </div>
  )
}

function DiffVista({ p, nombres }: { p: Preparacion; nombres: Map<string, string> }) {
  const d = p.diff
  if (!d.hayAnterior) return <p className="text-xs text-slate-500">Primera emisión de esta unidad: no hay una anterior con la que comparar.</p>
  const lista = (titulo: string, filas: typeof d.nuevos) => filas.length > 0 && (
    <details className="text-xs">
      <summary className="cursor-pointer font-medium">{titulo} ({filas.length})</summary>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-600">
        {filas.slice(0, 10).map((f, i) => <li key={i}>{nombres.get(f.employeeId) ?? f.legajo} · {f.concepto}: {f.antes ?? '—'} → {f.despues ?? '—'}</li>)}
        {filas.length > 10 && <li>… y {filas.length - 10} más (están en la hoja Diferencias del resumen)</li>}
      </ul>
    </details>
  )
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-slate-700">Contra la emisión anterior: {d.nuevos.length} nuevos · {d.cambiados.length} cambiados · <span className={d.desaparecidos.length > 0 ? 'text-red-700' : ''}>{d.desaparecidos.length} desaparecidos</span> · {d.iguales} iguales</p>
      {lista('Desaparecidos', d.desaparecidos)}
      {lista('Cambiados', d.cambiados)}
      {lista('Nuevos', d.nuevos)}
    </div>
  )
}
