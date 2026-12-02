# Labores en campo · Sierra Viva

App para las tablets de los líderes: anotan cosecha (entregas por persona) y las demás labores (camas por persona) **sin internet**. Lo anotado se envía solo a la hoja de resultados cuando la tablet llega al wifi.

- **App:** esta carpeta, publicada con GitHub Pages. No lleva datos de personas: nombres y cédulas llegan del script con la clave y quedan solo en la tablet.
- **Script:** `apps-script/Codigo.gs`, pegado en la hoja `2026-12-02_Labores_campo_resultados_v01` (OPERACION/01_produccion/01.06_labores).
- **Listas que usa:** «Empleados final» (solo activos de Operativa y Producción: nombre, cédula, si es líder), «Plano_de_Siembra», «Labores» y el exporte de válvulas.

## 1. Activar el script (una vez, Pedro)

1. Abrir la hoja **2026-12-02_Labores_campo_resultados_v01** (https://docs.google.com/spreadsheets/d/1mgnwormCvdSo9OjUmekx4BzB5WVCzwQ-pCEBb3WMyS8/edit) → **Extensiones → Apps Script**.
2. Borrar lo que haya y pegar todo `apps-script/Codigo.gs`. Guardar.
3. En **Configuración del proyecto** (engranaje): zona horaria **(GMT-05:00) Bogotá**.
4. Elegir la función **configurar** → **Ejecutar** → autorizar con parango@calledfrut.co. En el **Registro de ejecución** aparece la **CLAVE** y cuántas personas, válvulas, labores y camas encontró.
5. **Implementar → Nueva implementación → Aplicación web**. Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier usuario**. Implementar y copiar la **URL** que termina en `/exec`.

Si se cambia el código después: **Implementar → Gestionar implementaciones → editar → Versión nueva** (así la URL no cambia).

## 2. Instalar en cada tablet (5 min, con wifi)

1. En **Chrome**, abrir el enlace de instalación (Pedro lo arma una vez y lo manda por WhatsApp):
   `https://parango-called11.github.io/labores-campo/?u=URL_DEL_SCRIPT&k=CLAVE`
2. En ⚙ poner el **nombre de la tablet** (ej. «Tablet Mónica») → **Conectar y bajar listas**.
3. Menú de Chrome (⋮) → **Instalar app** / **Agregar a pantalla principal**.
4. Probar: activar modo avión, abrir la app desde el ícono. Debe abrir.

## 3. Uso diario

- **Día y equipo:** fecha, líder, quién vino → **Listo: ir al campo**.
- **Campo:** **Abrir labor y válvula**. En cosecha: **+27 / +48** para canastilla llena y **Otra** para incompletas. En otras labores: **Camas** por persona. **Cambiar de labor o válvula** al pasar a la siguiente.
- **Resumen:** revisar horas → **Terminar y enviar**. Arriba se ve **«Sin enviar: n»** o **«✓ Todo enviado»**. Se envía solo al haber internet; también con **⚙ → Enviar ahora**.
- No borrar los datos de Chrome ni desinstalar la app con días sin enviar.

## 4. Después del envío

Las filas quedan en la pestaña **Filas** con el formato de «Copia de Labor» y `Estado AppSheet = pendiente`. Karen revisa y las pasa a AppSheet. El paso automático a «Copia de Labor» espera la excepción al HARNESS §5.

Las entregas de cosecha una por una quedan en **Entregas**, y cada envío en **Envios**. Si un día se envía dos veces, no se duplica.
