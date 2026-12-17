# Pedidos a la cola de D que salieron del recorrido R1 (prueba del 17/12)

Salen de recorrer el demo con Playwright (`recorrido/prueba-demo.mjs`) y de cruzar las transcripciones. Ninguno frenó una escena, pero tampoco se tapan en el recorrido.

| # | Dónde | Qué pasa | Qué haría falta |
|---|---|---|---|
| 1 | Carga (D4) | La fixture arranca con las novedades ya cargadas. Al subir el Excel de ejemplo, el resultado es «Celdas nuevas: 0 · modificadas: 0 · sin cambios: 112» | Empezar el período sin novedades, o que el Excel de ejemplo traiga cambios |
| 2 | Cálculo y liquidaciones (D5 y D6) | El VAC_IMP calculado viaja en la Mensual aunque el VAC_DIAS de ese empleado esté marcado para Vacaciones: aparece el hallazgo CALCULADO_EN_MENSUAL_CON_MARCAS y hay que usar «Llevar a Vacaciones». La sugerencia también ofrece llevar HE_50_IMP y DESC_TARDE del mismo empleado | Que el importe calculado siga a la liquidación de su novedad de origen, y que se sugiera solo lo que corresponde |
| 3 | Emisión (D6) | «Archivo para Holistor» y «Resumen de control» aparecen solo justo después de «Generar emisión». Al volver a la pantalla, el historial no deja bajar el archivo de la emisión vigente | Descarga desde el historial (por lo menos de la vigente) |
| 4 | Fixture (D1) | La lista de nombres ficticios incluye un nombre de pila igual al de una persona del estudio, y lo usan dos empleados | Cambiar ese nombre en `listas.ts` |
| 5 | Reglas de cálculo (D5) y alcance | Vacaciones: el 04/12 se dijeron dos bases (mes corriente o 6 meses de comisiones), y la regla de ejemplo no separa lo remunerativo de lo no remunerativo. Además, el papel de trabajo posterior (cargas sociales, sindicatos, 931 y asiento) no existe en el demo | Esperar la respuesta del estudio a la pregunta 4 del recorrido; el papel posterior, como etapa nueva |
