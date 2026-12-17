import { createRequire } from 'node:module'
const require = createRequire('/home/user/ggm-demo/package.json')
const { chromium } = require('playwright')
const base = 'file:///home/user/ggm-demo/entregas/ggm-boceto.html'
const b = await chromium.launch(); const ctx = await b.newContext({viewport:{width:1366,height:768}, acceptDownloads:true}); const p = await ctx.newPage()
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())})
const ir = async r => { await p.goto(`${base}#${r}`); await p.waitForSelector('main'); await p.waitForTimeout(300) }
const txt = async (n=1200) => (await p.locator('main').innerText()).slice(0,n)
const log = (t,x)=>console.log(`\n### ${t}\n${x}`)
const dl = async (fn) => { const [d] = await Promise.all([p.waitForEvent('download',{timeout:8000}), fn()]); const path=`/tmp/r1/dl/${d.suggestedFilename()}`; await d.saveAs(path); return d.suggestedFilename() }
await ir('/'); await p.evaluate(()=>localStorage.clear()); await p.reload(); await p.waitForTimeout(300)
// 2 plantilla
await ir('/plantilla')
log('plantilla completa', await dl(()=>p.getByRole('button',{name:/Descargar xlsx/}).click()))
await p.getByLabel('Sucursal').selectOption({index:2})
log('plantilla suc', (await p.getByRole('button',{name:/Descargar xlsx/}).innerText()) + ' -> ' + await dl(()=>p.getByRole('button',{name:/Descargar xlsx/}).click()))
await p.screenshot({path:'/tmp/r1/s2.png'})
// 3 carga
await ir('/carga')
await p.getByRole('button',{name:/Usar el Excel de ejemplo/}).click(); await p.waitForTimeout(800)
log('carga', await txt(1500)); await p.screenshot({path:'/tmp/r1/s3.png'})
// 4 altas
await ir('/altas'); log('altas', await txt(2500)); await p.screenshot({path:'/tmp/r1/s4.png'})
const ab = await p.locator('main button').evaluateAll(es=>es.map(e=>e.innerText.trim()).filter(Boolean)); log('altas botones', ab.slice(0,20).join(' | '))
await ir('/altas')
for (let i=0;i<2;i++){ await p.getByRole('button',{name:'Descartar'}).first().click(); await p.waitForTimeout(400); const c=p.getByRole('button',{name:/Confirmar|Descartar/}); log('tras descartar '+i, (await txt(900)).slice(300,900)) }
await ir('/calculo')
await p.getByRole('button',{name:/Calcular \(borrador\)/}).click(); await p.waitForTimeout(800)
log('calculo', (await txt(4000)).slice(400,4000)); await p.screenshot({path:'/tmp/r1/s5.png', fullPage:false})
const cb = await p.locator('main button').evaluateAll(es=>es.map(e=>(e.getAttribute('aria-label')||e.innerText).trim()).filter(Boolean)); log('calc botones', cb.slice(0,30).join(' | '))

for (const regla of ['HE50_IMPORTE','LLEGADAS_TARDE','VAC_COMERCIO']) {
  await p.getByLabel(/Regla/).first().selectOption(regla).catch(async()=>{ await p.locator('main select').first().selectOption(regla) })
  await p.waitForTimeout(300)
  const t = await p.locator('main button[aria-label^="Traza de"]').first()
  const lab = await t.getAttribute('aria-label'); await t.click(); await p.waitForTimeout(400)
  const det = await p.locator('main').innerText(); const i = det.indexOf('Importes y traza')
  log('traza '+lab, det.slice(i, i+1600)); await p.screenshot({path:`/tmp/r1/s5_${regla}.png`})
}
await p.getByRole('button',{name:'Aplicar a las novedades'}).click(); await p.waitForTimeout(600)
log('aplicado', (await txt(1200)).slice(500,1200))
await ir('/liquidaciones'); log('liq', (await txt(1400)).slice(0,1400)); await p.screenshot({path:'/tmp/r1/s6.png'})
await ir('/emision'); log('emision pre', (await txt(2500)).slice(1000,2500))
await p.getByRole('button',{name:/Generar emisión/}).click(); await p.waitForTimeout(600); log('dl holistor', await dl(()=>p.getByRole('button',{name:'Archivo para Holistor'}).first().click()))
await p.waitForTimeout(600); log('emision post', (await txt(4000)).slice(1500,4000)); await p.screenshot({path:'/tmp/r1/s7.png'})
const eb = await p.locator('main button').evaluateAll(es=>es.map(e=>(e.getAttribute('aria-label')||e.innerText).trim()).filter(Boolean)); log('emision botones', eb.join(' | '))
await ir('/resumen'); log('resumen', (await txt(3000))); await p.screenshot({path:'/tmp/r1/s7b.png'})
const rb = await p.locator('main button').evaluateAll(es=>es.map(e=>(e.getAttribute('aria-label')||e.innerText).trim()).filter(Boolean)); log('resumen botones', rb.join(' | '))

log('dl xlsx', await dl(()=>p.getByRole('button',{name:'Descargar resumen (.xlsx)'}).click()))
await ir('/liquidaciones')
const llevar = p.getByRole('button',{name:/Llevar/})
log('llevar n', await llevar.count())
if (await llevar.count()) { log('llevar txt', await llevar.first().innerText()); await llevar.first().click(); await p.waitForTimeout(400); if (await llevar.count()) await llevar.first().click(); await p.waitForTimeout(400) }
log('liq2', (await txt(2200)).slice(300,2200)); await p.screenshot({path:'/tmp/r1/s6b.png'})
await ir('/emision')
await p.getByLabel('Liquidación').selectOption({label:'2 · Vacaciones'})
await p.waitForTimeout(400); log('emision vac pre', (await txt(3000)).slice(1100,2600))
await p.getByRole('button',{name:/Generar emisión/}).click(); await p.waitForTimeout(600)
log('dl vac', await dl(()=>p.getByRole('button',{name:'Archivo para Holistor'}).first().click()))
await p.getByLabel('Liquidación').selectOption({label:'1 · Mensual'})
await p.getByLabel('Sucursales').selectOption({index:1}); await p.waitForTimeout(400)
log('emision suc pre', (await txt(3000)).slice(1100,2400))
await p.getByRole('button',{name:/Generar emisión/}).click(); await p.waitForTimeout(800)
log('emision suc post', (await txt(5000)).slice(2000,5000)); await p.screenshot({path:'/tmp/r1/s7c.png'})
console.log('\nERRS', errs); await b.close()
