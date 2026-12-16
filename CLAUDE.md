# ggm-demo — reglas del repo

Demo funcional del portal GGM con datos sintéticos, en el stack y la estética de Studio 360. Su núcleo (`packages/nucleo/`) es la **fuente** de los módulos que después se traspasan a `estudio360` (M3–M8).

Fuentes (en `/mnt/project-files/`): `specs/DEMO_SPEC_GGM.md` (manda para este repo), `specs/ARCH_CASAS_Y_DESTINOS.md`, `specs/ADRs_CASAS_Y_DESTINOS.md`, `specs/TRASPASO.md`.

## Reglas
- **No se toca `estudio360`** desde este repo: solo se lee para copiar estilos y `components/ui/*`.
- **Datos solo sintéticos** (CUIL inválidos a propósito). **IA deshabilitada** y visible como tal.
- Sin servicios externos (sin Supabase, sin Vercel). Dependencias del núcleo: solo `xlsx` (misma versión que `estudio360`) y `decimal.js`.
- No se borran, saltean ni debilitan tests.

## Núcleo (`packages/nucleo/`) — lo que hace posible el traspaso
- TypeScript puro: sin React, Next, APIs del navegador, Supabase, `Date.now()` ni `Math.random()` (reloj y azar inyectados).
- **Solo imports relativos** dentro del núcleo.
- `packages/nucleo/src/` es **espejo de `estudio360/lib/`** (DEMO_SPEC §2.1). Nombres reservados prohibidos: `casa/resolver.ts`, `casa/tipos.ts`, `emision/exportar-periodo.ts`, `destinos/registry.ts`, `destinos/sueldosnet/**`.
- Tests `*.test.ts` y goldens `__golden__/` junto al código, con `node:test` vía `tsx --test`.
- Acceso a datos por puertos (`puertos/`); la app los implementa en `app/_datos/`.

## Verificación mínima
`npx tsc --noEmit` · `npm run lint` · `npm test` · `npm run build` (export estático a `out/`).

## Git
Una rama por milestone `demo/D<n>-<slug>` desde `main`, PR en draft a `main`. Nunca mergear ni pushear a `main`.
