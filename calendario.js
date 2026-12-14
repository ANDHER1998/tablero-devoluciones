/*
 * Plazo de tres días hábiles en Colombia.
 * El día de llegada no cuenta: el vencimiento es el tercer día hábil
 * siguiente al día de inicio. Si el correo llega después de la hora de
 * corte, o en un día no hábil, el día de inicio es el siguiente hábil.
 */
(function (raiz) {
  "use strict";

  var MS_DIA = 86400000;

  function fechaUTC(anio, mes, dia) {
    return Date.UTC(anio, mes - 1, dia);
  }

  function partes(utc) {
    var fecha = new Date(utc);
    return {
      anio: fecha.getUTCFullYear(),
      mes: fecha.getUTCMonth() + 1,
      dia: fecha.getUTCDate(),
      dow: fecha.getUTCDay()
    };
  }

  function sumarDias(utc, dias) {
    return utc + dias * MS_DIA;
  }

  function domingoPascua(anio) {
    var a = anio % 19;
    var b = Math.floor(anio / 100);
    var c = anio % 100;
    var d = Math.floor(b / 4);
    var e = b % 4;
    var f = Math.floor((b + 8) / 25);
    var g = Math.floor((b - f + 1) / 3);
    var h = (19 * a + b - d - g + 15) % 30;
    var i = Math.floor(c / 4);
    var k = c % 4;
    var l = (32 + 2 * e + 2 * i - h - k) % 7;
    var m = Math.floor((a + 11 * h + 22 * l) / 451);
    var mes = Math.floor((h + l - 7 * m + 114) / 31);
    var dia = ((h + l - 7 * m + 114) % 31) + 1;
    return fechaUTC(anio, mes, dia);
  }

  /* Ley Emiliani: si no cae lunes, pasa al lunes siguiente. */
  function alLunesSiguiente(utc) {
    var dow = partes(utc).dow;
    if (dow === 1) return utc;
    var salto = dow === 0 ? 1 : 8 - dow;
    return sumarDias(utc, salto);
  }

  function festivosDe(anio) {
    var pascua = domingoPascua(anio);
    var fechas = [
      fechaUTC(anio, 1, 1),
      alLunesSiguiente(fechaUTC(anio, 1, 6)),
      alLunesSiguiente(fechaUTC(anio, 3, 19)),
      sumarDias(pascua, -3),
      sumarDias(pascua, -2),
      fechaUTC(anio, 5, 1),
      alLunesSiguiente(sumarDias(pascua, 43)),
      alLunesSiguiente(sumarDias(pascua, 64)),
      alLunesSiguiente(sumarDias(pascua, 71)),
      alLunesSiguiente(fechaUTC(anio, 6, 29)),
      fechaUTC(anio, 7, 20),
      fechaUTC(anio, 8, 7),
      alLunesSiguiente(fechaUTC(anio, 8, 15)),
      alLunesSiguiente(fechaUTC(anio, 10, 12)),
      alLunesSiguiente(fechaUTC(anio, 11, 1)),
      alLunesSiguiente(fechaUTC(anio, 11, 11)),
      fechaUTC(anio, 12, 8),
      fechaUTC(anio, 12, 25)
    ];
    var conjunto = {};
    fechas.forEach(function (fecha) { conjunto[fecha] = true; });
    return conjunto;
  }

  function esFinDeSemana(utc) {
    var dow = partes(utc).dow;
    return dow === 0 || dow === 6;
  }

  function esHabil(utc, festivos) {
    return !esFinDeSemana(utc) && !festivos[utc];
  }

  function siguienteHabil(utc, festivos) {
    var dia = sumarDias(utc, 1);
    while (!esHabil(dia, festivos)) dia = sumarDias(dia, 1);
    return dia;
  }

  function minutosCorte(texto) {
    var partesHora = String(texto || "17:00").match(/^(\d{1,2}):(\d{2})$/);
    if (!partesHora) return 17 * 60;
    return Number(partesHora[1]) * 60 + Number(partesHora[2]);
  }

  /*
   * minutos null: no hay hora, se asume que llegó antes del corte.
   * Si el día no es hábil, o la hora es igual o posterior al corte,
   * el inicio es el siguiente día hábil.
   */
  function diaDeInicio(fecha, minutos, festivos, corte) {
    var tarde = minutos != null && minutos >= corte;
    if (!esHabil(fecha, festivos) || tarde) return siguienteHabil(fecha, festivos);
    return fecha;
  }

  function fechaVencimiento(fecha, minutos, plazo, festivos, corte) {
    if (fecha == null) return null;
    var dia = diaDeInicio(fecha, minutos, festivos, corte);
    var i;
    for (i = 0; i < plazo; i++) dia = siguienteHabil(dia, festivos);
    return dia;
  }

  function diasHabilesHasta(desdeExclusivo, hastaInclusivo, festivos) {
    if (hastaInclusivo < desdeExclusivo) return 0;
    var total = 0;
    var dia = sumarDias(desdeExclusivo, 1);
    while (dia <= hastaInclusivo) {
      if (esHabil(dia, festivos)) total += 1;
      dia = sumarDias(dia, 1);
    }
    return total;
  }

  function claveFecha(anio, mes, dia) {
    return anio + "-" + String(mes).padStart(2, "0") + "-" + String(dia).padStart(2, "0");
  }

  function listarFestivos(anio) {
    var conjunto = festivosDe(anio);
    return Object.keys(conjunto).map(Number).sort(function (a, b) { return a - b; }).map(function (utc) {
      var p = partes(utc);
      return claveFecha(p.anio, p.mes, p.dia);
    });
  }

  raiz.Calendario = {
    fechaUTC: fechaUTC,
    festivosDe: festivosDe,
    listarFestivos: listarFestivos,
    esHabil: esHabil,
    siguienteHabil: siguienteHabil,
    minutosCorte: minutosCorte,
    diaDeInicio: diaDeInicio,
    fechaVencimiento: fechaVencimiento,
    diasHabilesHasta: diasHabilesHasta,
    domingoPascua: domingoPascua
  };
})(typeof window !== "undefined" ? window : globalThis);
