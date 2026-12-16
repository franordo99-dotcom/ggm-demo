import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emparejarFila, indexarEmpleados } from './emparejar'
import { normalizarLegajo, normalizarNombre } from './normalizar'
import { fx } from './__helpers__'

const idx = indexarEmpleados(fx.empleados, [])
const e = fx.empleados[7]

test('normalizar: tildes, mayúsculas, espacios y legajos numéricos', () => {
  assert.equal(normalizarNombre('  Nolasco   REIG,  Nicolás '), normalizarNombre('nolasco reig, nicolas'))
  assert.equal(normalizarLegajo(1001), '1001')
  assert.equal(normalizarLegajo('1001.0'), '1001')
  assert.equal(normalizarLegajo(' 0042 '), '0042')
  assert.equal(normalizarLegajo(''), null)
})

test('cruce por legajo y nombre; por nombre solo; por legajo solo', () => {
  const a = emparejarFila({ legajo: e.legajoDestino, nombre: e.apellidoNombre, cuil: null }, idx)
  assert.ok(a.tipo === 'empleado' && a.empleado.id === e.id)
  const b = emparejarFila({ legajo: null, nombre: e.apellidoNombre.toUpperCase(), cuil: null }, idx)
  assert.ok(b.tipo === 'empleado' && b.por === 'nombre')
  const c = emparejarFila({ legajo: e.legajoDestino, nombre: null, cuil: null }, idx)
  assert.ok(c.tipo === 'empleado' && c.por === 'legajo')
})

test('el CUIL va primero: cruza aunque el nombre y el legajo no coincidan', () => {
  const r = emparejarFila({ legajo: '9999', nombre: 'Otro Nombre', cuil: e.cuil.replace(/-/g, '') }, idx)
  assert.ok(r.tipo === 'empleado' && r.por === 'cuil' && r.empleado.id === e.id)
})

test('legajo que coincide con un empleado y nombre con otro → ambiguo, no se adivina', () => {
  const otro = fx.empleados[8]
  const r = emparejarFila({ legajo: e.legajoDestino, nombre: otro.apellidoNombre, cuil: null }, idx)
  assert.equal(r.tipo, 'ambiguo')
  assert.ok(r.tipo === 'ambiguo' && r.candidatos.map((x) => x.id).sort().join() === [e.id, otro.id].sort().join())
})

test('legajo que cruza pero con otro nombre: cruza con aviso; nombre que cruza con otro legajo: igual', () => {
  const a = emparejarFila({ legajo: e.legajoDestino, nombre: 'Nombre Distinto, Alguien', cuil: null }, idx)
  assert.ok(a.tipo === 'empleado' && a.avisos.some((x) => x.includes('nombre')))
  const b = emparejarFila({ legajo: '7777', nombre: e.apellidoNombre, cuil: null }, idx)
  assert.ok(b.tipo === 'empleado' && b.avisos.some((x) => x.includes('legajo')))
})

test('desconocido: ni legajo ni nombre están en la nómina', () => {
  assert.equal(emparejarFila({ legajo: '2901', nombre: 'Pellerano Quiroz, Ismael', cuil: null }, idx).tipo, 'desconocido')
})

test('un alias aprendido al asociar corrige el cruce', () => {
  const conAlias = indexarEmpleados(fx.empleados, [{ companyId: fx.empresa.id, clave: 'L:2901', employeeId: e.id }])
  const r = emparejarFila({ legajo: '2901', nombre: 'Pellerano Quiroz, Ismael', cuil: null }, conAlias)
  assert.ok(r.tipo === 'empleado' && r.por === 'alias' && r.empleado.id === e.id)
})
