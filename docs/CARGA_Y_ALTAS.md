# Carga y altas pendientes (D4)

Contratos: ARCH_CASAS_Y_DESTINOS §4.6 (nómina: altas y bajas), §4.2 (lo que toca a la carga), ADR-015, ADR-016, DEMO_SPEC §3 y §4 D4.

| Archivo (`packages/nucleo/src/…`) | Qué es |
|---|---|
| `nomina/entrada.ts` | Parser del Excel de entrada **por encabezado** (cualquier orden): etiqueta del estudio, código canónico, nombre del concepto o alias configurables. Coma decimal, texto numérico, vacíos, negativos. Lee xlsx con límites |
| `nomina/emparejar.ts` | Cruce CUIL → nombre → legajo (+ alias aprendidos). Si las pistas se contradicen → **ambiguo** (no se adivina) |
| `nomina/carga.ts` | `procesarCarga`: conocidos → cambios de novedad (solo los que difieren); desconocidos y ambiguos → alta pendiente **sin guardar sus novedades**; sin fila ≠ baja |
| `nomina/altas.ts` | `resolverAlta`: dar de alta (legajo Holistor), asociar (aprende el cruce), descartar. `validarEgreso` para la baja explícita |
| `nomina/s360-nomina.ts` | Lector de `S360_NOMINA` por encabezado y `cotejarNomina`. **No tiene salida de bajas** ni confirma altas |
| `nomina/bloqueos.ts` | Una alta pendiente = hallazgo bloqueante `ALTA_PENDIENTE` (D6 lo suma a los del destino al emitir: `emision/servicio.ts`) |
| `nomina/servicio.ts` | Casos de uso sobre los puertos: `cargarEntradaExcel`, `resolverAltaPendiente`, `registrarBaja` |
| `destinos/comun/xlsx-io.ts` | `leerXlsxAcotado` + `LIMITES_LECTURA` |
| `puertos/tipos.ts` | `AltaPendiente` ampliada, `AliasCruce`, `ResolucionAlta`; `RepoNomina` suma `cruces`, `guardarAltasPendientes`, `aplicarResolucionAlta`, `registrarEgreso` |

Pantallas: `/carga` (subir Excel, grilla editable con "Guardar cambios" y control de versión, alias de columnas) y `/altas` (pendientes con las tres acciones, lectura de `S360_NOMINA`, baja explícita).

## Decisiones donde la spec admite más de una lectura

- **Celda vacía en el Excel = "no toca"**, no "borrar". Para borrar una novedad se usa la grilla (celda vacía + guardar). Un `0` explícito se guarda como 0.
- **Valores inválidos o negativos**: se avisa y se ignora esa celda; el resto de la fila se carga. Una fila sin legajo, nombre ni CUIL se rechaza con aviso (no se puede preguntar por alguien sin datos).
- **Fila repetida del mismo empleado**: vale la última, con aviso.
- **Idempotencia**: el id de una alta es `alta|período|legajo|nombre normalizado`. Subir dos veces el mismo Excel no duplica pendientes ni cambia novedades iguales.
- **Descartar se recuerda por período**: la misma fila no vuelve a preguntarse (aviso informativo). **Asociar se recuerda en general** (alias legajo y nombre → empleado), así el mes que viene el cruce ya lo reconoce.
- **Alta con datos distintos de los del Excel**: al dar de alta se aprende también el legajo y nombre que vinieron en el Excel (alias), y una alta ya resuelta nunca se degrada a pendiente al re-subir el archivo (la revisión encontró este caso).
- **Cruce**: legajo que cruza pero con otro nombre (o al revés) cruza igual y avisa; legajo de uno y nombre de otro es **ambiguo** y queda pendiente con sus candidatos.
- **Dar de alta no pide atributos** (convenio, categoría, remuneración): el alta crea el empleado con legajo de Holistor, sucursal e ingreso. Los atributos entran después por la planilla (`atributos`), que ahora sí reconoce el legajo interno del nuevo empleado. D5 lo va a necesitar para las reglas (variable faltante bloqueante).
- **CUIL en el alta**: opcional y solo sintético (11 dígitos, prefijo 99, dígito verificador incorrecto); uno que pudiera ser real se rechaza. El boceto no guarda datos reales.
- **`S360_NOMINA` solo sugiere**: precarga sucursal e ingreso si el desconocido figura; el alta se confirma igual. Brenda (ingreso del mes) no figura y también pasa por confirmación. Egresos del listado y ausencias son **informativos**, nunca se aplican.
- **Baja explícita**: `registrarBaja` exige fecha real, no anterior al ingreso, y que no tenga ya egreso. No hay ningún camino que infiera bajas (la política `explicitas` es un tipo literal: `procesarCarga` no tiene salida de bajas).
- **Todo o nada**: resolver un alta guarda juntos empleado nuevo, alias, estado y novedades, con control de versión; si las novedades cambiaron en el medio, no se guarda nada.

## Riesgo de `xlsx` 0.18.5 (leer archivos de terceros)

El boceto usa `xlsx` **0.18.5 de npm** porque `cdn.sheetjs.com` (0.20.3, la que usa `estudio360`) está bloqueado en este entorno. 0.18.5 tiene avisos de seguridad conocidos (prototype pollution y ReDoS al leer archivos armados a propósito) que se corrigieron en 0.19.3 / 0.20.2. Mitigación en el boceto:

- solo se leen archivos que sube la persona en su propio navegador, con datos sintéticos; no hay servidor ni cuentas que comprometer;
- `leerXlsxAcotado` exige la firma de zip, **5 MB**, **10 hojas**, **5.000 filas** y **100 columnas** por hoja (`LIMITES_LECTURA`), y limita las filas que SheetJS parsea (`sheetRows`);
- la pantalla chequea el tamaño del `File` antes de leerlo a memoria.

Ojo: `sheetRows` acota filas pero no columnas al parsear; el tope de 100 columnas se valida después de parsear y el de 5 MB comprimido es el que lo acota en la práctica.

Límite que queda: SheetJS igual descomprime y parsea el XML del libro, así que un zip diseñado para expandirse mucho podría colgar la pestaña. En `estudio360` esto se resuelve usando 0.20.3 (misma API; ver `docs/DESTINO_HOLISTOR.md`), no hay que cambiar el código del núcleo.

## Qué queda para otras etapas

- (Resuelto en D6) Marcar empleado o celda para otra liquidación en la grilla, el invariante de asignaciones y que la emisión consuma `hallazgosAltasPendientes`: ver `docs/LIQUIDACIONES_Y_EMISION.md`.
- Un empleado dado de alta que todavía no tiene atributos para el cálculo: D5 (variable faltante).
