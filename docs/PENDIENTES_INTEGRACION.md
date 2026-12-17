# Pendientes de todo el boceto para integrarlo a `estudio360`

Resumen final (D9). El detalle de cada decisión está en el doc de su etapa. El núcleo se traspasa con `scripts/traspaso/traer.mjs` (ver `TRASPASO.md`); `recorrido/` y todo `src/` (pantallas, repositorio en memoria) son solo del demo.

## Antes de traspasar
- **xlsx**: el demo usa 0.18.5 (0.20.3 de `cdn.sheetjs.com` está bloqueado en el sandbox). En `estudio360` es 0.20.3, misma API. SheetJS descomprime y parsea el libro antes de que rijan nuestros límites de lectura: con 0.20.3 y archivos de terceros, revisar el límite de expansión del zip (`CARGA_Y_ALTAS.md`).
- **Tags**: los tags `D0`–`D9` quedaron solo locales (el push de tags da 403 en el sandbox). Si hace falta el procedimiento de `TRASPASO.md` (tag `D<n>-aceptado`), hay que crearlos desde una máquina con permiso.
- **Puertos nuevos del boceto** (contrato a ampliar con ADR en los dos repos): `RepoPlanilla` (D3), `RepoNomina` ampliado (cruces, altas, egresos; D4), `RepoCalculo` (D5), `RepoEsquemas` (D7) y `RepoExplicaciones` (D9).

## Por módulo (milestone de destino)
| Módulo | Pendiente |
|---|---|
| `destinos` (M3) | Holistor txt38 recorta solo ceros y un negativo bloquea en ancho fijo (decisión de D2, `DESTINO_HOLISTOR.md`). El txt de escritorio se distingue por nombre de esquema: en M3 debe ser una propiedad del esquema. Proponer esquema desde un txt observado: no está. |
| `casa` (M4) | La planilla no puede devolver una fila de empresa a la herencia de casa (es upsert sin borrar). CUIT del mapeo se compara literal: normalizar. Esquemas por empresa con herencia (`esquema_id`): no está. |
| `nomina` (M7) | Legajo conocido con nombre distinto cruza igual con aviso (¿pasarlo a ambiguo?). El alta no pide convenio, categoría ni remuneración y el cálculo la bloquea hasta cargarlos por la planilla de atributos. |
| `calculo` (M6) | Motor sin índices: medir con 7k y 70k e indexar por `employeeId` antes de traspasar. Divisores de vacaciones son de ejemplo (VAC camioneros /30 provisional). Sin tope de magnitud en resultados. `grabarHistorico` sin transacción global. |
| `emision` (M5) | Un cálculo aplicado que quedó viejo **no se detecta** al emitir (recomputar `hashDeEntradas`). El resumen solo se conserva para la emisión vigente (ARCH §4.7: guardarlo por emisión). Sin medición 7k/70k de `repartirNovedades`, `diffEmision` y `prepararUnidad`. El txt38 no está en la pantalla de emisión. |
| `comparador` (M8) | Un solo período; mapa de encabezados por casa solo en el lector (no en la pantalla); sin medición 7k/70k. Las explicaciones persisten por período en un puerto (en M8 va a base). |

## Del boceto a un producto (fuera del núcleo)
- Persistencia real: migraciones y RLS, implementación Supabase de los puertos y la **batería de contrato** (la misma suite contra memoria y Supabase local).
- Autenticación y usuarios reales (hoy `demo@ggm (sintético)`), server actions, y los topes de tamaño de subida.
- Integración con `exportarPeriodo` y el registry de destinos (nombres reservados).
- Datos reales: hoy todo es sintético (CUIL inválidos a propósito). IA deshabilitada.
- Pantallas: las del boceto son referencia visual (estética copiada de Studio 360); no tienen tests de UI, solo el smoke (`npm run smoke`).
