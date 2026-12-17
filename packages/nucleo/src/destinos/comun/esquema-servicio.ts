// Caso de uso de D7: crear la versión siguiente de un esquema. Valida, arma y guarda por el puerto.
import type { DefAnchoFijo, DefXlsx, EsquemaDestino, Hallazgo } from '../tipos'
import type { RepoEsquemas } from '../../puertos/tipos'
import type { Reloj } from '../../puertos/reloj'
import { crearVersionEsquema, type EsquemaConNombre } from './esquema-version'

export interface PuertosEsquemas {
  esquemas: RepoEsquemas
  reloj: Reloj
}

export type ResultadoGuardarVersion =
  | { ok: true; esquema: EsquemaConNombre; cambios: string[] }
  | { ok: false; motivo: 'nombre_invalido' | 'tipo_distinto' | 'invalido' | 'sin_cambios' | 'version_no_consecutiva'; hallazgos: Hallazgo[] }

export async function guardarNuevaVersionEsquema(
  p: PuertosEsquemas,
  e: { nombre: string; tipo: EsquemaDestino['tipo']; definicion: DefXlsx | DefAnchoFijo; usuario: string },
): Promise<ResultadoGuardarVersion> {
  const historial = await p.esquemas.esquemas()
  const r = crearVersionEsquema(historial, e.nombre, e.tipo, e.definicion)
  if (!r.ok) return r
  const g = await p.esquemas.guardarVersionEsquema(r.esquema, { creadoEn: p.reloj.ahora().toISOString(), usuario: e.usuario, cambios: r.cambios })
  if (!g.ok) {
    return { ok: false, motivo: 'version_no_consecutiva', hallazgos: [{ severidad: 'bloqueante', codigo: 'ESQUEMA_VERSION', mensaje: `Alguien guardó otra versión antes (vigente: v${g.versionVigente}). Volvé a abrir el esquema y rehacé el cambio.` }] }
  }
  return r
}
