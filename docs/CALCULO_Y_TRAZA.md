# D5 · Calculadora con traza e histórico — decisiones

Spec: ARCH §4.4, DEMO_SPEC §3 y §4 (D5). Código: `packages/nucleo/src/calculo/`, `packages/nucleo/src/lectores/`, pantallas `/calculo` y `/calculo/historico`.

## Lenguaje de fórmulas
- Descenso recursivo con gramática cerrada; nunca `eval` ni `Function`. Operadores `+ - * / ( ) and or not == != < <= > >=`.
- Funciones permitidas: `base, tabla, min, max, round, if`. Espacios de nombres: `nov`, `emp`, `calc`, `periodo`.
- Atributos de `emp`: `convenio, categoria, remuneracion, jornada`. De `periodo`: `dias, mes`.
- Rechazados por lista negra: `constructor, prototype, __proto__, globalThis, eval…`, corchetes y cualquier función fuera de la lista. Tope 600 caracteres y profundidad 24.
- Aritmética con `decimal.js` (precisión 30, half up). Cada regla redondea su resultado (`half_up | half_even | abajo`); `calc.X` usa el resultado **ya redondeado**.

## Reglas y versiones
- Cada edición, activación o desactivación crea una **versión nueva**; la vigente es la de `vigenteDesde` más reciente ≤ período (a igual vigencia, la versión más alta) y activa: una versión retroactiva no pisa a una posterior. La traza guarda regla + versión.
- Se validan al guardar (sintaxis, tipos, nombres, ciclos). Orden topológico; ciclo o `calc.X` inexistente = error de configuración (`CICLO_REGLAS`, `REGLA_INEXISTENTE`, `REGLA_INVALIDA`). Desactivar una regla que otras usan se rechaza.
- Reglas de ejemplo (`REGLAS_GGM`, vigentes desde 2026-12): HE50_IMPORTE, LLEGADAS_TARDE, VAC_COMERCIO, VAC_CAMIONEROS, y dos auxiliares sin salida (VALOR_DIA, BASICO_MES). **Los divisores son de ejemplo**: el de camioneros (30) es provisional hasta resolver P-10 con el estudio.

## Variables faltantes y bloqueos
- `nov.X` no cargada = 0 (la traza marca `cargada: false`). Un concepto inexistente en `nov.X` se rechaza al guardar.
- Bloqueos: `VARIABLE_FALTANTE` (con el nombre exacto), `HISTORIA_INSUFICIENTE` (con `mesesFaltantes`), `DIVISION_POR_CERO`, `ERROR_DE_TIPOS`, `ATRIBUTO_INVALIDO`, `SALIDA_DUPLICADA`.
- Con bloqueos no se aplica, salvo la opción explícita «Aplicar solo lo calculable» (queda registrado como parcial).

## Histórico (`base(...)`)
- Política `calculo.historia_insuficiente`: regla > empresa > casa > `bloquear`. `bloquear` frena; `calcular_con_disponible` calcula con lo que hay y registra `n_usados < n_pedidos` + aviso `HISTORIA_PARCIAL`.
- **Ingreso reciente ≠ faltante**: si el empleado ingresó después de alguno de los n períodos, esos meses no cuentan como faltantes (causa `ingreso_reciente`, aviso informativo, no bloquea). Base con 0 historia = `VARIABLE_FALTANTE`.
- Los 6 archivos del histórico se leen con `S360_CONTROL` por encabezado (código Holistor + campo). El período se detecta por nombre de archivo. Cobertura por empleado × mes: `ok / sin_archivo / no_figura / no_corresponde`.
- En la demo, los ingresos recientes del fixture (emp-006, emp-018) no traen VAC_DIAS: para ver «ingreso reciente» en pantalla hay que cargarles VAC_DIAS en `/carga`. Con el fixture por defecto la regla de camioneros no dispara.

## Corridas y aplicación
- Una corrida es un **borrador** hasta aplicarla; un solo borrador a la vez (el anterior pasa a `descartada`). Se guardan las últimas 10 por período.
- `hashEntradas` (sha256 de las entradas canónicas) detecta borrador desactualizado: si cambió un dato o una regla, hay que recalcular.
- **Conflicto**: el concepto de salida ya tiene una novedad distinta del cálculo que no escribió la última corrida aplicada. Es bloqueante hasta decidir «gana el cálculo» / «gana lo manual»; la decisión queda en el evento.
- Salidas de la corrida anterior que ya no se calculan se **retiran** si siguen siendo origen `calculo`.
- Aplicar es atómico (novedades + corrida + evento) con verificación de versión.

## `importar_resultado`
- Mientras una regla no sea fórmula, el importe puede venir del Excel de la calculadora del estudio. Traza: archivo, sha256, hoja, fila, celda. Entra por el mismo borrador y con los mismos conflictos.
- xlsx 0.18.5 (0.20.3 está bloqueado en el sandbox): ver riesgo en `docs/CARGA_Y_ALTAS.md`.

## Lectura de números de Excel
Formato es-AR (punto de miles, coma decimal). Lo ambiguo no se adivina y queda como celda inválida con aviso: `1.234`, `1,234`, `1,234.50` (podrían leerse con otra convención y cambiar el importe por mil). Se acepta `1234,5`, `1.234,50`, `0.5`.

## Límites conocidos (deuda declarada)
- Rendimiento: el motor busca atributos y bases por recorrido (O(empleados × atributos/bases)); con 38 empleados no importa. Antes de traspasar a `estudio360` (M6) hay que indexar por `employeeId` y clave y medir con 7k y 70k.
- Sin tope de magnitud en resultados (un número enorme llegaría a `Infinity` al guardar la novedad).
- Una división por cero con literales (`x / (1-1)`) se guarda y bloquea recién al calcular.
- `grabarHistorico` graba archivo por archivo (sin transacción global) y reemplaza todas las bases del período.
- El motor relanza errores que no sean de evaluación (p. ej. una tabla corrupta); la pantalla los atrapa y los muestra.

## Para D6 (hecho: ver `docs/LIQUIDACIONES_Y_EMISION.md`)
- Sumar a la emisión los bloqueos de cálculo y `hallazgosAltasPendientes`.
- La hoja «Cálculos» del resumen puede usar `describirTraza`.
