import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generarGgmReferencia } from '../../destinos/__fixtures__/ggm-referencia/generar'
import type { TablaPlana } from '../../destinos/comun/tabla'
import { escribirTablas, leerXlsx } from '../../destinos/comun/xlsx-io'
import { sha256Hex } from '../../destinos/comun/sha256'
import { relojFijo } from '../../puertos'
import { aplicarEstadoPlanilla, crearEventoPlanilla, estadoPlanilla, exportarPlanilla, importarPlanilla, planillaABytes, type ContextoImportar, type ResultadoImportacion } from '.'

const fx = generarGgmReferencia()
const actual = estadoPlanilla(fx.mapeos, fx.empleados, fx.atributos)
const ctx: ContextoImportar = { empresaCuit: fx.empresa.cuit, conceptos: fx.conceptos, actual }
const exportada = exportarPlanilla({ empresaCuit: fx.empresa.cuit, conceptos: fx.conceptos, estado: actual })
const hoja = (n: string) => exportada.hojas.find((h) => h.nombre === n)!.tabla

type Hojas = Record<string, TablaPlana>
function archivo(cambiar: (h: Hojas) => void = () => {}): Uint8Array {
  const h: Hojas = structuredClone(Object.fromEntries(exportada.hojas.map((x) => [x.nombre, x.tabla])))
  cambiar(h)
  return escribirTablas(Object.entries(h).map(([nombre, tabla]) => ({ nombre, tabla })))
}
const ok = (r: ResultadoImportacion) => {
  assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.errores))
  return r
}
const rechazo = (r: ResultadoImportacion) => {
  assert.equal(r.ok, false)
  return r.ok ? [] : r.errores
}
const filaDe = (h: Hojas, concepto: string, cuit: string | null) =>
  h.conceptos.filas.find((f) => f[1] === concepto && f[0] === cuit)!

// --- exportar ---------------------------------------------------------------------------------

test('exporta las 3 hojas prellenadas con el catálogo, lo configurado y los códigos como texto', () => {
  assert.deepEqual(exportada.hojas.map((h) => h.nombre), ['conceptos', 'legajos', 'atributos'])
  assert.deepEqual(hoja('conceptos').encabezados, ['empresa_cuit', 'concepto_canonico', 'nombre_canonico', 'unidad', 'rol', 'etiqueta_estudio', 'orden', 'codigo_holistor', 'campo_destino', 'transformacion'])
  assert.equal(hoja('conceptos').filas.length, fx.mapeos.length) // el fixture mapea todo el catálogo
  const he50 = hoja('conceptos').filas.find((f) => f[1] === 'HE_50')!
  assert.deepEqual(he50, [null, 'HE_50', 'Horas extra 50 %', 'horas', 'destino', 'Hs. extras 50 %', 10, '002000', 'cantidad', 'ninguna'])
  assert.equal(hoja('legajos').filas.length, fx.empleados.length)
  assert.equal(hoja('atributos').filas.length, fx.atributos.length)
  const xl = leerXlsx(planillaABytes(exportada))
  const c = xl.find((h) => h.nombre === 'conceptos')!
  assert.equal(c.celdas[1][7]?.tipo, 's') // codigo_holistor texto
  assert.equal(c.celdas[1][6]?.tipo, 'n') // orden número
})

test('un concepto del catálogo sin configurar sale como fila vacía para completar', () => {
  const sin = estadoPlanilla(fx.mapeos.filter((m) => m.concepto !== 'HE_100'), fx.empleados, fx.atributos)
  const p = exportarPlanilla({ empresaCuit: fx.empresa.cuit, conceptos: fx.conceptos, estado: sin })
  const fila = p.hojas[0].tabla.filas.find((f) => f[1] === 'HE_100')!
  assert.deepEqual([fila[0], fila[4], fila[5], fila[6], fila[7], fila[8]], [null, null, null, null, null, null])
})

test('la planilla no lleva CUIL ni nombres de personas', () => {
  const todo = JSON.stringify(exportada.hojas)
  for (const e of fx.empleados) {
    assert.ok(!todo.includes(e.cuil), 'CUIL')
    assert.ok(!todo.includes(e.apellidoNombre), 'nombre')
  }
})

// --- importar: idempotencia y diff ------------------------------------------------------------

test('reimportar lo exportado no cambia nada (idempotente) y el estado queda igual', () => {
  const r = ok(importarPlanilla(archivo(), ctx))
  assert.equal(r.sinCambios, true)
  assert.deepEqual(r.resumen.altas + r.resumen.cambios, 0)
  assert.equal(r.resumen.iguales, fx.mapeos.length + fx.empleados.length + fx.atributos.length)
  assert.deepEqual(r.estadoNuevo, actual)
})

test('diff: un cambio de código y de etiqueta aparece con antes y después; aplicar y reimportar da todo igual', () => {
  const bytes = archivo((h) => {
    const f = filaDe(h, 'COMISION', null)
    f[7] = '007001'
    f[5] = 'Comisiones del mes'
  })
  const r = ok(importarPlanilla(bytes, ctx))
  assert.deepEqual(r.resumen, { altas: 0, cambios: 1, iguales: fx.mapeos.length - 1 + fx.empleados.length + fx.atributos.length })
  const c = r.diff.find((d) => d.tipo === 'cambio')!
  assert.equal(c.hoja, 'conceptos')
  assert.deepEqual(c.campos, [
    { campo: 'etiqueta_estudio', antes: 'Comisiones', despues: 'Comisiones del mes' },
    { campo: 'codigo_holistor', antes: '007000', despues: '007001' },
  ])
  assert.equal(r.estadoNuevo.mapeos.find((m) => m.concepto === 'COMISION')!.codigoHolistor, '007001')
  // no tocó el original
  assert.equal(actual.mapeos.find((m) => m.concepto === 'COMISION')!.codigoHolistor, '007000')
  // segunda importación del mismo archivo, ya aplicada: nada que cambiar
  const r2 = ok(importarPlanilla(bytes, { ...ctx, actual: r.estadoNuevo }))
  assert.equal(r2.sinCambios, true)
})

test('upsert: lo que el archivo no menciona queda como está (no borra)', () => {
  const bytes = archivo((h) => {
    h.conceptos.filas = h.conceptos.filas.filter((f) => f[1] !== 'HE_100')
  })
  const r = ok(importarPlanilla(bytes, ctx))
  assert.ok(r.estadoNuevo.mapeos.some((m) => m.concepto === 'HE_100'))
})

test('una fila nueva de la empresa que pisa a la casa es un alta y entra a la herencia', () => {
  const bytes = archivo((h) => {
    h.conceptos.filas.push([fx.empresa.cuit, 'COMISION', 'Comisión', 'importe', 'destino', 'Comisiones GGM', 50, '007002', 'importe', 'ninguna'])
  })
  const r = ok(importarPlanilla(bytes, ctx))
  assert.equal(r.resumen.altas, 1)
  assert.equal(r.diff.find((d) => d.tipo === 'alta')!.clave, `${fx.empresa.cuit} · COMISION`)
})

test('la fila prellenada sin completar se ignora con aviso (no rechaza)', () => {
  const bytes = archivo((h) => {
    h.conceptos.filas.push([null, 'HE_100', 'Horas extra 100 %', 'horas', null, null, null, null, null, null])
    h.conceptos.filas.splice(h.conceptos.filas.findIndex((f) => f[1] === 'HE_100'), 1)
  })
  const r = ok(importarPlanilla(bytes, ctx))
  assert.ok(r.avisos.some((a) => a.includes('sin completar')))
})

test('legajos y atributos: cambios de legajo de Holistor y un atributo nuevo con vigencia', () => {
  const e = fx.empleados[0]
  const bytes = archivo((h) => {
    h.legajos.filas.find((f) => f[1] === e.legajoInterno)![2] = '5001'
    h.atributos.filas.push([fx.empresa.cuit, e.legajoInterno, 'remuneracion', 2_000_000, '2027-01'])
  })
  const r = ok(importarPlanilla(bytes, ctx))
  assert.deepEqual([r.resumen.altas, r.resumen.cambios], [1, 1])
  const { empleados, atributos } = aplicarEstadoPlanilla(r.estadoNuevo, fx.empleados)
  assert.equal(empleados[0].legajoDestino, '5001')
  assert.equal(empleados[1].legajoDestino, fx.empleados[1].legajoDestino)
  assert.equal(atributos.length, fx.atributos.length + 1)
  assert.ok(atributos.some((a) => a.employeeId === e.id && a.clave === 'remuneracion' && a.valor === 2_000_000 && a.vigenteDesde === '2027-01'))
})

// --- importar: rechazo de todo el archivo -----------------------------------------------------

test('un código duplicado entre dos conceptos rechaza TODO el archivo, aunque haya cambios válidos', () => {
  const bytes = archivo((h) => {
    filaDe(h, 'COMISION', null)[7] = '007001' // válido
    filaDe(h, 'HE_100', null)[7] = '002000' // = HE_50
  })
  const e = rechazo(importarPlanilla(bytes, ctx))
  assert.ok(e.some((x) => x.codigo === 'DUPLICADO_CODIGO' && x.mensaje.includes('002000')))
})

test('el mismo concepto dos veces para la misma empresa rechaza el archivo', () => {
  const e = rechazo(importarPlanilla(archivo((h) => h.conceptos.filas.push([...filaDe(h, 'HE_50', null)])), ctx))
  assert.ok(e.some((x) => x.codigo === 'DUPLICADO_CLAVE' && x.hoja === 'conceptos'))
})

test('campos inválidos: código sin ceros (número), 5 dígitos, rol, campo, orden, concepto, empresa', () => {
  const casos: Array<[string, (h: Hojas) => void]> = [
    ['CODIGO_NO_TEXTO', (h) => { filaDe(h, 'HE_50', null)[7] = 2000 }],
    ['CODIGO_INVALIDO', (h) => { filaDe(h, 'HE_50', null)[7] = '20000' }],
    ['CODIGO_FALTANTE', (h) => { filaDe(h, 'HE_50', null)[7] = null }],
    ['ROL_INVALIDO', (h) => { filaDe(h, 'HE_50', null)[4] = 'otro' }],
    ['CAMPO_INVALIDO', (h) => { filaDe(h, 'HE_50', null)[8] = 'monto' }],
    ['ORDEN_INVALIDO', (h) => { filaDe(h, 'HE_50', null)[6] = 'diez' }],
    ['ETIQUETA_FALTANTE', (h) => { filaDe(h, 'HE_50', null)[5] = null }],
    ['CONCEPTO_DESCONOCIDO', (h) => { filaDe(h, 'HE_50', null)[1] = 'INVENTADO' }],
    ['EMPRESA_DESCONOCIDA', (h) => { filaDe(h, 'HE_50', null)[0] = '30-99999999-9' }],
    ['ENTRADA_CON_MAPEO', (h) => { filaDe(h, 'MIN_TARDE', fx.empresa.cuit)[7] = '003000' }],
    ['TRANSFORMACION_INVALIDA', (h) => { filaDe(h, 'HE_50', null)[9] = 'multiplicar' }],
    ['ORDEN_DUPLICADO', (h) => { filaDe(h, 'HE_100', null)[6] = 10 }],
  ]
  for (const [codigo, mod] of casos) {
    const e = rechazo(importarPlanilla(archivo(mod), ctx))
    assert.ok(e.some((x) => x.codigo === codigo), `${codigo}: ${JSON.stringify(e.map((x) => x.codigo))}`)
  }
})

test('legajos y atributos inválidos rechazan el archivo', () => {
  const casos: Array<[string, (h: Hojas) => void]> = [
    ['LEGAJO_DESCONOCIDO', (h) => { h.legajos.filas[0][1] = '9999' }],
    ['LEGAJO_INVALIDO', (h) => { h.legajos.filas[0][2] = 'ABC' }],
    ['DUPLICADO_LEGAJO_HOLISTOR', (h) => { h.legajos.filas[0][2] = h.legajos.filas[1][2] }],
    ['DUPLICADO_CLAVE', (h) => { h.legajos.filas.push([...h.legajos.filas[0]]) }],
    ['CLAVE_INVALIDA', (h) => { h.atributos.filas[0][2] = 'sueldo' }],
    ['VIGENCIA_INVALIDA', (h) => { h.atributos.filas[0][4] = '12/2026' }],
    ['VALOR_INVALIDO', (h) => { h.atributos.filas.push([fx.empresa.cuit, fx.empleados[0].legajoInterno, 'remuneracion', 'mucho', '2027-02']) }],
  ]
  for (const [codigo, mod] of casos) {
    const e = rechazo(importarPlanilla(archivo(mod), ctx))
    assert.ok(e.some((x) => x.codigo === codigo), `${codigo}: ${JSON.stringify(e.map((x) => x.codigo))}`)
  }
})

test('nunca acepta CUIL ni nombres: por columna o por contenido', () => {
  const porColumna = rechazo(importarPlanilla(archivo((h) => {
    h.legajos.encabezados.push('CUIL')
    h.legajos.filas.forEach((f) => f.push(null))
  }), ctx))
  assert.ok(porColumna.some((x) => x.codigo === 'DATOS_PERSONALES' && x.hoja === 'legajos'))
  const porNombre = rechazo(importarPlanilla(archivo((h) => {
    h.legajos.encabezados.push('Apellido y Nombre')
    h.legajos.filas.forEach((f) => f.push(null))
  }), ctx))
  assert.ok(porNombre.some((x) => x.codigo === 'DATOS_PERSONALES'))
  const porContenido = rechazo(importarPlanilla(archivo((h) => {
    h.atributos.filas.push([fx.empresa.cuit, fx.empleados[0].legajoInterno, 'convenio', fx.empleados[0].cuil, '2027-03'])
  }), ctx))
  assert.ok(porContenido.some((x) => x.codigo === 'DATOS_PERSONALES' && x.hoja === 'atributos'))
  // `nombre_canonico` (lectura del catálogo) sí está permitido: lo prueba toda importación válida
})

test('archivo ilegible, sin hoja conceptos o con columnas faltantes', () => {
  assert.equal(rechazo(importarPlanilla(new Uint8Array([1, 2, 3]), ctx))[0].codigo, 'ARCHIVO_ILEGIBLE')
  const sinHoja = escribirTablas([{ nombre: 'otra', tabla: { encabezados: ['a'], filas: [] } }])
  assert.equal(rechazo(importarPlanilla(sinHoja, ctx))[0].codigo, 'HOJA_FALTANTE')
  const sinCol = rechazo(importarPlanilla(archivo((h) => { h.conceptos.encabezados[7] = 'cod' }), ctx))
  assert.ok(sinCol.some((x) => x.codigo === 'COLUMNA_FALTANTE'))
})

// --- evento ------------------------------------------------------------------------------------

test('el evento deja usuario, sha256 del archivo y la hora del reloj inyectado', () => {
  const bytes = archivo((h) => { filaDe(h, 'COMISION', null)[7] = '007001' })
  const r = ok(importarPlanilla(bytes, ctx))
  const ev = crearEventoPlanilla(r, 'estudio@ggm.demo', 'mapeos.xlsx', relojFijo('2026-12-16T12:00:00Z'))
  assert.equal(ev.sha256, sha256Hex(bytes))
  assert.deepEqual(ev, { usuario: 'estudio@ggm.demo', sha256: sha256Hex(bytes), instante: '2026-12-16T12:00:00.000Z', archivo: 'mapeos.xlsx', resumen: { altas: 0, cambios: 1, iguales: r.resumen.iguales } })
})

test('el archivo exportado es determinista (mismo sha256)', () => {
  assert.equal(sha256Hex(planillaABytes(exportada)), sha256Hex(planillaABytes(exportarPlanilla({ empresaCuit: fx.empresa.cuit, conceptos: fx.conceptos, estado: actual }))))
})

test('CUIL numérico en un valor, hoja opcional faltante con aviso y legajo interno numérico con pista', () => {
  const e0 = fx.empleados[0]
  const conCuil = rechazo(importarPlanilla(archivo((h) => {
    h.atributos.filas.push([fx.empresa.cuit, e0.legajoInterno, 'convenio', 20123456786, '2027-03'])
  }), ctx))
  assert.ok(conCuil.some((x) => x.codigo === 'DATOS_PERSONALES' && x.hoja === 'atributos'))

  const sinLegajos = escribirTablas(exportada.hojas.filter((h) => h.nombre !== 'legajos').map((h) => ({ nombre: h.nombre, tabla: h.tabla })))
  const r = ok(importarPlanilla(sinLegajos, ctx))
  assert.ok(r.avisos.some((a) => a.includes('legajos')))

  const numerico = rechazo(importarPlanilla(archivo((h) => { h.legajos.filas[0][1] = Number(e0.legajoInterno) }), ctx))
  assert.ok(numerico.some((x) => x.codigo === 'LEGAJO_DESCONOCIDO' && x.mensaje.includes('formateá la columna como texto')))
})
