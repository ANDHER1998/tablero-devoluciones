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
    pendiente: "Pendiente",
    respondida: "Respondida"
  };

  var ORDEN_ESTADOS = ["vencida", "por-vencer", "pendiente", "respondida"];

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
    document.getElementById("boton-limpiar").addEventListener("click", limpiarFiltros);
    actualizarAyudas();
    cargar();
  }

  function configuracion() {
    var cfg = window.CONFIGURACION || {};
    return {
      idHoja: String(cfg.ID_HOJA || "").trim(),
      pestana: String(cfg.NOMBRE_PESTANA || "Registro").trim() || "Registro",
      diasPorVencer: numeroUmbral(cfg.DIAS_POR_VENCER),
      archivoEjemplo: String(cfg.ARCHIVO_EJEMPLO || "ejemplo.csv").trim() || "ejemplo.csv",
      fechaReferencia: String(cfg.FECHA_REFERENCIA_EJEMPLO || "").trim()
    };
  }

  function numeroUmbral(valor) {
    var n = Number(valor);
    if (!isFinite(n) || n < 0) return 5;
    return Math.floor(n);
  }

  function actualizarAyudas() {
    var dias = configuracion().diasPorVencer;
    var ayudaPendientes = document.getElementById("ayuda-pendientes");
    var ayudaPorVencer = document.getElementById("ayuda-por-vencer");
    if (dias === 0) {
      ayudaPendientes.textContent = "Siguen abiertas y no vencen hoy";
      ayudaPorVencer.textContent = "Vencen hoy";
    } else if (dias === 1) {
      ayudaPendientes.textContent = "Plazo mayor a 1 día, o sin fecha";
      ayudaPorVencer.textContent = "Vencen hoy o mañana";
    } else {
      ayudaPendientes.textContent = "Plazo mayor a " + dias + " días, o sin fecha";
      ayudaPorVencer.textContent = "Vencen hoy o en los próximos " + dias + " días";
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
   * Respondida: el texto de "Estado respuesta" empieza por "Respond"
   * (se ignoran mayúsculas y tildes). Esas filas no entran en las tres tarjetas.
   * Vencida: pendiente y la fecha de vencimiento ya pasó.
   * Por vencer: pendiente y vence hoy o dentro del umbral, inclusive.
   * Pendiente: el resto, también las que no tienen fecha.
   */
  function clasificar(estadoRespuesta, fechaVencimiento, hoyMarca, umbral) {
    if (normalizarTexto(estadoRespuesta).indexOf("respond") === 0) return "respondida";
    if (fechaVencimiento == null) return "pendiente";
    var dias = diasEntre(hoyMarca, fechaVencimiento);
    if (dias < 0) return "vencida";
    if (dias <= umbral) return "por-vencer";
    return "pendiente";
  }

  function textoDias(estado, fechaVencimiento, hoyMarca) {
    if (estado === "respondida") return "No aplica";
    if (fechaVencimiento == null) return "Sin fecha";
    var dias = diasEntre(hoyMarca, fechaVencimiento);
    if (dias < 0) {
      var atraso = Math.abs(dias);
      return atraso === 1 ? "1 día de atraso" : atraso + " días de atraso";
    }
    if (dias === 0) return "Vence hoy";
    if (dias === 1) return "1 día restante";
    return dias + " días restantes";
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
    var umbral = cfg.diasPorVencer;
    var resultado = [];
    for (var i = 1; i < tabla.length; i++) {
      var celdas = tabla[i];
      var radicador = valorCelda(celdas, mapa.radicador);
      var eps = valorCelda(celdas, mapa.eps);
      var observaciones = valorCelda(celdas, mapa.observaciones);
      var fechaVencimiento = moverFecha(parsearFecha(valorCelda(celdas, mapa.fechaVencimiento)), delta);
      var fechaNotificacion = moverFecha(parsearFecha(valorCelda(celdas, mapa.fechaNotificacion)), delta);
      var fechaRadicacion = moverFecha(extraerFechaRadicacion(observaciones), delta);
      var estadoRespuesta = valorCelda(celdas, mapa.estadoRespuesta);
      var estado = clasificar(estadoRespuesta, fechaVencimiento, hoy, umbral);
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
        fechaVencimiento: fechaVencimiento,
        fechaRadicacion: fechaRadicacion,
        fechaTexto: formatearFecha(fechaVencimiento),
        radicador: radicador || "Sin asignar",
        estado: estado,
        diasTexto: textoDias(estado, fechaVencimiento, hoy),
        monto: monto,
        montoTexto: formatearPesos(monto),
        enlace: enlaceSeguro(valorCelda(celdas, mapa.enlaceGmail))
      });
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
  var ORDEN_URGENCIA = { vencida: 0, "por-vencer": 1, pendiente: 2, respondida: 3 };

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
    var conteo = { vencida: 0, "por-vencer": 0, pendiente: 0, respondida: 0 };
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
      if (b.conteo.pendiente !== a.conteo.pendiente) return b.conteo.pendiente - a.conteo.pendiente;
      return a.nombre.localeCompare(b.nombre, "es");
    });
    return secciones;
  }

  function pasaFiltros(fila, filtros) {
    if (filtros.radicador && fila.radicador !== filtros.radicador) return false;
    if (filtros.eps && fila.eps !== filtros.eps) return false;
    if (filtros.estado && fila.estado !== filtros.estado) return false;
    return true;
  }

  function leerFiltros() {
    return {
      radicador: document.getElementById("filtro-radicador").value,
      eps: document.getElementById("filtro-eps").value,
      estado: document.getElementById("filtro-estado").value
    };
  }

  function limpiarFiltros() {
    document.getElementById("filtro-radicador").value = "";
    document.getElementById("filtro-eps").value = "";
    document.getElementById("filtro-estado").value = "";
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
    llenarSelect("filtro-radicador", unicos(filas.map(function (fila) { return fila.radicador; })), "Todos", false);
    llenarSelect("filtro-eps", unicos(filas.map(function (fila) { return fila.eps; })), "Todas", false);
    var presentes = {};
    filas.forEach(function (fila) { presentes[fila.estado] = true; });
    var estados = ORDEN_ESTADOS.filter(function (estado) { return presentes[estado]; }).map(function (estado) {
      return { valor: estado, texto: ETIQUETA_ESTADO[estado] };
    });
    llenarSelect("filtro-estado", estados, "Todos", true);
  }

  function pintar() {
    var filtros = leerFiltros();
    var visibles = filas.filter(function (fila) { return pasaFiltros(fila, filtros); });
    var conteo = contar(visibles);
    document.getElementById("total-pendientes").textContent = String(conteo.pendiente);
    document.getElementById("total-por-vencer").textContent = String(conteo["por-vencer"]);
    document.getElementById("total-vencidas").textContent = String(conteo.vencida);
    document.getElementById("nota-respondidas").textContent =
      "Hay " + conteo.respondida + " " + (conteo.respondida === 1 ? "respondida" : "respondidas") +
      " en esta vista. No se suman en estas tarjetas.";
    document.getElementById("fecha-corte").textContent =
      "Fecha de corte: " + formatearFecha(hoy) + " (Colombia).";
    document.getElementById("resumen-vista").textContent =
      "Mostrando " + visibles.length + " de " + filas.length + " " +
      (filas.length === 1 ? "devolución" : "devoluciones") + ".";

    var lista = document.getElementById("lista-radicadores");
    var aviso = document.getElementById("sin-coincidencias");
    lista.replaceChildren();
    if (!visibles.length) {
      aviso.hidden = false;
      vistaInicial = false;
      return;
    }
    aviso.hidden = true;
    agrupar(visibles).forEach(function (seccion, indice) {
      lista.appendChild(crearSeccion(seccion, indice));
    });
    vistaInicial = false;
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
      ["pendiente", "mini-pendiente", textoCuenta(seccion.conteo.pendiente, "pendiente", "pendientes")],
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
      ["Número de factura", ""],
      ["EPS", ""],
      ["Fecha", ""],
      ["Monto", "col-monto"],
      ["Causal", ""],
      ["Días restantes o de atraso", ""],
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
    tr.appendChild(celdaTexto("Número de factura", etiquetaFactura(fila), ""));
    tr.appendChild(celdaTexto("EPS", fila.eps, ""));
    tr.appendChild(celdaFecha(fila));
    tr.appendChild(celdaTexto("Monto", fila.montoTexto, "col-monto"));
    tr.appendChild(celdaCausal(fila));
    tr.appendChild(celdaTexto("Días restantes o de atraso", fila.diasTexto, "col-dias"));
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

  function celdaFecha(fila) {
    var td = document.createElement("td");
    td.dataset.etiqueta = "Fecha";
    td.className = "col-fechas";
    var lineas = [];
    if (fila.fechaNotificacion != null) lineas.push(["Notificación", formatearFecha(fila.fechaNotificacion)]);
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
