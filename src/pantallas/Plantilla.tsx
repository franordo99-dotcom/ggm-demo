import { useMemo, useState } from 'react'
import { Download, FileSpreadsheet } from 'lucide-react'
import { fixture } from '../datos/store'
import { useConfig } from '../datos/useConfig'
import { descargar } from '../descargas'
import { hrefDe } from '../router'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'
import { construirPlantillaCarga, generarPlantillaCarga, type ContextoPlantillaCarga } from '../../packages/nucleo/src/destinos/holistor'

const FILAS_VISTA = 8

export function Plantilla() {
  const d = useConfig()
  const [sucursal, setSucursal] = useState('')
  const [prellenar, setPrellenar] = useState(false)

  const ctx: ContextoPlantillaCarga = useMemo(
    () => ({ periodo: fixture.periodo, empresaCuit: fixture.empresa.cuit, mapeos: d.mapeos, conceptos: d.conceptos, empleados: d.empleados }),
    [d.mapeos, d.conceptos, d.empleados],
  )
  const op = { sucursales: sucursal ? [sucursal] : [], novedades: prellenar ? d.novedades : undefined }
  const { tabla, columnas } = useMemo(() => construirPlantillaCarga(ctx, op), [ctx, sucursal, prellenar, d.novedades])
  const unidad = new Map(d.conceptos.map((c) => [c.codigo, c.unidad]))

  return (
    <div className="space-y-4" data-pantalla="/plantilla">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold text-slate-900">Plantilla por cliente</h1>
        <Badge variant="verde">D3 · listo</Badge>
      </div>
      <p className="text-sm text-slate-500">
        Las columnas las define el estudio en la planilla de mapeos (etiqueta y orden por concepto), no el código. Los conceptos calculados no llevan columna. Para cambiarlas, importá una planilla en{' '}
        <a className="text-amber-700 underline" href={hrefDe('/configuracion')}>Configuración</a>.
      </p>

      <Card>
        <CardHeader>
          <CardTitle>Columnas de la plantilla</CardTitle>
          <CardDescription>{fixture.empresa.razonSocial} · {columnas.length} columnas de novedades después de Legajo, Apellido y Nombre y Sucursal</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-500">
              <tr><th className="py-1 pr-3">Orden</th><th className="pr-3">Columna (etiqueta del estudio)</th><th className="pr-3">Concepto canónico</th><th className="pr-3">Unidad</th><th>Uso</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {columnas.map((c) => (
                <tr key={c.concepto}>
                  <td className="py-1.5 pr-3 tabular-nums">{c.orden}</td>
                  <td className="pr-3 font-medium text-slate-800">{c.etiqueta}</td>
                  <td className="pr-3 font-mono text-xs">{c.concepto}</td>
                  <td className="pr-3">{unidad.get(c.concepto)}</td>
                  <td>{c.rol === 'destino' ? <Badge variant="verde">Va a Holistor</Badge> : <Badge variant="ambar">Alimenta cálculo</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Descargar</CardTitle>
          <CardDescription>Mensual {fixture.periodo}. Completa o de una sola sucursal (solo sus empleados).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Sucursal</span>
              <select aria-label="Sucursal" value={sucursal} onChange={(e) => setSucursal(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                <option value="">Todas (plantilla completa)</option>
                {d.sucursales.map((s) => <option key={s.codigo} value={s.codigo}>{s.codigo} · {s.nombre}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 pb-1.5 text-xs text-slate-600">
              <input type="checkbox" checked={prellenar} onChange={(e) => setPrellenar(e.target.checked)} />
              Prellenar con las novedades ya cargadas
            </label>
            <Button onClick={() => descargar(generarPlantillaCarga(ctx, op))}>
              <Download className="size-3.5" /> Descargar xlsx ({tabla.filas.length} empleados)
            </Button>
          </div>

          <div className="flex items-center gap-2 text-xs font-medium text-slate-600"><FileSpreadsheet className="size-3.5" /> Vista previa (hoja Novedades)</div>
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>{tabla.encabezados.map((h) => <th key={h} className="px-2 py-1.5 font-medium whitespace-nowrap">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tabla.filas.slice(0, FILAS_VISTA).map((f, i) => (
                  <tr key={i}>{f.map((c, j) => <td key={j} className="px-2 py-1 whitespace-nowrap tabular-nums">{c ?? ''}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          {tabla.filas.length > FILAS_VISTA && <p className="text-xs text-slate-500">Se muestran {FILAS_VISTA} de {tabla.filas.length} filas; el archivo trae todas.</p>}
        </CardContent>
      </Card>
    </div>
  )
}
