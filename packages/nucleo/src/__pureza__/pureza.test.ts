// Guardia de pureza del núcleo (DEMO_SPEC §2): lo que ESLint prohíbe, acá se verifica de nuevo
// leyendo los fuentes, para que el traspaso a estudio360 no tenga sorpresas.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ_SRC = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const RAIZ_REPO = join(RAIZ_SRC, '..', '..', '..')

function archivos(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? archivos(join(dir, e.name)) : [join(dir, e.name)],
  )
}

const todos = archivos(RAIZ_SRC).filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'))
const esTest = (f: string) => f.endsWith('.test.ts')
const produccion = todos.filter((f) => !esTest(f))
const DEPENDENCIAS_PERMITIDAS = new Set(['xlsx', 'decimal.js'])

function importsDe(fuente: string): string[] {
  const re = /(?:^|\n)\s*(?:import|export)\s[^'"\n]*?from\s+['"]([^'"]+)['"]|(?:^|\n)\s*import\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g
  const salida: string[] = []
  for (const m of fuente.matchAll(re)) salida.push(m[1] ?? m[2] ?? m[3])
  return salida
}

test('hay fuentes de producción que revisar', () => {
  assert.ok(produccion.length > 0)
})

test('el núcleo solo importa relativos y dependencias permitidas (sin react, next ni @/)', () => {
  for (const f of produccion) {
    for (const spec of importsDe(readFileSync(f, 'utf8'))) {
      const ok = spec.startsWith('./') || spec.startsWith('../') || DEPENDENCIAS_PERMITIDAS.has(spec)
      assert.ok(ok, `${relative(RAIZ_SRC, f)} importa "${spec}"`)
    }
  }
})

test('los tests tampoco importan react, next ni alias @/', () => {
  for (const f of todos) {
    for (const spec of importsDe(readFileSync(f, 'utf8'))) {
      assert.ok(!/^(react|react-dom|next)(\/|$)/.test(spec) && !spec.startsWith('@/'), `${relative(RAIZ_SRC, f)} importa "${spec}"`)
    }
  }
})

test('el núcleo no usa Math.random, Date.now, new Date() sin argumentos ni APIs del navegador', () => {
  const prohibidos: [RegExp, string][] = [
    [/Math\.random\s*\(/, 'Math.random'],
    [/Date\.now\s*\(/, 'Date.now'],
    [/new\s+Date\s*\(\s*\)/, 'new Date() sin argumentos'],
    [/\b(window|document|localStorage|sessionStorage|navigator)\b\s*[.[]/, 'API del navegador'],
    [/\bfetch\s*\(/, 'fetch'],
  ]
  for (const f of produccion) {
    // Se quitan comentarios para no marcar la documentación.
    const codigo = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
    for (const [re, nombre] of prohibidos) {
      assert.ok(!re.test(codigo), `${relative(RAIZ_SRC, f)} usa ${nombre}`)
    }
  }
})

test('el núcleo no crea los nombres reservados de estudio360 (traspaso.config.json)', () => {
  const config = JSON.parse(readFileSync(join(RAIZ_REPO, 'traspaso.config.json'), 'utf8')) as { reservados: string[] }
  assert.ok(config.reservados.length > 0)
  for (const patron of config.reservados) {
    if (patron.endsWith('/**')) {
      assert.ok(!existsSync(join(RAIZ_SRC, ...patron.slice(0, -3).split('/'))), `existe ${patron}`)
    } else {
      assert.ok(!existsSync(join(RAIZ_SRC, ...patron.split('/'))), `existe ${patron}`)
    }
  }
})
