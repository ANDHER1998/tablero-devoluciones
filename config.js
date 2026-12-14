/*
 * Configuración del tablero. Edite este archivo para apuntar a otra hoja
 * o para cambiar el umbral de "Por vencer". No ponga contraseñas, tokens
 * ni claves: la hoja se lee sin autenticación.
 */
window.CONFIGURACION = {
  /* ID de la hoja de Google Sheets (el tramo largo de la URL). */
  ID_HOJA: "1DDw9QU-tcUjqt8pcQ7F3F75gNp9mec1mwDWcwrLT1GI",

  /* Nombre exacto de la pestaña que contiene el registro. */
  NOMBRE_PESTANA: "Registro",

  /*
   * Días hábiles para contestar, contados después del día de inicio.
   * El día de llegada no cuenta. Un lunes a las 10:00 vence el jueves.
   */
  PLAZO_DIAS_HABILES: 3,

  /* A partir de esta hora (Colombia) el correo se cuenta al día hábil siguiente. */
  HORA_CORTE: "17:00",

  /* Archivo local que se usa solo cuando la dirección lleva ?demo=1. */
  ARCHIVO_EJEMPLO: "ejemplo.csv",

  /*
   * Día al que corresponden las fechas de ejemplo.csv. En el modo de
   * ejemplo esas fechas se desplazan para que este día coincida con hoy
   * en Colombia y el semáforo se pueda revisar en cualquier momento.
   */
  FECHA_REFERENCIA_EJEMPLO: "2026-12-14"
};
