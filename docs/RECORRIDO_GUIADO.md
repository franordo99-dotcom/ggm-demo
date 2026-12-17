# D9 · Recorrido guiado y cierre del boceto (decisiones)

Pantalla: `/` (Inicio). Núcleo: `recorrido/` (`pasos.ts`, `estado.ts`). **Solo del demo**: no está en `traspaso.config.json` y no se traspasa a `estudio360`.

- **Qué es el recorrido.** 8 pasos obligatorios (plantilla → carga → altas → cálculo → liquidaciones → emisión → resumen → comparador) y 1 opcional (esquemas). Cada paso dice qué hacer y cuándo se marca.
- **Hecho = se hizo, no se miró.** Los pasos operativos se marcan por el estado real del repositorio (altas registradas y resueltas, corrida aplicada, emisión vigente con su resumen de 6 hojas, explicación escrita, versión de esquema creada); solo los informativos (plantilla, liquidaciones) se marcan al visitar la pantalla. Así el stepper no miente si se recarga o se reinicia.
- **Estado leído de los puertos.** `leerEstadoRecorrido` usa `RepoNomina`, `RepoCalculo`, `RepoEmisiones`, `RepoEsquemas` y `RepoExplicaciones` (nuevo): la misma función alimenta el stepper y el test.
- **Test de recorrido en el núcleo** (`src/datos/recorrido.test.ts`, sin navegador): encadena D3 → D8 sobre el repositorio en memoria con `ggm-referencia` y comprueba, paso a paso, cuál es «el siguiente». Cubre: planilla idempotente, carga con 2 desconocidos, altas, cálculo aplicado, emisión Mensual con resumen de 6 hojas, comparador con explicaciones persistidas tras «reabrir», esquema nuevo usado para reemitir, y reinicio.
- **Dar de alta bloquea el cálculo (a propósito).** Un alta no trae convenio ni remuneración, así que la corrida la marca `VARIABLE_FALTANTE` hasta que se carguen por la planilla de atributos. El recorrido sugiere descartar (alcanza para seguir) y hay un test que fija ese comportamiento.
- **Smoke (`npm run smoke`).** Adaptación de «servir `out/`» al HTML único: abre `entregas/ggm-boceto.html` como `file://`, verifica el marcador de cada ruta, que no haya errores de consola, que el comparador conserve una explicación al recargar, que se pueda crear un esquema nuevo y que «Reiniciar demo» vuelva a cero. Requiere Playwright instalado en la máquina (no es dependencia del repo).
- **Cierre de pendientes:** explicaciones del comparador persistentes (puerto `RepoExplicaciones`) y alta de esquema con nombre nuevo desde la pantalla.

## Observaciones de la revisión (aceptadas, declaradas)
- El test de recorrido completo está en `src/datos/` y no en `packages/nucleo/`: usa el repositorio en memoria del demo (que implementa los puertos). Corre sin navegador; en el núcleo está el test unitario de los pasos. En `estudio360` la misma secuencia se corre contra la implementación Supabase de los puertos (batería de contrato, `TRASPASO.md` §6).
- El paso «carga» se infiere de que hay altas registradas (con el fixture siempre las hay); una carga sin desconocidos no lo marcaría.
- Las explicaciones del comparador se guardan por legajo + columna del período, no por archivo: si se cargan otros archivos quedan explicaciones huérfanas que igual cuentan para el paso del comparador.
- Nombre de esquema nuevo: la comparación de duplicados distingue mayúsculas.
