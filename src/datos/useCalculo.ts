// Lo que necesitan las pantallas de cálculo e histórico: reglas, corridas, bases, parámetros y eventos.
import { useEffect, useState } from 'react'
import type { ArchivoHistorico, CorridaCalculo, EventoCalculo, ImportacionResultado, ParametrosCalculo, ReglaCalculo } from '../../packages/nucleo/src/calculo'
import type { AtributoEmpleado, BaseEmpleadoPeriodo, ConceptoCanonico, Empleado, FilaNovedadCanonica, TablaValor } from '../../packages/nucleo/src/puertos'
import { fixture, repo, useRevisionRepo } from './store'

export interface DatosCalculo {
  cargado: boolean
  empleados: Empleado[]
  atributos: AtributoEmpleado[]
  conceptos: ConceptoCanonico[]
  novedades: FilaNovedadCanonica[]
  tablas: TablaValor[]
  reglas: ReglaCalculo[]
  parametros: ParametrosCalculo
  corridas: CorridaCalculo[]
  importaciones: ImportacionResultado[]
  bases: BaseEmpleadoPeriodo[]
  archivos: ArchivoHistorico[]
  eventos: EventoCalculo[]
}

const inicial: DatosCalculo = {
  cargado: false, empleados: fixture.empleados, atributos: fixture.atributos, conceptos: fixture.conceptos, novedades: fixture.novedades, tablas: fixture.tablasValores,
  reglas: [], parametros: {}, corridas: [], importaciones: [], bases: fixture.bases, archivos: [], eventos: [],
}

export function useCalculo(): DatosCalculo {
  const rev = useRevisionRepo()
  const [d, setD] = useState(inicial)
  useEffect(() => {
    let vivo = true
    const { id } = fixture.empresa
    const p = fixture.periodo
    void Promise.all([
      repo.empleados(id), repo.atributos(id), repo.conceptos(), repo.novedadesDelPeriodo(id, p), repo.tablasValores(), repo.reglas(id), repo.parametrosCalculo(id),
      repo.corridas(id, p), repo.importaciones(id, p), repo.bases(id), repo.archivosHistorico(id), repo.eventosCalculo(id),
    ]).then(([empleados, atributos, conceptos, novedades, tablas, reglas, parametros, corridas, importaciones, bases, archivos, eventos]) => {
      if (vivo) setD({ cargado: true, empleados, atributos, conceptos, novedades, tablas, reglas, parametros, corridas, importaciones, bases, archivos, eventos })
    })
    return () => { vivo = false }
  }, [rev])
  return d
}
