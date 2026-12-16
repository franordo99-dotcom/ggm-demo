import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// El punto de entrada es ggm-boceto.html: el build deja dist/ggm-boceto.html con
// JS, CSS e imágenes adentro (se abre con doble clic, sin servidor).
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), viteSingleFile()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: { input: 'ggm-boceto.html' },
  },
})
