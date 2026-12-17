// Smoke del HTML entregado (DEMO_SPEC §4 D9, adaptado al HTML único): lo abre como archivo (file://, como con doble clic),
// verifica que cada ruta responde y muestra su marcador, que no hay errores en consola, y dos recorridos cortos con
// clics reales: las explicaciones del comparador sobreviven a recargar y un esquema nuevo se crea desde la pantalla.
// Uso: npm run build && npm run smoke   (necesita Playwright: require('playwright'), ver CLAUDE.md del entorno)
import { createRequire } from 'node:module'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const html = resolve(process.argv[2] ?? 'entregas/ggm-boceto.html')
if (!existsSync(html)) { console.error(`No existe ${html}: corré npm run build.`); process.exit(2) }
const base = pathToFileURL(html).href
const rutas = [...readFileSync('src/rutas.ts', 'utf8').matchAll(/ruta: '([^']+)'/g)].map((m) => m[1])

const fallas = []
const ok = (cond, msg) => { if (!cond) fallas.push(msg); console.log(`${cond ? 'OK ' : 'FALLA'} ${msg}`) }

const navegador = await chromium.launch()
const contexto = await navegador.newContext({ acceptDownloads: true })
const page = await contexto.newPage()
const errores = []
page.on('pageerror', (e) => errores.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errores.push(`console: ${m.text()}`) })
const ir = async (ruta) => { await page.goto(`${base}#${ruta}`); await page.reload(); await page.waitForSelector('main', { timeout: 10000 }) }

// 1. Cada ruta responde con su marcador.
for (const ruta of rutas) {
  await ir(ruta)
  const marcador = ruta === '/configuracion' ? '[data-pantalla="/configuracion"]' : `[data-pantalla="${ruta}"]`
  ok((await page.locator(marcador).count()) > 0, `ruta ${ruta}: marcador ${marcador}`)
}
ok((await page.getByText('IA deshabilitada').count()) > 0, 'banner "IA deshabilitada" visible')

// 2. Inicio: arranca en curso, con siguiente paso.
await ir('/')
await page.evaluate(() => window.localStorage.clear())
await ir('/')
ok((await page.locator('[data-recorrido="en-curso"]').count()) === 1, 'inicio: recorrido en curso al arrancar')
ok((await page.locator('[data-testid="siguiente-paso"]').count()) === 1, 'inicio: muestra el siguiente paso')

// 3. Comparador: una explicación sobrevive a recargar.
await ir('/comparador')
await page.getByRole('button', { name: /Usar los de ejemplo/ }).click()
const entrada = page.getByLabel(/^Explicación /).first()
await entrada.waitFor({ timeout: 10000 })
const rotulo = await entrada.getAttribute('aria-label')
await entrada.fill('Ajuste conocido del auxiliar')
await page.reload()
await page.getByRole('button', { name: /Usar los de ejemplo/ }).click()
ok((await page.getByLabel(rotulo).inputValue()) === 'Ajuste conocido del auxiliar', 'comparador: la explicación persiste al recargar')

// 4. Esquema nuevo desde la pantalla.
await ir('/configuracion')
await page.getByRole('tab', { name: 'Esquemas' }).click()
await page.getByLabel('Nombre del esquema nuevo').fill('DESTINO_SMOKE_XLSX')
await page.getByRole('button', { name: /Crear esquema nuevo/ }).click()
await page.getByText(/Creado DESTINO_SMOKE_XLSX v1/).waitFor({ timeout: 10000 })
ok(true, 'configuración: esquema nuevo creado')
await ir('/')
ok((await page.locator('[data-paso="esquemas"][data-estado="hecho"]').count()) === 1, 'inicio: el paso opcional de esquemas queda hecho')
ok((await page.locator('[data-paso="comparador"][data-estado="hecho"]').count()) === 1, 'inicio: el paso del comparador queda hecho')

// 5. Reiniciar demo vuelve todo al principio.
await page.getByRole('button', { name: /Reiniciar demo/ }).click()
await page.waitForTimeout(200)
ok((await page.locator('[data-paso][data-estado="hecho"]').count()) === 0, 'reiniciar demo: ningún paso hecho')

ok(errores.length === 0, `sin errores de consola${errores.length ? ': ' + errores.slice(0, 3).join(' | ') : ''}`)
await navegador.close()
if (fallas.length) { console.error(`\n${fallas.length} falla(s).`); process.exit(1) }
console.log('\nSmoke en verde.')
