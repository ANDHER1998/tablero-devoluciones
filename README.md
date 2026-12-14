# Tablero de devoluciones

Tablero del Hospital San Juan de Dios de Honda E.S.E. para ver las devoluciones de facturas, quién las tiene a cargo y cuáles están vencidas, por vencer o todavía pendientes.

La página es un sitio estático: HTML, CSS y JavaScript, sin servidor y sin claves. El navegador descarga la pestaña **Registro** de una hoja de Google Sheets en formato CSV y calcula los estados con la fecha de hoy en Colombia (zona `America/Bogota`).

## Qué muestra

- Tres tarjetas: **Pendientes** (azul grisáceo), **Por vencer** (ámbar) y **Vencidas** (rojo). Las respondidas no entran en esas tarjetas.
- Pestañas en la misma página: **General** y una por radicador (incluida **Sin asignar**). Cada pestaña muestra sus tarjetas, etiquetas, monto y tabla. La pestaña queda en la dirección como `#radicador=...` y se puede cambiar con las flechas del teclado.
- Filtros combinables por radicador, EPS, estado y etiqueta, y el botón **Limpiar filtros**. Las tarjetas, los conteos y los montos usan solo las filas que pasan el filtro.
- Cinco etiquetas, en este orden de prioridad: **contestadas vencidas** (se respondió después del vencimiento), **contestadas** (se respondió a tiempo, o no hay fecha para saberlo), **vencidas**, **contesta** (en gestión, en trámite o sin fecha de notificación) y **vence** (dentro del plazo). Si falta la fecha de respuesta se indica «sin fecha de respuesta».
- En cada radicador, la tabla muestra el estado (vencida en rojo, por vencer en ámbar, pendiente en azul grisáceo y respondida en azul), el número de factura, la EPS, la fecha de notificación y la de vencimiento, el monto, la causal, los días de plazo y el enlace **Abrir correo** cuando hay un enlace de Gmail.
- Dentro de cada lista el orden es por urgencia: primero las vencidas, después las que están por vencer (por fecha), luego las pendientes y al final las respondidas.

El monto sale de una columna llamada **Monto** o **Valor**, si existe. Si no, se lee del texto de **Observaciones** cuando aparece como `Monto $1.250.000` (punto de miles, formato colombiano). También acepta la palabra `Valor` en ese texto. Si no hay monto, la celda muestra «—». El total del radicador suma solo los montos que sí se pudieron leer. Si Observaciones trae `Fecha de radicación dd/mm/aaaa`, esa fecha se muestra junto a la notificación y al vencimiento.

Una fila cuenta como **Respondida** cuando «Estado respuesta» empieza por «Respond» (no importan mayúsculas ni tildes). El plazo de las demás es de **3 días hábiles** contados desde la **Fecha notificación** (la llegada del correo), no desde la fecha de radicación ni desde la columna «Fecha de vencimiento». El día de llegada no cuenta: el vencimiento es el tercer día hábil siguiente. Si el correo llega a las 17:00 o después, o en sábado, domingo o festivo, el conteo empieza el siguiente día hábil. Sin fecha de notificación el estado es **Pendiente (sin fecha)**. **Por vencer** es hoy o antes del vencimiento. **Vencida** es cuando ese plazo ya pasó.

## Cómo compartir la hoja para que se pueda leer

El tablero usa este enlace, sin clave:

`https://docs.google.com/spreadsheets/d/1DDw9QU-tcUjqt8pcQ7F3F75gNp9mec1mwDWcwrLT1GI/gviz/tq?tqx=out:csv&sheet=Registro`

Ese enlace solo responde con los datos cuando la hoja está compartida. Pasos:

1. Abra la hoja de cálculo en Google Sheets.
2. Pulse **Compartir**.
3. En **Acceso general**, cambie **Restringido** por **Cualquier persona con el enlace** (en inglés: *Anyone with the link*).
4. Deje el rol en **Lector** (*Viewer*). No hace falta dar permiso de editor.
5. Confirme. No hace falta publicar la hoja en la web ni crear una clave de API.
6. La pestaña debe llamarse exactamente `Registro`. Si le cambia el nombre, actualice `NOMBRE_PESTANA` en `config.js`.

La primera fila de esa pestaña son los encabezados: ID, Fecha notificación, EPS, Número de factura, Envío/Radicado, Causal, Descripción causal, Fecha de vencimiento, Radicador, Estado respuesta, Fecha respuesta, Enlace Gmail y Observaciones. El tablero busca cada columna por el nombre, así que tolera tildes, espacios y un texto extra en el encabezado. Las fechas pueden ir como `dd/mm/aaaa` o como `aaaa-mm-dd`.

Si la hoja no se puede leer, la página lo dice y pide compartirla. Si la hoja está vacía, dice que todavía no hay devoluciones registradas.

## Advertencia

Con la hoja compartida por enlace **y** esta página publicada, **cualquier persona que tenga la dirección de la página puede ver los datos**. El identificador de la hoja queda dentro de `config.js`, que se descarga junto con el sitio. No basta con no difundir el enlace de Google: quien abra el tablero puede leer facturas, EPS, radicadores, observaciones y los enlaces de Gmail.

No hay contraseña. La etiqueta que pide a los buscadores no indexar la página no la oculta de quien tenga el enlace. No publique el sitio si esos datos no deben ser públicos.

## Cómo activar GitHub Pages

Si GitHub Pages ya está activo en la rama `main`, cada cambio que se publique en esa rama actualiza el sitio solo.

En el plan gratuito, GitHub Pages solo publica repositorios **públicos**. Para encenderlo:

1. En el repositorio, entre a **Settings** → **General** → **Danger zone** → **Change repository visibility** y páselo a **Public**.
2. Entre a **Settings** → **Pages**.
3. En **Build and deployment**, elija **Deploy from a branch**.
4. En **Branch**, elija `main` y la carpeta **`/ (root)`**. Guarde.
5. Espere a que aparezca la dirección del sitio. Con este repositorio queda en `https://andher1998.github.io/tablero-devoluciones/`.
6. Pruebe primero `https://andher1998.github.io/tablero-devoluciones/?demo=1` (datos ficticios) y después la misma dirección sin `?demo=1` (la hoja real).

## Cómo cambiar el plazo

En `config.js`:

- `PLAZO_DIAS_HABILES` es el número de días hábiles para contestar. El valor es **3**. El día de llegada no entra en la cuenta.
- `HORA_CORTE` es la hora de Colombia, en formato `hh:mm`. El valor es **17:00**. A partir de esa hora el correo se toma como llegado el siguiente día hábil.

Los festivos se calculan para cualquier año: los fijos, los que la Ley Emiliani pasa al lunes siguiente, y los que dependen de Pascua (Jueves y Viernes Santo no se mueven; Ascensión, Corpus Christi y Sagrado Corazón sí pasan al lunes). No se usan sábados ni domingos.

Ejemplo: un correo que llega el lunes a las 10:00 vence el jueves. Si llega el lunes a las 6:00 p. m., el conteo empieza el martes y vence el viernes.

## Datos de ejemplo

`ejemplo.csv` trae casos ficticios, marcados como ejemplo. No son devoluciones reales.

Para verlos, abra la página con `?demo=1` en la dirección. Sin ese parámetro, la página intenta leer la hoja de Google y no usa el archivo de ejemplo.

Las fechas del archivo están escritas como si hoy fuera el 14/12/2026 (`FECHA_REFERENCIA_EJEMPLO` en `config.js`). En el modo de ejemplo se desplazan para que ese día coincida con hoy en Colombia, y así siempre se vean vencidas, por vencer y pendientes. Si reescribe las fechas del ejemplo, actualice también esa fecha de referencia.

## Archivos

| Archivo | Para qué sirve |
| --- | --- |
| `index.html` | La página |
| `estilos.css` | El aspecto, incluido el celular |
| `app.js` | Lectura, estados, filtros y tablas |
| `calendario.js` | Días hábiles, festivos de Colombia y corte de las 5:00 p. m. |
| `pruebas-calendario.js` | Pruebas de festivos y del corte horario |
| `config.js` | ID de la hoja, pestaña y umbral |
| `ejemplo.csv` | Datos ficticios para `?demo=1` |
| `.nojekyll` | Pide a GitHub Pages servir los archivos tal cual |
