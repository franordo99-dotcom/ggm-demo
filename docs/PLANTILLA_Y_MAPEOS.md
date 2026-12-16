# Plantilla por cliente y mapeos (D3)

Contratos: ARCH_CASAS_Y_DESTINOS §4.2 (planilla), ADR-006 (herencia y mapeo explícito), DEMO_SPEC §4 D3.

| Archivo (`packages/nucleo/src/…`) | Qué es |
|---|---|
| `casa/herencia.ts` | `resolverHerencia` / `mapeosEfectivos`: la fila de la empresa reemplaza **entera** a la de la casa por concepto; sin fila de empresa rige la de la casa; filas de otra empresa no cuentan. `destinos/holistor/mapeos.ts` delega acá |
| `casa/config-destino.ts` | `resolverConfigDestino(puertos, companyId, {esquema})` → `ConfigDestinoResuelta` (legajos por empleado, mapeos sin resolver, políticas ADR-015) |
| `casa/planilla/exportar.ts` | Planilla prellenada: hojas `conceptos`, `legajos`, `atributos`. Códigos y legajos como texto. Un concepto del catálogo sin configurar sale como fila vacía |
| `casa/planilla/importar.ts` | `importarPlanilla(bytes, ctx)`: valida todo y recién después arma el diff (alta / cambio / igual). Upsert por clave natural. `crearEventoPlanilla` deja usuario + sha256 + hora (reloj inyectado) |
| `casa/planilla/estado.ts` | Puente legajo interno ↔ employeeId (`estadoPlanilla`, `aplicarEstadoPlanilla`) |
| `destinos/holistor/plantilla-carga.ts` | Plantilla de carga (xlsx): Legajo, Apellido y Nombre, Sucursal + una columna por concepto con `orden` (etiqueta del estudio). Completa o por sucursal; prellenable con las novedades |
| `puertos/tipos.ts` | Puerto nuevo `RepoPlanilla` (`aplicarPlanilla`, `eventosPlanilla`); lo implementa `src/datos/repositorio-memoria.ts` |

## Decisiones donde la spec admite más de una lectura

- **Qué rechaza el archivo entero:** cualquier error de formato (hoja o columna faltante, rol/campo/orden/vigencia inválidos, concepto fuera del catálogo, empresa ajena, legajo inexistente), claves repetidas, **código de Holistor duplicado entre conceptos** y **legajo de Holistor duplicado entre empleados** (se controla sobre el resultado ya mezclado con lo configurado), y orden de columna repetido. No se aplica nada parcialmente.
- **Código como texto:** un `codigo_holistor` numérico en la celda se rechaza (`CODIGO_NO_TEXTO`): Excel se come los ceros (`002000` → `2000`). Es la misma lección que Legajo/Conc en D2.
- **Sin CUIL ni nombres:** se rechaza por encabezado (`cuil`, `dni`, `nombre`, `apellido`, `empleado`…; `nombre_canonico` está permitido) y por contenido (algo con forma de CUIL en cualquier celda que no sea `empresa_cuit`). Los empleados van por legajo interno.
- **Upsert, no reemplazo:** lo que el archivo no menciona no se borra. Una fila de conceptos con todos los campos de mapeo vacíos (la prellenada sin completar) se ignora con aviso.
- **Archivo no xlsx:** SheetJS lee cualquier cosa como texto sin fallar, así que se exige la firma de zip (`PK`) antes de leer.
- **`ficticio`:** un código nuevo que empieza con `9` se marca ficticio (boceto); se conserva la marca si el código no cambió.
- **Alcance de la empresa:** una sola empresa por planilla; `empresa_cuit` vacío = casa en `conceptos` y es obligatorio en `legajos` y `atributos`.
- **La plantilla de carga lleva nombres** (hace falta para completar la grilla) pero **no CUIL**; sale de la misma configuración que usa `destinoHolistor.plantillaEntrada`.

## Qué queda para otras etapas

- Esquemas y versiones con vista previa en `/configuracion`: D7 (hoy la pantalla trae la planilla y la herencia).
- Alta de empleados desde planilla/Excel: D4 (`LEGAJO_DESCONOCIDO` rechaza hoy).
- El usuario del evento es fijo (`estudio@ggm.demo`): el boceto no tiene sesiones.
