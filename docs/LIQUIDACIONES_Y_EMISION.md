# Liquidaciones, emisión y resumen de control (D6)

Contratos: ARCH_CASAS_Y_DESTINOS §4.5 (unidad de emisión, liquidaciones y reproceso), §4.6 (altas bloqueantes), §4.7 (resumen de control), ADR-014, DEMO_SPEC §3 y §4 D6.

| Archivo (`packages/nucleo/src/emision/`) | Qué es |
|---|---|
| `reparto.ts` | Reparto de las novedades entre liquidaciones: Mensual automática, asignación por par o por empleado, asignación inválida → vuelve a la Mensual con aviso, concepto en dos liquidaciones → bloqueante, `verificarInvariante` (en Decimal) |
| `lote.ts` | Lote canónico de una unidad (empresa + período + liquidación + sucursales) y `claveUnidad` |
| `diff.ts` | Diff contra la emisión anterior (nuevos, cambiados, desaparecidos, iguales) y las 3 políticas de reproceso |
| `resumen.ts` | Las 6 hojas del resumen de control, en orden: Control, Cálculos, Totales, Diferencias, Hallazgos, Metadatos |
| `servicio.ts` | `leerContexto` (una sola lectura), `prepararUnidad` (puro), `emitir`, `emitirPorSucursal`, `asegurarMensual`, hallazgos del cálculo |
| `puertos/tipos.ts` | Puerto nuevo `RepoLiquidaciones` (guardar/quitar liquidación, marcar/desmarcar asignación); `EmisionRegistrada` suma `version`, `usuario`, `reproceso`, `filas` (lo emitido, para el diff) y `resumen` |

Pantallas: `/liquidaciones` (liquidaciones, asignaciones, invariante), `/emision` (unidad, hallazgos, diff, generar, historial), `/resumen` (las 6 hojas + descarga) y las marcas en la grilla de `/carga` (celda o empleado entero).

## Reglas que implementa
- Toda novedad va a la Mensual; solo va a otra liquidación si alguien la marca. La Mensual de orden 1 se crea sola (`asegurarMensual`, al emitir).
- **Invariante** (con test): para cada empleado × concepto, la suma de todas las liquidaciones es el valor de `novedades`, y el par está en exactamente una.
- Un concepto marcado para dos liquidaciones (también si una marca es por empleado y otra por par) es **bloqueante para todas las unidades del período**; mientras tanto el par queda en la Mensual, una sola vez, para que el invariante siga valiendo.
- Asignación inválida (liquidación borrada o de otro período): la novedad vuelve a la Mensual, aviso `ASIGNACION_INVALIDA` en la emisión y en la hoja Hallazgos. Una asignación inválida que no toca ninguna novedad no hace ruido. Quitar una liquidación **no borra** sus asignaciones (así se ve el caso).
- Una unidad = `(empresa, período, liquidación, filtro de sucursales)`. Reemitir la misma unidad deja la anterior `reemplazado` y le suelta el resumen (solo el vigente lo conserva, para no llenar `localStorage`). El esquema no es parte de la unidad.
- **Bloqueantes de la emisión**: conflicto de asignación, invariante roto, altas pendientes (las de todo el período), cálculo con bloqueos o con conflictos sin decidir, y los del destino (`validar`). Además `SIN_FILAS`.
- **Avisos**: asignación inválida, cálculo sin aplicar, aplicación parcial del cálculo, `SIN_CAMBIOS`, desaparecidos y los del destino.

## Reproceso (P-08)
El diff compara lo que viajó al archivo (legajo × concepto), no `novedades`: los conceptos de entrada de cálculo no cuentan.

| Política | Qué hace con un desaparecido |
|---|---|
| `avisar` (por defecto) | Aviso fuerte por cada uno. No viaja. Holistor no toca lo que no viene, así que el valor anterior queda cargado |
| `emitir_en_cero` | Viaja con valor 0 (incluso si su empleado ya no está en el lote) |
| `instruir_borrado` | No viaja; el resumen y la pantalla listan qué borrar a mano en Holistor |

Para el camino xlsx no está documentado cómo reprocesa Holistor (P-07): se avisa en el mensaje.

## Decisiones donde la spec admite más de una lectura
- **VAC_DIAS sola no emite nada.** La fixture asigna `VAC_DIAS` (par) a Vacaciones, pero ese concepto es de entrada de cálculo y no viaja a Holistor: la unidad Vacaciones queda con `SIN_FILAS` (bloqueante) hasta que se calcule y se marque `VAC_IMP`. Se respeta la spec («solo va a otra liquidación si el estudio la marca»): ni la fixture ni el reparto mueven solos los importes calculados. `/liquidaciones` **sugiere** («Llevar a Vacaciones») los importes calculados de empleados con marcas, y el estudio decide.
- **Altas pendientes bloquean todo el período**, no solo una liquidación: una alta no está atada a una liquidación ni a una sucursal.
- **Reproceso repetido** (corregido tras la revisión): lo que desaparece y no se resuelve (`avisar`, `instruir_borrado`) se guarda en `EmisionRegistrada.arrastrados` y la próxima emisión de la unidad lo compara otra vez, hasta que se emita su cero o vuelva a tener valor. Un valor 0 que ya no viene no cuenta como desaparecido (así `emitir_en_cero` no se repite).
- **Importe calculado en la Mensual de un empleado con marcas**: no se hereda solo la asignación de su entrada (sería una regla implícita que la spec no pide); `prepararUnidad` avisa `CALCULADO_EN_MENSUAL_CON_MARCAS`. Si el estudio prefiere herencia automática por traza, es decisión para M5.
- **Una por sucursal** incluye también las sucursales con emisión vigente de esa liquidación aunque hoy no tengan filas (para cerrarlas con diff y política).
- **Id de liquidación** nueva: no reutiliza uno que alguna asignación (aun huérfana) todavía nombra.
- **Cálculo desactualizado** (se aplicó y después cambió una entrada): NO se detecta al emitir. Es deuda declarada: hace falta recomputar `hashDeEntradas` con las entradas de hoy; queda para M5.
- **Resumen**: ARCH §4.7 dice que acompaña a cada emisión; el boceto conserva solo el de la vigente (localStorage). En M5 se guarda el de cada emisión.
- **Cálculo**: un borrador con bloqueos o con conflictos sin decidir frena; un borrador limpio sin aplicar solo avisa; una aplicación parcial (decisión explícita registrada) solo avisa. No se compara el `hashEntradas` de la última corrida con las novedades de hoy (un cálculo desactualizado no se detecta al emitir): deuda declarada.
- **Una por sucursal**: genera un archivo por sucursal con filas, cada uno con su propia validación y registro; uno bloqueado no frena a los otros. En la pantalla, el botón se habilita si alguno puede salir.
- **Hoja Cálculos**: una fila por variable, con la fórmula, la fórmula con los valores puestos (`expresionConValores`), la fuente (`describirFuente`) y el resultado. Solo trae las trazas de los importes que viajan en esa emisión y, transitivamente, las que esas usan.
- **«Bloqueantes resueltos»** (hoja Hallazgos): se registran las altas pendientes ya resueltas del período (severidad `resuelto`). Otros bloqueantes ya corregidos antes de emitir no se guardan (no hay historial de hallazgos).
- **txt38 de escritorio**: no está en `/emision` (necesita un mapeo de 4 dígitos por empresa, que el boceto solo simula en `/holistor`).
- **Nombre del archivo** y número de emisión: `…_v<n>` con `n` = cantidad de emisiones de esa unidad + 1.

## Rendimiento (regla 2 y 5 del repo)
- `leerContexto` hace **una** ronda de lecturas; `prepararUnidad` es puro y `emitirPorSucursal` lo reutiliza por sucursal sin volver a leer.
- El reparto indexa las asignaciones por empleado (O(novedades + asignaciones)); el diff usa un `Map` por clave. Nada compara todos contra todos.
- No se midió con 7k y 70k empleados (`scripts/perf` no existe en el demo): con 38 empleados no importa. Antes de traspasar a M5 hay que medir `repartirNovedades`, `diffEmision` y `prepararUnidad`.
- `EmisionRegistrada.filas` guarda las filas emitidas; en estudio360 irá a una tabla con índice por unidad, no a una columna jsonb.
