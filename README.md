# ggm-demo

Boceto del portal GGM (Studio 360) con datos sintéticos. Se entrega como un único HTML: `entregas/ggm-boceto.html` (doble clic, sin servidor).

```bash
npm install
npm run dev      # desarrollo (abrir /ggm-boceto.html)
npm test         # tests del núcleo (node:test vía tsx)
npm run lint
npm run build    # typecheck + vite build + copia a entregas/ggm-boceto.html
```

- `packages/nucleo/`: lógica pura (se traspasa a `estudio360/lib`). Ver `CLAUDE.md` y `traspaso.config.json`.
- `src/`: pantallas del boceto (React). Estética en `docs/ESTETICA.md`.
