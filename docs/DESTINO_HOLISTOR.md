# Destino Holistor (D2)

Qué hace el módulo, qué decisiones se tomaron donde la spec admite más de una lectura, y qué queda para otras etapas.
Contratos: ARCH_CASAS_Y_DESTINOS §3.3 y §4.1; ADR-005, 006 y 013.

## Estructura (espejo de `estudio360/lib/`)

| Archivo (`packages/nucleo/src/destinos/…`) | Qué es |
|---|---|
| `comun/esquema.ts` | `validarEsquema`: solapamientos, obligatorios, largos máximos de Holistor (8/6/10/6/10; 4 para el concepto en escritorio), encabezados únicos, tipos de celda. Todo error es bloqueante `ESQUEMA_INVALIDO` |
| `comun/xlsx-destino.ts`, `comun/ancho-fijo.ts` | Generadores **genéricos**: leen la `definicion` del esquema, no saben de Holistor |
| `comun/xlsx-io.ts` | Escritura/lectura de xlsx con tipos de celda (SheetJS). Bytes deterministas |
| `comun/sha256.ts`, `comun/cp1252.ts`, `comun/numeros.ts` | sha256 puro y síncrono; windows-1252; redondeo y capacidad con `decimal.js` |
| `holistor/esquemas.ts` | `HOLISTOR_WEB_XLSX` v1, `HOLISTOR_WEB_TXT40` v1, `HOLISTOR_WIN_TXT38` v1 (datos, no código) |
| `holistor/filas.ts` | Del lote a las filas del archivo + **todos** los hallazgos. `validar` y `generar` comparten este cálculo |
| `holistor/generar.ts`, `guia.ts`, `resumen.ts`, `vocabulario.ts`, `index.ts` | `generar`, `guiaConfiguracion`, `resumenControl`, `vocabularioProhibido`, y el objeto `destinoHolistor: DestinoSueldos` |
| `holistor/__golden__/` | Esperados escritos a mano desde ARCH §4.1 (txt40, txt38, celdas del xlsx) |
| `__fixtures__/ggm-referencia/emision.ts` | Arma un lote y una config desde el fixture (tests y pantalla) |

`destinos/tipos.ts` no cambió: `DefXlsx`, `DefAnchoFijo` y `DestinoSueldos` quedaron como en D1.

## Dependencia: xlsx

El boceto usa **`xlsx` 0.18.5 de npm**. `estudio360` usa **0.20.3** desde `cdn.sheetjs.com`, que este entorno no puede bajar (proxy).
`xlsx-io.ts` usa solo `utils.encode_cell`, `encode_range`, `decode_range`, `book_new`, `book_append_sheet`, y `write` / `read` con `type: 'array'`: esa API es la misma en las dos versiones, así que el módulo se traspasa sin cambios de código.
Antes de traspasar hay que correr los goldens en `estudio360` con la 0.20.3 (los bytes del xlsx pueden diferir entre versiones; los goldens leen **celdas**, no bytes, justamente por eso).
Nota de seguridad: 0.18.5 tiene avisos conocidos (prototype pollution y ReDoS al **leer** archivos de terceros). En D2 solo se leen archivos que genera el propio núcleo; antes de D4 (subida de Excel del usuario) conviene resolver la versión.

## Decisiones donde la spec admite más de una lectura

1. **Orden de las filas:** empleados en el orden del lote; dentro de cada uno, por código de concepto ascendente. Con el ejemplo de §4.1 sale idéntico al del documento.
2. **Duplicado:** dos ítems que caen en el mismo (legajo **tal como queda en el archivo**, código) son bloqueante `DUPLICADO`, sea el mismo concepto canónico repetido o dos alias del mismo código. No se suman. Dos empleados cuyos legajos terminan iguales (`77` y `077` → `00000077`) también chocan.
3. **Escritorio (txt38):** "el código se recorta a 4" se implementó **sin pérdida**: se recorta solo si los dígitos que se pierden son ceros (`002000` → `2000`); `010000` o `019000` son bloqueante `DESBORDE`. Coherente con "el mapeo de esa empresa tiene que tener códigos de 4 dígitos". Con la misma regla, un concepto de 4 dígitos en un esquema de 6 se completa con ceros.
4. **Negativos (P-09):** xlsx → aviso `NEGATIVO`. Ancho fijo → **bloqueante** `NEGATIVO`: el formato no define dónde va el signo y escribir un valor sin signo sería un error silencioso. Un valor que redondea a cero no es negativo.
5. **Valor 0:** un concepto mapeado con valor 0 se emite (`0,00`); un concepto sin mapeo con valor 0 no bloquea ni se emite.
6. **`rol = entrada_calculo`** no va al archivo y no exige mapeo.
7. **Redondeo:** `ROUND_HALF_UP` (la mitad se aleja del cero) a los `decimales` de la columna, una sola vez, con `decimal.js`.
8. **Texto numérico (P-02):** una columna numérica con `celda: 'texto'` se escribe con coma decimal y sin separador de miles (`45000,00`).
9. **Mapeos:** dentro de `cfg.mapeos`, el de la empresa pisa al de la casa por concepto; los de otra empresa se ignoran. La herencia completa y la planilla llegan en D3.
10. **Nombre del archivo:** `HOLISTOR_<cuit solo dígitos>_<AAAA-MM>_<tipo><orden>[_suc<cod>[-<cod>]]_v<n>.<xlsx|txt>`. `<n>` es el número de emisión (`generarHolistor(..., { versionEmision })`, lo pasa `emision/` en D6); por defecto 1.
11. **`generar` con bloqueantes** lanza `ErrorGeneracion` (con los hallazgos); nunca escribe un archivo a medias.
12. **Hallazgos extra** respecto de la lista de §3.3, todos bloqueantes: `CAMPO_SIN_COLUMNA`, `MAPEO_INVALIDO`, `VALOR_INVALIDO`, `EMPLEADO_FUERA_DEL_LOTE`, `CARACTER_INVALIDO`, `CAMPO_OBLIGATORIO_VACIO`. Cada uno evita escribir un archivo que Holistor leería mal sin avisar.
13. **`resumenControl`** devuelve las hojas que se pueden armar con (lote, config, trazas): Control, Cálculos, Totales, Hallazgos. **Diferencias** y **Metadatos** (Resuelto en D6: las agrega `emision/resumen.ts`, que arma las 6 hojas.) Necesitan la emisión anterior y el usuario/fecha: las agrega `emision/` en D6.

14. **Legajo numérico:** si un esquema escribe el Legajo como celda numérica, un legajo con letras es bloqueante (`CARACTER_INVALIDO`); no se escribe una celda corrupta.
15. **`traducirClavePersistida`** valida el patrón de clave canónica (`^[A-Z][A-Z0-9_]*$`), no que exista en un catálogo: hasta D3 el destino no tiene catálogo contra el cual validar.
16. **Sin normalizar todavía** (D3): el CUIT del mapeo se compara literal con el de la empresa (`30-…` ≠ `30…`).

## Qué falta (otras etapas)

- Alta pendiente sin resolver (D4), conflicto entre cálculo y carga manual (D5), aviso de conceptos que desaparecen (resueltos en D6, ver `docs/LIQUIDACIONES_Y_EMISION.md`): necesitan datos que `LoteCanonico` todavía no trae.
- Editor de esquemas y `esquema-desde-xlsx` (D7).
- `lectorSalidas` (D4/D5/D8).
