# D7 · Configuración de esquema (decisiones)

Pantalla: `/configuracion` → pestaña **Esquemas**. Núcleo: `destinos/comun/` (`esquema-version`, `esquema-servicio`, `vista-previa`, `esquema-desde-xlsx`) y `destinos/holistor/vista-previa`.

- **Versionar, no modificar (ADR-005).** `crearVersionEsquema` arma la versión siguiente (`mayor + 1`), valida con `validarEsquema` y rechaza: nombre inválido, cambio de tipo de un esquema existente, definición inválida y definición idéntica a la vigente. El puerto `RepoEsquemas.guardarVersionEsquema` solo acepta `vigente + 1`: dos editores con la misma base no se pisan (el segundo recibe `version_no_consecutiva`).
- **Semillas + creadas.** Las tres semillas de Holistor (xlsx v1, txt40 v1, txt38 v1) siguen siendo constantes del núcleo; el repositorio devuelve semillas + versiones creadas y guarda quién y cuándo (reloj inyectado) y el diff en frases.
- **Quién usa qué versión.** Emisión y Holistor ofrecen todas las versiones (la más nueva primero, por esquema). La emisión registra la versión usada (ya lo hacía desde D6).
- **Vista previa = generador real.** `vistaPreviaEsquema` llama a `generarXlsxDestino` / `generarAnchoFijo` y lee el resultado; no hay un segundo formateador. Las filas salen de `construirFilas` con los mapeos y legajos vigentes del fixture (primeras 8). Si el borrador hace que un valor no entre (p. ej. un campo más corto), la vista previa lo dice y marca el bloqueante.
- **Editor de ancho fijo.** Subir/bajar un campo reacomoda las posiciones contiguas desde el primer `desde` con los mismos largos; un hueco se arma editando Desde/Hasta a mano (el largo se recalcula).
- **`esquema-desde-xlsx`.** Reconoce encabezados por alias normalizados (sin tildes ni signos: `Código`, `Monto`, `% `…), busca la fila de encabezado en las primeras 15 filas, ignora columnas desconocidas (con aviso), infiere tipo de celda por los datos (texto si hay algún texto), largo/relleno de Legajo y Conc (formato `00000000` o largo común de los textos), decimales (formato de celda o decimales vistos; por defecto 2) y `vacio` (`cero` solo si hay ceros y ningún vacío). Es una propuesta: se carga como borrador y pasa por la misma validación y el mismo guardado. Test de ida y vuelta: el esquema propuesto regenera las mismas celdas (tipo y valor) del archivo observado.
- **Esquema nuevo desde la pantalla (D9).** La tarjeta «Esquema nuevo» crea un nombre propio en v1 con la definición que está en el editor (mismo tipo que la base, con los cambios sin guardar). Los de Holistor no se tocan; Emisión y Holistor lo ofrecen como cualquier otro. Un esquema nuevo de ancho fijo se emite como txt40 salvo que se llame `HOLISTOR_WIN_TXT38` (el boceto distingue el txt de escritorio por nombre; en M3 es una propiedad del esquema).
- **Fuera de alcance (a propósito):** proponer desde un txt de ancho fijo observado, y esquemas por empresa (`esquema_id` con herencia casa → empresa, M4).

## Deuda declarada
- `esquema-desde-xlsx` lee con `leerXlsxAcotado` (xlsx 0.18.5, ver `CARGA_Y_ALTAS.md`); datos sintéticos únicamente.
- Una emisión ya hecha con la v1 no se invalida al crear la v2: queda registrada con su versión. Reemitir con otra versión usa las políticas de reproceso de D6.
- El editor solo reordena y edita atributos: agregar o quitar una columna va por «proponer desde xlsx» (o por el núcleo).
- La versión más nueva es la que Emisión y Holistor seleccionan por defecto (a propósito); se puede elegir otra en el selector.
- La pantalla no tiene test de UI (como las anteriores): se cubre por el núcleo, `src/datos/esquemas.test.ts` y un smoke manual en navegador.
