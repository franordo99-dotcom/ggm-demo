import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, FileText } from 'lucide-react'
import { fixture, repo, useRevisionRepo } from '../datos/store'
import { descargar } from '../descargas'
import { cn } from '../lib-utils'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'
import type { ArchivoGenerado, ConfigDestinoResuelta, EsquemaDestino, Hallazgo, LoteCanonico, MapeoConcepto, TablaPlana } from '../../packages/nucleo/src/destinos/tipos'
import { armarLoteReferencia, configReferencia, mapeosDe4Digitos } from '../../packages/nucleo/src/destinos/__fixtures__/ggm-referencia/emision'
import { decodificarCp1252 } from '../../packages/nucleo/src/destinos/comun/cp1252'
import { leerXlsx } from '../../packages/nucleo/src/destinos/comun/xlsx-io'
import { claveEsquema, ordenarParaSelector, useEsquemas } from '../datos/useEsquemas'
import { destinoHolistor, generarHolistor } from '../../packages/nucleo/src/destinos/holistor'

type Caso = 'ninguno' | 'sin_mapeo' | 'sin_legajo' | 'duplicado' | 'desborde' | 'negativo' | 'esquema_invalido'
const CASOS: Array<{ id: Caso; titulo: string; nota: string }> = [
  { id: 'ninguno', titulo: 'Ninguno (datos del fixture)', nota: '' },
  { id: 'sin_mapeo', titulo: 'Concepto con valor y sin mapeo (HE_50)', nota: 'Bloqueante SIN_MAPEO: un concepto con valor ≠ 0 que llega al destino sin código de Holistor.' },
  { id: 'sin_legajo', titulo: 'Empleado sin legajo de Holistor', nota: 'Bloqueante LEGAJO_SIN_DESTINO para el primer empleado con novedades.' },
  { id: 'duplicado', titulo: 'Dos conceptos con el mismo código (HE_100 → 002000)', nota: 'Bloqueante DUPLICADO: Holistor no admite el mismo concepto dos veces para un legajo (tampoco por alias).' },
  { id: 'desborde', titulo: 'Importe que no entra (123.456.789,50)', nota: 'Bloqueante DESBORDE: más de 10 dígitos con 2 decimales.' },
  { id: 'negativo', titulo: 'Comisión negativa (−1.500)', nota: 'xlsx: aviso (P-09, no se sabe si Holistor lo acepta). Ancho fijo: bloqueante, no hay dónde poner el signo.' },
  { id: 'esquema_invalido', titulo: 'Esquema inválido', nota: 'xlsx: encabezado repetido. Ancho fijo: campos que se solapan. Un esquema inválido no se puede usar para emitir.' },
]

const NUM = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function aplicarCaso(caso: Caso, lote: LoteCanonico, mapeos: MapeoConcepto[], esquema: EsquemaDestino): { lote: LoteCanonico; mapeos: MapeoConcepto[]; esquema: EsquemaDestino } {
  const primeroCon = (concepto: string) => lote.items.find((i) => i.concepto === concepto)?.employeeId
  if (caso === 'sin_mapeo') return { lote, mapeos: mapeos.filter((m) => m.concepto !== 'HE_50'), esquema }
  if (caso === 'sin_legajo') {
    const id = lote.items[0]?.employeeId
    return { lote: { ...lote, empleados: lote.empleados.map((e) => (e.employeeId === id ? { ...e, legajoDestino: null } : e)) }, mapeos, esquema }
  }
  if (caso === 'duplicado') {
    const he50 = mapeos.find((m) => m.concepto === 'HE_50')
    return { lote, mapeos: mapeos.map((m) => (m.concepto === 'HE_100' && he50 ? { ...m, codigoHolistor: he50.codigoHolistor } : m)), esquema }
  }
  if (caso === 'desborde') {
    const id = primeroCon('COMISION')
    return { lote: { ...lote, items: lote.items.map((i) => (i.employeeId === id && i.concepto === 'COMISION' ? { ...i, valor: 123456789.5 } : i)) }, mapeos, esquema }
  }
  if (caso === 'negativo') {
    const id = primeroCon('COMISION')
    return { lote: { ...lote, items: lote.items.map((i) => (i.employeeId === id && i.concepto === 'COMISION' ? { ...i, valor: -1500 } : i)) }, mapeos, esquema }
  }
  if (caso === 'esquema_invalido') {
    const copia = structuredClone(esquema)
    if (copia.tipo === 'xlsx') copia.definicion.columnas[1].encabezado = copia.definicion.columnas[0].encabezado
    else copia.definicion.campos[2].desde = 12
    return { lote, mapeos, esquema: copia }
  }
  return { lote, mapeos, esquema }
}

interface Resultado {
  hallazgos: Hallazgo[]
  archivo: ArchivoGenerado | null
  guia: ArchivoGenerado | null
  control: TablaPlana | null
  cfg: ConfigDestinoResuelta
}

function calcular(lote: LoteCanonico, cfg: ConfigDestinoResuelta): Resultado {
  const hallazgos = destinoHolistor.validar(lote, cfg)
  const bloqueado = hallazgos.some((h) => h.severidad === 'bloqueante')
  const archivo = bloqueado ? null : generarHolistor(lote, cfg)
  const guia = cfg.esquema?.tipo === 'ancho_fijo' && !bloqueado ? destinoHolistor.guiaConfiguracion!(cfg) : null
  const control = bloqueado ? null : destinoHolistor.resumenControl(lote, cfg, []).hojas.find((h) => h.nombre === 'Control')?.tabla ?? null
  return { hallazgos, archivo, guia, control, cfg }
}

export function Holistor() {
  const rev = useRevisionRepo()
  const [claveSel, setClaveSel] = useState('')
  const { esquemas } = useEsquemas()
  const opcionesEsquema = useMemo(() => ordenarParaSelector(esquemas), [esquemas])
  const [sucursal, setSucursal] = useState('')
  const [caso, setCaso] = useState<Caso>('ninguno')
  const [mapeo4, setMapeo4] = useState(true)
  const [novedades, setNovedades] = useState(fixture.novedades)
  // Mapeos y legajos vigentes: pueden haber cambiado con una planilla importada en /configuracion (D3).
  const [vista, setVista] = useState({ mapeos: fixture.mapeos, empleados: fixture.empleados })
  const esquemaNombrado = opcionesEsquema.find((e) => claveEsquema(e) === claveSel) ?? opcionesEsquema[0]
  const esEscritorio = esquemaNombrado.nombre === 'HOLISTOR_WIN_TXT38'

  useEffect(() => {
    let vivo = true
    void repo.novedadesDelPeriodo(fixture.empresa.id, fixture.periodo).then((n) => { if (vivo) setNovedades(n) })
    void Promise.all([repo.mapeos(fixture.empresa.id), repo.empleados(fixture.empresa.id)]).then(([mapeos, empleados]) => { if (vivo) setVista({ mapeos, empleados }) })
    return () => { vivo = false }
  }, [rev])

  const res = useMemo(() => {
    const fx = { ...fixture, mapeos: vista.mapeos, empleados: vista.empleados }
    const loteBase = armarLoteReferencia(fx, { sucursales: sucursal ? [sucursal] : [] }, novedades)
    const mapeosBase = esEscritorio && mapeo4 ? mapeosDe4Digitos(fx.mapeos) : fx.mapeos
    const c = aplicarCaso(caso, loteBase, mapeosBase, esquemaNombrado)
    return calcular(c.lote, configReferencia(fx, c.esquema, c.mapeos))
  }, [novedades, vista, sucursal, caso, esEscritorio, mapeo4, esquemaNombrado])

  const bloqueantes = res.hallazgos.filter((h) => h.severidad === 'bloqueante')
  const avisos = res.hallazgos.filter((h) => h.severidad === 'aviso')
  const legajoDe = (id?: string) => (id ? vista.empleados.find((e) => e.id === id)?.legajoDestino ?? id : null)
  const nota = CASOS.find((c) => c.id === caso)!.nota

  return (
    <div className="space-y-4" data-pantalla="/holistor">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold text-slate-900">Destino Holistor</h1>
        <Badge variant="verde">D2 · listo</Badge>
      </div>
      <p className="text-sm text-slate-500">
        El módulo <code className="font-mono">destinos/holistor</code> arma el archivo a partir del lote de novedades del fixture, con los mapeos semilla. El formato sale del <em>esquema</em> elegido (es un dato, no código). Todo se genera en este navegador.
      </p>

      <Card>
        <CardHeader><CardTitle>Qué emitir</CardTitle><CardDescription>Mensual {fixture.periodo} · {fixture.empresa.razonSocial}</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Esquema</span>
              <select aria-label="Esquema" value={claveEsquema(esquemaNombrado)} onChange={(e) => setClaveSel(e.target.value)} className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                {opcionesEsquema.map((e) => <option key={claveEsquema(e)} value={claveEsquema(e)}>{e.nombre} v{e.version}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Sucursal</span>
              <select aria-label="Sucursal" value={sucursal} onChange={(e) => setSucursal(e.target.value)} className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                <option value="">Todas (un solo archivo)</option>
                {fixture.sucursales.map((s) => <option key={s.codigo} value={s.codigo}>{s.codigo} · {s.nombre}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Caso para probar los bloqueantes</span>
              <select aria-label="Caso" value={caso} onChange={(e) => setCaso(e.target.value as Caso)} className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                {CASOS.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
              </select>
            </label>
          </div>
          {nota && <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">{nota}</p>}
          {esEscritorio && (
            <label className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <input type="checkbox" checked={mapeo4} onChange={(e) => setMapeo4(e.target.checked)} className="mt-0.5" />
              <span>
                Usar mapeo de 4 dígitos (ejemplo ficticio). La variante escritorio escribe el concepto en 4 posiciones: el código de 6 dígitos solo se recorta si lo que pierde son ceros (002000 → 2000);
                010000 o 019000 no entran. Destildá para ver el bloqueante DESBORDE.
              </span>
            </label>
          )}
        </CardContent>
      </Card>

      <div
        role="status"
        className={cn('flex items-start gap-2 rounded-lg border px-3 py-2 text-sm', bloqueantes.length > 0 ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800')}
      >
        {bloqueantes.length > 0 ? <AlertTriangle className="mt-0.5 size-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0" />}
        <span data-testid="estado">
          {bloqueantes.length > 0
            ? `${bloqueantes.length} bloqueante${bloqueantes.length === 1 ? '' : 's'}: no se genera el archivo hasta resolverlos.`
            : avisos.length > 0 ? `Sin bloqueantes, ${avisos.length} aviso${avisos.length === 1 ? '' : 's'}. El archivo está listo.` : 'Sin hallazgos. El archivo está listo.'}
        </span>
      </div>

      {res.hallazgos.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Hallazgos ({res.hallazgos.length})</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500"><tr>{['Severidad', 'Código', 'Mensaje', 'Legajo', 'Concepto'].map((h) => <th key={h} className="px-2 py-1 font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {res.hallazgos.slice(0, 30).map((h, i) => (
                  <tr key={i}>
                    <td className="px-2 py-1"><Badge variant={h.severidad === 'bloqueante' ? 'default' : 'ambar'} className={h.severidad === 'bloqueante' ? 'bg-red-100 text-red-800' : ''}>{h.severidad}</Badge></td>
                    <td className="px-2 py-1 font-mono">{h.codigo}</td>
                    <td className="px-2 py-1">{h.mensaje}</td>
                    <td className="px-2 py-1 font-mono">{legajoDe(h.employeeId) ?? '—'}</td>
                    <td className="px-2 py-1 font-mono">{h.concepto ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {res.hallazgos.length > 30 && <p className="mt-2 text-xs text-slate-500">Se muestran los primeros 30 de {res.hallazgos.length}.</p>}
          </CardContent>
        </Card>
      )}

      {res.archivo && <Archivo archivo={res.archivo} cfg={res.cfg} guia={res.guia} control={res.control} />}
    </div>
  )
}

function Archivo({ archivo, cfg, guia, control }: { archivo: ArchivoGenerado; cfg: ConfigDestinoResuelta; guia: ArchivoGenerado | null; control: TablaPlana | null }) {
  const [tab, setTab] = useState<'Archivo' | 'Control' | 'Esquema'>('Archivo')
  const esXlsx = cfg.esquema?.tipo === 'xlsx'
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">{esXlsx ? <FileSpreadsheet className="size-4" /> : <FileText className="size-4" />} {archivo.nombre}</CardTitle>
        <CardDescription>
          {NUM.format(archivo.bytes.length).replace(',00', '')} bytes · sha256 <code className="font-mono" title={archivo.sha256}>{archivo.sha256.slice(0, 16)}…</code> · mismo lote y mismo esquema = mismo sha256
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => descargar(archivo)}><Download className="size-3.5" /> Descargar {esXlsx ? 'xlsx' : 'txt'}</Button>
          {guia && <Button size="sm" variant="outline" onClick={() => descargar(guia)} title="Esquema Desde/Hasta y Relación de Conceptos para cargar en Holistor Web"><Download className="size-3.5" /> Guía de configuración</Button>}
        </div>
        <div role="tablist" className="flex gap-1 border-b border-slate-200">
          {(['Archivo', 'Control', 'Esquema'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn('-mb-px border-b-2 px-3 py-1.5 text-sm', tab === t ? 'border-amber-500 font-medium text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800')}>{t}</button>
          ))}
        </div>
        {tab === 'Archivo' && (esXlsx ? <VistaXlsx bytes={archivo.bytes} /> : <VistaTxt bytes={archivo.bytes} esquema={cfg.esquema!} />)}
        {tab === 'Control' && control && <VistaControl tabla={control} />}
        {tab === 'Esquema' && (
          <div className="space-y-1">
            <p className="text-xs text-slate-500">La <code className="font-mono">definicion</code> del esquema: cambiar el orden, un encabezado o una posición es una versión nueva de este dato (se edita en /configuracion → Esquemas), sin tocar código.</p>
            <pre className="max-h-96 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 text-[11px] leading-snug">{JSON.stringify({ tipo: cfg.esquema!.tipo, version: cfg.esquema!.version, definicion: cfg.esquema!.definicion }, null, 2)}</pre>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

const MAX_FILAS = 15

function VistaXlsx({ bytes }: { bytes: Uint8Array }) {
  const hoja = useMemo(() => leerXlsx(bytes)[0], [bytes])
  const filas = hoja.celdas.slice(0, MAX_FILAS + 1)
  return (
    <div className="space-y-1 overflow-x-auto">
      <p className="text-xs text-slate-500">Hoja <code className="font-mono">{hoja.nombre}</code> · {hoja.celdas.length - 1} filas de datos. Texto a la izquierda (Legajo y Conc llevan sus ceros), números a la derecha con 2 decimales.</p>
      <table className="w-full text-xs">
        <tbody className="divide-y divide-slate-100">
          {filas.map((f, r) => (
            <tr key={r} className={r === 0 ? 'bg-slate-50 font-medium' : ''}>
              {f.map((c, j) => (
                <td key={j} className={cn('px-2 py-1 font-mono whitespace-nowrap', c?.tipo === 'n' && 'text-right')} title={c ? (c.tipo === 's' ? 'texto' : 'número') : 'vacía'}>
                  {c === null ? '' : c.tipo === 'n' ? NUM.format(Number(c.valor)) : c.valor}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {hoja.celdas.length - 1 > MAX_FILAS && <p className="text-xs text-slate-500">Primeras {MAX_FILAS} filas; el archivo tiene {hoja.celdas.length - 1}.</p>}
    </div>
  )
}

function VistaTxt({ bytes, esquema }: { bytes: Uint8Array; esquema: EsquemaDestino }) {
  if (esquema.tipo !== 'ancho_fijo') return null
  const renglones = decodificarCp1252(bytes).split('\r\n').slice(0, -1)
  const def = esquema.definicion
  const regla = Array.from({ length: def.largo_renglon }, (_, i) => ((i + 1) % 10 === 0 ? String(((i + 1) / 10) % 10) : (i + 1) % 5 === 0 ? '+' : '·')).join('')
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">{renglones.length} renglones de {def.largo_renglon} caracteres, CRLF, windows-1252, sin encabezado. Los espacios se ven como <code className="font-mono">·</code>.</p>
      <div className="overflow-x-auto">
        <table className="text-[11px]">
          <thead className="text-slate-500"><tr>{[...def.campos].sort((a, b) => a.desde - b.desde).map((c) => <th key={c.campo} className="pr-3 text-left font-medium">{c.campo} {c.desde}–{c.hasta}</th>)}</tr></thead>
        </table>
        <pre className="mt-1 rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-5">
          <span className="text-slate-400">{regla}</span>{'\n'}
          {renglones.slice(0, MAX_FILAS).map((r) => r.replace(/ /g, '·')).join('\n')}
        </pre>
      </div>
      {renglones.length > MAX_FILAS && <p className="text-xs text-slate-500">Primeros {MAX_FILAS} renglones; el archivo tiene {renglones.length}.</p>}
    </div>
  )
}

function VistaControl({ tabla }: { tabla: TablaPlana }) {
  return (
    <div className="space-y-1 overflow-x-auto">
      <p className="text-xs text-slate-500">Hoja "Control" del resumen de control (ARCH §4.7): qué se emitió por legajo y concepto. Las 6 hojas completas se generan en Emisión en D6.</p>
      <table className="w-full text-left text-xs">
        <thead className="text-slate-500"><tr>{tabla.encabezados.map((h) => <th key={h} className="px-2 py-1 font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {tabla.filas.slice(0, MAX_FILAS).map((f, i) => (
            <tr key={i}>{f.map((c, j) => <td key={j} className={cn('px-2 py-1 whitespace-nowrap', typeof c === 'number' && 'text-right')}>{c === null ? '' : typeof c === 'number' ? NUM.format(c) : c}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {tabla.filas.length > MAX_FILAS && <p className="text-xs text-slate-500">Primeras {MAX_FILAS} de {tabla.filas.length} filas.</p>}
    </div>
  )
}
