# Cómo mostrar el boceto

1. Abrí `entregas/ggm-boceto.html` con doble clic (Chrome, Edge o Firefox). Todo corre en el navegador: no hay servidor ni internet. Las descargas solo funcionan abriendo el archivo (no dentro del visor de artifacts).
2. Arriba están el aviso **Datos ficticios · IA deshabilitada** y «Reiniciar demo» (borra lo guardado en el navegador). Empezá siempre reiniciando.
3. En **Inicio** el recorrido te dice cuál es el siguiente paso. Guion de 10 minutos:
   - **Plantilla**: descargá la plantilla completa y una por sucursal; mirá que las columnas las define el estudio.
   - **Carga**: subí el Excel de ejemplo (2 nombres no están en la nómina; las novedades de esos 2 no se guardan).
   - **Altas**: descartá los 2 desconocidos (si das de alta uno, el cálculo lo bloquea hasta cargarle convenio y remuneración: es a propósito).
   - **Cálculo**: calculá en borrador, abrí la traza de un importe (cada importe la tiene) y aplicá.
   - **Liquidaciones**: Mensual, Vacaciones (2) y Liq. final (1); el invariante del reparto.
   - **Emisión**: emití la Mensual y descargá el xlsx y el resumen de control (6 hojas); reemití para ver el diff.
   - **Comparador**: «Usar los de ejemplo», contra la emisión; explicá las diferencias de NETO y recargá la página: las explicaciones quedan.
   - **Configuración → Esquemas** (opcional): cambiá el orden de una columna, mirá la vista previa, guardá la v2 o creá un esquema nuevo.
4. Atajo para ver todo sin hacer el recorrido: la pantalla **Holistor** genera xlsx, txt40 y txt38 del fixture con un clic.
5. Verificación técnica: `npm test`, `npm run build` y `npm run smoke` (este último necesita Playwright).
