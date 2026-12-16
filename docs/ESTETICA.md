# Estética copiada de Studio 360

`estudio360` solo se leyó; no se modificó. Lo que se tomó:

| Origen (estudio360) | Destino (ggm-demo) | Nota |
|---|---|---|
| `app/globals.css` (variables de color día, `.tema-app`, `.cabecera-app`) | `src/index.css` | Sin modo noche ni `shadcn/tw-animate-css` |
| `components/ui/card.tsx` | `src/components/ui/card.tsx` | Sin `data-size` |
| `components/ui/badge.tsx` | `src/components/ui/badge.tsx` | Sin `base-ui`; variantes `ambar` y `verde` |
| `components/ui/button.tsx` | `src/components/ui/button.tsx` | Botón nativo; variante `cabecera` |
| `lib/utils.ts` (`cn`) | `src/lib-utils.ts` | |
| `public/logo-estudio360-mark.png` (reducido a 400 px) | `src/assets/logo-estudio360-mark.png` | |
| Encabezado de `app/admin/layout.tsx` (azul noche `#0f172a`, acentos ámbar) | `src/App.tsx` | |

Tipografía: Inter si está instalada, sino la del sistema (el HTML no puede bajar fuentes).
