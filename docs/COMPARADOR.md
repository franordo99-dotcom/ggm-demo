# Comparador (D8) — decisiones

Núcleo: `packages/nucleo/src/comparador/` (`compararControles`, `reporteComparador`). Lee con `lectores/s360-control` (xlsx 0.18.5, con los límites de lectura de D4).

- **Cruce por código de Holistor + campo** (`007000|importe`), no por texto de encabezado ni posición. NETO aparte.
- **Vacío = 0.** Comparación en Decimal con tolerancia absoluta explícita (por defecto 0,005).
- **Columnas o legajos en un solo archivo no se comparan celda a celda**: se informan (`columnasDispares`, `sinPareja`) y el criterio no cumple. Evita falsos positivos por una exportación incompleta.
- **Contra la emisión** (opcional, `EmisionRegistrada.filas`): solo legajos emitidos y columnas que la emisión trae; el resto no cuenta como diferencia (una emisión por sucursal o por liquidación es parcial). Un concepto emitido a otros legajos y ausente en uno sí es diferencia (`falta_en_emitido`). Varias filas del mismo legajo y concepto se suman.
- **Criterio de éxito (§4.9)**: cero diferencias en conceptos de novedad, NETO explicado al 100 %, sin legajos ni columnas sin pareja. La explicación es texto libre por celda y no se infiere. Las explicaciones viven en el estado de la pantalla (no persisten al recargar).
- Reporte xlsx: Resumen, Diferencias, NETO, Sin pareja, Avisos.

Pendiente / fuera de alcance: comparar real vs. auxiliar de varios períodos; persistir explicaciones; mapa de encabezados por casa en la pantalla (el lector lo soporta); medición 7k/70k (hoy es lineal por legajo × columna, con Maps).
