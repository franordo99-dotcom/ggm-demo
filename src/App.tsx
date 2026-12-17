import { useEffect, useMemo, useState } from 'react'
import { Ban, Check, ChevronRight, PartyPopper, RotateCcw, Sparkles } from 'lucide-react'
import logo from './assets/logo-estudio360-mark.png'
import { RUTAS, buscarRuta, estaLista, type RutaDemo } from './rutas'
import { hrefDe, useRuta } from './router'
import { guardar, leer } from './datos/persistencia'
import { repo } from './datos/store'
import { useEstadoRecorrido } from './datos/useRecorrido'
import { evaluarRecorrido, PASOS_RECORRIDO } from '../packages/nucleo/src/recorrido'
import { Datos } from './pantallas/Datos'
import { Holistor } from './pantallas/Holistor'
import { Plantilla } from './pantallas/Plantilla'
import { Configuracion } from './pantallas/Configuracion'
import { Carga } from './pantallas/Carga'
import { Altas } from './pantallas/Altas'
import { Calculo } from './pantallas/Calculo'
import { Historico } from './pantallas/Historico'
import { Liquidaciones } from './pantallas/Liquidaciones'
import { Emision } from './pantallas/Emision'
import { Resumen } from './pantallas/Resumen'
import { Comparador } from './pantallas/Comparador'
import { cn } from './lib-utils'
import { Button } from './components/ui/button'
import { Badge } from './components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/card'

const CLAVE_VISITADAS = 'visitadas'

export function App() {
  const ruta = useRuta()
  const [visitadas, setVisitadas] = useState<string[]>(() => leer<string[]>(CLAVE_VISITADAS, []))
  const [aviso, setAviso] = useState<string | null>(null)
  const actual = buscarRuta(ruta)

  useEffect(() => {
    if (!actual) return
    setVisitadas((v) => {
      if (v.includes(actual.ruta)) return v
      const nuevo = [...v, actual.ruta]
      guardar(CLAVE_VISITADAS, nuevo)
      return nuevo
    })
  }, [actual])

  function reiniciar() {
    const ok = repo.reiniciar()
    setVisitadas([])
    setAviso(ok ? 'Demo reiniciada: se borró lo guardado en este navegador.' : 'No se pudo borrar el almacenamiento local (el navegador lo bloquea). El estado en pantalla sí se reinició.')
    window.setTimeout(() => setAviso(null), 4000)
  }

  return (
    <div className="tema-app">
      <header className="cabecera-app sticky top-0 z-40">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <a href={hrefDe('/')} className="flex items-center gap-3">
            <img src={logo} alt="Estudio 360" className="h-10 w-auto" />
            <span className="hidden border-l border-slate-700 pl-3 text-xs text-slate-300 sm:block">
              Portal GGM <span className="text-slate-500">· boceto</span>
            </span>
          </a>
          <div className="flex items-center gap-2">
            <span className="rounded-md border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-amber-400">
              CASA GGM · SINTÉTICA
            </span>
            <Button variant="cabecera" size="sm" onClick={reiniciar} title="Borra lo guardado en este navegador">
              <RotateCcw className="size-3.5" /> Reiniciar demo
            </Button>
          </div>
        </div>
      </header>

      <div role="status" className="border-b border-amber-200 bg-amber-50">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-1.5 text-xs font-medium text-amber-900 sm:px-6 lg:px-8">
          <Ban className="size-3.5" aria-hidden />
          <span>Datos ficticios · IA deshabilitada para esta casa</span>
        </div>
      </div>

      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[15rem_1fr] lg:px-8">
        <nav aria-label="Recorrido" className="lg:sticky lg:top-24 lg:self-start">
          <Card className="gap-1 py-2">
            <p className="px-4 pt-1 pb-2 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">Recorrido</p>
            {RUTAS.map((r, i) => {
              const activa = r.ruta === (actual?.ruta ?? '/')
              return (
                <a
                  key={r.ruta}
                  href={hrefDe(r.ruta)}
                  aria-current={activa ? 'page' : undefined}
                  className={cn(
                    'mx-2 flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors',
                    activa ? 'bg-accent font-medium text-accent-foreground' : 'text-slate-600 hover:bg-muted',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold',
                      activa ? 'border-amber-500 bg-amber-500 text-white' : visitadas.includes(r.ruta) ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-slate-50 text-slate-400',
                    )}
                  >
                    {visitadas.includes(r.ruta) && !activa ? <Check className="size-3" /> : i + 1}
                  </span>
                  <span className="flex-1 truncate">{r.etiqueta}</span>
                  <span className="text-[10px] text-slate-400">{r.etapa}</span>
                </a>
              )
            })}
          </Card>
        </nav>

        <main className="min-w-0">
          {aviso && (
            <div role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              {aviso}
            </div>
          )}
          {actual ? (
            actual.ruta === '/' ? <Inicio visitadas={visitadas} /> : actual.ruta === '/datos' ? <Datos /> : actual.ruta === '/holistor' ? <Holistor /> : actual.ruta === '/plantilla' ? <Plantilla /> : actual.ruta === '/carga' ? <Carga /> : actual.ruta === '/altas' ? <Altas /> : actual.ruta === '/calculo' ? <Calculo /> : actual.ruta === '/calculo/historico' ? <Historico /> : actual.ruta === '/liquidaciones' ? <Liquidaciones /> : actual.ruta === '/emision' ? <Emision /> : actual.ruta === '/resumen' ? <Resumen /> : actual.ruta === '/comparador' ? <Comparador /> : actual.ruta === '/configuracion' ? <Configuracion /> : <PantallaVacia r={actual} />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Pantalla no encontrada</CardTitle>
                <CardDescription>
                  La ruta <code className="font-mono">{ruta}</code> no existe. <a className="text-amber-700 underline" href={hrefDe('/')}>Volver al inicio</a>.
                </CardDescription>
              </CardHeader>
            </Card>
          )}
        </main>
      </div>

      <footer className="mx-auto max-w-7xl px-4 pb-8 text-[11px] text-slate-500 sm:px-6 lg:px-8">
        Boceto D9 · recorrido guiado de punta a punta · todo corre en este navegador, sin servicios externos.
      </footer>
    </div>
  )
}

function Inicio({ visitadas }: { visitadas: string[] }) {
  const estado = useEstadoRecorrido()
  const rec = useMemo(() => evaluarRecorrido(estado, visitadas), [estado, visitadas])
  const rutasDelRecorrido = new Set(PASOS_RECORRIDO.map((p) => p.ruta))
  const otras = RUTAS.filter((r) => r.ruta !== '/' && !rutasDelRecorrido.has(r.ruta))
  const pct = Math.round((rec.hechos / rec.obligatorios) * 100)
  return (
    <div className="space-y-4" data-pantalla="/" data-recorrido={rec.completo ? 'completo' : 'en-curso'}>
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Casa GGM</h1>
        <p className="text-sm text-slate-500">Empresa de referencia sintética · recorrido de punta a punta: de la plantilla al comparador.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            Recorrido guiado
            <Badge variant={rec.completo ? 'verde' : 'ambar'}>{rec.hechos} de {rec.obligatorios} pasos</Badge>
          </CardTitle>
          <CardDescription>
            Cada paso se marca solo cuando hacés lo que pide en la pantalla (no alcanza con mirarla). "Reiniciar demo" vuelve al principio.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Avance del recorrido">
            <div className="h-full bg-amber-500 transition-all" style={{ width: `${pct}%` }} />
          </div>

          {rec.siguiente ? (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3" data-testid="siguiente-paso">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold tracking-wider text-amber-800 uppercase">Siguiente paso</p>
                <p className="text-sm font-medium text-slate-900">{rec.siguiente.titulo}</p>
                <p className="text-xs text-slate-600">{rec.siguiente.hacer}</p>
              </div>
              <a href={hrefDe(rec.siguiente.ruta)} className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-600">
                Ir a {rec.siguiente.titulo} <ChevronRight className="size-4" />
              </a>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800" data-testid="recorrido-completo">
              <PartyPopper className="size-4" aria-hidden /> Recorriste todo: cargaste, calculaste, emitiste, controlaste y comparaste. Podés reiniciar la demo y repetirlo.
            </div>
          )}

          <ol className="divide-y divide-slate-100">
            {rec.pasos.map((p, i) => (
              <li key={p.id} data-paso={p.id} data-estado={p.estado}>
                <a href={hrefDe(p.ruta)} className="group flex items-start gap-3 py-2.5">
                  <span className={cn(
                    'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold',
                    p.estado === 'hecho' ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : p.esSiguiente ? 'border-amber-500 bg-amber-500 text-white' : 'border-slate-200 bg-slate-50 text-slate-400',
                  )}>
                    {p.estado === 'hecho' ? <Check className="size-3.5" /> : i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-slate-800">{p.titulo}</span>
                    <span className="block text-xs text-slate-500">{p.hacer}</span>
                    <span className="block text-[11px] text-slate-400">Se marca cuando: {p.criterio.charAt(0).toLowerCase() + p.criterio.slice(1)}</span>
                  </span>
                  {p.estado === 'hecho' ? <Badge variant="verde">Hecho</Badge> : p.esSiguiente ? <Badge variant="ambar">Siguiente</Badge> : p.estado === 'opcional' ? <Badge variant="outline">Opcional</Badge> : <Badge variant="outline">Pendiente</Badge>}
                  <ChevronRight className="mt-1 size-4 text-slate-300 group-hover:text-slate-500" />
                </a>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Otras pantallas</CardTitle>
          <CardDescription>Consulta y configuración: no son parte del camino principal pero se pueden abrir cuando quieras.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-slate-100">
            {otras.map((r) => (
              <li key={r.ruta}>
                <a href={hrefDe(r.ruta)} className="group flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-slate-800">{r.titulo}</span>
                    <span className="block truncate text-xs text-slate-500">{r.descripcion}</span>
                  </span>
                  {estaLista(r) ? <Badge variant="verde">Listo</Badge> : <Badge variant="ambar">Llega en {r.etapa}</Badge>}
                  <ChevronRight className="size-4 text-slate-300 group-hover:text-slate-500" />
                </a>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}

function PantallaVacia({ r }: { r: RutaDemo }) {
  return (
    <div className="space-y-4" data-pantalla={r.ruta}>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold text-slate-900">{r.titulo}</h1>
        <Badge variant="ambar">Llega en {r.etapa}</Badge>
      </div>
      <p className="text-sm text-slate-500">{r.descripcion}</p>
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
          <Sparkles className="size-6 text-amber-500" aria-hidden />
          <p className="text-sm font-medium text-slate-700">Pantalla vacía</p>
          <p className="max-w-md text-xs text-slate-500">
            Esta pantalla se construye en la etapa {r.etapa}.
            {r.modulos.length > 0 && <> Módulos del núcleo: <code className="font-mono">{r.modulos.join(', ')}</code>.</>}
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
