import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Plus, Trash2 } from 'lucide-react'
import { fixture, repo, useRevisionRepo } from '../datos/store'
import { useContextoEmision } from '../datos/useEmision'
import { useConfig } from '../datos/useConfig'
import { hrefDe } from '../router'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'
import { verificarInvariante } from '../../packages/nucleo/src/emision'
import type { Asignacion, Liquidacion } from '../../packages/nucleo/src/puertos'

const TIPOS: Array<{ tipo: Liquidacion['tipo']; etiqueta: string }> = [
  { tipo: 'vacaciones', etiqueta: 'Vacaciones' },
  { tipo: 'liq_final', etiqueta: 'Liquidación final' },
  { tipo: 'calculo_auxiliar', etiqueta: 'Cálculo auxiliar' },
]
const ETIQUETA_TIPO: Record<string, string> = { mensual: 'Mensual', vacaciones: 'Vacaciones', liq_final: 'Liq. final', calculo_auxiliar: 'Cálculo auxiliar' }
const C = fixture.empresa.id
const P = fixture.periodo
const SELECT = 'w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm'

export function Liquidaciones() {
  useRevisionRepo()
  const ctx = useContextoEmision()
  const cfg = useConfig()
  const [tipoNueva, setTipoNueva] = useState<Liquidacion['tipo']>('vacaciones')
  const [descNueva, setDescNueva] = useState('')
  const [empleado, setEmpleado] = useState('')
  const [concepto, setConcepto] = useState('')
  const [destino, setDestino] = useState('')

  const nombres = useMemo(() => new Map(cfg.empleados.map((e) => [e.id, `${e.legajoDestino ?? e.legajoInterno} · ${e.apellidoNombre}`])), [cfg.empleados])
  const conceptosDe = (id: string) => [...new Set(cfg.novedades.filter((n) => n.employeeId === id).map((n) => n.concepto))].sort()

  if (!ctx) return <p className="text-sm text-slate-500">Leyendo liquidaciones…</p>

  const { reparto, liquidaciones, asignaciones } = ctx
  const invariante = verificarInvariante(ctx.novedades, reparto)
  const idsValidos = new Set(liquidaciones.map((l) => l.id))
  const noMensuales = liquidaciones.filter((l) => l.id !== reparto.mensualId)
  const etiquetaLiq = (id: string) => liquidaciones.find((l) => l.id === id)?.descripcion ?? `${id} (no existe)`
  const total = ctx.novedades.length

  async function agregarLiquidacion() {
    const orden = Math.max(0, ...liquidaciones.map((l) => l.orden)) + 1
    const base = `liq-${tipoNueva === 'liq_final' ? 'final' : tipoNueva === 'calculo_auxiliar' ? 'aux' : 'vac'}-${P}`
    // El id no se reutiliza si alguna asignación (aunque sea huérfana) todavía lo nombra: no revive marcas viejas en silencio.
    const usados = new Set([...liquidaciones.map((l) => l.id), ...asignaciones.map((a) => a.liquidacionId)])
    let id = base
    for (let n = orden; usados.has(id); n++) id = `${base}-${n}`
    const descripcion = descNueva.trim() || TIPOS.find((t) => t.tipo === tipoNueva)!.etiqueta
    await repo.guardarLiquidacion({ id, companyId: C, periodo: P, tipo: tipoNueva, orden, descripcion })
    setDescNueva('')
  }
  async function marcar(a: Asignacion) {
    await repo.marcarAsignacion(C, P, a)
  }

  // Conceptos calculados que quedaron en la Mensual de empleados que ya tienen otras marcas: se ofrecen, no se mueven solos.
  const sugerencias = (() => {
    const mensual = reparto.porLiquidacion.get(reparto.mensualId) ?? []
    const salida: Array<{ employeeId: string; concepto: string; liquidacionId: string }> = []
    const vistos = new Set<string>()
    for (const a of asignaciones.filter((x) => idsValidos.has(x.liquidacionId) && x.liquidacionId !== reparto.mensualId)) {
      for (const n of mensual.filter((x) => x.employeeId === a.employeeId && x.origen === 'calculo')) {
        const k = `${n.employeeId}|${n.concepto}|${a.liquidacionId}`
        if (!vistos.has(k)) { vistos.add(k); salida.push({ employeeId: n.employeeId, concepto: n.concepto, liquidacionId: a.liquidacionId }) }
      }
    }
    return salida
  })()

  return (
    <div className="space-y-4" data-pantalla="/liquidaciones">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold text-slate-900">Liquidaciones del período</h1>
        <Badge variant="verde">D6 · listo</Badge>
      </div>
      <p className="text-sm text-slate-500">
        Toda novedad va a la <strong>Mensual</strong>. Solo va a otra liquidación (Vacaciones, Liq. final…) si alguien la marca: acá o en la grilla de{' '}
        <a className="text-amber-700 underline" href={hrefDe('/carga')}>Carga</a>. Un mismo concepto de un mismo empleado no puede ir a dos liquidaciones, y ninguna novedad queda sin liquidación.
      </p>

      <Card>
        <CardHeader>
          <CardTitle>Invariante del reparto</CardTitle>
          <CardDescription>Cada empleado × concepto está en exactamente una liquidación y la suma por liquidación es el valor de las novedades.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {invariante.length === 0 && reparto.conflictos.length === 0 ? (
            <p className="flex items-center gap-2 text-emerald-700"><CheckCircle2 className="size-4" /> Se cumple: {total} novedades repartidas en {liquidaciones.length} liquidaciones, cada una en una sola.</p>
          ) : (
            <ul role="alert" className="space-y-1 text-red-700">
              {[...invariante, ...reparto.hallazgos.filter((h) => h.severidad === 'bloqueante')].map((h, i) => <li key={i} className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{h.mensaje}</li>)}
            </ul>
          )}
          {reparto.hallazgos.filter((h) => h.severidad === 'aviso').map((h, i) => (
            <p key={i} className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-900"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />{nombres.get(h.employeeId ?? '') ?? h.employeeId}: {h.mensaje}</p>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Liquidaciones</CardTitle>
          <CardDescription>{P} · {fixture.empresa.razonSocial}. La Mensual de orden 1 se crea sola con el primer guardado del período.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr><th className="px-2 py-1.5 font-medium">Orden</th><th className="px-2 py-1.5 font-medium">Tipo</th><th className="px-2 py-1.5 font-medium">Descripción</th><th className="px-2 py-1.5 text-right font-medium">Novedades</th><th className="px-2 py-1.5 text-right font-medium">Empleados</th><th className="px-2 py-1.5" /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {liquidaciones.map((l) => {
                  const filas = reparto.porLiquidacion.get(l.id) ?? []
                  return (
                    <tr key={l.id}>
                      <td className="px-2 py-1.5 tabular-nums">{l.orden}</td>
                      <td className="px-2 py-1.5"><Badge variant={l.id === reparto.mensualId ? 'verde' : 'ambar'}>{ETIQUETA_TIPO[l.tipo]}</Badge></td>
                      <td className="px-2 py-1.5">{l.descripcion}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{filas.length}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{new Set(filas.map((n) => n.employeeId)).size}</td>
                      <td className="px-2 py-1.5 text-right">
                        {l.id !== reparto.mensualId && (
                          <Button variant="outline" size="sm" aria-label={`Quitar ${l.descripcion}`} onClick={() => void repo.quitarLiquidacion(C, P, l.id)}><Trash2 className="size-3.5" /> Quitar</Button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Tipo</span>
              <select aria-label="Tipo de liquidación" value={tipoNueva} onChange={(e) => setTipoNueva(e.target.value as Liquidacion['tipo'])} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                {TIPOS.map((t) => <option key={t.tipo} value={t.tipo}>{t.etiqueta}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Descripción (opcional)</span>
              <input aria-label="Descripción de la liquidación" value={descNueva} onChange={(e) => setDescNueva(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" />
            </label>
            <Button variant="outline" onClick={() => void agregarLiquidacion()}><Plus className="size-3.5" /> Agregar liquidación</Button>
          </div>
          <p className="text-xs text-slate-500">Si quitás una liquidación con asignaciones, esas asignaciones quedan inválidas: sus novedades vuelven a la Mensual y la emisión lo avisa.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Asignaciones a otra liquidación</CardTitle>
          <CardDescription>Un empleado entero (todos sus conceptos) o un par empleado + concepto.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {asignaciones.length === 0 ? <p className="text-sm text-slate-500">No hay asignaciones: todo va a la Mensual.</p> : (
            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 text-xs">
              {asignaciones.map((a, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2 px-2 py-1.5">
                  <span className="min-w-0 flex-1">
                    <strong>{nombres.get(a.employeeId) ?? a.employeeId}</strong> · {a.concepto ?? 'todos sus conceptos'} → {etiquetaLiq(a.liquidacionId)}
                    {!idsValidos.has(a.liquidacionId) && <Badge variant="rojo" className="ml-2">inválida · vuelve a la Mensual</Badge>}
                  </span>
                  <Button variant="outline" size="sm" aria-label={`Quitar asignación de ${nombres.get(a.employeeId) ?? a.employeeId}`} onClick={() => void repo.desmarcarAsignacion(C, P, a)}>Quitar</Button>
                </li>
              ))}
            </ul>
          )}

          <div className="grid gap-2 sm:grid-cols-4">
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Empleado</span>
              <select aria-label="Empleado a asignar" value={empleado} onChange={(e) => { setEmpleado(e.target.value); setConcepto('') }} className={SELECT}>
                <option value="">Elegir…</option>
                {cfg.empleados.filter((e) => cfg.novedades.some((n) => n.employeeId === e.id)).map((e) => <option key={e.id} value={e.id}>{nombres.get(e.id)}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Concepto</span>
              <select aria-label="Concepto a asignar" value={concepto} onChange={(e) => setConcepto(e.target.value)} className={SELECT} disabled={!empleado}>
                <option value="">Todos sus conceptos</option>
                {empleado && conceptosDe(empleado).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Liquidación</span>
              <select aria-label="Liquidación destino" value={destino} onChange={(e) => setDestino(e.target.value)} className={SELECT}>
                <option value="">Elegir…</option>
                {noMensuales.map((l) => <option key={l.id} value={l.id}>{l.descripcion}</option>)}
              </select>
            </label>
            <div className="flex items-end">
              <Button disabled={!empleado || !destino} onClick={() => void marcar({ liquidacionId: destino, employeeId: empleado, concepto: concepto || null })}>Marcar</Button>
            </div>
          </div>

          {sugerencias.length > 0 && (
            <div className="space-y-1.5 rounded-md border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs text-amber-900">
              <p className="font-medium">Importes calculados que siguen en la Mensual de empleados con marcas</p>
              <p>Un concepto de entrada de cálculo (como VAC_DIAS) no viaja a Holistor: lo que viaja es el importe calculado. Si tiene que ir a la misma liquidación, marcalo.</p>
              <ul className="space-y-1">
                {sugerencias.slice(0, 10).map((s) => (
                  <li key={`${s.employeeId}|${s.concepto}|${s.liquidacionId}`} className="flex flex-wrap items-center gap-2">
                    <span className="flex-1">{nombres.get(s.employeeId)} · {s.concepto} → {etiquetaLiq(s.liquidacionId)}</span>
                    <Button variant="outline" size="sm" onClick={() => void marcar({ liquidacionId: s.liquidacionId, employeeId: s.employeeId, concepto: s.concepto })}>Llevar a {etiquetaLiq(s.liquidacionId)}</Button>
                  </li>
                ))}
              </ul>
              {sugerencias.length > 10 && <p>… y {sugerencias.length - 10} más.</p>}
            </div>
          )}
        </CardContent>
      </Card>
      <p className="text-xs text-slate-500">Siguiente paso: <a className="text-amber-700 underline" href={hrefDe('/emision')}>Emisión</a>.</p>
    </div>
  )
}
