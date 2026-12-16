import { useMemo, useState } from 'react'
import { AlertTriangle, Ban, FileUp, Upload, UserCheck, UserPlus, UserX } from 'lucide-react'
import { fixture, puertosNomina } from '../datos/store'
import { useNomina } from '../datos/useNomina'
import { hrefDe } from '../router'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'
import { LIMITES_LECTURA, escribirTablas } from '../../packages/nucleo/src/destinos/comun/xlsx-io'
import {
  POLITICA_GGM, cotejarNomina, hallazgosAltasPendientes, leerS360NominaXlsx, registrarBaja, resolverAltaPendiente,
  type AccionAlta, type ErrorAlta, type FilaNominaLeida, type ResultadoS360Nomina,
} from '../../packages/nucleo/src/nomina'
import type { AltaPendiente, Empleado } from '../../packages/nucleo/src/puertos'

const args = (altaId: string, accion: AccionAlta) => ({ companyId: fixture.empresa.id, periodo: fixture.periodo, altaId, accion })

export function Altas() {
  const d = useNomina()
  const [nomina, setNomina] = useState<ResultadoS360Nomina | null>(null)
  const [archivoNomina, setArchivoNomina] = useState<string | null>(null)

  const pendientes = d.altas.filter((a) => a.estado === 'pendiente')
  const resueltas = d.altas.filter((a) => a.estado !== 'pendiente')
  const cotejo = useMemo(() => (nomina?.ok ? cotejarNomina(nomina, { empleados: d.empleados, altas: d.altas, periodo: fixture.periodo }) : null), [nomina, d.empleados, d.altas])
  const bloqueos = hallazgosAltasPendientes(d.altas)

  async function alElegirNomina(f: File | undefined) {
    if (!f) return
    setArchivoNomina(f.name)
    if (f.size > LIMITES_LECTURA.maxBytes) {
      setNomina({ ok: false, errores: [{ severidad: 'error', codigo: 'DEMASIADO_GRANDE', mensaje: 'El archivo es demasiado grande.' }] })
      return
    }
    setNomina(leerS360NominaXlsx(new Uint8Array(await f.arrayBuffer())))
  }

  function usarEjemplo() {
    // Encabezados en minúscula y en otro orden, como los deja un "Listado del usuario" configurado distinto.
    const t = fixture.nomina.tabla
    const orden = [...t.encabezados.keys()].reverse()
    const barajada = { encabezados: orden.map((i) => t.encabezados[i].toLowerCase()), filas: t.filas.map((f) => orden.map((i) => f[i])) }
    setArchivoNomina('S360_NOMINA-ejemplo.xlsx')
    setNomina(leerS360NominaXlsx(escribirTablas([{ nombre: 'S360_NOMINA', tabla: barajada }])))
  }

  return (
    <div className="space-y-4" data-pantalla="/altas">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold text-slate-900">Altas pendientes</h1>
        <Badge variant="verde">D4 · listo</Badge>
        <Badge variant="outline">Bajas: {POLITICA_GGM.bajas} · desconocidos: {POLITICA_GGM.desconocidos}</Badge>
      </div>
      <p className="text-sm text-slate-500">
        Un nombre o legajo del Excel que no está en la nómina se pregunta antes de dar nada por hecho: <strong>dar de alta</strong> (con legajo de Holistor), <strong>asociar</strong> a un empleado existente o <strong>descartar</strong>.
        Que un empleado no tenga novedades <strong>no</strong> es una baja: una baja solo existe cuando alguien la carga con su fecha de egreso.
      </p>

      {bloqueos.length > 0 ? (
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <AlertTriangle className="size-4" aria-hidden />
          <span>{bloqueos.length} {bloqueos.length === 1 ? 'alta pendiente bloquea' : 'altas pendientes bloquean'} la emisión (hallazgo bloqueante <code className="font-mono">ALTA_PENDIENTE</code>).</span>
        </div>
      ) : (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {d.altas.length === 0 ? <>No hay altas pendientes. Subí un Excel con desconocidos en <a className="underline" href={hrefDe('/carga')}>Carga</a> para verlas acá.</> : 'Todas las altas están resueltas: no hay bloqueos para emitir.'}
        </p>
      )}

      {pendientes.map((a) => (
        <TarjetaPendiente key={a.id} alta={a} empleados={d.empleados} sucursales={d.sucursales} sugerencia={cotejo?.sugerencias[a.id] ?? null} listadoCargado={cotejo !== null} />
      ))}

      {resueltas.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Resueltas</CardTitle>
            <CardDescription>Se conservan para no volver a preguntar lo mismo.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-slate-100 text-sm">
              {resueltas.map((a) => {
                const e = a.resolucion ? d.empleados.find((x) => x.id === a.resolucion!.employeeId) : null
                return (
                  <li key={a.id} className="flex flex-wrap items-center gap-2 py-1.5">
                    <span className="font-medium">{a.nombre ?? a.legajo}</span>
                    <Badge variant={a.estado === 'descartada' ? 'outline' : 'verde'}>{a.estado === 'alta' ? 'Dada de alta' : a.estado === 'asociada' ? 'Asociada' : 'Descartada'}</Badge>
                    {e && <span className="text-xs text-slate-500">→ {e.apellidoNombre} (legajo {e.legajoDestino})</span>}
                  </li>
                )
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Lectura de S360_NOMINA</CardTitle>
          <CardDescription>
            El listado de Holistor trae solo los legajos de <em>una</em> liquidación. Sirve para precargar los datos de un alta, no para confirmarla ni para inferir bajas: un ingreso reciente puede no estar, y uno que sí está igual se confirma a mano.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm font-medium hover:bg-muted">
              <Upload className="size-3.5" /> Elegir .xlsx
              <input type="file" accept=".xlsx" className="sr-only" aria-label="Archivo S360_NOMINA" onChange={(e) => { void alElegirNomina(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <Button variant="outline" onClick={usarEjemplo}><FileUp className="size-3.5" /> Usar el S360_NOMINA de ejemplo (encabezados en otro orden)</Button>
            {archivoNomina && <span className="text-xs text-slate-500">Último archivo: <code className="font-mono">{archivoNomina}</code></span>}
          </div>
          {nomina && !nomina.ok && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <ul className="list-disc pl-5">{nomina.errores.map((e, i) => <li key={i}>{e.mensaje}</li>)}</ul>
            </div>
          )}
          {nomina?.ok && cotejo && (
            <div role="status" className="space-y-2 text-sm">
              <p className="font-medium text-emerald-800">Listado leído: {nomina.filas.length} legajos ({fixture.nomina.liquidacionOrigen}, si es el de ejemplo).</p>
              <ul className="space-y-1 text-xs text-slate-700">
                <li>Altas pendientes que figuran en el listado (se precargan los datos): <strong>{pendientes.filter((a) => cotejo.sugerencias[a.id]).length}</strong> de {pendientes.length}. Las {pendientes.length} esperan confirmación.</li>
                <li>
                  Figuran en Holistor y no en Studio 360: <strong>{cotejo.enListadoNoEnStudio.length}</strong>
                  {cotejo.enListadoNoEnStudio.length > 0 && <> — {cotejo.enListadoNoEnStudio.slice(0, 5).map((f) => `${f.apellidoNombre} (${f.legajo})`).join(', ')}</>}
                </li>
                <li>Activos en Studio 360 que el listado no trae: <strong>{cotejo.enStudioNoEnListado.length}</strong> <span className="text-slate-500">(el listado es de una sola liquidación: no son bajas ni se tocan)</span></li>
                <li>Egresos del listado distintos de Studio 360: <strong>{cotejo.egresosDistintos.length}</strong> <span className="text-slate-500">(informativo: una baja se carga explícitamente)</span></li>
              </ul>
              {nomina.avisos.filter((a) => a.severidad !== 'info').map((a, i) => <p key={i} className="text-xs text-amber-800">{a.mensaje}</p>)}
            </div>
          )}
        </CardContent>
      </Card>

      <BajaExplicita empleados={d.empleados} />
    </div>
  )
}

function TarjetaPendiente({ alta, empleados, sucursales, sugerencia, listadoCargado }: {
  alta: AltaPendiente
  empleados: Empleado[]
  sucursales: Array<{ codigo: string; nombre: string }>
  sugerencia: FilaNominaLeida | null
  listadoCargado: boolean
}) {
  const [modo, setModo] = useState<'alta' | 'asociar' | null>(null)
  const [errores, setErrores] = useState<ErrorAlta[]>([])
  const [ocupado, setOcupado] = useState(false)

  async function resolver(accion: AccionAlta) {
    setOcupado(true)
    const r = await resolverAltaPendiente(puertosNomina, args(alta.id, accion))
    setOcupado(false)
    setErrores(r.ok ? [] : r.errores)
  }

  const candidatos = alta.candidatos.map((id) => empleados.find((e) => e.id === id)).filter((e): e is Empleado => !!e)
  return (
    <Card data-alta={alta.id}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {alta.nombre ?? '(sin nombre)'} <span className="font-mono text-xs font-normal text-slate-500">legajo {alta.legajo ?? '—'}</span>
          <Badge variant="ambar">Pendiente</Badge>
          {alta.motivo === 'ambiguo' && <Badge variant="rojo">Cruce ambiguo</Badge>}
        </CardTitle>
        <CardDescription>
          Fila {alta.numeroFila} del Excel · {alta.novedades.length} novedades <strong>sin guardar</strong>:{' '}
          {alta.novedades.map((n) => `${n.concepto} ${n.valor}`).join(' · ') || 'ninguna'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {alta.motivo === 'ambiguo' && (
          <p className="text-xs text-red-700">El legajo, el nombre o el CUIL apuntan a más de un empleado: {candidatos.map((e) => `${e.apellidoNombre} (${e.legajoDestino})`).join(' / ')}. Elegí a quién corresponde con "Asociar".</p>
        )}
        {listadoCargado && (sugerencia
          ? <p className="text-xs text-emerald-800"><UserCheck className="mr-1 inline size-3.5" />Figura en S360_NOMINA (sucursal {sugerencia.sucursal ?? '—'}, ingreso {sugerencia.ingreso ?? '—'}): se precargan esos datos. Igual hay que confirmarla.</p>
          : <p className="text-xs text-slate-600"><Ban className="mr-1 inline size-3.5" />No figura en S360_NOMINA. Puede ser un ingreso reciente que todavía no está en ninguna liquidación: no se asume nada.</p>)}

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={modo === 'alta' ? 'default' : 'outline'} onClick={() => setModo(modo === 'alta' ? null : 'alta')}><UserPlus className="size-3.5" /> Dar de alta</Button>
          <Button size="sm" variant={modo === 'asociar' ? 'default' : 'outline'} onClick={() => setModo(modo === 'asociar' ? null : 'asociar')}>Asociar a un empleado</Button>
          <Button size="sm" variant="outline" disabled={ocupado} onClick={() => void resolver({ tipo: 'descartar' })}>Descartar</Button>
        </div>

        {modo === 'alta' && <FormAlta key={alta.id + (sugerencia?.legajo ?? '')} alta={alta} sucursales={sucursales} sugerencia={sugerencia} ocupado={ocupado} onEnviar={(a) => void resolver(a)} />}
        {modo === 'asociar' && <FormAsociar empleados={empleados} candidatos={candidatos} ocupado={ocupado} onEnviar={(id) => void resolver({ tipo: 'asociar', employeeId: id })} />}

        {errores.length > 0 && (
          <ul role="alert" className="list-disc rounded-lg border border-red-200 bg-red-50 py-2 pr-3 pl-7 text-xs text-red-800">
            {errores.map((e, i) => <li key={i}>{e.mensaje}</li>)}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

const entrada = 'rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm'

function FormAlta({ alta, sucursales, sugerencia, ocupado, onEnviar }: {
  alta: AltaPendiente
  sucursales: Array<{ codigo: string; nombre: string }>
  sugerencia: FilaNominaLeida | null
  ocupado: boolean
  onEnviar: (a: Extract<AccionAlta, { tipo: 'alta' }>) => void
}) {
  const sucOrigen = Object.entries(alta.filaOrigen).find(([k]) => k.toLowerCase().startsWith('suc'))?.[1]
  const [legajoHolistor, setLegajo] = useState(sugerencia?.legajo ?? alta.legajo ?? '')
  const [apellidoNombre, setNombre] = useState(sugerencia?.apellidoNombre ?? alta.nombre ?? '')
  const [sucursal, setSucursal] = useState(sugerencia?.sucursal ?? (sucOrigen !== undefined && sucOrigen !== null ? String(sucOrigen) : ''))
  const [ingreso, setIngreso] = useState(sugerencia?.ingreso ?? '')
  const [cuil, setCuil] = useState('')
  return (
    <form
      className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-2"
      onSubmit={(e) => { e.preventDefault(); onEnviar({ tipo: 'alta', legajoHolistor, apellidoNombre, sucursal, ingreso, ...(cuil.trim() !== '' ? { cuil } : {}) }) }}
    >
      <label className="space-y-1 text-xs text-slate-600"><span className="block font-medium">Legajo de Holistor</span><input aria-label="Legajo de Holistor" className={entrada + ' w-full'} value={legajoHolistor} onChange={(e) => setLegajo(e.target.value)} /></label>
      <label className="space-y-1 text-xs text-slate-600"><span className="block font-medium">Apellido y Nombre</span><input aria-label="Apellido y Nombre" className={entrada + ' w-full'} value={apellidoNombre} onChange={(e) => setNombre(e.target.value)} /></label>
      <label className="space-y-1 text-xs text-slate-600">
        <span className="block font-medium">Sucursal</span>
        <select aria-label="Sucursal del alta" className={entrada + ' w-full'} value={sucursal} onChange={(e) => setSucursal(e.target.value)}>
          <option value="">Elegir…</option>
          {sucursales.map((s) => <option key={s.codigo} value={s.codigo}>{s.codigo} · {s.nombre}</option>)}
        </select>
      </label>
      <label className="space-y-1 text-xs text-slate-600"><span className="block font-medium">Ingreso (AAAA-MM-DD)</span><input aria-label="Ingreso" className={entrada + ' w-full'} value={ingreso} onChange={(e) => setIngreso(e.target.value)} placeholder="2026-12-01" /></label>
      <label className="space-y-1 text-xs text-slate-600 sm:col-span-2"><span className="block font-medium">CUIL sintético (opcional, prefijo 99)</span><input aria-label="CUIL sintético" className={entrada + ' w-full sm:w-64'} value={cuil} onChange={(e) => setCuil(e.target.value)} placeholder="99-12345678-0" /></label>
      <div className="sm:col-span-2"><Button type="submit" size="sm" disabled={ocupado}><UserPlus className="size-3.5" /> Confirmar el alta</Button></div>
    </form>
  )
}

function FormAsociar({ empleados, candidatos, ocupado, onEnviar }: { empleados: Empleado[]; candidatos: Empleado[]; ocupado: boolean; onEnviar: (id: string) => void }) {
  const [busqueda, setBusqueda] = useState('')
  const [id, setId] = useState(candidatos[0]?.id ?? '')
  const q = busqueda.trim().toLowerCase()
  const opciones = [...candidatos, ...empleados.filter((e) => !candidatos.includes(e) && (q === '' ? false : e.apellidoNombre.toLowerCase().includes(q) || (e.legajoDestino ?? '').includes(q)))].slice(0, 15)
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
      <label className="block space-y-1 text-xs text-slate-600">
        <span className="block font-medium">Buscar empleado (nombre o legajo)</span>
        <input aria-label="Buscar empleado para asociar" className={entrada + ' w-full sm:w-72'} value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      </label>
      <label className="block space-y-1 text-xs text-slate-600">
        <span className="block font-medium">Empleado</span>
        <select aria-label="Empleado a asociar" className={entrada + ' w-full sm:w-96'} value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">Elegir…</option>
          {opciones.map((e) => <option key={e.id} value={e.id}>{e.apellidoNombre} · legajo {e.legajoDestino}</option>)}
        </select>
      </label>
      <p className="text-xs text-slate-500">Las novedades pasan a ese empleado y la próxima vez este legajo y nombre del Excel ya se reconocen solos.</p>
      <Button size="sm" disabled={ocupado || id === ''} onClick={() => onEnviar(id)}>Confirmar la asociación</Button>
    </div>
  )
}

function BajaExplicita({ empleados }: { empleados: Empleado[] }) {
  const [id, setId] = useState('')
  const [fecha, setFecha] = useState('')
  const [errores, setErrores] = useState<ErrorAlta[]>([])
  const [hecho, setHecho] = useState<string | null>(null)
  const conEgreso = empleados.filter((e) => e.egreso !== null)
  const activos = empleados.filter((e) => e.egreso === null)

  async function registrar() {
    const r = await registrarBaja(puertosNomina, { companyId: fixture.empresa.id, employeeId: id, fecha })
    setErrores(r.ok ? [] : r.errores)
    setHecho(r.ok ? `Baja registrada: ${empleados.find((e) => e.id === id)?.apellidoNombre}, egreso ${fecha}.` : null)
    if (r.ok) setId('')
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Baja explícita</CardTitle>
        <CardDescription>La única forma de dar de baja: alguien la carga, con fecha de egreso. Que falte en el Excel o en S360_NOMINA no cambia nada. Egresos cargados: {conEgreso.length}.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1 text-xs text-slate-600">
            <span className="block font-medium">Empleado</span>
            <select aria-label="Empleado a dar de baja" className={entrada} value={id} onChange={(e) => setId(e.target.value)}>
              <option value="">Elegir…</option>
              {activos.map((e) => <option key={e.id} value={e.id}>{e.apellidoNombre} · legajo {e.legajoDestino}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs text-slate-600"><span className="block font-medium">Fecha de egreso</span><input aria-label="Fecha de egreso" className={entrada} value={fecha} onChange={(e) => setFecha(e.target.value)} placeholder="2026-12-20" /></label>
          <Button size="sm" variant="outline" disabled={id === '' || fecha === ''} onClick={() => void registrar()}><UserX className="size-3.5" /> Registrar baja</Button>
        </div>
        {hecho && <p role="status" className="text-xs text-emerald-700">{hecho}</p>}
        {errores.length > 0 && <ul role="alert" className="list-disc pl-5 text-xs text-red-700">{errores.map((e, i) => <li key={i}>{e.mensaje}</li>)}</ul>}
        {conEgreso.length > 0 && <ul className="text-xs text-slate-600">{conEgreso.map((e) => <li key={e.id}>{e.apellidoNombre} · egreso {e.egreso}</li>)}</ul>}
      </CardContent>
    </Card>
  )
}
