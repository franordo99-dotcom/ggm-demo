import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leerEntrada } from './entrada'
import { procesarCarga } from './carga'
import { resolverAlta, validarEgreso } from './altas'
import { hallazgosAltasPendientes } from './bloqueos'
import { ctxCarga, ctxEntrada, fx } from './__helpers__'

const entrada = leerEntrada(fx.entradaExcel, ctxEntrada())
assert.ok(entrada.ok)
const pendientes = procesarCarga(entrada.filas, ctxCarga()).pendientes
const ismael = pendientes.find((p) => p.filaOrigen['Legajo'] === '2901')!
const brenda = pendientes.find((p) => p.filaOrigen['Legajo'] === '2902')!
const ctx = { empleados: fx.empleados, sucursales: fx.sucursales, versionLeida: 'v1' }
const datosAlta = { tipo: 'alta' as const, legajoHolistor: '2901', apellidoNombre: 'Pellerano Quiroz, Ismael', sucursal: '03', ingreso: '2025-03-10' }

test('dar de alta: crea el empleado con legajo Holistor y guarda las novedades de la fila', () => {
  const r = resolverAlta(ismael, datosAlta, ctx)
  assert.ok(r.ok)
  const { resolucion } = r
  assert.ok(resolucion.empleadoNuevo)
  assert.equal(resolucion.empleadoNuevo.legajoDestino, '2901')
  assert.equal(resolucion.empleadoNuevo.egreso, null)
  assert.ok(!fx.empleados.some((e) => e.id === resolucion.empleadoNuevo!.id || e.legajoInterno === resolucion.empleadoNuevo!.legajoInterno))
  assert.equal(resolucion.alta.estado, 'alta')
  assert.equal(resolucion.alta.resolucion?.employeeId, resolucion.empleadoNuevo.id)
  assert.equal(resolucion.cambios.length, ismael.novedades.length)
  assert.ok(resolucion.cambios.every((c) => c.employeeId === resolucion.empleadoNuevo!.id && c.origen === 'excel'))
  assert.equal(resolucion.versionLeida, 'v1')
})

test('dar de alta: valida legajo (obligatorio y único), sucursal, ingreso, nombre y CUIL sintético', () => {
  const errores = (x: object) => {
    const r = resolverAlta(ismael, { ...datosAlta, ...x }, ctx)
    return r.ok ? [] : r.errores.map((e) => e.codigo)
  }
  assert.ok(errores({ legajoHolistor: '' }).includes('LEGAJO_OBLIGATORIO'))
  assert.ok(errores({ legajoHolistor: fx.empleados[0].legajoDestino! }).includes('LEGAJO_REPETIDO'))
  assert.ok(errores({ sucursal: '99' }).includes('SUCURSAL_INVALIDA'))
  assert.ok(errores({ ingreso: '2025-13-40' }).includes('INGRESO_INVALIDO'))
  assert.ok(errores({ apellidoNombre: ' ' }).includes('NOMBRE_OBLIGATORIO'))
  assert.ok(errores({ cuil: '20-12345678-0' }).includes('CUIL_NO_SINTETICO'))
  assert.deepEqual(errores({ cuil: '99-12345678-0' }), [])
})

test('alta ya resuelta no se puede resolver de nuevo', () => {
  const r = resolverAlta({ ...ismael, estado: 'descartada' }, datosAlta, ctx)
  assert.ok(!r.ok && r.errores[0].codigo === 'ALTA_YA_RESUELTA')
})

test('asociar: las novedades van al empleado elegido y se aprende el alias (legajo y nombre)', () => {
  const dest = fx.empleados[4]
  const r = resolverAlta(brenda, { tipo: 'asociar', employeeId: dest.id }, ctx)
  assert.ok(r.ok)
  assert.equal(r.resolucion.alta.estado, 'asociada')
  assert.equal(r.resolucion.empleadoNuevo, null)
  assert.ok(r.resolucion.cambios.every((c) => c.employeeId === dest.id))
  assert.deepEqual(r.resolucion.alias.map((a) => a.clave).sort(), ['L:2902', 'N:sarmiento aguirre brenda'])
  assert.ok(r.resolucion.alias.every((a) => a.employeeId === dest.id))
  const noExiste = resolverAlta(brenda, { tipo: 'asociar', employeeId: 'emp-zzz' }, ctx)
  assert.ok(!noExiste.ok && noExiste.errores[0].codigo === 'EMPLEADO_INEXISTENTE')
})

test('descartar: no guarda novedades ni crea nada', () => {
  const r = resolverAlta(brenda, { tipo: 'descartar' }, ctx)
  assert.ok(r.ok)
  assert.equal(r.resolucion.alta.estado, 'descartada')
  assert.equal(r.resolucion.cambios.length, 0)
  assert.equal(r.resolucion.empleadoNuevo, null)
})

test('dos altas seguidas no repiten el id ni el legajo interno', () => {
  const a = resolverAlta(ismael, datosAlta, ctx)
  assert.ok(a.ok && a.resolucion.empleadoNuevo)
  const b = resolverAlta(brenda, { ...datosAlta, legajoHolistor: '2902', apellidoNombre: 'Sarmiento Aguirre, Brenda', sucursal: '05', ingreso: '2026-12-01' }, { ...ctx, empleados: [...fx.empleados, a.resolucion.empleadoNuevo] })
  assert.ok(b.ok && b.resolucion.empleadoNuevo)
  assert.notEqual(a.resolucion.empleadoNuevo.id, b.resolucion.empleadoNuevo.id)
  assert.notEqual(a.resolucion.empleadoNuevo.legajoInterno, b.resolucion.empleadoNuevo.legajoInterno)
})

test('alta pendiente = hallazgo bloqueante para emitir; resueltas no bloquean', () => {
  const h = hallazgosAltasPendientes([ismael, brenda])
  assert.equal(h.length, 2)
  assert.ok(h.every((x) => x.severidad === 'bloqueante' && x.codigo === 'ALTA_PENDIENTE'))
  assert.equal(hallazgosAltasPendientes([{ ...ismael, estado: 'alta' }, { ...brenda, estado: 'descartada' }]).length, 0)
})

test('baja explícita: exige fecha válida y no anterior al ingreso', () => {
  const e = fx.empleados[0]
  assert.equal(validarEgreso(e, '2026-12-20').length, 0)
  assert.ok(validarEgreso(e, '2026-02-30').some((x) => x.codigo === 'EGRESO_INVALIDO'))
  assert.ok(validarEgreso(e, '2000-01-01').some((x) => x.codigo === 'EGRESO_ANTERIOR_A_INGRESO'))
  assert.ok(validarEgreso({ ...e, egreso: '2026-11-01' }, '2026-12-20').some((x) => x.codigo === 'YA_TIENE_EGRESO'))
})
