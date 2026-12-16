// `guiaConfiguracion` (ARCH §3.3): solo para ancho fijo. Lo que hay que cargar en Holistor Web antes de
// importar el .txt: el esquema Desde/Hasta, la Relación de Conceptos 1 a 1 y el recordatorio de legajos.
import type { ArchivoGenerado, ConfigDestinoResuelta } from '../tipos'
import type { TablaPlana } from '../comun/tabla'
import { sha256Hex } from '../comun/sha256'
import { escribirTablas } from '../comun/xlsx-io'
import { validarEsquema } from '../comun/esquema'
import { ErrorGeneracion, MIME_XLSX } from './generar'
import { ajustarCodigo, perfilDe } from './filas'
import { mapeosPorConcepto } from './mapeos'

export function tablasGuia(cfg: ConfigDestinoResuelta): Array<{ nombre: string; tabla: TablaPlana }> {
  const e = cfg.esquema
  if (!e || e.tipo !== 'ancho_fijo') throw new Error('La guía de configuración solo existe para esquemas de ancho fijo.')
  const invalido = validarEsquema(e)
  if (invalido.length > 0) throw new ErrorGeneracion(invalido)
  const perfil = perfilDe(e)
  const esquema: TablaPlana = {
    encabezados: ['Campo', 'Desde', 'Hasta', 'Largo', 'Decimales implícitos', 'Relleno', 'Obligatorio'],
    filas: e.definicion.campos
      .slice().sort((a, b) => a.desde - b.desde)
      .map((c) => [c.campo, c.desde, c.hasta, c.largo, c.decimales ?? (c.campo === 'legajo' || c.campo === 'concepto' ? null : 2), c.relleno === '0' ? '0 (a la izquierda)' : `"${c.relleno}"`, c.obligatorio ? 'Sí' : 'No']),
  }
  const conceptos: TablaPlana = {
    encabezados: ['Código de importación', 'Código Holistor', 'Concepto', 'Etiqueta del estudio', 'Campo', 'Nota'],
    filas: [...mapeosPorConcepto(cfg.mapeos, cfg.empresaCuit).values()]
      .filter((m) => m.rol === 'destino' && m.codigoHolistor)
      .map((m) => {
        const cod = /^\d+$/.test(m.codigoHolistor!) ? ajustarCodigo(m.codigoHolistor!, perfil.concepto.largo, perfil.concepto.relleno) : null
        return { m, cod }
      })
      .sort((a, b) => (a.cod ?? a.m.codigoHolistor!).localeCompare(b.cod ?? b.m.codigoHolistor!))
      .map(({ m, cod }) => [
        cod ?? '(no entra)', cod ?? m.codigoHolistor!, m.concepto, m.etiquetaEstudio ?? '—', m.campoDestino ?? '—',
        cod === null ? `El código no entra en ${perfil.concepto.largo} posiciones: hay que cargar un mapeo de ${perfil.concepto.largo} dígitos` : m.ficticio ? 'Código ficticio del boceto' : '',
      ]),
  }
  const pasos: TablaPlana = {
    encabezados: ['Paso', 'Qué hacer en Holistor Web'],
    filas: [
      [1, 'Esquema de importación: cargar los campos de la hoja "Esquema" (Desde/Hasta) y asociarlo a la empresa con [Relacionar Empresas].'],
      [2, 'Relación de Legajos: para que el código de importación sea el legajo de Holistor, usar [Restablecer predeterminados].'],
      [3, 'Relación de Conceptos: cargar la hoja "Relación de Conceptos" tal cual (código de importación = código Holistor, 1 a 1).'],
      [4, 'Un concepto que el estudio carga a mano en Holistor no tiene que venir también en el archivo.'],
      [5, 'Al reimportar, Holistor reemplaza lo importado antes, respeta lo cargado a mano y no toca a los empleados que no vienen en el archivo.'],
    ],
  }
  return [{ nombre: 'Esquema', tabla: esquema }, { nombre: 'Relación de Conceptos', tabla: conceptos }, { nombre: 'Pasos', tabla: pasos }]
}

export function guiaConfiguracionHolistor(cfg: ConfigDestinoResuelta): ArchivoGenerado {
  const bytes = escribirTablas(tablasGuia(cfg))
  const cuit = cfg.empresaCuit.replace(/\D/g, '')
  return { nombre: `HOLISTOR_${cuit}_GUIA_CONFIGURACION_v${cfg.esquema!.version}.xlsx`, mime: MIME_XLSX, bytes, sha256: sha256Hex(bytes) }
}
