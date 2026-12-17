// Esquemas y versiones con vista previa (D7, ARCH §4.1 / ADR-005): el formulario edita la `definicion` del
// esquema, la vista previa se arma con los generadores reales y guardar crea una versión nueva (nunca pisa).
import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Download, Save, Upload } from 'lucide-react'
import { fixture, puertosEsquemas, USUARIO_DEMO } from '../datos/store'
import { useConfig } from '../datos/useConfig'
import { claveEsquema, useEsquemas } from '../datos/useEsquemas'
import { descargar } from '../descargas'
import { cn } from '../lib-utils'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'
import type { DefAnchoFijo, DefXlsx, DefXlsxColumna, DefAnchoFijoCampo, EsquemaDestino, Hallazgo } from '../../packages/nucleo/src/destinos/tipos'
import { armarLoteReferencia, configReferencia, mapeosDe4Digitos } from '../../packages/nucleo/src/destinos/__fixtures__/ggm-referencia/emision'
import { xlsxObservadoEstiloHolistor } from '../../packages/nucleo/src/destinos/__fixtures__/ggm-referencia/xlsx-observado'
import { validarEsquema } from '../../packages/nucleo/src/destinos/comun/esquema'
import { guardarNuevaVersionEsquema } from '../../packages/nucleo/src/destinos/comun/esquema-servicio'
import { proponerEsquemaDesdeXlsx, type ResultadoPropuesta } from '../../packages/nucleo/src/destinos/comun/esquema-desde-xlsx'
import {
  crearVersionEsquema, diffEsquemas, moverCampoAnchoFijo, moverColumnaXlsx, versionesDe, versionVigente, type EsquemaConNombre,
} from '../../packages/nucleo/src/destinos/comun/esquema-version'
import { MIME_XLSX } from '../../packages/nucleo/src/destinos/holistor'
import { vistaPreviaHolistor } from '../../packages/nucleo/src/destinos/holistor/vista-previa'
import type { VistaAnchoFijo, VistaXlsx } from '../../packages/nucleo/src/destinos/comun/vista-previa'

type Def = DefXlsx | DefAnchoFijo
const copiar = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T
const CAMPOS_VALOR = ['porcentaje', 'cantidad', 'importe']
const INPUT = 'w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm'
const num = (v: string): number | undefined => (v.trim() === '' ? undefined : Number(v))

export function Esquemas() {
  const { esquemas, registros } = useEsquemas()
  const cfgDatos = useConfig()
  const nombres = useMemo(() => [...new Set(esquemas.map((e) => e.nombre))], [esquemas])
  const [nombre, setNombre] = useState(nombres[0] ?? '')
  const [verSel, setVerSel] = useState<number | null>(null)
  const versiones = useMemo(() => versionesDe(esquemas, nombre), [esquemas, nombre])
  const vigente = versionVigente(esquemas, nombre)
  const base: EsquemaConNombre | null = versiones.find((v) => v.version === verSel) ?? vigente
  // El borrador pertenece a una versión concreta: al cambiar de esquema o de versión se vuelve a ella en el mismo render.
  const [borradorDe, setBorradorDe] = useState<{ clave: string; def: Def } | null>(null)
  const [propuesta, setPropuesta] = useState<ResultadoPropuesta | null>(null)
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [nombreNuevo, setNombreNuevo] = useState('')
  const entrada = useRef<HTMLInputElement>(null)

  const claveBase = base ? claveEsquema(base) : ''
  useEffect(() => { setPropuesta(null) }, [claveBase])
  if (!base || !vigente) return null
  const def: Def = borradorDe?.clave === claveBase ? borradorDe.def : base.definicion
  const setBorrador = (d: Def) => setBorradorDe({ clave: claveBase, def: d })

  const plan = crearVersionEsquema(esquemas, nombre, base.tipo, def)
  const candidato = { tipo: base.tipo, version: vigente.version + 1, definicion: def } as EsquemaDestino
  const hallazgosEsquema = validarEsquema(candidato)
  const cambiosVsVigente = diffEsquemas(vigente, candidato)
  const esEscritorio = nombre === 'HOLISTOR_WIN_TXT38'

  const aplicar = (f: (d: Def) => Def) => { setMensaje(null); setBorrador(f(copiar(def))) }

  async function guardar() {
    if (!plan.ok || guardando) return
    setGuardando(true)
    const r = await guardarNuevaVersionEsquema(puertosEsquemas, { nombre, tipo: base!.tipo, definicion: def, usuario: USUARIO_DEMO })
    setGuardando(false)
    if (r.ok) { setVerSel(r.esquema.version); setMensaje({ ok: true, texto: `Guardada ${r.esquema.nombre} v${r.esquema.version}. La v${r.esquema.version - 1} queda como estaba.` }) }
    else setMensaje({ ok: false, texto: r.hallazgos.map((h) => h.mensaje).join(' ') })
  }

  async function crearNuevo() {
    const n = nombreNuevo.trim()
    if (guardando || n === '') return
    if (nombres.includes(n)) { setMensaje({ ok: false, texto: `Ya existe ${n}: para cambiarlo guardá una versión nueva desde el editor.` }); return }
    setGuardando(true)
    const r = await guardarNuevaVersionEsquema(puertosEsquemas, { nombre: n, tipo: base!.tipo, definicion: def, usuario: USUARIO_DEMO })
    setGuardando(false)
    if (r.ok) {
      setNombre(r.esquema.nombre); setVerSel(null); setBorradorDe(null); setPropuesta(null); setNombreNuevo('')
      setMensaje({ ok: true, texto: `Creado ${r.esquema.nombre} v1. Ya aparece en Emisión y Holistor como esquema elegible.` })
    } else setMensaje({ ok: false, texto: r.hallazgos.map((h) => h.mensaje).join(' ') })
  }

  async function proponer(bytes: Uint8Array) {
    const r = proponerEsquemaDesdeXlsx(bytes, { base: vigente })
    setPropuesta(r)
    setMensaje(null)
    if (r.ok) setBorrador(copiar(r.esquema.definicion))
    else if (r.definicionParcial) setBorrador(copiar(r.definicionParcial))
  }
  async function alElegir(e: React.ChangeEvent<HTMLInputElement>) {
    const a = e.target.files?.[0]
    e.target.value = ''
    if (a) await proponer(new Uint8Array(await a.arrayBuffer()))
  }

  return (
    <div className="space-y-4" data-seccion="esquemas">
      <p className="text-sm text-slate-500">
        Un esquema es un dato: el orden, los encabezados y las posiciones del archivo salen de acá, no del código. Editar no pisa nada: se guarda como versión nueva y la anterior queda tal cual. La vista previa usa los generadores de la emisión con los datos del fixture.
      </p>

      <div className="grid gap-3 md:grid-cols-[minmax(0,260px)_1fr]">
        <div className="space-y-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Esquema y versión</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <label className="block text-xs text-slate-600">
              <span className="block font-medium">Esquema</span>
              <select aria-label="Esquema" value={nombre} onChange={(e) => { setNombre(e.target.value); setVerSel(null); setMensaje(null) }} className={INPUT}>
                {nombres.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <ul className="space-y-1" aria-label="Versiones">
              {[...versiones].reverse().map((v) => {
                const reg = registros.find((r) => r.nombre === v.nombre && r.version === v.version)
                return (
                  <li key={v.version}>
                    <button onClick={() => setVerSel(v.version)} aria-pressed={v.version === base.version}
                      className={cn('w-full rounded-md border px-2 py-1.5 text-left text-xs', v.version === base.version ? 'border-amber-400 bg-amber-50' : 'border-slate-200 hover:bg-slate-50')}>
                      <span className="flex items-center gap-1.5 font-medium">v{v.version} <Badge variant="outline">{v.tipo}</Badge>{v.version === vigente.version && <Badge variant="verde">vigente</Badge>}</span>
                      <span className="block text-slate-500">{reg ? `${reg.creadoEn.slice(0, 16).replace('T', ' ')} · ${reg.usuario}` : 'semilla (ARCH §4.1)'}</span>
                      {reg && reg.cambios.length > 0 && <span className="mt-0.5 block text-slate-500">{reg.cambios.slice(0, 2).join(' ')}{reg.cambios.length > 2 ? ` (+${reg.cambios.length - 2})` : ''}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
            <p className="text-[11px] text-slate-500">La vigente es la mayor versión; es la que Emisión y Holistor ofrecen primero. Podés emitir con una anterior eligiéndola ahí.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Esquema nuevo</CardTitle>
            <CardDescription>Para otro destino: arranca en v1 con la definición que tenés en el editor ({nombre} v{base.version}, tipo {base.tipo}, con tus cambios sin guardar). Los de Holistor no se tocan.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <label className="block text-xs text-slate-600">
              <span className="block font-medium">Nombre</span>
              <input aria-label="Nombre del esquema nuevo" value={nombreNuevo} onChange={(e) => { setNombreNuevo(e.target.value); setMensaje(null) }} placeholder="MI_DESTINO_XLSX" className={INPUT} />
            </label>
            <Button size="sm" variant="outline" onClick={() => void crearNuevo()} disabled={guardando || nombreNuevo.trim() === ''}><Save className="size-3.5" /> Crear esquema nuevo</Button>
            <p className="text-[11px] text-slate-500">3 a 60 caracteres: letras, números, guion y guion bajo.</p>
          </CardContent>
        </Card>
        </div>

        <div className="space-y-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
                Editor sobre la v{base.version} → nueva v{vigente.version + 1}
                {cambiosVsVigente.length > 0 ? <Badge variant="ambar">{cambiosVsVigente.length} cambio(s) sin guardar</Badge> : <Badge variant="outline">sin cambios</Badge>}
              </CardTitle>
              {base.version !== vigente.version && <CardDescription>Estás partiendo de una versión anterior: al guardar se crea la v{vigente.version + 1} con esta definición.</CardDescription>}
            </CardHeader>
            <CardContent className="space-y-3">
              {base.tipo === 'xlsx'
                ? <EditorXlsx def={def as DefXlsx} aplicar={aplicar} />
                : <EditorAnchoFijo def={def as DefAnchoFijo} aplicar={aplicar} />}

              {hallazgosEsquema.length > 0 && <ListaHallazgos hallazgos={hallazgosEsquema} titulo="El esquema no es válido, no se puede guardar" />}
              {cambiosVsVigente.length > 0 && (
                <div className="rounded-md border border-slate-200 bg-slate-50 p-2 text-xs text-slate-700">
                  <p className="font-medium">Qué cambia respecto de la v{vigente.version}</p>
                  <ul className="list-disc pl-5">{cambiosVsVigente.map((c, i) => <li key={i}>{c}</li>)}</ul>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={() => void guardar()} disabled={!plan.ok || guardando}><Save className="size-3.5" /> Guardar como v{vigente.version + 1}</Button>
                <Button size="sm" variant="outline" onClick={() => { setBorradorDe(null); setPropuesta(null); setMensaje(null) }} disabled={cambiosVsVigente.length === 0 && !propuesta}>Descartar cambios</Button>
                {!plan.ok && plan.motivo === 'sin_cambios' && <span className="text-xs text-slate-500">Editá algo para poder guardar.</span>}
              </div>
              {mensaje && (
                <p role="status" className={cn('flex items-center gap-1.5 text-xs', mensaje.ok ? 'text-emerald-700' : 'text-red-700')}>
                  {mensaje.ok ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />} {mensaje.texto}
                </p>
              )}
            </CardContent>
          </Card>

          {base.tipo === 'xlsx' && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Proponer desde un xlsx observado</CardTitle>
                <CardDescription>Subí el archivo que bajó Holistor (o uno parecido): se detecta la hoja, la fila del encabezado, el orden, el tipo de cada celda, los largos y los decimales, y se carga arriba como borrador para revisar.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <input ref={entrada} type="file" accept=".xlsx" aria-label="Archivo xlsx observado" className="hidden" onChange={(e) => void alElegir(e)} />
                  <Button size="sm" variant="outline" onClick={() => entrada.current?.click()}><Upload className="size-3.5" /> Subir xlsx</Button>
                  <Button size="sm" variant="outline" onClick={() => void proponer(xlsxObservadoEstiloHolistor())}>Probar con el ejemplo sintético</Button>
                  <Button size="sm" variant="ghost" onClick={() => descargar({ nombre: 'ejemplo_estilo_holistor.xlsx', mime: MIME_XLSX, bytes: xlsxObservadoEstiloHolistor() })}><Download className="size-3.5" /> Descargar el ejemplo</Button>
                </div>
                {propuesta && (
                  <div className="space-y-1.5 text-xs">
                    {propuesta.ok
                      ? <p className="flex items-center gap-1.5 text-emerald-700"><CheckCircle2 className="size-3.5" /> Propuesta lista: cargada arriba como borrador de la v{propuesta.esquema.version === 1 ? 1 : vigente.version + 1}. Revisala y guardala si está bien.</p>
                      : <ListaHallazgos hallazgos={propuesta.hallazgos} titulo="No se pudo proponer un esquema válido" />}
                    {propuesta.avisos.length > 0 && <ul className="list-disc pl-5 text-amber-800">{propuesta.avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <VistaPreviaEsquema esquema={candidato} esEscritorio={esEscritorio} cfgDatos={cfgDatos} />
        </div>
      </div>
    </div>
  )
}

function ListaHallazgos({ hallazgos, titulo }: { hallazgos: Hallazgo[]; titulo: string }) {
  return (
    <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-800">
      <p className="flex items-center gap-1.5 font-medium"><AlertTriangle className="size-3.5" /> {titulo}</p>
      <ul className="list-disc pl-5">{hallazgos.map((h, i) => <li key={i}>{h.mensaje}</li>)}</ul>
    </div>
  )
}

function Mover({ i, n, mover }: { i: number; n: number; mover: (d: number) => void }) {
  return (
    <span className="inline-flex gap-0.5">
      <button aria-label="Subir" disabled={i === 0} onClick={() => mover(-1)} className="rounded border border-slate-200 p-0.5 disabled:opacity-30 hover:bg-slate-50"><ArrowUp className="size-3" /></button>
      <button aria-label="Bajar" disabled={i === n - 1} onClick={() => mover(1)} className="rounded border border-slate-200 p-0.5 disabled:opacity-30 hover:bg-slate-50"><ArrowDown className="size-3" /></button>
    </span>
  )
}

const celdaIn = 'w-full min-w-14 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs'

function EditorXlsx({ def, aplicar }: { def: DefXlsx; aplicar: (f: (d: Def) => Def) => void }) {
  const cambiar = (i: number, p: Partial<DefXlsxColumna>) => aplicar((d) => { const x = d as DefXlsx; x.columnas[i] = { ...x.columnas[i], ...p }; return x })
  const campo = <K extends keyof DefXlsx>(k: K, v: DefXlsx[K]) => aplicar((d) => ({ ...(d as DefXlsx), [k]: v }))
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-xs text-slate-600"><span className="block font-medium">Hoja</span><input aria-label="Hoja" className={INPUT} value={def.hoja} onChange={(e) => campo('hoja', e.target.value)} /></label>
        <label className="text-xs text-slate-600"><span className="block font-medium">Fila del encabezado</span><input aria-label="Fila del encabezado" type="number" min={1} className={INPUT} value={def.fila_encabezado} onChange={(e) => campo('fila_encabezado', Number(e.target.value))} /></label>
        <label className="text-xs text-slate-600"><span className="block font-medium">Valor vacío</span>
          <select aria-label="Valor vacío" className={INPUT} value={def.vacio} onChange={(e) => campo('vacio', e.target.value as DefXlsx['vacio'])}>
            <option value="celda_vacia">Celda vacía</option><option value="cero">Cero</option>
          </select>
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-left text-slate-500"><tr><th className="px-1 py-1 font-medium">Orden</th><th className="px-1 font-medium">Campo</th><th className="px-1 font-medium">Encabezado</th><th className="px-1 font-medium">Celda</th><th className="px-1 font-medium">Largo</th><th className="px-1 font-medium">Relleno</th><th className="px-1 font-medium">Decimales</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {def.columnas.map((c, i) => (
              <tr key={c.campo + i}>
                <td className="px-1 py-1"><Mover i={i} n={def.columnas.length} mover={(d) => aplicar((x) => moverColumnaXlsx(x as DefXlsx, i, d))} /></td>
                <td className="px-1 font-mono">{c.campo}</td>
                <td className="px-1"><input aria-label={`Encabezado de ${c.campo}`} className={celdaIn} value={c.encabezado} onChange={(e) => cambiar(i, { encabezado: e.target.value })} /></td>
                <td className="px-1">
                  <select aria-label={`Tipo de celda de ${c.campo}`} className={celdaIn} value={c.celda} onChange={(e) => cambiar(i, { celda: e.target.value as 'texto' | 'numero' })}>
                    <option value="texto">texto</option><option value="numero">número</option>
                  </select>
                </td>
                <td className="px-1"><input aria-label={`Largo de ${c.campo}`} type="number" min={1} className={celdaIn} value={c.largo ?? ''} onChange={(e) => cambiar(i, { largo: num(e.target.value) })} disabled={CAMPOS_VALOR.includes(c.campo)} /></td>
                <td className="px-1"><input aria-label={`Relleno de ${c.campo}`} className={celdaIn} maxLength={1} value={c.relleno ?? ''} onChange={(e) => cambiar(i, { relleno: e.target.value === '' ? undefined : e.target.value })} disabled={CAMPOS_VALOR.includes(c.campo)} /></td>
                <td className="px-1"><input aria-label={`Decimales de ${c.campo}`} type="number" min={0} max={4} className={celdaIn} value={c.decimales ?? ''} onChange={(e) => cambiar(i, { decimales: num(e.target.value) })} disabled={!CAMPOS_VALOR.includes(c.campo)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function EditorAnchoFijo({ def, aplicar }: { def: DefAnchoFijo; aplicar: (f: (d: Def) => Def) => void }) {
  const cambiar = (i: number, p: Partial<DefAnchoFijoCampo>) => aplicar((d) => { const x = d as DefAnchoFijo; x.campos[i] = { ...x.campos[i], ...p }; return x })
  const campo = <K extends keyof DefAnchoFijo>(k: K, v: DefAnchoFijo[K]) => aplicar((d) => ({ ...(d as DefAnchoFijo), [k]: v }))
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-xs text-slate-600"><span className="block font-medium">Largo del renglón</span><input aria-label="Largo del renglón" type="number" min={1} className={INPUT} value={def.largo_renglon} onChange={(e) => campo('largo_renglon', Number(e.target.value))} /></label>
        <label className="text-xs text-slate-600"><span className="block font-medium">Largo del código de concepto (recorte)</span><input aria-label="Largo del código de concepto" type="number" min={1} className={INPUT} value={def.concepto_largo ?? ''} onChange={(e) => campo('concepto_largo', num(e.target.value))} /></label>
        <p className="self-end text-xs text-slate-500">{def.codificacion} · {def.fin_de_linea} (fijos)</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-left text-slate-500"><tr><th className="px-1 py-1 font-medium">Orden</th><th className="px-1 font-medium">Campo</th><th className="px-1 font-medium">Desde</th><th className="px-1 font-medium">Hasta</th><th className="px-1 font-medium">Largo</th><th className="px-1 font-medium">Decimales</th><th className="px-1 font-medium">Relleno</th><th className="px-1 font-medium">Obligat.</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {def.campos.map((c, i) => (
              <tr key={c.campo + i}>
                <td className="px-1 py-1"><Mover i={i} n={def.campos.length} mover={(d) => aplicar((x) => moverCampoAnchoFijo(x as DefAnchoFijo, i, d))} /></td>
                <td className="px-1 font-mono">{c.campo}</td>
                <td className="px-1"><input aria-label={`Desde de ${c.campo}`} type="number" min={1} className={celdaIn} value={c.desde} onChange={(e) => cambiar(i, { desde: Number(e.target.value), largo: c.hasta - Number(e.target.value) + 1 })} /></td>
                <td className="px-1"><input aria-label={`Hasta de ${c.campo}`} type="number" min={1} className={celdaIn} value={c.hasta} onChange={(e) => cambiar(i, { hasta: Number(e.target.value), largo: Number(e.target.value) - c.desde + 1 })} /></td>
                <td className="px-1"><input aria-label={`Largo de ${c.campo}`} type="number" min={1} className={celdaIn} value={c.largo} onChange={(e) => cambiar(i, { largo: Number(e.target.value), hasta: c.desde + Number(e.target.value) - 1 })} /></td>
                <td className="px-1"><input aria-label={`Decimales de ${c.campo}`} type="number" min={0} max={4} className={celdaIn} value={c.decimales ?? ''} onChange={(e) => cambiar(i, { decimales: num(e.target.value) })} disabled={!CAMPOS_VALOR.includes(c.campo)} /></td>
                <td className="px-1"><input aria-label={`Relleno de ${c.campo}`} className={celdaIn} maxLength={1} value={c.relleno} onChange={(e) => cambiar(i, { relleno: e.target.value })} /></td>
                <td className="px-1"><input aria-label={`Obligatorio ${c.campo}`} type="checkbox" checked={c.obligatorio} onChange={(e) => cambiar(i, { obligatorio: e.target.checked })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500">Subir o bajar un campo reacomoda las posiciones una a continuación de la otra con sus mismos largos. Para un hueco, editá Desde y Hasta a mano.</p>
    </div>
  )
}

function VistaPreviaEsquema({ esquema, esEscritorio, cfgDatos }: { esquema: EsquemaDestino; esEscritorio: boolean; cfgDatos: ReturnType<typeof useConfig> }) {
  const r = useMemo(() => {
    const mapeos = esEscritorio ? mapeosDe4Digitos(cfgDatos.mapeos) : cfgDatos.mapeos
    const fx = { ...fixture, mapeos, empleados: cfgDatos.empleados }
    const lote = armarLoteReferencia(fx, {}, cfgDatos.novedades)
    return vistaPreviaHolistor(lote, configReferencia(fx, esquema, mapeos), esquema, { maxFilas: 8 })
  }, [esquema, esEscritorio, cfgDatos.mapeos, cfgDatos.empleados, cfgDatos.novedades])
  const bloqueantes = r.hallazgos.filter((h) => h.severidad === 'bloqueante' && h.codigo !== 'ESQUEMA_INVALIDO')
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Vista previa del archivo</CardTitle>
        <CardDescription>Con el borrador de arriba y los datos del fixture (primeras 8 filas). Es el mismo generador que usa Emisión.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {!r.vista.ok
          ? <p className="text-xs text-slate-500">No hay vista previa: {r.vista.hallazgos.map((h) => h.mensaje).join(' ')}</p>
          : r.vista.tipo === 'xlsx' ? <PrevXlsx v={r.vista} /> : <PrevTxt v={r.vista} />}
        {bloqueantes.length > 0 && <ListaHallazgos hallazgos={bloqueantes} titulo="Con este esquema la emisión del fixture se bloquearía" />}
      </CardContent>
    </Card>
  )
}

function PrevXlsx({ v }: { v: VistaXlsx }) {
  return (
    <div className="space-y-1 overflow-x-auto" data-vista="xlsx">
      <p className="text-xs text-slate-500">Hoja <code className="font-mono">{v.hoja}</code> · encabezado en la fila {v.filaEncabezado} · {v.totalFilas} filas en total · sha256 de la muestra <code className="font-mono">{v.sha256.slice(0, 12)}…</code></p>
      <table className="w-full text-xs">
        <thead><tr className="bg-slate-50">{v.encabezados.map((h, i) => <th key={i} className="px-2 py-1 text-left font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {v.filas.map((f, r) => (
            <tr key={r}>{f.map((c, j) => <td key={j} className={cn('px-2 py-1 font-mono whitespace-nowrap', c?.tipo === 'numero' && 'text-right')} title={c ? c.tipo : 'vacía'}>{c?.texto ?? ''}</td>)}</tr>
          ))}
        </tbody>
      </table>
      <p className="text-[11px] text-slate-500">Texto a la izquierda, número a la derecha (pasá el mouse por una celda para ver su tipo).</p>
    </div>
  )
}

function PrevTxt({ v }: { v: VistaAnchoFijo }) {
  const regla = Array.from({ length: v.largoRenglon }, (_, i) => ((i + 1) % 10 === 0 ? String(((i + 1) / 10) % 10) : (i + 1) % 5 === 0 ? '+' : '·')).join('')
  return (
    <div className="space-y-1" data-vista="ancho_fijo">
      <p className="text-xs text-slate-500">Renglones de {v.largoRenglon} caracteres · {v.totalFilas} en total · {v.campos.map((c) => `${c.campo} ${c.desde}–${c.hasta}`).join(' · ')}</p>
      <pre className="overflow-x-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-5">
        <span className="text-slate-400">{regla}</span>{'\n'}
        {v.renglones.map((r) => r.replace(/ /g, '·')).join('\n')}
      </pre>
      <p className="text-[11px] text-slate-500">Los espacios se ven como <code className="font-mono">·</code>.</p>
    </div>
  )
}
