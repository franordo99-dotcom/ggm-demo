// Copia el HTML único generado por vite a la raíz del repo (ggm-boceto.html lo entrega el build).
// Ojo: la raíz ya tiene un ggm-boceto.html de entrada para vite; por eso el entregable
// va a entregas/ggm-boceto.html y la raíz queda solo como punto de entrada.
import { copyFileSync, mkdirSync, statSync } from 'node:fs'

mkdirSync('entregas', { recursive: true })
copyFileSync('dist/ggm-boceto.html', 'entregas/ggm-boceto.html')
const kb = Math.round(statSync('entregas/ggm-boceto.html').size / 1024)
console.log(`entregas/ggm-boceto.html (${kb} KB)`)
