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
   * Días calendario, contados desde hoy en Colombia, para la tarjeta
   * amarilla. Una devolución pendiente entra en "Por vencer" si vence
   * hoy o en este número de días o menos. El valor por defecto es 5.
   */
  DIAS_POR_VENCER: 5,

  /* Archivo local que se usa solo cuando la dirección lleva ?demo=1. */
  ARCHIVO_EJEMPLO: "ejemplo.csv",

  /*
   * Día al que corresponden las fechas de ejemplo.csv. En el modo de
   * ejemplo esas fechas se desplazan para que este día coincida con hoy
   * en Colombia y el semáforo se pueda revisar en cualquier momento.
   */
  FECHA_REFERENCIA_EJEMPLO: "2026-12-14"
};
