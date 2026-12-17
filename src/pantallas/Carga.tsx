import { useMemo, useState } from 'react'
import { AlertTriangle, FileUp, Save, Upload } from 'lucide-react'
import { fixture, puertosNomina, repo } from '../datos/store'
import { guardar, leer } from '../datos/persistencia'
import { useNomina } from '../datos/useNomina'
import { useContextoEmision } from '../datos/useEmision'
import { hrefDe } from '../router'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'
import { columnasPlantilla } from '../../packages/nucleo/src/destinos/holistor'
import { LIMITES_LECTURA, escribirTablas } from '../../packages/nucleo/src/destinos/comun/xlsx-io'
import { activoEn, cargarEntradaExcel, type AliasEntrada, type AvisoCarga, type ResultadoCargaExcel } from '../../packages/nucleo/src/nomina'
import type { Asignacion, CambioNovedad } from '../../packages/nucleo/src/puertos'

const FILAS_TABLA = 25
const CLAVE_ALIAS = 'alias-entrada'

const lista = (s: string) => s.split(',').map((x) => x.trim()).filter((x) => x !== '')

export function Carga() {
  const d = useNomina()
  const ctxEmision = useContextoEmision()
  const [destinoMarca, setDestinoMarca] = useState('')
  const [modoMarca, setModoMarca] = useState(false)
  const [sucursal, setSucursal] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [mostrar, setMostrar] = useState(FILAS_TABLA)
  const [editadas, setEditadas] = useState<Record<string, string>>({})
  const [resultado, setResultado] = useState<ResultadoCargaExcel | null>(null)
  const [archivo, setArchivo] = useState<string | null>(null)
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [alias, setAlias] = useState<AliasEntrada>(() => leer<AliasEntrada>(CLAVE_ALIAS, {}))

  const columnas = useMemo(() => columnasPlantilla({ empresaCuit: fixture.empresa.cuit, mapeos: d.mapeos }), [d.mapeos])
  const valores = useMemo(() => new Map(d.novedades.map((n) => [`${n.employeeId}|${n.concepto}`, n.valor])), [d.novedades])
  const conNovedades = useMemo(() => new Set(d.novedades.map((n) => n.employeeId)), [d.novedades])
  const pendientes = d.altas.filter((a) => a.estado === 'pendiente')

  const filas = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return d.empleados
      .filter((e) => activoEn(e, fixture.periodo) && (!sucursal || e.sucursal === sucursal) && (q === '' || e.apellidoNombre.toLowerCase().includes(q) || (e.legajoDestino ?? '').includes(q)))
      .sort((a, b) => a.legajoInterno.localeCompare(b.legajoInterno))
  }, [d.empleados, sucursal, busqueda])

  // Marcas para otra liquidación (D6): una celda (empleado + concepto) o el empleado entero.
  const otras = (ctxEmision?.liquidaciones ?? []).filter((l) => l.id !== ctxEmision?.reparto.mensualId)
  const validas = new Set(otras.map((l) => l.id))
  const marcas = (ctxEmision?.asignaciones ?? []).filter((a) => validas.has(a.liquidacionId))
  const destinoCelda = (id: string, c: string) => marcas.find((a) => a.employeeId === id && (a.concepto === c || a.concepto === null))?.liquidacionId
  const destinoEmpleado = (id: string) => marcas.find((a) => a.employeeId === id && a.concepto === null)?.liquidacionId ?? ''
  const etiquetaLiq = (id: string) => otras.find((l) => l.id === id)?.descripcion ?? id
  const destinoActivo = otras.find((l) => l.id === destinoMarca) ? destinoMarca : otras[0]?.id ?? ''
  async function alternarMarca(id: string, c: string) {
    if (!destinoActivo) return
    const a: Asignacion = { liquidacionId: destinoActivo, employeeId: id, concepto: c }
    if (marcas.some((x) => x.liquidacionId === a.liquidacionId && x.employeeId === id && x.concepto === c)) await repo.desmarcarAsignacion(fixture.empresa.id, fixture.periodo, a)
    else await repo.marcarAsignacion(fixture.empresa.id, fixture.periodo, a)
  }
  async function marcarEmpleado(id: string, liquidacionId: string) {
    const previas = marcas.filter((a) => a.employeeId === id && a.concepto === null)
    for (const a of previas) await repo.desmarcarAsignacion(fixture.empresa.id, fixture.periodo, a)
    if (liquidacionId) await repo.marcarAsignacion(fixture.empresa.id, fixture.periodo, { liquidacionId, employeeId: id, concepto: null })
  }

  const clave = (id: string, c: string) => `${id}|${c}`
  const textoCelda = (id: string, c: string) => editadas[clave(id, c)] ?? (valores.get(clave(id, c)) !== undefined ? String(valores.get(clave(id, c))) : '')

  function editar(id: string, c: string, texto: string) {
    setEditadas((e) => {
      const original = valores.get(clave(id, c))
      const igual = texto.trim() === (original !== undefined ? String(original) : '')
      const resto = { ...e }
      delete resto[clave(id, c)]
      return igual ? resto : { ...e, [clave(id, c)]: texto }
    })
  }

  const invalidas = Object.entries(editadas).filter(([, t]) => t.trim() !== '' && !(Number.isFinite(Number(t.replace(',', '.'))) && Number(t.replace(',', '.')) >= 0))

  async function guardarGrilla() {
    const cambios: CambioNovedad[] = Object.entries(editadas).map(([k, t]) => {
      const [employeeId, concepto] = k.split('|')
      return { companyId: fixture.empresa.id, periodo: fixture.periodo, employeeId, concepto, valor: t.trim() === '' ? null : Math.round(Number(t.replace(',', '.')) * 100) / 100, origen: 'grilla' as const }
    })
    const r = await repo.guardarConVersion(cambios, d.version)
    if (r.ok) {
      setEditadas({})
      setMensaje({ tipo: 'ok', texto: `Se guardaron ${cambios.length} cambios (versión ${r.version}).` })
    } else {
      setMensaje({ tipo: 'error', texto: r.motivo === 'version_desactualizada' ? 'Las novedades cambiaron mientras editabas. No se guardó nada: revisá y volvé a intentar.' : r.detalle })
    }
  }

  async function procesar(bytes: Uint8Array, nombre: string) {
    setArchivo(nombre)
    setMensaje(null)
    const r = await cargarEntradaExcel(puertosNomina, { companyId: fixture.empresa.id, periodo: fixture.periodo, empresaCuit: fixture.empresa.cuit, bytes, alias })
    setResultado(r)
    if (r.ok) {
      const n = Object.keys(editadas).length
      setEditadas({})
      if (n > 0) setMensaje({ tipo: 'error', texto: `Al cargar el Excel se descartaron ${n} cambios de la grilla que no estaban guardados.` })
    }
  }

  async function alElegirArchivo(f: File | undefined) {
    if (!f) return
    if (f.size > LIMITES_LECTURA.maxBytes) {
      setArchivo(f.name)
      setResultado({ ok: false, errores: [{ severidad: 'error', codigo: 'DEMASIADO_GRANDE', mensaje: `El archivo pesa más de ${Math.round(LIMITES_LECTURA.maxBytes / 1024 / 1024)} MB.` }] })
      return
    }
    await procesar(new Uint8Array(await f.arrayBuffer()), f.name)
  }

  function guardarAlias(a: AliasEntrada) {
    setAlias(a)
    guardar(CLAVE_ALIAS, a)
  }

  return (
    <div className="space-y-4" data-pantalla="/carga">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold text-slate-900">Carga de novedades</h1>
        <Badge variant="verde">D4 · listo</Badge>
      </div>
      <p className="text-sm text-slate-500">
        Subí el Excel con las novedades del mes o editá la grilla. Un legajo o nombre que no está en la nómina <strong>no se guarda</strong>: queda en{' '}
        <a className="text-amber-700 underline" href={hrefDe('/altas')}>Altas pendientes</a> hasta que alguien lo resuelva. Un empleado que no viene en el Excel sigue activo.
      </p>

      {pendientes.length > 0 && (
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <AlertTriangle className="size-4" aria-hidden />
          <span>
            {pendientes.length} {pendientes.length === 1 ? 'alta pendiente bloquea' : 'altas pendientes bloquean'} la emisión.{' '}
            <a className="font-medium underline" href={hrefDe('/altas')}>Resolverlas</a>
          </span>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Subir Excel de novedades</CardTitle>
          <CardDescription>
            Las columnas se reconocen por su encabezado (en cualquier orden): la etiqueta de la <a className="text-amber-700 underline" href={hrefDe('/plantilla')}>plantilla</a>, el código del concepto o un alias. Máximo {Math.round(LIMITES_LECTURA.maxBytes / 1024 / 1024)} MB y {LIMITES_LECTURA.maxFilas} filas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm font-medium hover:bg-muted">
              <Upload className="size-3.5" /> Elegir .xlsx
              <input type="file" accept=".xlsx" className="sr-only" aria-label="Archivo de novedades" onChange={(e) => { void alElegirArchivo(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <Button variant="outline" onClick={() => void procesar(escribirTablas([{ nombre: 'Novedades', tabla: fixture.entradaExcel }]), 'ejemplo-novedades.xlsx')}>
              <FileUp className="size-3.5" /> Usar el Excel de ejemplo (39 filas, 2 desconocidos)
            </Button>
            {archivo && <span className="text-xs text-slate-500">Último archivo: <code className="font-mono">{archivo}</code></span>}
          </div>

          {resultado && !resultado.ok && (
            <div role="alert" className="space-y-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <p className="font-medium">No se pudo cargar el archivo. No se guardó nada.</p>
              <ul className="list-disc pl-5">{resultado.errores.map((e, i) => <li key={i}>{e.mensaje}</li>)}</ul>
            </div>
          )}
          {resultado?.ok && <ResumenCarga r={resultado} />}

          <details className="rounded-md border border-slate-200 px-3 py-2 text-xs text-slate-600">
            <summary className="cursor-pointer font-medium">Alias de columnas (opcional)</summary>
            <p className="mt-2">Nombres alternativos de los encabezados, separados por coma. Se guardan en este navegador.</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <CampoAlias etiqueta="Legajo" valor={alias.legajo ?? []} onCambio={(v) => guardarAlias({ ...alias, legajo: v })} />
              <CampoAlias etiqueta="Apellido y Nombre" valor={alias.nombre ?? []} onCambio={(v) => guardarAlias({ ...alias, nombre: v })} />
              {columnas.map((c) => (
                <CampoAlias key={c.concepto} etiqueta={c.etiqueta} valor={alias.conceptos?.[c.concepto] ?? []} onCambio={(v) => guardarAlias({ ...alias, conceptos: { ...alias.conceptos, [c.concepto]: v } })} />
              ))}
            </div>
          </details>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Grilla de novedades · {fixture.periodo}</CardTitle>
          <CardDescription>{filas.length} empleados activos · columnas de la plantilla del estudio. Vacío = sin novedad. Versión de los datos: <code className="font-mono">{d.version}</code></CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Sucursal</span>
              <select aria-label="Sucursal" value={sucursal} onChange={(e) => { setSucursal(e.target.value); setMostrar(FILAS_TABLA) }} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                <option value="">Todas</option>
                {d.sucursales.map((s) => <option key={s.codigo} value={s.codigo}>{s.codigo} · {s.nombre}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Buscar</span>
              <input aria-label="Buscar empleado" value={busqueda} onChange={(e) => { setBusqueda(e.target.value); setMostrar(FILAS_TABLA) }} placeholder="Nombre o legajo" className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" />
            </label>
            <div className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Marcar para otra liquidación</span>
              <div className="flex items-center gap-2">
                <select aria-label="Liquidación a marcar" value={destinoActivo} onChange={(e) => setDestinoMarca(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" disabled={otras.length === 0}>
                  {otras.map((l) => <option key={l.id} value={l.id}>{l.descripcion}</option>)}
                </select>
                <Button variant={modoMarca ? 'default' : 'outline'} size="sm" aria-pressed={modoMarca} disabled={otras.length === 0} onClick={() => setModoMarca((m) => !m)}>{modoMarca ? 'Marcando celdas…' : 'Marcar celdas'}</Button>
              </div>
            </div>
            <div className="ml-auto flex items-center gap-2">
              {Object.keys(editadas).length > 0 && (
                <>
                  <span className="text-xs text-slate-600">{Object.keys(editadas).length} sin guardar</span>
                  <Button variant="outline" size="sm" onClick={() => setEditadas({})}>Descartar</Button>
                  <Button size="sm" disabled={invalidas.length > 0 || d.version === ''} onClick={() => void guardarGrilla()}><Save className="size-3.5" /> Guardar cambios</Button>
                </>
              )}
            </div>
          </div>
          {invalidas.length > 0 && <p role="alert" className="text-xs text-red-700">Hay {invalidas.length} valores que no son un número positivo: corregilos para guardar.</p>}
          {mensaje && <p role="status" className={mensaje.tipo === 'ok' ? 'text-xs text-emerald-700' : 'text-xs text-red-700'}>{mensaje.texto}</p>}

          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-2 py-1.5 font-medium">Legajo</th>
                  <th className="px-2 py-1.5 font-medium">Apellido y Nombre</th>
                  <th className="px-2 py-1.5 font-medium">Suc.</th>
                  <th className="px-2 py-1.5 font-medium" title="Todo el empleado a otra liquidación (Liq. final, Vacaciones…)">Liq.</th>
                  {columnas.map((c) => <th key={c.concepto} className="px-2 py-1.5 font-medium whitespace-nowrap">{c.etiqueta}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filas.slice(0, mostrar).map((e) => (
                  <tr key={e.id}>
                    <td className="px-2 py-1 tabular-nums">{e.legajoDestino}</td>
                    <td className="px-2 py-1 whitespace-nowrap">
                      {e.apellidoNombre}
                      {!conNovedades.has(e.id) && <Badge variant="ambar" className="ml-2" title="Sin novedades este mes. No es una baja: sigue activo.">Sin novedades · activo</Badge>}
                    </td>
                    <td className="px-2 py-1">{e.sucursal}</td>
                    <td className="px-1 py-0.5">
                      <select aria-label={`Liquidación de ${e.apellidoNombre}`} value={destinoEmpleado(e.id)} onChange={(ev) => void marcarEmpleado(e.id, ev.target.value)} className={`rounded border px-1 py-1 ${destinoEmpleado(e.id) ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : 'border-transparent bg-transparent text-slate-500'}`}>
                        <option value="">Mensual</option>
                        {otras.map((l) => <option key={l.id} value={l.id}>{l.descripcion}</option>)}
                      </select>
                    </td>
                    {columnas.map((c) => {
                      const k = clave(e.id, c.concepto)
                      const sucia = k in editadas
                      const marca = destinoCelda(e.id, c.concepto)
                      return (
                        <td key={c.concepto} className={`px-1 py-0.5 ${marca ? 'bg-indigo-50' : ''} ${modoMarca ? 'cursor-pointer' : ''}`} onClick={modoMarca ? () => void alternarMarca(e.id, c.concepto) : undefined} title={marca ? `Va a ${etiquetaLiq(marca)}` : undefined}>
                          <input
                            aria-label={`${e.apellidoNombre} · ${c.etiqueta}`}
                            inputMode="decimal"
                            value={textoCelda(e.id, c.concepto)}
                            readOnly={modoMarca}
                            onChange={(ev) => editar(e.id, c.concepto, ev.target.value)}
                            className={`w-20 rounded border px-1.5 py-1 text-right tabular-nums ${sucia ? 'border-amber-400 bg-amber-50' : marca ? 'border-indigo-300 bg-transparent' : 'border-transparent bg-transparent hover:border-slate-200'} ${modoMarca ? 'pointer-events-none' : ''}`}
                          />
                          {marca && <span className="block text-right text-[9px] leading-none text-indigo-700">→ {etiquetaLiq(marca)}</span>}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filas.length > mostrar && (
            <Button variant="outline" size="sm" onClick={() => setMostrar((m) => m + FILAS_TABLA)}>Mostrar más ({filas.length - mostrar} restantes)</Button>
          )}
          <p className="text-xs text-slate-500">Las celdas en violeta van a otra liquidación; el resto va a la Mensual. Con «Marcar celdas» un clic marca o desmarca la celda para la liquidación elegida; la columna «Liq.» manda al empleado entero. El detalle está en <a className="text-amber-700 underline" href={hrefDe('/liquidaciones')}>Liquidaciones</a>.</p>
        </CardContent>
      </Card>
    </div>
  )
}

function CampoAlias({ etiqueta, valor, onCambio }: { etiqueta: string; valor: string[]; onCambio: (v: string[]) => void }) {
  const [texto, setTexto] = useState(valor.join(', '))
  return (
    <label className="space-y-0.5">
      <span className="block font-medium">{etiqueta}</span>
      <input aria-label={`Alias de ${etiqueta}`} value={texto} onChange={(e) => { setTexto(e.target.value); onCambio(lista(e.target.value)) }} className="w-full rounded border border-slate-300 bg-white px-1.5 py-1" placeholder="p. ej. Matrícula, Nº" />
    </label>
  )
}

function ResumenCarga({ r }: { r: Extract<ResultadoCargaExcel, { ok: true }> }) {
  const s = r.resumen
  const [verTodos, setVerTodos] = useState(false)
  const avisos: AvisoCarga[] = r.avisos.filter((a) => a.severidad !== 'info' || verTodos)
  return (
    <div role="status" className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-sm text-slate-800">
      <p className="font-medium text-emerald-800">Archivo leído: {s.filas} filas.</p>
      <ul className="grid gap-x-6 gap-y-0.5 text-xs sm:grid-cols-2">
        <li>{s.empleadosConNovedades} empleados de la nómina con novedades</li>
        <li>Celdas nuevas: {s.celdasNuevas} · modificadas: {s.celdasModificadas} · sin cambios: {s.celdasIguales}</li>
        <li><strong>{r.pendientes.length}</strong> altas pendientes (sus novedades no se guardaron){s.pendientesNuevas > 0 ? ` · ${s.pendientesNuevas} nuevas` : ''}</li>
        <li>{s.sinNovedades.length} empleados activos sin fila en el Excel: siguen activos, no son bajas</li>
      </ul>
      {r.pendientes.length > 0 && <a className="block text-xs font-medium text-amber-700 underline" href={hrefDe('/altas')}>Ir a Altas pendientes →</a>}
      {avisos.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-slate-600">
          {avisos.slice(0, 12).map((a, i) => <li key={i} className={a.severidad === 'error' ? 'text-red-700' : undefined}>{a.mensaje}</li>)}
          {avisos.length > 12 && <li>… y {avisos.length - 12} más</li>}
        </ul>
      )}
      <button type="button" className="block text-xs text-slate-500 underline" onClick={() => setVerTodos((v) => !v)}>{verTodos ? 'Ocultar notas informativas' : 'Ver también las notas informativas'}</button>
    </div>
  )
}
