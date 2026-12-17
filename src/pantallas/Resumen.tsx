import { useState } from 'react'
import { Download } from 'lucide-react'
import { useContextoEmision } from '../datos/useEmision'
import { descargar } from '../descargas'
import { hrefDe } from '../router'
import { cn } from '../lib-utils'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'
import { escribirTablas } from '../../packages/nucleo/src/destinos/comun/xlsx-io'
import { MIME_XLSX } from '../../packages/nucleo/src/destinos/holistor'
import { HOJAS_RESUMEN } from '../../packages/nucleo/src/emision'

const FILAS_TABLA = 25
const NOTAS: Record<string, string> = {
  Control: 'Por legajo × concepto: código Holistor, etiqueta del estudio, campo, valor legible, valor emitido y origen.',
  'Cálculos': 'Por empleado y regla: la fórmula, cada variable con su valor y su fuente, y el resultado. Es el "por qué llegué a tal número".',
  Totales: 'Por concepto y por sucursal.',
  Diferencias: 'Contra la emisión anterior de la misma unidad: nuevos, cambiados y desaparecidos.',
  Hallazgos: 'Avisos de la emisión, instrucciones, bloqueantes resueltos y novedades que volvieron a la Mensual.',
  Metadatos: 'Unidad de emisión, esquema y versión, sha256 del archivo, usuario y fecha.',
}

export function Resumen() {
  const ctx = useContextoEmision()
  const [elegida, setElegida] = useState('')
  const [hoja, setHoja] = useState<string>(HOJAS_RESUMEN[0])
  const [mostrar, setMostrar] = useState(FILAS_TABLA)

  if (!ctx) return <p className="text-sm text-slate-500">Leyendo emisiones…</p>
  const conResumen = [...ctx.emisiones].filter((e) => e.resumen).sort((a, b) => (a.creadaEn < b.creadaEn ? 1 : a.creadaEn > b.creadaEn ? -1 : b.id.localeCompare(a.id)))
  const emision = conResumen.find((e) => e.id === elegida) ?? conResumen[0]
  const tabla = emision?.resumen?.find((h) => h.nombre === hoja)?.tabla

  function bajar() {
    if (!emision?.resumen) return
    const bytes = escribirTablas(emision.resumen)
    descargar({ nombre: `RESUMEN_${emision.nombreArchivo.replace(/\.[^.]+$/, '')}.xlsx`, mime: MIME_XLSX, bytes })
  }

  return (
    <div className="space-y-4" data-pantalla="/resumen">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold text-slate-900">Resumen de control</h1>
        <Badge variant="verde">D6 · listo</Badge>
      </div>
      <p className="text-sm text-slate-500">El cuadro que acompaña a cada emisión, con 6 hojas. Solo se conserva el de la emisión vigente de cada unidad; el de una reemplazada se suelta.</p>

      {!emision ? (
        <Card><CardContent className="py-8 text-center text-sm text-slate-500">Todavía no hay emisiones. Generá una en <a className="text-amber-700 underline" href={hrefDe('/emision')}>Emisión</a>.</CardContent></Card>
      ) : (
        <>
          <Card>
            <CardHeader><CardTitle>Emisión</CardTitle><CardDescription>{emision.nombreArchivo}</CardDescription></CardHeader>
            <CardContent className="flex flex-wrap items-end gap-3">
              <label className="space-y-1 text-xs text-slate-600">
                <span className="block font-medium">Emisión vigente</span>
                <select aria-label="Emisión" value={emision.id} onChange={(e) => { setElegida(e.target.value); setMostrar(FILAS_TABLA) }} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                  {conResumen.map((e) => <option key={e.id} value={e.id}>{e.unidad.liquidacion.descripcion} · {e.unidad.filtro.sucursales?.join('+') || 'todas'} · n.º {e.version ?? '—'}</option>)}
                </select>
              </label>
              <Button variant="outline" onClick={bajar}><Download className="size-3.5" /> Descargar resumen (.xlsx)</Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div role="tablist" aria-label="Hojas del resumen" className="flex flex-wrap gap-1">
                {HOJAS_RESUMEN.map((h) => (
                  <button key={h} role="tab" aria-selected={h === hoja} onClick={() => { setHoja(h); setMostrar(FILAS_TABLA) }}
                    className={cn('rounded-md px-2.5 py-1 text-sm', h === hoja ? 'bg-accent font-medium text-accent-foreground' : 'text-slate-600 hover:bg-muted')}>{h}</button>
                ))}
              </div>
              <CardDescription>{NOTAS[hoja]}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {tabla && (
                <>
                  <div className="overflow-x-auto rounded-md border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500"><tr>{tabla.encabezados.map((h) => <th key={h} className="px-2 py-1.5 font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
                      <tbody className="divide-y divide-slate-100">
                        {tabla.filas.slice(0, mostrar).map((f, i) => <tr key={i}>{f.map((c, j) => <td key={j} className="max-w-md px-2 py-1 align-top">{c === null ? '' : String(c)}</td>)}</tr>)}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-xs text-slate-500">{tabla.filas.length} fila(s)</p>
                  {tabla.filas.length > mostrar && <Button variant="outline" size="sm" onClick={() => setMostrar((m) => m + FILAS_TABLA)}>Mostrar más ({tabla.filas.length - mostrar} restantes)</Button>}
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
