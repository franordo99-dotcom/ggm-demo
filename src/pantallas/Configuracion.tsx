import { useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, Upload } from 'lucide-react'
import { fixture, repo, reloj } from '../datos/store'
import { useConfig } from '../datos/useConfig'
import { descargar } from '../descargas'
import { cn } from '../lib-utils'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'
import { resolverHerencia } from '../../packages/nucleo/src/casa/herencia'
import {
  crearEventoPlanilla, estadoPlanilla, exportarPlanilla, importarPlanilla, planillaABytes, type ResultadoImportacion,
} from '../../packages/nucleo/src/casa/planilla'
import { escribirTablas } from '../../packages/nucleo/src/destinos/comun/xlsx-io'
import { MIME_XLSX } from '../../packages/nucleo/src/destinos/holistor'

const USUARIO_DEMO = 'estudio@ggm.demo'
const TABS = ['Planilla de mapeos', 'Herencia casa → empresa', 'Esquemas'] as const
type Tab = (typeof TABS)[number]

interface Cargada {
  nombre: string
  bytes: Uint8Array
  resultado: ResultadoImportacion
}

const f = (v: string | number | null) => (v === null || v === '' ? '—' : String(v))

export function Configuracion() {
  const [tab, setTab] = useState<Tab>('Planilla de mapeos')
  return (
    <div className="space-y-4" data-pantalla="/configuracion">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold text-slate-900">Configuración de esquema y mapeos</h1>
        <Badge variant="ambar">Parcial · D3</Badge>
      </div>
      <p className="text-sm text-slate-500">
        Mapeos de concepto (código de Holistor, campo, etiqueta y orden de la plantilla), exportables e importables en una planilla Excel, con la herencia casa → empresa. Los esquemas con vista previa llegan en D7.
      </p>
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={cn('-mb-px border-b-2 px-3 py-1.5 text-sm', tab === t ? 'border-amber-500 font-medium text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800')}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Planilla de mapeos' && <Planilla />}
      {tab === 'Herencia casa → empresa' && <Herencia />}
      {tab === 'Esquemas' && (
        <Card>
          <CardContent className="py-10 text-center text-sm text-slate-500">
            Esquemas y versiones (HOLISTOR_WEB_XLSX, TXT40, TXT38) con vista previa: llegan en D7. Hoy se pueden ver y probar en <a className="text-amber-700 underline" href="#/holistor">Holistor</a>.
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function Planilla() {
  const d = useConfig()
  const entrada = useRef<HTMLInputElement>(null)
  const [cargada, setCargada] = useState<Cargada | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const estado = useMemo(() => estadoPlanilla(d.mapeos, d.empleados, d.atributos), [d.mapeos, d.empleados, d.atributos])
  const contexto = useMemo(() => ({ empresaCuit: fixture.empresa.cuit, conceptos: d.conceptos, actual: estado }), [d.conceptos, estado])
  const exportada = useMemo(() => exportarPlanilla({ empresaCuit: fixture.empresa.cuit, conceptos: d.conceptos, estado }), [d.conceptos, estado])

  const cargar = (nombre: string, bytes: Uint8Array) => {
    setAviso(null)
    setCargada({ nombre, bytes, resultado: importarPlanilla(bytes, contexto) })
  }

  async function alElegir(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (archivo) cargar(archivo.name, new Uint8Array(await archivo.arrayBuffer()))
  }

  // Ejemplos para probar sin editar el Excel a mano: parten de la planilla exportada hoy.
  function ejemplo(nombre: string, cambiar: (h: Record<string, { encabezados: string[]; filas: Array<Array<string | number | null>> }>) => void) {
    const h = structuredClone(Object.fromEntries(exportada.hojas.map((x) => [x.nombre, x.tabla])))
    cambiar(h)
    cargar(nombre, escribirTablas(Object.entries(h).map(([n, tabla]) => ({ nombre: n, tabla }))))
  }
  const fila = (h: Parameters<Parameters<typeof ejemplo>[1]>[0], concepto: string) => h.conceptos.filas.find((x) => x[1] === concepto)!

  async function confirmar() {
    if (!cargada || !cargada.resultado.ok) return
    const r = cargada.resultado
    await repo.aplicarPlanilla(fixture.empresa.id, r.estadoNuevo, crearEventoPlanilla(r, USUARIO_DEMO, cargada.nombre, reloj))
    setCargada(null)
    setAviso(`Planilla aplicada: ${r.resumen.altas} alta(s) y ${r.resumen.cambios} cambio(s). Quedó el evento con usuario y sha256.`)
  }

  const r = cargada?.resultado
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Planilla de mapeos</CardTitle>
          <CardDescription>
            Tres hojas: <code className="font-mono">conceptos</code>, <code className="font-mono">legajos</code> y <code className="font-mono">atributos</code>. Nunca lleva CUIL ni nombres. Importar es un upsert: lo que el archivo no menciona no se toca.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => descargar({ nombre: `PLANILLA_MAPEOS_${fixture.empresa.cuit.replace(/\D/g, '')}.xlsx`, mime: MIME_XLSX, bytes: planillaABytes(exportada) })}>
              <Download className="size-3.5" /> Descargar planilla prellenada
            </Button>
            <Button variant="outline" onClick={() => entrada.current?.click()}><Upload className="size-3.5" /> Importar planilla…</Button>
            <input ref={entrada} type="file" accept=".xlsx" className="hidden" aria-label="Archivo de planilla" onChange={(e) => void alElegir(e)} />
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <span className="font-medium">Probar sin editar el Excel:</span>{' '}
            <button className="text-amber-700 underline" onClick={() => ejemplo('ejemplo-sin-cambios.xlsx', () => {})}>la misma planilla (idempotente)</button> ·{' '}
            <button className="text-amber-700 underline" onClick={() => ejemplo('ejemplo-cambio-valido.xlsx', (h) => { const x = fila(h, 'COMISION'); x[5] = 'Comisiones del mes'; x[7] = '007001' })}>cambiar código y etiqueta de COMISION</button> ·{' '}
            <button className="text-amber-700 underline" onClick={() => ejemplo('ejemplo-empresa-pisa-casa.xlsx', (h) => { h.conceptos.filas.push([fixture.empresa.cuit, 'HE_100', 'Horas extra 100 %', 'horas', 'destino', 'Hs. extras 100 % (GGM)', 20, '002150', 'cantidad', 'ninguna']) })}>la empresa pisa a la casa (HE_100)</button> ·{' '}
            <button className="text-amber-700 underline" onClick={() => ejemplo('ejemplo-codigo-duplicado.xlsx', (h) => { fila(h, 'COMISION')[7] = '007001'; fila(h, 'HE_100')[7] = '002000' })}>código duplicado (rechaza todo)</button> ·{' '}
            <button className="text-amber-700 underline" onClick={() => ejemplo('ejemplo-con-cuil.xlsx', (h) => { h.legajos.encabezados.push('cuil'); h.legajos.filas.forEach((x, i) => x.push(fixture.empleados[i]?.cuil ?? null)) })}>trae una columna CUIL</button>
          </div>
          {aviso && <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{aviso}</p>}
        </CardContent>
      </Card>

      {cargada && r && (
        <Card data-testid="previsualizacion">
          <CardHeader>
            <CardTitle>Previsualización · {cargada.nombre}</CardTitle>
            <CardDescription>sha256 <code className="font-mono">{r.sha256.slice(0, 16)}…</code></CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {!r.ok ? (
              <>
                <p className="flex items-center gap-2 text-sm font-medium text-red-700"><AlertTriangle className="size-4" /> Archivo rechazado: no se aplicó nada ({r.errores.length} error{r.errores.length === 1 ? '' : 'es'}).</p>
                <ul className="space-y-1 text-sm">
                  {r.errores.map((e, i) => (
                    <li key={i} className="rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-red-900">
                      <code className="font-mono text-xs">{e.codigo}</code> · {e.hoja}{e.fila ? ` fila ${e.fila}` : ''}: {e.mensaje}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <p className="flex items-center gap-2 text-sm font-medium text-emerald-700"><CheckCircle2 className="size-4" />
                  {r.sinCambios ? 'Sin cambios: la planilla coincide con lo configurado.' : `${r.resumen.altas} alta(s) y ${r.resumen.cambios} cambio(s) · ${r.resumen.iguales} igual(es).`}
                </p>
                {r.avisos.map((a, i) => <p key={i} className="text-xs text-amber-800">⚠ {a}</p>)}
                {r.diff.some((x) => x.tipo !== 'igual') && (
                  <table className="w-full text-left text-xs">
                    <thead className="text-slate-500"><tr><th className="py-1 pr-3">Hoja</th><th className="pr-3">Clave</th><th className="pr-3">Tipo</th><th>Diferencias</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {r.diff.filter((x) => x.tipo !== 'igual').map((x, i) => (
                        <tr key={i} className="align-top">
                          <td className="py-1 pr-3">{x.hoja}</td>
                          <td className="pr-3 font-mono">{x.clave}</td>
                          <td className="pr-3">{x.tipo === 'alta' ? <Badge variant="verde">Alta</Badge> : <Badge variant="ambar">Cambio</Badge>}</td>
                          <td>{x.campos.filter((c) => !(x.tipo === 'alta' && c.despues === null)).map((c) => <div key={c.campo}><span className="text-slate-500">{c.campo}:</span> {x.tipo === 'alta' ? f(c.despues) : `${f(c.antes)} → ${f(c.despues)}`}</div>)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <div className="flex gap-2">
                  <Button onClick={() => void confirmar()} disabled={r.sinCambios}>Confirmar importación</Button>
                  <Button variant="outline" onClick={() => setCargada(null)}>Descartar</Button>
                </div>
              </>
            )}
            {!r.ok && <Button variant="outline" onClick={() => setCargada(null)}>Cerrar</Button>}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Importaciones confirmadas</CardTitle><CardDescription>Cada una deja un evento con usuario, archivo y sha256.</CardDescription></CardHeader>
        <CardContent>
          {d.eventos.length === 0 ? <p className="text-sm text-slate-500">Todavía no se importó ninguna planilla.</p> : (
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500"><tr><th className="py-1 pr-3">Cuándo</th><th className="pr-3">Usuario</th><th className="pr-3">Archivo</th><th className="pr-3">Cambios</th><th>sha256</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {[...d.eventos].reverse().map((e, i) => (
                  <tr key={i}><td className="py-1 pr-3">{e.instante.replace('T', ' ').slice(0, 19)}</td><td className="pr-3">{e.usuario}</td><td className="pr-3">{e.archivo}</td><td className="pr-3">{e.resumen.altas} altas · {e.resumen.cambios} cambios</td><td className="font-mono">{e.sha256.slice(0, 12)}…</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function Herencia() {
  const d = useConfig()
  const filas = useMemo(() => {
    const ef = new Map(resolverHerencia(d.mapeos, fixture.empresa.cuit).map((x) => [x.mapeo.concepto, x]))
    return d.conceptos.map((c) => ({ c, x: ef.get(c.codigo) ?? null }))
  }, [d.mapeos, d.conceptos])
  const celda = (m: { codigoHolistor: string | null; etiquetaEstudio: string | null; orden: number | null } | null | undefined) =>
    m ? <span>{m.codigoHolistor ?? 'sin código'} · {f(m.etiquetaEstudio)} · orden {f(m.orden)}</span> : <span className="text-slate-400">—</span>
  const casa = (concepto: string) => d.mapeos.find((m) => m.concepto === concepto && m.empresaCuit === null)
  const emp = (concepto: string) => d.mapeos.find((m) => m.concepto === concepto && m.empresaCuit === fixture.empresa.cuit)
  return (
    <Card>
      <CardHeader>
        <CardTitle>Herencia casa → empresa</CardTitle>
        <CardDescription>Para cada concepto rige la fila de la empresa si existe; si no, la de la casa. La fila de la empresa reemplaza a la de la casa entera. Para ver un caso, importá "la empresa pisa a la casa (HE_100)".</CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-500"><tr><th className="py-1 pr-3">Concepto</th><th className="pr-3">Casa</th><th className="pr-3">Empresa</th><th>Rige</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {filas.map(({ c, x }) => (
              <tr key={c.codigo}>
                <td className="py-1.5 pr-3 font-mono">{c.codigo}</td>
                <td className="pr-3">{celda(casa(c.codigo))}</td>
                <td className="pr-3">{celda(emp(c.codigo))}</td>
                <td>{x ? (x.fuente === 'empresa' ? <Badge variant="ambar">Empresa{x.pisa ? ' (pisa a la casa)' : ''}</Badge> : <Badge variant="verde">Casa</Badge>) : <Badge>Sin mapeo</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}
