import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Database, ShieldCheck } from 'lucide-react'
import { fixture, repo, useRevisionRepo } from '../datos/store'
import { cuilTieneDigitoValido } from '../../packages/nucleo/src/nomina/cuil'
import type { FilaNovedadCanonica } from '../../packages/nucleo/src/puertos'
import type { TablaPlana } from '../../packages/nucleo/src/destinos/comun/tabla'
import { cn } from '../lib-utils'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'

const PESOS = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })
const NUM = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 })
const TABS = ['Resumen', 'Empleados', 'Novedades', 'Salidas sintéticas'] as const
type Tab = (typeof TABS)[number]

function atributoVigente(employeeId: string, clave: string): string | number {
  const a = fixture.atributos
    .filter((x) => x.employeeId === employeeId && x.clave === clave && x.vigenteDesde <= fixture.periodo)
    .sort((x, y) => y.vigenteDesde.localeCompare(x.vigenteDesde))[0]
  return a?.valor ?? '—'
}

export function Datos() {
  const [tab, setTab] = useState<Tab>('Resumen')
  return (
    <div className="space-y-4" data-pantalla="/datos">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold text-slate-900">Datos de referencia</h1>
        <Badge variant="verde">D1 · listo</Badge>
      </div>
      <p className="text-sm text-slate-500">
        Fixture <code className="font-mono">ggm-referencia</code>, generado en el navegador con semilla fija, servido por el repositorio en memoria que implementa los puertos del núcleo.
      </p>
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn('-mb-px border-b-2 px-3 py-1.5 text-sm', tab === t ? 'border-amber-500 font-medium text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800')}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'Resumen' && <Resumen />}
      {tab === 'Empleados' && <Empleados />}
      {tab === 'Novedades' && <Novedades />}
      {tab === 'Salidas sintéticas' && <Salidas />}
    </div>
  )
}

function Dato({ etiqueta, valor, ok }: { etiqueta: string; valor: string; ok?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
      <div className="text-[11px] text-slate-500">{etiqueta}</div>
      <div className="flex items-center gap-1 text-lg font-semibold text-slate-900">
        {valor}
        {ok !== undefined && (ok ? <CheckCircle2 className="size-4 text-emerald-600" aria-label="cumple" /> : <AlertTriangle className="size-4 text-red-600" aria-label="no cumple" />)}
      </div>
    </div>
  )
}

function Resumen() {
  const cuilValidos = fixture.empleados.filter((e) => cuilTieneDigitoValido(e.cuil)).length
  const convenios = new Set(fixture.atributos.filter((a) => a.clave === 'convenio').map((a) => a.valor))
  const [persistente, setPersistente] = useState(repo.persistente)
  const rev = useRevisionRepo()
  useEffect(() => setPersistente(repo.persistente), [rev])
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Database className="size-4" /> {fixture.casa.nombre}</CardTitle>
          <CardDescription>
            {fixture.empresa.razonSocial} · CUIT {fixture.empresa.cuit} (ficticio) · período {fixture.periodo} · semilla {fixture.semilla}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Dato etiqueta="Empleados" valor={String(fixture.empleados.length)} ok={fixture.empleados.length === 38} />
            <Dato etiqueta="Sucursales" valor={String(fixture.sucursales.length)} ok={fixture.sucursales.length === 9} />
            <Dato etiqueta="Convenios" valor={[...convenios].join(' · ')} ok={convenios.size === 2} />
            <Dato etiqueta="Meses de comisiones" valor={String(fixture.periodosHistoricos.length)} ok={fixture.periodosHistoricos.length === 6} />
            <Dato etiqueta="Desconocidos en el Excel" valor={String(fixture.desconocidos.length)} ok={fixture.desconocidos.length === 2} />
            <Dato etiqueta="Sin novedades" valor={String(fixture.sinNovedades.length)} ok={fixture.sinNovedades.length === 1} />
            <Dato etiqueta="CUIL con dígito válido" valor={`${cuilValidos} de ${fixture.empleados.length}`} ok={cuilValidos === 0} />
            <Dato etiqueta="Liquidaciones del período" valor={fixture.liquidaciones.map((l) => l.descripcion).join(' · ')} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <ShieldCheck className="size-4 text-emerald-600" /> Todo es sintético: CUIL con prefijo 99 y dígito incorrecto a propósito, nombres inventados. IA deshabilitada para esta casa.
          </div>
          <div className={cn('rounded-md border px-3 py-2 text-xs', persistente ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-900')}>
            {persistente
              ? 'Lo que cambies (Novedades) queda guardado en este navegador. "Reiniciar demo" lo borra.'
              : 'El navegador bloquea el almacenamiento local: los cambios viven solo en esta pestaña hasta que la recargues.'}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Mapeo semilla de conceptos</CardTitle><CardDescription>Los códigos 9xxxxx son ficticios; el resto sale del wiki de Holistor.</CardDescription></CardHeader>
        <CardContent>
          <TablaVista
            tabla={{
              encabezados: ['Concepto', 'Nivel', 'Rol', 'Etiqueta del estudio', 'Código Holistor', 'Campo'],
              filas: fixture.mapeos.map((m) => [m.concepto, m.empresaCuit ? 'empresa' : 'casa', m.rol, m.etiquetaEstudio ?? '—', m.codigoHolistor ? m.codigoHolistor + (m.ficticio ? ' (ficticio)' : '') : '—', m.campoDestino ?? '—']),
            }}
            maxFilas={20}
          />
        </CardContent>
      </Card>
    </div>
  )
}

function Empleados() {
  const [suc, setSuc] = useState('')
  const filas = fixture.empleados.filter((e) => !suc || e.sucursal === suc)
  const nombreSuc = (c: string) => fixture.sucursales.find((s) => s.codigo === c)?.nombre ?? c
  return (
    <Card>
      <CardHeader>
        <CardTitle>Nómina ({filas.length})</CardTitle>
        <CardDescription className="flex items-center gap-2">
          <label htmlFor="f-suc">Sucursal</label>
          <select id="f-suc" value={suc} onChange={(e) => setSuc(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs">
            <option value="">Todas</option>
            {fixture.sucursales.map((s) => <option key={s.codigo} value={s.codigo}>{s.codigo} · {s.nombre}</option>)}
          </select>
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-500">
            <tr>{['Legajo', 'Apellido y nombre', 'CUIL (inválido)', 'Sucursal', 'Convenio', 'Categoría', 'Remuneración', 'Ingreso', 'Marca'].map((h) => <th key={h} className="px-2 py-1 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filas.map((e) => (
              <tr key={e.id}>
                <td className="px-2 py-1 font-mono">{e.legajoDestino}</td>
                <td className="px-2 py-1">{e.apellidoNombre}</td>
                <td className="px-2 py-1 font-mono text-slate-500">{e.cuil}</td>
                <td className="px-2 py-1">{nombreSuc(e.sucursal)}</td>
                <td className="px-2 py-1">{atributoVigente(e.id, 'convenio')}</td>
                <td className="px-2 py-1">{atributoVigente(e.id, 'categoria')}</td>
                <td className="px-2 py-1 text-right">{PESOS.format(Number(atributoVigente(e.id, 'remuneracion')))}</td>
                <td className="px-2 py-1">{e.ingreso}</td>
                <td className="px-2 py-1">
                  {e.egreso && <Badge variant="ambar">egreso {e.egreso}</Badge>}
                  {fixture.sinNovedades.includes(e.id) && <Badge variant="secondary">sin novedades</Badge>}
                  {fixture.asignaciones.some((a) => a.employeeId === e.id && a.liquidacionId.includes('vac')) && <Badge variant="verde">vacaciones</Badge>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}

function Novedades() {
  const rev = useRevisionRepo()
  const [empId, setEmpId] = useState(fixture.empleados[0].id)
  const [novedades, setNovedades] = useState<FilaNovedadCanonica[]>([])
  const [version, setVersion] = useState('')
  const [edicion, setEdicion] = useState<Record<string, string>>({})
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const emp = fixture.empleados.find((e) => e.id === empId)!

  useEffect(() => {
    let vivo = true
    void Promise.all([repo.novedadesDelPeriodo(fixture.empresa.id, fixture.periodo), repo.versionDelPeriodo(fixture.empresa.id, fixture.periodo)]).then(([n, v]) => {
      if (!vivo) return
      setNovedades(n)
      setVersion(v)
      setEdicion({})
    })
    return () => { vivo = false }
  }, [rev])

  const delEmpleado = useMemo(() => novedades.filter((n) => n.employeeId === empId), [novedades, empId])
  const nombre = (c: string) => fixture.conceptos.find((x) => x.codigo === c)?.nombre ?? c
  const unidad = (c: string) => fixture.conceptos.find((x) => x.codigo === c)?.unidad ?? ''

  async function guardarCambios(versionLeida: string) {
    const cambios = delEmpleado
      .filter((n) => edicion[n.concepto] !== undefined && Number(edicion[n.concepto].replace(',', '.')) !== n.valor)
      .map((n) => ({ companyId: fixture.empresa.id, periodo: fixture.periodo, employeeId: empId, concepto: n.concepto, valor: Number(edicion[n.concepto].replace(',', '.')), origen: 'grilla' as const }))
    if (cambios.some((c) => !Number.isFinite(c.valor))) return setMensaje({ tipo: 'error', texto: 'Hay un valor que no es un número.' })
    const r = await repo.guardarConVersion(cambios, versionLeida)
    if (r.ok) setMensaje({ tipo: 'ok', texto: `Guardado. La versión del período pasó a ${r.version}.` })
    else if (r.motivo === 'version_desactualizada') setMensaje({ tipo: 'error', texto: `Rechazado: leíste ${versionLeida} pero la versión actual es ${r.versionActual}. No se guardó nada.` })
    else setMensaje({ tipo: 'error', texto: r.detalle })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Novedades del período {fixture.periodo}</CardTitle>
        <CardDescription>
          Lectura y escritura a través del puerto <code className="font-mono">RepoNovedades</code>, con control de versión. Versión actual: <Badge variant="outline">{version}</Badge>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="sel-emp">Empleado</label>
          <select id="sel-emp" value={empId} onChange={(e) => { setEmpId(e.target.value); setEdicion({}); setMensaje(null) }} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm">
            {fixture.empleados.map((e) => <option key={e.id} value={e.id}>{e.legajoDestino} · {e.apellidoNombre}</option>)}
          </select>
        </div>
        {delEmpleado.length === 0 ? (
          <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            {emp.apellidoNombre} no tiene novedades en el período{fixture.sinNovedades.includes(empId) ? ' y sigue activo: no cargarle novedades no es una baja.' : '.'}
          </p>
        ) : (
          <table className="w-full max-w-xl text-left text-sm">
            <thead className="text-xs text-slate-500"><tr><th className="py-1 font-medium">Concepto</th><th className="py-1 font-medium">Unidad</th><th className="py-1 font-medium">Valor</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {delEmpleado.map((n) => (
                <tr key={n.concepto}>
                  <td className="py-1">{nombre(n.concepto)} <span className="font-mono text-[10px] text-slate-400">{n.concepto}</span></td>
                  <td className="py-1 text-xs text-slate-500">{unidad(n.concepto)}</td>
                  <td className="py-1">
                    <input
                      aria-label={`Valor de ${n.concepto}`}
                      inputMode="decimal"
                      value={edicion[n.concepto] ?? String(n.valor)}
                      onChange={(e) => setEdicion((x) => ({ ...x, [n.concepto]: e.target.value }))}
                      className="w-32 rounded-md border border-slate-300 px-2 py-1 text-right text-sm"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void guardarCambios(version)} disabled={Object.keys(edicion).length === 0}>Guardar con versión {version}</Button>
          <Button size="sm" variant="outline" onClick={() => void guardarCambios('v0')} disabled={Object.keys(edicion).length === 0} title="Prueba el control de versión: intenta guardar con una versión vieja">
            Simular versión vieja
          </Button>
        </div>
        {mensaje && (
          <div role="status" className={cn('rounded-md border px-3 py-2 text-sm', mensaje.tipo === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800')}>{mensaje.texto}</div>
        )}
        <p className="text-xs text-slate-500">Recargá la página: el cambio sigue ahí. "Reiniciar demo" vuelve a los valores del fixture.</p>
      </CardContent>
    </Card>
  )
}

function Salidas() {
  const opciones: Array<{ id: string; titulo: string; nota: string; tabla: TablaPlana }> = [
    { id: 'excel', titulo: 'Excel de entrada', nota: '36 empleados con novedades + 2 desconocidos; el empleado sin novedades no figura.', tabla: fixture.entradaExcel },
    ...fixture.controlesHistoricos.map((c) => ({ id: `hist-${c.periodo}`, titulo: `S360_CONTROL histórico ${c.periodo}`, nota: 'Mensual del mes; falta quien todavía no había ingresado.', tabla: c.tabla })),
    { id: 'real', titulo: `S360_CONTROL ${fixture.periodo} · liquidación real`, nota: 'Lo que liquidó Holistor.', tabla: fixture.controlPeriodo.real },
    { id: 'aux', titulo: `S360_CONTROL ${fixture.periodo} · cálculo auxiliar`, nota: 'Igual al real salvo las diferencias sembradas (abajo).', tabla: fixture.controlPeriodo.auxiliar },
    { id: 'nomina', titulo: 'S360_NOMINA', nota: `Leída de ${fixture.nomina.liquidacionOrigen}. Falta el ingreso del mes (Brenda): igual pasa por confirmación.`, tabla: fixture.nomina.tabla },
  ]
  const [id, setId] = useState('excel')
  const sel = opciones.find((o) => o.id === id)!
  return (
    <Card>
      <CardHeader>
        <CardTitle>Salidas sintéticas</CardTitle>
        <CardDescription>Tablas que después leen la carga (D4), el histórico (D5) y el comparador (D8).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <select aria-label="Tabla" value={id} onChange={(e) => setId(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm">
          {opciones.map((o) => <option key={o.id} value={o.id}>{o.titulo}</option>)}
        </select>
        <p className="text-xs text-slate-500">{sel.nota} · {sel.tabla.filas.length} filas</p>
        <TablaVista tabla={sel.tabla} maxFilas={12} />
        {(id === 'aux' || id === 'real') && (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <p className="mb-1 font-medium">Diferencias sembradas (el comparador de D8 las tiene que encontrar todas)</p>
            <ul className="list-disc pl-4">
              {fixture.controlPeriodo.diferenciasSembradas.map((d) => (
                <li key={d.legajo + d.columna}>Legajo {d.legajo} · {d.columna}: real {d.real === null ? '—' : NUM.format(d.real)} → auxiliar {d.auxiliar === null ? '—' : NUM.format(d.auxiliar)} ({d.motivo})</li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function TablaVista({ tabla, maxFilas }: { tabla: TablaPlana; maxFilas: number }) {
  const [todas, setTodas] = useState(false)
  const filas = todas ? tabla.filas : tabla.filas.slice(0, maxFilas)
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="text-slate-500"><tr>{tabla.encabezados.map((h) => <th key={h} className="px-2 py-1 font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {filas.map((f, i) => (
            <tr key={i}>{f.map((c, j) => <td key={j} className={cn('px-2 py-1 whitespace-nowrap', typeof c === 'number' && 'text-right')}>{c === null ? '' : typeof c === 'number' ? NUM.format(c) : c}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {tabla.filas.length > maxFilas && (
        <button className="mt-2 text-xs text-amber-700 underline" onClick={() => setTodas((x) => !x)}>{todas ? 'Mostrar menos' : `Mostrar las ${tabla.filas.length} filas`}</button>
      )}
    </div>
  )
}
