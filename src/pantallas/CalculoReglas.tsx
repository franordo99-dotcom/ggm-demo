import { useMemo, useState } from 'react'
import { Download, FileUp, Pencil, Plus, Save, Upload } from 'lucide-react'
import {
  calculadoraEjemplo, guardarReglaNueva, importarResultadoExcel, reglasVigentes, sinVersion, validarRegla,
  type ErrorConfiguracion, type ErrorRegla, type ReglaCalculo,
} from '../../packages/nucleo/src/calculo'
import { LIMITES_LECTURA, escribirTablas } from '../../packages/nucleo/src/destinos/comun/xlsx-io'
import { fixture, puertosCalculo, USUARIO_DEMO } from '../datos/store'
import type { DatosCalculo } from '../datos/useCalculo'
import { descargar } from '../descargas'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'

const companyId = fixture.empresa.id
const periodo = fixture.periodo
const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

type Borrador = Omit<ReglaCalculo, 'version'> & { nueva: boolean }

function ultimasVersiones(reglas: ReglaCalculo[]): ReglaCalculo[] {
  const m = new Map<string, ReglaCalculo>()
  for (const r of reglas) {
    const p = m.get(r.clave)
    if (!p || r.version > p.version) m.set(r.clave, r)
  }
  return [...m.values()].sort((a, b) => a.clave.localeCompare(b.clave))
}

const PELIGROSAS = ['eval("1+1")', 'nov.constructor', 'globalThis.process', 'nov["HE_50"]', 'emp.remuneracion * nov.HE_5O', 'emp.convenio + 1']

export function PanelReglas({ d }: { d: DatosCalculo }) {
  const ultimas = useMemo(() => ultimasVersiones(d.reglas), [d.reglas])
  const vigentes = useMemo(() => new Set(reglasVigentes(d.reglas, periodo).map((r) => r.clave)), [d.reglas])
  const [edicion, setEdicion] = useState<Borrador | null>(null)
  const [errores, setErrores] = useState<{ reglas: ErrorRegla[]; config: ErrorConfiguracion[] } | null>(null)
  const [mensaje, setMensaje] = useState<string | null>(null)

  const catalogo = useMemo(
    () => ({ conceptos: d.conceptos.map((c) => c.codigo), tablas: [...new Set(d.tablas.map((t) => t.tabla))], reglas: ultimas.filter((r) => r.activa && r.clave !== edicion?.clave).map((r) => r.clave) }),
    [d.conceptos, d.tablas, ultimas, edicion?.clave],
  )
  const enVivo = useMemo(() => (edicion ? validarRegla({ ...edicion, version: 0 }, catalogo) : []), [edicion, catalogo])
  const salidas = d.conceptos.filter((c) => c.unidad === 'importe')

  function editar(r: ReglaCalculo) {
    setErrores(null)
    setMensaje(null)
    setEdicion({ ...sinVersion(r), vigenteDesde: periodo, nueva: false })
  }
  function nueva() {
    setErrores(null)
    setMensaje(null)
    setEdicion({ clave: '', tipo: 'formula', vigenteDesde: periodo, activa: true, conceptoSalida: null, condicion: null, expresion: '', redondeo: { decimales: 2, modo: 'half_up' }, nueva: true })
  }
  async function guardar(r: Omit<ReglaCalculo, 'version'>) {
    const res = await guardarReglaNueva(puertosCalculo, { companyId, regla: r, usuario: USUARIO_DEMO })
    if (res.ok) {
      setErrores(null)
      setEdicion(null)
      setMensaje(`Regla ${res.regla.clave} guardada como versión ${res.regla.version}. Los borradores anteriores quedan desactualizados: volvé a calcular.`)
    } else {
      setErrores({ reglas: res.errores, config: res.configuracion })
    }
  }
  const alternar = (r: ReglaCalculo) => {
    void guardar({ ...sinVersion(r), vigenteDesde: periodo, activa: !r.activa })
  }
  const guardarEdicion = () => {
    if (!edicion) return
    const { nueva: _n, ...r } = edicion
    void _n
    void guardar({ ...r, condicion: r.condicion && r.condicion.trim() !== '' ? r.condicion : null })
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Reglas</CardTitle>
          <CardDescription>
            Cada cambio guarda una <strong>versión nueva</strong> y la traza registra cuál se usó. El texto se analiza al guardar: una regla con un error (de sintaxis, de tipos, un nombre mal escrito o un ciclo entre reglas) no se guarda.
            Operadores <code className="font-mono">+ - * / ( ) and or not == != &lt; &lt;= &gt; &gt;=</code>; funciones <code className="font-mono">base tabla min max round if</code>; nada más.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr><th className="px-2 py-1.5 font-medium">Regla</th><th className="px-2 py-1.5 font-medium">Condición</th><th className="px-2 py-1.5 font-medium">Expresión</th><th className="px-2 py-1.5 font-medium">Salida</th><th className="px-2 py-1.5 font-medium">Estado</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 align-top">
                {ultimas.map((r) => (
                  <tr key={r.clave} data-regla={r.clave}>
                    <td className="px-2 py-1.5">
                      <span className="font-mono font-medium">{r.clave}</span> <span className="text-slate-400">v{r.version}</span>
                      {r.descripcion && <span className="mt-0.5 block max-w-56 text-[11px] text-slate-500">{r.descripcion}</span>}
                    </td>
                    <td className="px-2 py-1.5 font-mono">{r.condicion ?? <span className="text-slate-400">—</span>}</td>
                    <td className="px-2 py-1.5 font-mono">{r.tipo === 'formula' ? r.expresion : <Badge variant="ambar">importa de {r.importar?.encabezadoValor ?? 'Excel'}</Badge>}</td>
                    <td className="px-2 py-1.5">{r.conceptoSalida ? <code className="font-mono">{r.conceptoSalida}</code> : <span className="text-slate-400">auxiliar</span>}</td>
                    <td className="px-2 py-1.5">{r.activa ? (vigentes.has(r.clave) ? <Badge variant="verde">Activa</Badge> : <Badge variant="outline">Vigente desde {r.vigenteDesde}</Badge>) : <Badge variant="outline">Desactivada</Badge>}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap">
                      {r.tipo === 'formula' && <Button variant="outline" size="sm" onClick={() => editar(r)} aria-label={`Editar ${r.clave}`}><Pencil className="size-3" /> Editar</Button>}{' '}
                      <Button variant="outline" size="sm" onClick={() => alternar(r)}>{r.activa ? 'Desactivar' : 'Activar'}</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={nueva}><Plus className="size-3.5" /> Nueva regla de fórmula</Button>
            {mensaje && <p role="status" className="text-xs text-emerald-700">{mensaje}</p>}
          </div>
          {errores && errores.reglas.length === 0 && errores.config.length > 0 && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              <p className="font-medium">No se guardó: deja a las reglas mal configuradas.</p>
              <ul className="list-disc pl-5">{errores.config.map((e, i) => <li key={i}><code className="font-mono">{e.codigo}</code> · {e.mensaje}</li>)}</ul>
            </div>
          )}

          {edicion && (
            <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-3" data-editor-regla>
              <p className="text-sm font-medium text-slate-800">{edicion.nueva ? 'Nueva regla' : <>Editar <span className="font-mono">{edicion.clave}</span> (se guarda como versión nueva)</>}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {edicion.nueva && (
                  <label className="space-y-1 text-xs text-slate-600">
                    <span className="block font-medium">Clave</span>
                    <input aria-label="Clave de la regla" value={edicion.clave} onChange={(e) => setEdicion({ ...edicion, clave: e.target.value.toUpperCase() })} placeholder="MI_REGLA" className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm" />
                  </label>
                )}
                <label className="space-y-1 text-xs text-slate-600">
                  <span className="block font-medium">Concepto de salida</span>
                  <select aria-label="Concepto de salida" value={edicion.conceptoSalida ?? ''} onChange={(e) => setEdicion({ ...edicion, conceptoSalida: e.target.value === '' ? null : e.target.value })} className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                    <option value="">(ninguno: regla auxiliar)</option>
                    {salidas.map((c) => <option key={c.codigo} value={c.codigo}>{c.codigo} · {c.nombre}</option>)}
                  </select>
                </label>
                <label className="space-y-1 text-xs text-slate-600 sm:col-span-2">
                  <span className="block font-medium">Condición (opcional)</span>
                  <input aria-label="Condición" value={edicion.condicion ?? ''} onChange={(e) => setEdicion({ ...edicion, condicion: e.target.value })} className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm" placeholder='nov.HE_50 > 0' />
                  <Errores campo="condicion" errores={enVivo} texto={edicion.condicion ?? ''} />
                </label>
                <label className="space-y-1 text-xs text-slate-600 sm:col-span-2">
                  <span className="block font-medium">Expresión</span>
                  <textarea aria-label="Expresión" rows={2} value={edicion.expresion} onChange={(e) => setEdicion({ ...edicion, expresion: e.target.value })} className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm" placeholder="emp.remuneracion / 200 * 1.5 * nov.HE_50" />
                  <Errores campo="expresion" errores={enVivo} texto={edicion.expresion} />
                </label>
                <label className="space-y-1 text-xs text-slate-600">
                  <span className="block font-medium">Decimales</span>
                  <input aria-label="Decimales" type="number" min={0} max={6} value={edicion.redondeo.decimales} onChange={(e) => setEdicion({ ...edicion, redondeo: { ...edicion.redondeo, decimales: Number(e.target.value) } })} className="w-24 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" />
                </label>
                <label className="space-y-1 text-xs text-slate-600">
                  <span className="block font-medium">Redondeo</span>
                  <select aria-label="Modo de redondeo" value={edicion.redondeo.modo} onChange={(e) => setEdicion({ ...edicion, redondeo: { ...edicion.redondeo, modo: e.target.value as ReglaCalculo['redondeo']['modo'] } })} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                    <option value="half_up">Mitad hacia arriba</option>
                    <option value="half_even">Mitad al par</option>
                    <option value="abajo">Hacia abajo</option>
                  </select>
                </label>
              </div>
              <ErroresGenerales errores={enVivo} />
              {errores && <ErroresGuardado e={errores} />}
              <details className="text-xs text-slate-600">
                <summary className="cursor-pointer font-medium">Probar que rechaza expresiones peligrosas</summary>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {PELIGROSAS.map((p) => <button key={p} type="button" className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono hover:bg-slate-50" onClick={() => setEdicion({ ...edicion, expresion: p })}>{p}</button>)}
                </div>
                <p className="mt-1.5">Cada una se analiza al escribirla; nada de esto se ejecuta nunca.</p>
              </details>
              <div className="flex gap-2">
                <Button size="sm" disabled={enVivo.length > 0} onClick={guardarEdicion}><Save className="size-3.5" /> Guardar como versión nueva</Button>
                <Button size="sm" variant="outline" onClick={() => { setEdicion(null); setErrores(null) }}>Cancelar</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      <PanelImportar d={d} />
    </>
  )
}

function Errores({ campo, errores, texto }: { campo: ErrorRegla['campo']; errores: ErrorRegla[]; texto: string }) {
  const e = errores.find((x) => x.campo === campo)
  if (!e) return texto.trim() === '' ? null : <span role="status" className="block text-emerald-700">✓ La fórmula se entiende.</span>
  return (
    <span role="alert" className="block text-red-700">
      {e.posicion !== undefined && texto.length > 0 && (
        <span className="block overflow-x-auto font-mono whitespace-pre text-slate-600">{texto}{'\n'}{' '.repeat(Math.min(e.posicion, texto.length))}^</span>
      )}
      {e.mensaje}
    </span>
  )
}

function ErroresGenerales({ errores }: { errores: ErrorRegla[] }) {
  const otros = errores.filter((e) => e.campo !== 'expresion' && e.campo !== 'condicion')
  if (otros.length === 0) return null
  return <ul role="alert" className="list-disc pl-5 text-xs text-red-700">{otros.map((e, i) => <li key={i}>{e.mensaje}</li>)}</ul>
}

function ErroresGuardado({ e }: { e: { reglas: ErrorRegla[]; config: ErrorConfiguracion[] } }) {
  if (e.reglas.length === 0 && e.config.length === 0) return null
  return (
    <ul role="alert" className="list-disc pl-5 text-xs text-red-700">
      {e.reglas.map((x, i) => <li key={`r${i}`}>{x.mensaje}</li>)}
      {e.config.map((x, i) => <li key={`c${i}`}><code className="font-mono">{x.codigo}</code> · {x.mensaje}</li>)}
    </ul>
  )
}

// --- importar el resultado de la calculadora del estudio -------------------------------------------------------

function PanelImportar({ d }: { d: DatosCalculo }) {
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string; avisos?: string[] } | null>(null)
  const ultimas = ultimasVersiones(d.reglas)
  const regla = ultimas.find((r) => r.tipo === 'importar_resultado' && r.activa) ?? null

  const remuneracion = (id: string) => {
    const a = d.atributos.filter((x) => x.employeeId === id && x.clave === 'remuneracion' && x.vigenteDesde <= periodo).sort((x, y) => y.vigenteDesde.localeCompare(x.vigenteDesde))[0]
    return a ? String(a.valor) : null
  }
  const bytesEjemplo = () => escribirTablas([{ nombre: 'Calculadora', tabla: calculadoraEjemplo({ periodo, empleados: d.empleados, novedades: d.novedades, remuneracion }) }])

  async function importar(bytes: Uint8Array, nombre: string, clave: string) {
    const r = await importarResultadoExcel(puertosCalculo, { companyId, periodo, reglaClave: clave, nombreArchivo: nombre, bytes, usuario: USUARIO_DEMO })
    setMsg(r.ok ? { tipo: 'ok', texto: `Se leyeron ${r.filas} filas de ${nombre}. Volvé a calcular: esos importes entran con la traza del archivo, la hoja, la fila y la celda.`, avisos: r.avisos } : { tipo: 'error', texto: r.errores.join(' ') })
  }
  async function probarConEjemplo() {
    const ultimaTarde = ultimas.find((r) => r.clave === 'LLEGADAS_TARDE')
    // La fórmula y la importación no pueden escribir las dos en DESC_TARDE: se desactiva la fórmula.
    if (ultimaTarde?.activa) {
      const g = await guardarReglaNueva(puertosCalculo, { companyId, regla: { ...sinVersion(ultimaTarde), vigenteDesde: periodo, activa: false }, usuario: USUARIO_DEMO })
      if (!g.ok) return setMsg({ tipo: 'error', texto: 'No se pudo desactivar LLEGADAS_TARDE.' })
    }
    let clave = regla?.clave
    if (!clave) {
      const g = await guardarReglaNueva(puertosCalculo, {
        companyId, usuario: USUARIO_DEMO,
        regla: { clave: 'DESC_TARDE_ESTUDIO', tipo: 'importar_resultado', vigenteDesde: periodo, activa: true, conceptoSalida: 'DESC_TARDE', condicion: null, expresion: '', redondeo: { decimales: 2, modo: 'half_up' }, importar: { hoja: null, encabezadoLegajo: 'Legajo', encabezadoValor: 'Descuento tarde' }, descripcion: 'Descuento por llegadas tarde importado del Excel de la calculadora del estudio (transición).' },
      })
      if (!g.ok) return setMsg({ tipo: 'error', texto: 'No se pudo crear la regla de importación.' })
      clave = g.regla.clave
    }
    await importar(bytesEjemplo(), 'calculadora-estudio-ejemplo.xlsx', clave)
  }
  async function alElegir(f: File | undefined) {
    if (!f || !regla) return
    if (f.size > LIMITES_LECTURA.maxBytes) return setMsg({ tipo: 'error', texto: 'El archivo es demasiado grande.' })
    await importar(new Uint8Array(await f.arrayBuffer()), f.name, regla.clave)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Importar el resultado de la calculadora del estudio</CardTitle>
        <CardDescription>
          Mientras una regla no esté configurada como fórmula, el importe puede venir del Excel de la calculadora (<code className="font-mono">importar_resultado</code>). Entra por el mismo borrador, con los mismos conflictos, y su traza registra
          archivo (sha256), hoja, fila y celda.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={() => void probarConEjemplo()}><FileUp className="size-3.5" /> Probar con el Excel de ejemplo (desactiva LLEGADAS_TARDE)</Button>
          <label className={`inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm font-medium ${regla ? 'cursor-pointer hover:bg-muted' : 'cursor-not-allowed opacity-50'}`}>
            <Upload className="size-3.5" /> Subir mi Excel
            <input type="file" accept=".xlsx" disabled={!regla} className="sr-only" aria-label="Excel de la calculadora del estudio" onChange={(e) => { void alElegir(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          <Button variant="outline" size="sm" onClick={() => descargar({ nombre: 'calculadora-estudio-ejemplo.xlsx', mime: MIME_XLSX, bytes: bytesEjemplo() })}><Download className="size-3.5" /> Descargar el Excel de ejemplo</Button>
        </div>
        <p className="text-xs text-slate-500">
          {regla ? <>Regla de importación activa: <code className="font-mono">{regla.clave}</code> → {regla.conceptoSalida}. Columnas que busca: <code className="font-mono">{regla.importar?.encabezadoLegajo}</code> y <code className="font-mono">{regla.importar?.encabezadoValor}</code>.</> : 'Todavía no hay una regla de importación. "Probar con el Excel de ejemplo" la crea.'}
        </p>
        {msg && (
          <div role="status" className={`rounded-lg border px-3 py-2 text-xs ${msg.tipo === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
            <p>{msg.texto}</p>
            {msg.avisos && msg.avisos.length > 0 && <ul className="mt-1 list-disc pl-5">{msg.avisos.slice(0, 6).map((a, i) => <li key={i}>{a}</li>)}</ul>}
          </div>
        )}
        {d.importaciones.length > 0 && (
          <ul className="text-xs text-slate-600">
            {d.importaciones.map((i) => <li key={i.id}><code className="font-mono">{i.reglaClave}</code> · {i.archivo} · hoja {i.hoja} · {i.filas.length} filas · sha256 <code className="font-mono">{i.sha256.slice(0, 12)}…</code></li>)}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
