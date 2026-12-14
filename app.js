/*
 * Tablero de devoluciones.
 * Lee la hoja en el navegador, clasifica cada fila con la fecha de hoy
 * en America/Bogota y pinta tarjetas, filtros y el detalle por radicador.
 */
(function () {
  "use strict";

  var ETIQUETA_ESTADO = {
    vencida: "Vencida",
    "por-vencer": "Por vencer",
    "sin-fecha": "Pendiente (sin fecha)",
    respondida: "Respondida"
  };

  var ORDEN_ESTADOS = ["vencida", "por-vencer", "sin-fecha", "respondida"];

  var ALIAS_COLUMNAS = [
    ["descripcionCausal", ["descripcion causal", "descripcion de la causal", "detalle causal"]],
    ["fechaVencimiento", ["fecha de vencimiento", "fecha vencimiento"]],
    ["fechaNotificacion", ["fecha de notificacion", "fecha notificacion"]],
    ["fechaRespuesta", ["fecha de respuesta", "fecha respuesta"]],
    ["estadoRespuesta", ["estado de la respuesta", "estado de respuesta", "estado respuesta"]],
    ["numeroFactura", ["numero de factura", "numero factura", "no de factura", "nro de factura", "nro factura"]],
    ["enlaceGmail", ["enlace gmail", "enlace de gmail", "link gmail", "correo gmail", "gmail"]],
    ["envioRadicado", ["envio/radicado", "envio radicado", "numero de radicado"]],
    ["observaciones", ["observaciones", "observacion"]],
    ["monto", ["monto"]],
    ["valor", ["valor"]],
    ["horaLlegada", ["hora llegada", "hora de llegada"]],
    ["radicador", ["radicador", "responsable"]],
    ["causal", ["causal"]],
    ["eps", ["eps"]],
    ["id", ["id"]]
  ];

  var filas = [];
  var hoy = null;
  var esDemo = false;
  var cargando = false;
  var vistaInicial = true;
  var seccionesAbiertas = {};
  var pestanaActiva = "general";

  document.addEventListener("DOMContentLoaded", iniciar);

  function iniciar() {
    var params = new URLSearchParams(window.location.search);
    esDemo = params.get("demo") === "1";
    if (esDemo) {
      mostrarAvisoDemo();
    }
    document.getElementById("boton-actualizar").addEventListener("click", cargar);
    document.getElementById("form-filtros").addEventListener("submit", function (evento) {
      evento.preventDefault();
    });
    document.getElementById("form-filtros").addEventListener("change", function () {
      pintar();
    });
    document.getElementById("filtro-busqueda").addEventListener("input", function () {
      pintar();
    });
    document.getElementById("boton-limpiar").addEventListener("click", limpiarFiltros);
    actualizarAyudas();
    pestanaActiva = leerPestanaHash();
    window.addEventListener("hashchange", function () {
      var siguiente = leerPestanaHash();
      if (siguiente === pestanaActiva) return;
      pestanaActiva = siguiente;
      if (filas.length) pintar();
    });
    cargar();
  }

  function configuracion() {
    var cfg = window.CONFIGURACION || {};
    return {
      idHoja: String(cfg.ID_HOJA || "").trim(),
      pestana: String(cfg.NOMBRE_PESTANA || "Registro").trim() || "Registro",
      plazo: numeroPlazo(cfg.PLAZO_DIAS_HABILES),
      horaCorte: String(cfg.HORA_CORTE || "17:00").trim() || "17:00",
      archivoEjemplo: String(cfg.ARCHIVO_EJEMPLO || "ejemplo.csv").trim() || "ejemplo.csv",
      fechaReferencia: String(cfg.FECHA_REFERENCIA_EJEMPLO || "").trim()
    };
  }

  function numeroPlazo(valor) {
    var n = Number(valor);
    if (!isFinite(n) || n < 1) return 3;
    return Math.floor(n);
  }

  function actualizarAyudas() {
    var cfg = configuracion();
    document.getElementById("ayuda-pendientes").textContent = "Sin fecha de notificación";
    document.getElementById("ayuda-por-vencer").textContent = "Dentro de los " + cfg.plazo + " días hábiles";
    document.getElementById("ayuda-vencidas").textContent = "Superaron los " + cfg.plazo + " días hábiles";
    var leyenda = document.getElementById("leyenda-plazo");
    if (leyenda) {
      leyenda.textContent = "Plazo de " + cfg.plazo + " días hábiles desde la llegada del correo. El día de llegada no cuenta: un lunes a las 10:00 vence el jueves; si llega a las " + cfg.horaCorte + " o después, o en sábado, domingo o festivo, se empieza el siguiente día hábil y vence el viernes. Si la respuesta es posterior a ese vencimiento, la etiqueta es «contestadas vencidas».";
    }
  }

  async function cargar() {
    if (cargando) return;
    cargando = true;
    var boton = document.getElementById("boton-actualizar");
    boton.disabled = true;
    boton.setAttribute("aria-busy", "true");
    boton.textContent = "Actualizando…";
    if (!filas.length) {
      mostrarMensaje("Leyendo las devoluciones…", "estado");
    }

    try {
      var cfg = configuracion();
      if (!esDemo && !cfg.idHoja) {
        throw errorLectura("Falta el ID de la hoja en config.js.");
      }
      var texto = await obtenerTexto(cfg);
      var tabla = parsearCsv(texto);
      if (tabla == null) {
        throw errorLectura(mensajeCompartir(cfg));
      }
      hoy = fechaHoyBogota();
      var nuevas = construirFilas(tabla, cfg);
      if (nuevas == null) {
        throw errorLectura(mensajeCompartir(cfg));
      }
      filas = nuevas;
      if (!filas.length) {
        ocultarPanel();
        mostrarMensaje("Todavía no hay devoluciones registradas.", "vacio");
        marcarLectura(cfg);
        return;
      }
      llenarFiltros();
      mostrarPanel();
      ocultarMensaje();
      pintar();
      marcarLectura(cfg);
    } catch (error) {
      if (!filas.length) ocultarPanel();
      mostrarMensaje(error && error.message ? error.message : mensajeCompartir(configuracion()), "error");
    } finally {
      cargando = false;
      boton.disabled = false;
      boton.removeAttribute("aria-busy");
      boton.textContent = "Actualizar";
    }
  }

  function errorLectura(mensaje) {
    var error = new Error(mensaje);
    error.esLectura = true;
    return error;
  }

  function mensajeCompartir(cfg) {
    return "No se pudo leer la hoja de cálculo. En Google Sheets ábrala y use Compartir → Acceso general → «Cualquier persona con el enlace», con el rol de lector. La pestaña debe llamarse «" + cfg.pestana + "». Si la hoja sigue restringida, el navegador no puede descargar los datos.";
  }

  async function obtenerTexto(cfg) {
    var url = esDemo ? urlEjemplo(cfg) : urlHoja(cfg);
    var respuesta;
    try {
      respuesta = await fetch(url, { cache: "no-store", credentials: "omit", redirect: "follow" });
    } catch (error) {
      if (esDemo) {
        throw errorLectura("No se pudo cargar el archivo de ejemplo (" + cfg.archivoEjemplo + "). Ábralo desde un servidor local o desde GitHub Pages, no como archivo suelto.");
      }
      throw errorLectura(mensajeCompartir(cfg));
    }
    if (!respuesta.ok) {
      throw errorLectura(esDemo
        ? "No se pudo cargar el archivo de ejemplo (" + cfg.archivoEjemplo + ")."
        : mensajeCompartir(cfg));
    }
    var texto = await respuesta.text();
    var destino = String(respuesta.url || "");
    if (!esDemo && (destino.indexOf("accounts.google.com") !== -1 || pareceHtml(texto))) {
      throw errorLectura(mensajeCompartir(cfg));
    }
    if (esDemo && pareceHtml(texto)) {
      throw errorLectura("No se pudo cargar el archivo de ejemplo (" + cfg.archivoEjemplo + ").");
    }
    return texto;
  }

  function urlHoja(cfg) {
    return "https://docs.google.com/spreadsheets/d/" + encodeURIComponent(cfg.idHoja) +
      "/gviz/tq?tqx=out:csv&sheet=" + encodeURIComponent(cfg.pestana);
  }

  function urlEjemplo(cfg) {
    return new URL(cfg.archivoEjemplo, window.location.href).href;
  }

  function pareceHtml(texto) {
    var inicio = String(texto || "").trim().slice(0, 300).toLowerCase();
    return inicio.indexOf("<!doctype") === 0 ||
      inicio.indexOf("<html") === 0 ||
      inicio.indexOf("<style") === 0 ||
      inicio.indexOf("<head") === 0;
  }

  /* El CSV de Google usa comillas dobles. Se leen por nombre de columna, no por el orden. */
  function parsearCsv(texto) {
    if (texto == null) return null;
    var limpio = String(texto).replace(/^\uFEFF/, "");
    if (pareceHtml(limpio)) return null;
    if (!limpio.trim()) return [];
    var filasCsv = [];
    var fila = [];
    var celda = "";
    var entreComillas = false;
    for (var i = 0; i < limpio.length; i++) {
      var c = limpio.charAt(i);
      if (entreComillas) {
        if (c === '"') {
          if (limpio.charAt(i + 1) === '"') {
            celda += '"';
            i++;
          } else {
            entreComillas = false;
          }
        } else {
          celda += c;
        }
      } else if (c === '"') {
        entreComillas = true;
      } else if (c === ",") {
        fila.push(celda);
        celda = "";
      } else if (c === "\n") {
        fila.push(celda);
        filasCsv.push(fila);
        fila = [];
        celda = "";
      } else if (c !== "\r") {
        celda += c;
      }
    }
    if (celda.length || fila.length) {
      fila.push(celda);
      filasCsv.push(fila);
    }
    filasCsv = filasCsv.filter(function (candidata) {
      return candidata.some(function (valor) { return String(valor).trim() !== ""; });
    });
    if (!filasCsv.length) return null;
    if (filasCsv[0].length) {
      filasCsv[0][0] = String(filasCsv[0][0]).replace(/^\uFEFF/, "");
    }
    return filasCsv;
  }

  function normalizarTexto(valor) {
    return String(valor || "")
      .replace(/^\uFEFF/, "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[_\-.]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function encabezadoCoincide(encabezado, alias) {
    return encabezado === alias ||
      encabezado.indexOf(alias + " ") === 0 ||
      encabezado.indexOf(alias + "(") === 0 ||
      encabezado.indexOf(alias + "/") === 0;
  }

  function mapearEncabezados(encabezados) {
    var candidatos = [];
    encabezados.forEach(function (encabezado, indice) {
      var normal = normalizarTexto(encabezado);
      ALIAS_COLUMNAS.forEach(function (par) {
        var campo = par[0];
        par[1].forEach(function (alias) {
          if (encabezadoCoincide(normal, alias)) {
            candidatos.push({ campo: campo, indice: indice, peso: alias.length });
          }
        });
      });
    });
    candidatos.sort(function (a, b) { return b.peso - a.peso; });
    var mapa = {};
    var usados = {};
    candidatos.forEach(function (candidato) {
      if (mapa[candidato.campo] != null || usados[candidato.indice]) return;
      mapa[candidato.campo] = candidato.indice;
      usados[candidato.indice] = true;
    });
    return mapa;
  }

  function valorCelda(fila, indice) {
    if (indice == null || indice < 0 || indice >= fila.length) return "";
    return String(fila[indice] == null ? "" : fila[indice]).trim();
  }

  function parsearFecha(valor) {
    var texto = String(valor || "").trim();
    if (!texto) return null;
    var diaMes = texto.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/);
    if (diaMes) return fechaCalendario(Number(diaMes[3]), Number(diaMes[2]), Number(diaMes[1]));
    var anioMes = texto.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:[T\s]\d{1,2}:\d{2}(?::\d{2})?)?/);
    if (anioMes) return fechaCalendario(Number(anioMes[1]), Number(anioMes[2]), Number(anioMes[3]));
    return null;
  }

  function parsearHora(texto) {
    var coincidencia = String(texto || "").trim().match(/^(\d{1,2}):(\d{2})(?:\s*(a\.?\s*m\.?|p\.?\s*m\.?))?$/i);
    if (!coincidencia) return null;
    var hora = Number(coincidencia[1]);
    var minutos = Number(coincidencia[2]);
    var meridiano = (coincidencia[3] || "").toLowerCase().replace(/\./g, "").replace(/\s/g, "");
    if (meridiano === "pm" && hora < 12) hora += 12;
    if (meridiano === "am" && hora === 12) hora = 0;
    if (hora > 23 || minutos > 59) return null;
    return hora * 60 + minutos;
  }

  function parsearMomento(valor) {
    var texto = String(valor || "").trim();
    if (!texto) return null;
    var diaMes = texto.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?:\s*(a\.?\s*m\.?|p\.?\s*m\.?))?)?$/i);
    if (diaMes) {
      var fecha = fechaCalendario(Number(diaMes[3]), Number(diaMes[2]), Number(diaMes[1]));
      if (fecha == null) return null;
      var minutos = diaMes[4] == null ? null : parsearHora(diaMes[4] + ":" + diaMes[5] + (diaMes[6] ? " " + diaMes[6] : ""));
      return { fecha: fecha, minutos: minutos };
    }
    var anioMes = texto.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::\d{2})?)?/);
    if (anioMes) {
      var fechaIso = fechaCalendario(Number(anioMes[1]), Number(anioMes[2]), Number(anioMes[3]));
      if (fechaIso == null) return null;
      var minutosIso = anioMes[4] == null ? null : parsearHora(anioMes[4] + ":" + anioMes[5]);
      return { fecha: fechaIso, minutos: minutosIso };
    }
    return null;
  }

  function formatearLlegada(fila) {
    var texto = formatearFecha(fila.fechaNotificacion);
    if (fila.minutosLlegada == null) return texto;
    var hora = Math.floor(fila.minutosLlegada / 60);
    var minutos = fila.minutosLlegada % 60;
    var sufijo = hora >= 12 ? "p. m." : "a. m.";
    var hora12 = hora % 12;
    if (hora12 === 0) hora12 = 12;
    return texto + ", " + hora12 + ":" + String(minutos).padStart(2, "0") + " " + sufijo;
  }

  function fechaCalendario(anio, mes, dia) {
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
    var marca = Date.UTC(anio, mes - 1, dia);
    var fecha = new Date(marca);
    if (fecha.getUTCFullYear() !== anio || fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== dia) {
      return null;
    }
    return marca;
  }

  function fechaHoyBogota() {
    var partes = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date());
    var mapa = {};
    partes.forEach(function (parte) {
      if (parte.type !== "literal") mapa[parte.type] = parte.value;
    });
    return Date.UTC(Number(mapa.year), Number(mapa.month) - 1, Number(mapa.day));
  }

  function diasEntre(desde, hasta) {
    return Math.round((hasta - desde) / 86400000);
  }

  function moverFecha(marca, deltaDias) {
    if (marca == null || !deltaDias) return marca;
    return marca + deltaDias * 86400000;
  }

  function deltaDemo(cfg, hoyMarca) {
    var referencia = parsearFecha(cfg.fechaReferencia);
    if (referencia == null) return 0;
    return diasEntre(referencia, hoyMarca);
  }

  /*
   * Respondida: "Estado respuesta" empieza por "Respond".
   * Sin fecha de notificación: Pendiente (sin fecha).
   * El vencimiento es el tercer día hábil después del día de inicio.
   * Por vencer si hoy es anterior o igual a ese día; vencida si ya pasó.
   */
  function clasificar(estadoRespuesta, fechaNotificacion, minutos, hoyMarca) {
    if (normalizarTexto(estadoRespuesta).indexOf("respond") === 0) return "respondida";
    if (fechaNotificacion == null) return "sin-fecha";
    var vencimiento = vencimientoCalculado(fechaNotificacion, minutos);
    if (hoyMarca > vencimiento) return "vencida";
    return "por-vencer";
  }

  function festivosCercanos(fecha) {
    var anio = new Date(fecha || fechaHoyBogota()).getUTCFullYear();
    var conjunto = {};
    [anio - 1, anio, anio + 1].forEach(function (valor) {
      var festivos = Calendario.festivosDe(valor);
      Object.keys(festivos).forEach(function (clave) { conjunto[clave] = true; });
    });
    return conjunto;
  }

  function vencimientoCalculado(fechaNotificacion, minutos) {
    var cfg = configuracion();
    return Calendario.fechaVencimiento(
      fechaNotificacion,
      minutos,
      cfg.plazo,
      festivosCercanos(fechaNotificacion),
      Calendario.minutosCorte(cfg.horaCorte)
    );
  }

  function textoCantidadDias(cantidad, singular, plural) {
    return cantidad + " " + (cantidad === 1 ? singular : plural);
  }

  function textoDias(fila, hoyMarca) {
    var festivos = festivosCercanos(fila.fechaNotificacion || fila.fechaVencimiento || hoyMarca);
    if (fila.etiqueta === "contestadas vencidas" && fila.fechaRespuesta != null && fila.fechaVencimiento != null) {
      var tarde = Calendario.diasHabilesHasta(fila.fechaVencimiento, fila.fechaRespuesta, festivos);
      return textoCantidadDias(tarde, "día hábil tarde", "días hábiles tarde");
    }
    if (fila.estado === "respondida") return fila.sinFechaRespuesta ? "Sin fecha de respuesta" : "A tiempo";
    if (fila.estado === "sin-fecha" || fila.fechaVencimiento == null) return "Sin fecha";
    if (hoyMarca === fila.fechaVencimiento) return "Vence hoy";
    if (hoyMarca < fila.fechaVencimiento) {
      return textoCantidadDias(Calendario.diasHabilesHasta(hoyMarca, fila.fechaVencimiento, festivos), "día hábil restante", "días hábiles restantes");
    }
    return textoCantidadDias(Calendario.diasHabilesHasta(fila.fechaVencimiento, hoyMarca, festivos), "día hábil de atraso", "días hábiles de atraso");
  }

  var ORDEN_ETIQUETAS = ["vence", "contesta", "vencidas", "contestadas", "contestadas vencidas"];

  function asignarEtiqueta(fila) {
    var texto = normalizarTexto(fila.estadoRespuesta);
    var respondida = texto.indexOf("respond") === 0 || texto.indexOf("contest") === 0;
    if (respondida) {
      var sinFecha = fila.fechaRespuesta == null || fila.fechaNotificacion == null || fila.fechaVencimiento == null;
      if (!sinFecha && fila.fechaRespuesta > fila.fechaVencimiento) {
        return { clave: "contestadas vencidas", sinFechaRespuesta: false };
      }
      return { clave: "contestadas", sinFechaRespuesta: fila.fechaRespuesta == null || fila.fechaNotificacion == null };
    }
    if (fila.estado === "vencida") return { clave: "vencidas", sinFechaRespuesta: false };
    var enGestion = texto.indexOf("gestion") !== -1 || texto.indexOf("tramite") !== -1;
    if (fila.estado === "sin-fecha" || enGestion) return { clave: "contesta", sinFechaRespuesta: false };
    return { clave: "vence", sinFechaRespuesta: false };
  }

  function formatearFecha(marca) {
    if (marca == null) return "Sin fecha";
    return new Intl.DateTimeFormat("es-CO", {
      timeZone: "UTC",
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    }).format(new Date(marca));
  }

  function enlaceSeguro(valor) {
    var texto = String(valor || "").trim();
    if (!texto) return "";
    try {
      var url = new URL(texto);
      if (url.protocol === "http:" || url.protocol === "https:") return url.href;
    } catch (error) {
      return "";
    }
    return "";
  }

  function columnaReconocida(mapa) {
    return ["eps", "numeroFactura", "causal", "fechaVencimiento", "radicador", "estadoRespuesta", "enlaceGmail", "id"].some(function (campo) {
      return mapa[campo] != null;
    });
  }

  function construirFilas(tabla, cfg) {
    if (!tabla.length) return [];
    var mapa = mapearEncabezados(tabla[0]);
    if (!columnaReconocida(mapa)) return null;
    var delta = esDemo ? deltaDemo(cfg, hoy) : 0;
    var resultado = [];
    for (var i = 1; i < tabla.length; i++) {
      var celdas = tabla[i];
      var radicador = valorCelda(celdas, mapa.radicador);
      var eps = valorCelda(celdas, mapa.eps);
      var observaciones = valorCelda(celdas, mapa.observaciones);
      var momento = parsearMomento(valorCelda(celdas, mapa.fechaNotificacion));
      var fechaNotificacion = momento ? moverFecha(momento.fecha, delta) : null;
      var minutos = momento ? momento.minutos : null;
      if (minutos == null && mapa.horaLlegada != null) minutos = parsearHora(valorCelda(celdas, mapa.horaLlegada));
      var fechaRadicacion = moverFecha(extraerFechaRadicacion(observaciones), delta);
      var fechaRespuesta = moverFecha(parsearFecha(valorCelda(celdas, mapa.fechaRespuesta)), delta);
      var estadoRespuesta = valorCelda(celdas, mapa.estadoRespuesta);
      var vencimiento = fechaNotificacion == null ? null : vencimientoCalculado(fechaNotificacion, minutos);
      var estado = clasificar(estadoRespuesta, fechaNotificacion, minutos, hoy);
      var monto = null;
      if (mapa.monto != null) monto = interpretarMonto(valorCelda(celdas, mapa.monto));
      if (monto == null && mapa.valor != null) monto = interpretarMonto(valorCelda(celdas, mapa.valor));
      if (monto == null) monto = interpretarMonto(observaciones);
      resultado.push({
        id: valorCelda(celdas, mapa.id),
        eps: eps || "Sin EPS",
        numeroFactura: valorCelda(celdas, mapa.numeroFactura),
        causal: valorCelda(celdas, mapa.causal),
        descripcionCausal: valorCelda(celdas, mapa.descripcionCausal),
        observaciones: observaciones,
        fechaNotificacion: fechaNotificacion,
        minutosLlegada: minutos,
        fechaVencimiento: vencimiento,
        fechaRadicacion: fechaRadicacion,
        fechaTexto: formatearFecha(vencimiento),
        radicador: radicador || "Sin asignar",
        estado: estado,
        estadoRespuesta: estadoRespuesta,
        fechaRespuesta: fechaRespuesta,
        monto: monto,
        montoTexto: formatearPesos(monto),
        enlace: enlaceSeguro(valorCelda(celdas, mapa.enlaceGmail))
      });
      var creada = resultado[resultado.length - 1];
      var etiqueta = asignarEtiqueta(creada);
      creada.etiqueta = etiqueta.clave;
      creada.sinFechaRespuesta = etiqueta.sinFechaRespuesta;
      creada.diasTexto = textoDias(creada, hoy);
    }
    return resultado;
  }

  function etiquetaFactura(fila) {
    return fila.numeroFactura || "Sin número";
  }

  /*
   * Urgencia: vencidas, después por vencer, luego pendientes y al final
   * las respondidas. Dentro de cada grupo, la fecha de vencimiento más
   * próxima (o la más atrasada) va primero.
   */
  var ORDEN_URGENCIA = { vencida: 0, "por-vencer": 1, "sin-fecha": 2, respondida: 3 };

  function compararDetalle(a, b) {
    var grupoA = ORDEN_URGENCIA[a.estado] == null ? 9 : ORDEN_URGENCIA[a.estado];
    var grupoB = ORDEN_URGENCIA[b.estado] == null ? 9 : ORDEN_URGENCIA[b.estado];
    if (grupoA !== grupoB) return grupoA - grupoB;
    if (a.fechaVencimiento == null && b.fechaVencimiento == null) {
      return etiquetaFactura(a).localeCompare(etiquetaFactura(b), "es");
    }
    if (a.fechaVencimiento == null) return 1;
    if (b.fechaVencimiento == null) return -1;
    if (a.fechaVencimiento !== b.fechaVencimiento) return a.fechaVencimiento - b.fechaVencimiento;
    return etiquetaFactura(a).localeCompare(etiquetaFactura(b), "es");
  }

  function contar(lista) {
    var conteo = { vencida: 0, "por-vencer": 0, "sin-fecha": 0, respondida: 0 };
    lista.forEach(function (fila) {
      if (conteo[fila.estado] != null) conteo[fila.estado] += 1;
    });
    return conteo;
  }

  function agrupar(lista) {
    var grupos = {};
    var orden = [];
    lista.forEach(function (fila) {
      if (!grupos[fila.radicador]) {
        grupos[fila.radicador] = [];
        orden.push(fila.radicador);
      }
      grupos[fila.radicador].push(fila);
    });
    var secciones = orden.map(function (nombre) {
      var items = grupos[nombre].slice().sort(compararDetalle);
      return { nombre: nombre, filas: items, conteo: contar(items), totalMonto: sumarMontos(items) };
    });
    secciones.sort(function (a, b) {
      if (b.conteo.vencida !== a.conteo.vencida) return b.conteo.vencida - a.conteo.vencida;
      if (b.conteo["por-vencer"] !== a.conteo["por-vencer"]) return b.conteo["por-vencer"] - a.conteo["por-vencer"];
      if (b.conteo["sin-fecha"] !== a.conteo["sin-fecha"]) return b.conteo["sin-fecha"] - a.conteo["sin-fecha"];
      return a.nombre.localeCompare(b.nombre, "es");
    });
    return secciones;
  }

  function pasaFiltros(fila, filtros) {
    if (filtros.eps && fila.eps !== filtros.eps) return false;
    if (filtros.estado && fila.estado !== filtros.estado) return false;
    if (filtros.etiqueta && fila.etiqueta !== filtros.etiqueta) return false;
    if (filtros.busqueda) {
      var texto = normalizarTexto([
        fila.numeroFactura,
        fila.eps,
        fila.radicador,
        fila.causal,
        fila.descripcionCausal,
        fila.etiqueta,
        fila.estadoRespuesta
      ].join(" "));
      if (texto.indexOf(filtros.busqueda) === -1) return false;
    }
    return true;
  }

  function leerFiltros() {
    return {
      eps: document.getElementById("filtro-eps").value,
      estado: document.getElementById("filtro-estado").value,
      etiqueta: document.getElementById("filtro-etiqueta").value,
      busqueda: normalizarTexto(document.getElementById("filtro-busqueda").value)
    };
  }

  function limpiarFiltros() {
    document.getElementById("filtro-eps").value = "";
    document.getElementById("filtro-estado").value = "";
    document.getElementById("filtro-etiqueta").value = "";
    document.getElementById("filtro-busqueda").value = "";
    pintar();
  }

  function unicos(valores) {
    var vistos = {};
    var lista = [];
    valores.forEach(function (valor) {
      if (!vistos[valor]) {
        vistos[valor] = true;
        lista.push(valor);
      }
    });
    lista.sort(function (a, b) { return a.localeCompare(b, "es"); });
    return lista;
  }

  function llenarSelect(id, opciones, etiquetaTodos, valorClave) {
    var select = document.getElementById(id);
    var actual = select.value;
    select.replaceChildren();
    var todos = document.createElement("option");
    todos.value = "";
    todos.textContent = etiquetaTodos;
    select.appendChild(todos);
    opciones.forEach(function (opcion) {
      var elemento = document.createElement("option");
      if (valorClave) {
        elemento.value = opcion.valor;
        elemento.textContent = opcion.texto;
      } else {
        elemento.value = opcion;
        elemento.textContent = opcion;
      }
      select.appendChild(elemento);
    });
    var sigue = Array.prototype.some.call(select.options, function (opcion) {
      return opcion.value === actual;
    });
    select.value = sigue ? actual : "";
  }

  function llenarFiltros() {
    llenarSelect("filtro-eps", unicos(filas.map(function (fila) { return fila.eps; })), "Todas", false);
    var presentes = {};
    filas.forEach(function (fila) { presentes[fila.estado] = true; });
    var estados = ORDEN_ESTADOS.filter(function (estado) { return presentes[estado]; }).map(function (estado) {
      return { valor: estado, texto: ETIQUETA_ESTADO[estado] };
    });
    llenarSelect("filtro-estado", estados, "Todos", true);
    var etiquetasPresentes = {};
    filas.forEach(function (fila) { etiquetasPresentes[fila.etiqueta] = true; });
    var etiquetas = ORDEN_ETIQUETAS.filter(function (etiqueta) { return etiquetasPresentes[etiqueta]; }).map(function (etiqueta) {
      return { valor: etiqueta, texto: etiqueta };
    });
    llenarSelect("filtro-etiqueta", etiquetas, "Todas", true);
  }

  function contarEtiquetas(lista) {
    var conteo = {};
    ORDEN_ETIQUETAS.forEach(function (etiqueta) { conteo[etiqueta] = 0; });
    lista.forEach(function (fila) {
      if (conteo[fila.etiqueta] != null) conteo[fila.etiqueta] += 1;
    });
    return conteo;
  }

  function pintarEtiquetas(contenedor, conteo) {
    contenedor.replaceChildren();
    ORDEN_ETIQUETAS.forEach(function (etiqueta) {
      var item = document.createElement("li");
      item.className = "etiqueta etiqueta-" + etiqueta.replace(/\s+/g, "-");
      item.textContent = conteo[etiqueta] + " " + etiqueta;
      contenedor.appendChild(item);
    });
  }

  function leerPestanaHash() {
    var coincidencia = String(window.location.hash || "").match(/radicador=([^&]*)/);
    if (!coincidencia) return "general";
    try {
      return decodeURIComponent(coincidencia[1].replace(/\+/g, " ")) || "general";
    } catch (error) {
      return "general";
    }
  }

  function guardarPestanaHash() {
    var valor = pestanaActiva || "general";
    var nuevo = "#radicador=" + encodeURIComponent(valor);
    if (window.location.hash !== nuevo) {
      history.replaceState(null, "", nuevo);
    }
  }

  function pintar() {
    var filtros = leerFiltros();
    var visibles = filas.filter(function (fila) { return pasaFiltros(fila, filtros); });
    var secciones = agrupar(visibles);
    if (pestanaActiva !== "general" && !secciones.some(function (seccion) { return seccion.nombre === pestanaActiva; })) {
      pestanaActiva = "general";
    }
    var deLaPestana = pestanaActiva === "general"
      ? visibles
      : visibles.filter(function (fila) { return fila.radicador === pestanaActiva; });
    var conteo = contar(deLaPestana);
    document.getElementById("total-pendientes").textContent = String(conteo["sin-fecha"]);
    document.getElementById("total-por-vencer").textContent = String(conteo["por-vencer"]);
    document.getElementById("total-vencidas").textContent = String(conteo.vencida);
    pintarEtiquetas(document.getElementById("conteo-etiquetas"), contarEtiquetas(deLaPestana));
    document.getElementById("nota-respondidas").textContent =
      "Hay " + conteo.respondida + " " + (conteo.respondida === 1 ? "respondida" : "respondidas") +
      " en esta vista. No se suman en estas tarjetas.";
    document.getElementById("fecha-corte").textContent =
      "Fecha de corte: " + formatearFecha(hoy) + " (Colombia).";
    document.getElementById("total-monto-vista").textContent = "Total " + formatearPesos(sumarMontos(deLaPestana));
    var titulo = pestanaActiva === "general" ? "General" : pestanaActiva;
    document.getElementById("titulo-radicadores").textContent = titulo;
    document.getElementById("resumen-vista").textContent =
      "Mostrando " + deLaPestana.length + " de " + filas.length + " " +
      (filas.length === 1 ? "devolución" : "devoluciones") + ".";
    pintarPestanas(secciones, visibles);
    var aviso = document.getElementById("sin-coincidencias");
    var panel = document.getElementById("panel-tabla");
    panel.replaceChildren();
    if (!deLaPestana.length) {
      aviso.hidden = false;
      guardarPestanaHash();
      return;
    }
    aviso.hidden = true;
    panel.appendChild(crearTabla({ nombre: titulo, filas: deLaPestana.slice().sort(compararDetalle) }));
    guardarPestanaHash();
  }

  function pintarPestanas(secciones, visibles) {
    var lista = document.getElementById("pestanas");
    var pestanas = [{ id: "general", nombre: "General", cantidad: visibles.length, vencidas: contar(visibles).vencida }];
    secciones.forEach(function (seccion) {
      pestanas.push({
        id: seccion.nombre,
        nombre: seccion.nombre,
        cantidad: seccion.filas.length,
        vencidas: seccion.conteo.vencida
      });
    });
    lista.replaceChildren();
    pestanas.forEach(function (pestana, indice) {
      var boton = document.createElement("button");
      boton.type = "button";
      boton.className = "pestana";
      boton.setAttribute("role", "tab");
      boton.id = "pestana-" + indice;
      boton.setAttribute("aria-controls", "panel-tabla");
      var seleccionada = pestana.id === pestanaActiva;
      boton.setAttribute("aria-selected", seleccionada ? "true" : "false");
      if (seleccionada) document.getElementById("panel-tabla").setAttribute("aria-labelledby", boton.id);
      boton.tabIndex = pestana.id === pestanaActiva ? 0 : -1;
      boton.dataset.pestana = pestana.id;
      boton.appendChild(document.createTextNode(pestana.nombre + " · " + pestana.cantidad));
      if (pestana.id !== "general" && pestana.vencidas > 0) {
        var marca = document.createElement("span");
        marca.className = "marca-vencidas";
        marca.textContent = " · " + pestana.vencidas + (pestana.vencidas === 1 ? " vencida" : " vencidas");
        boton.appendChild(marca);
      }
      boton.addEventListener("click", function () { seleccionarPestana(pestana.id); });
      boton.addEventListener("keydown", teclaPestana);
      lista.appendChild(boton);
    });
  }

  function seleccionarPestana(id) {
    pestanaActiva = id;
    pintar();
    var activa = document.querySelector('.pestana[aria-selected="true"]');
    if (activa) activa.focus();
  }

  function teclaPestana(evento) {
    var teclas = ["ArrowRight", "ArrowLeft", "Home", "End"];
    if (teclas.indexOf(evento.key) === -1) return;
    var botones = Array.prototype.slice.call(document.querySelectorAll(".pestana"));
    var indice = botones.indexOf(evento.currentTarget);
    if (indice < 0) return;
    evento.preventDefault();
    if (evento.key === "Home") indice = 0;
    else if (evento.key === "End") indice = botones.length - 1;
    else if (evento.key === "ArrowRight") indice = (indice + 1) % botones.length;
    else indice = (indice - 1 + botones.length) % botones.length;
    seleccionarPestana(botones[indice].dataset.pestana);
  }

  function textoCuenta(n, uno, muchos) {
    return n + " " + (n === 1 ? uno : muchos);
  }

  function crearSeccion(seccion, indice) {
    var grupo = document.createElement("section");
    grupo.className = "grupo-radicador";

    var details = document.createElement("details");
    details.setAttribute("data-radicador", seccion.nombre);
    var abrir = vistaInicial ? indice === 0 : !!seccionesAbiertas[seccion.nombre];
    details.addEventListener("toggle", function () {
      if (details.open) seccionesAbiertas[seccion.nombre] = true;
      else delete seccionesAbiertas[seccion.nombre];
    });
    if (abrir) {
      details.open = true;
      seccionesAbiertas[seccion.nombre] = true;
    }

    var summary = document.createElement("summary");
    var titulo = document.createElement("h3");
    titulo.className = "nombre-radicador";
    titulo.textContent = seccion.nombre;
    summary.appendChild(titulo);

    var minis = document.createElement("ul");
    minis.className = "minis";
    minis.setAttribute("aria-label", "Conteo de " + seccion.nombre);
    [
      ["vencida", "mini-vencida", textoCuenta(seccion.conteo.vencida, "vencida", "vencidas")],
      ["por-vencer", "mini-por-vencer", textoCuenta(seccion.conteo["por-vencer"], "por vencer", "por vencer")],
      ["sin-fecha", "mini-sin-fecha", textoCuenta(seccion.conteo["sin-fecha"], "sin fecha", "sin fecha")],
      ["respondida", "mini-respondida", textoCuenta(seccion.conteo.respondida, "respondida", "respondidas")]
    ].forEach(function (item) {
      var li = document.createElement("li");
      li.className = "mini " + item[1];
      li.textContent = item[2];
      minis.appendChild(li);
    });
    var resumen = document.createElement("div");
    resumen.className = "resumen-radicador";
    resumen.appendChild(minis);
    var total = document.createElement("p");
    total.className = "total-monto";
    total.setAttribute("data-total-monto", seccion.totalMonto == null ? "" : String(seccion.totalMonto));
    total.textContent = "Total " + formatearPesos(seccion.totalMonto);
    resumen.appendChild(total);
    summary.appendChild(resumen);
    var etiquetas = document.createElement("ul");
    etiquetas.className = "etiquetas etiquetas-radicador";
    etiquetas.setAttribute("aria-label", "Etiquetas de " + seccion.nombre);
    pintarEtiquetas(etiquetas, contarEtiquetas(seccion.filas));
    summary.appendChild(etiquetas);
    details.appendChild(summary);

    var detalle = document.createElement("div");
    detalle.className = "detalle";
    var pista = document.createElement("p");
    pista.className = "pista-tabla";
    pista.textContent = "En pantallas angostas puede deslizar la tabla hacia los lados.";
    detalle.appendChild(pista);
    detalle.appendChild(crearTabla(seccion));
    details.appendChild(detalle);
    grupo.appendChild(details);
    return grupo;
  }

  function crearTabla(seccion) {
    var tabla = document.createElement("table");
    var caption = document.createElement("caption");
    caption.className = "solo-lectores";
    caption.textContent = "Devoluciones de " + seccion.nombre;
    tabla.appendChild(caption);

    var thead = document.createElement("thead");
    var encabezado = document.createElement("tr");
    [
      ["Estado", ""],
      ["Etiqueta", ""],
      ["Número de factura", ""],
      ["EPS", ""],
      ["Fecha", ""],
      ["Monto", "col-monto"],
      ["Causal", ""],
      ["Días hábiles", ""],
      ["Correo", ""]
    ].forEach(function (columna) {
      var th = document.createElement("th");
      th.scope = "col";
      th.textContent = columna[0];
      if (columna[1]) th.className = columna[1];
      encabezado.appendChild(th);
    });
    thead.appendChild(encabezado);
    tabla.appendChild(thead);

    var tbody = document.createElement("tbody");
    seccion.filas.forEach(function (fila) {
      tbody.appendChild(crearFila(fila));
    });
    tabla.appendChild(tbody);

    var region = document.createElement("div");
    region.className = "tabla-scroll";
    region.appendChild(tabla);
    return region;
  }

  function crearFila(fila) {
    var tr = document.createElement("tr");
    tr.className = "fila fila-" + fila.estado;
    tr.setAttribute("data-factura", fila.numeroFactura);
    tr.setAttribute("data-estado", fila.estado);

    tr.setAttribute("data-monto", fila.montoTexto);
    tr.appendChild(celdaEstado(fila));
    tr.appendChild(celdaEtiqueta(fila));
    tr.appendChild(celdaTexto("Número de factura", etiquetaFactura(fila), ""));
    tr.appendChild(celdaTexto("EPS", fila.eps, ""));
    tr.appendChild(celdaFecha(fila));
    tr.appendChild(celdaTexto("Monto", fila.montoTexto, "col-monto"));
    tr.appendChild(celdaCausal(fila));
    tr.appendChild(celdaTexto("Días hábiles", fila.diasTexto, "col-dias"));
    var correo = celdaCorreo(fila);
    correo.classList.add("col-correo");
    tr.appendChild(correo);
    return tr;
  }

  function celdaEstado(fila) {
    var td = document.createElement("td");
    td.dataset.etiqueta = "Estado";
    var insignia = document.createElement("span");
    insignia.className = "estado estado-" + fila.estado;
    insignia.textContent = ETIQUETA_ESTADO[fila.estado] || fila.estado;
    td.appendChild(insignia);
    return td;
  }

  function celdaEtiqueta(fila) {
    var td = document.createElement("td");
    td.dataset.etiqueta = "Etiqueta";
    var insignia = document.createElement("span");
    insignia.className = "etiqueta etiqueta-" + String(fila.etiqueta || "").replace(/\s+/g, "-");
    insignia.textContent = fila.etiqueta || "";
    td.appendChild(insignia);
    if (fila.sinFechaRespuesta) {
      var nota = document.createElement("span");
      nota.className = "nota-fecha";
      nota.textContent = "sin fecha de respuesta";
      td.appendChild(nota);
    }
    return td;
  }

  function celdaFecha(fila) {
    var td = document.createElement("td");
    td.dataset.etiqueta = "Fecha";
    td.className = "col-fechas";
    var lineas = [];
    if (fila.fechaNotificacion != null) lineas.push(["Notificación", formatearLlegada(fila)]);
    if (fila.fechaVencimiento != null) lineas.push(["Vencimiento", formatearFecha(fila.fechaVencimiento)]);
    if (fila.fechaRadicacion != null) lineas.push(["Radicación", formatearFecha(fila.fechaRadicacion)]);
    if (!lineas.length) {
      td.textContent = "Sin fecha";
      return td;
    }
    lineas.forEach(function (linea) {
      var bloque = document.createElement("span");
      bloque.className = "fecha-linea";
      var etiqueta = document.createElement("span");
      etiqueta.className = "fecha-etiqueta";
      etiqueta.textContent = linea[0];
      bloque.appendChild(etiqueta);
      bloque.appendChild(document.createTextNode(linea[1]));
      td.appendChild(bloque);
    });
    return td;
  }

  function celdaTexto(etiqueta, texto, clase) {
    var td = document.createElement("td");
    td.dataset.etiqueta = etiqueta;
    if (clase) td.className = clase;
    td.textContent = texto;
    return td;
  }

  function celdaCausal(fila) {
    var td = document.createElement("td");
    td.dataset.etiqueta = "Causal";
    var nombre = document.createElement("span");
    nombre.className = "causal-nombre";
    nombre.textContent = fila.causal || "Sin causal";
    td.appendChild(nombre);
    if (fila.descripcionCausal) {
      var descripcion = document.createElement("span");
      descripcion.className = "causal-desc";
      descripcion.textContent = fila.descripcionCausal;
      td.appendChild(descripcion);
    }
    return td;
  }

  function celdaCorreo(fila) {
    var td = document.createElement("td");
    td.dataset.etiqueta = "Correo";
    if (!fila.enlace) {
      var vacio = document.createElement("span");
      vacio.className = "sin-enlace";
      vacio.textContent = "Sin enlace";
      td.appendChild(vacio);
      return td;
    }
    var enlace = document.createElement("a");
    enlace.className = "enlace-correo";
    enlace.href = fila.enlace;
    enlace.target = "_blank";
    enlace.rel = "noopener noreferrer";
    enlace.referrerPolicy = "no-referrer";
    enlace.textContent = "Abrir correo";
    enlace.setAttribute(
      "aria-label",
      "Abrir el correo de la factura " + etiquetaFactura(fila) + " (se abre en una pestaña nueva)"
    );
    td.appendChild(enlace);
    return td;
  }

  /* Pesos colombianos: el punto separa miles. Sin monto conocido se muestra una raya. */
  function parsearMonto(valor) {
    var limpio = String(valor || "").replace(/\$/g, "").replace(/\s/g, "");
    if (!limpio) return null;
    var conMiles = limpio.match(/^(\d{1,3}(?:\.\d{3})+)(?:,(\d+))?$/);
    var simple = limpio.match(/^(\d+)(?:,(\d+))?$/);
    var partes = conMiles || simple;
    if (!partes) return null;
    var numero = Number(partes[1].replace(/\./g, "") + (partes[2] ? "." + partes[2] : ""));
    return isFinite(numero) ? numero : null;
  }

  function extraerMontoTexto(texto) {
    var fuente = String(texto || "");
    var coincidencia = fuente.match(/monto\s*[:\-]?\s*(\$?\s*(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?)/i);
    if (!coincidencia) {
      coincidencia = fuente.match(/valor\s*[:\-]?\s*(\$?\s*(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?)/i);
    }
    if (!coincidencia) return null;
    return parsearMonto(coincidencia[1]);
  }

  function interpretarMonto(texto) {
    if (!String(texto || "").trim()) return null;
    var directo = parsearMonto(texto);
    if (directo != null) return directo;
    return extraerMontoTexto(texto);
  }

  function extraerFechaRadicacion(texto) {
    var normal = normalizarTexto(texto);
    var coincidencia = normal.match(/fecha de radicacion\s*[:\-]?\s*(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}\/\d{1,2}\/\d{1,2})/);
    if (!coincidencia) return null;
    return parsearFecha(coincidencia[1]);
  }

  function formatearPesos(numero) {
    if (numero == null || !isFinite(numero)) return "—";
    var entero = Math.round(numero);
    var negativo = entero < 0;
    var texto = String(Math.abs(entero)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return (negativo ? "-$" : "$") + texto;
  }

  function sumarMontos(lista) {
    var total = 0;
    var hay = false;
    lista.forEach(function (fila) {
      if (fila.monto != null) {
        hay = true;
        total += fila.monto;
      }
    });
    return hay ? total : null;
  }

  function mostrarAvisoDemo() {
    var cfg = configuracion();
    var referencia = parsearFecha(cfg.fechaReferencia);
    var fechaTexto = referencia == null ? "la fecha de referencia de config.js" : formatearFecha(referencia);
    var aviso = document.getElementById("aviso-demo");
    aviso.replaceChildren();
    aviso.appendChild(document.createTextNode("Está viendo datos de ejemplo, ficticios, tomados de " + cfg.archivoEjemplo + ". Las fechas del archivo se acomodan para que el " + fechaTexto + " coincida con hoy en Colombia, así el semáforo se puede revisar cualquier día. Para leer la hoja real, quite "));
    var marca = document.createElement("strong");
    marca.textContent = "?demo=1";
    aviso.appendChild(marca);
    aviso.appendChild(document.createTextNode(" de la dirección."));
    aviso.hidden = false;
  }

  function mostrarPanel() {
    document.getElementById("panel-datos").hidden = false;
  }

  function ocultarPanel() {
    document.getElementById("panel-datos").hidden = true;
  }

  function mostrarMensaje(texto, tipo) {
    var caja = document.getElementById("mensaje");
    caja.hidden = false;
    caja.textContent = texto;
    caja.className = "mensaje" + (tipo === "error" ? " mensaje-error" : tipo === "vacio" ? " mensaje-vacio" : "");
    if (tipo === "error") caja.setAttribute("role", "alert");
    else caja.setAttribute("role", "status");
  }

  function ocultarMensaje() {
    var caja = document.getElementById("mensaje");
    caja.hidden = true;
    caja.textContent = "";
  }

  function marcarLectura(cfg) {
    var hora = new Intl.DateTimeFormat("es-CO", {
      timeZone: "America/Bogota",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h12"
    }).format(new Date());
    var origen = esDemo ? "datos de ejemplo" : "hoja «" + cfg.pestana + "»";
    document.getElementById("ultima-lectura").textContent =
      "Última lectura: " + hora + " (hora de Colombia) · " + origen;
  }
})();
