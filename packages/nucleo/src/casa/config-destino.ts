// ConfigDestinoResuelta (ARCH §3.1): lo que el destino necesita para validar y generar, armado
// desde los puertos. Los mapeos se devuelven sin resolver (casa + empresa): la herencia se aplica al usarlos.
import type { ConfigDestinoResuelta, EsquemaDestino } from '../destinos/tipos'
import type { RepoConfig, RepoNomina } from '../puertos/tipos'

export interface OpcionesConfigDestino {
  esquema: EsquemaDestino | null
  destinoKey?: string
  reproceso?: ConfigDestinoResuelta['politicas']['reproceso']
}

export async function resolverConfigDestino(
  puertos: { config: RepoConfig; nomina: RepoNomina },
  companyId: string,
  opciones: OpcionesConfigDestino,
): Promise<ConfigDestinoResuelta> {
  const [empresa, mapeos, empleados] = await Promise.all([
    puertos.config.empresa(companyId),
    puertos.config.mapeos(companyId),
    puertos.nomina.empleados(companyId),
  ])
  const legajos: Record<string, string | null> = {}
  for (const e of empleados) legajos[e.id] = e.legajoDestino
  return {
    companyId,
    empresaCuit: empresa.cuit,
    destinoKey: opciones.destinoKey ?? 'destino.holistor',
    esquema: opciones.esquema,
    mapeos,
    legajos,
    politicas: { nomina: { bajas: 'explicitas', desconocidos: 'preguntar' }, reproceso: opciones.reproceso ?? 'avisar' },
  }
}
