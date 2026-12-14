/*
 * Pruebas del calendario colombiano y del corte de las 5:00 p. m.
 * Ejecutar con: node pruebas-calendario.js
 */
var fs = require("fs");
var vm = require("vm");
var contexto = { window: {}, console: console };
vm.createContext(contexto);
vm.runInContext(fs.readFileSync(__dirname + "/calendario.js", "utf8"), contexto);
var Calendario = contexto.window.Calendario;
var fallos = [];

function assert(cond, mensaje) {
  if (!cond) fallos.push(mensaje);
}

var esperados2026 = [
  "2026-01-01",
  "2026-01-12",
  "2026-03-23",
  "2026-04-02",
  "2026-04-03",
  "2026-05-01",
  "2026-05-18",
  "2026-06-08",
  "2026-06-15",
  "2026-06-29",
  "2026-07-20",
  "2026-08-07",
  "2026-08-17",
  "2026-10-12",
  "2026-11-02",
  "2026-11-16",
  "2026-12-08",
  "2026-12-25"
];
assert(JSON.stringify(Calendario.listarFestivos(2026)) === JSON.stringify(esperados2026),
  "Festivos 2026: " + Calendario.listarFestivos(2026).join(", "));

var esperados2027 = [
  "2027-01-01",
  "2027-01-11",
  "2027-03-22",
  "2027-03-25",
  "2027-03-26",
  "2027-05-01",
  "2027-05-10",
  "2027-05-31",
  "2027-06-07",
  "2027-07-05",
  "2027-07-20",
  "2027-08-07",
  "2027-08-16",
  "2027-10-18",
  "2027-11-01",
  "2027-11-15",
  "2027-12-08",
  "2027-12-25"
];
assert(JSON.stringify(Calendario.listarFestivos(2027)) === JSON.stringify(esperados2027),
  "Festivos 2027: " + Calendario.listarFestivos(2027).join(", "));

var festivos2027 = Calendario.festivosDe(2027);
function utc(anio, mes, dia) { return Calendario.fechaUTC(anio, mes, dia); }
function dow(fecha) { return new Date(fecha).getUTCDay(); }

/* Jueves y viernes santo de 2027 no se trasladan. */
var pascua2027 = Calendario.domingoPascua(2027);
assert(dow(pascua2027) === 0, "Pascua 2027 debe ser domingo");
assert(dow(pascua2027 - 3 * 86400000) === 4, "Jueves Santo 2027");
assert(dow(pascua2027 - 2 * 86400000) === 5, "Viernes Santo 2027");
assert(festivos2027[pascua2027 - 3 * 86400000] && festivos2027[pascua2027 - 2 * 86400000],
  "2027 debe incluir jueves y viernes santo");
["2027-01-01", "2027-05-01", "2027-07-20", "2027-08-07", "2027-12-08", "2027-12-25"].forEach(function (iso) {
  var p = iso.split("-").map(Number);
  assert(festivos2027[utc(p[0], p[1], p[2])], "Falta el festivo fijo " + iso);
});

var corte = Calendario.minutosCorte("17:00");
var festivos2026 = Calendario.festivosDe(2026);
var lunes = utc(2026, 12, 14);
assert(Calendario.fechaVencimiento(lunes, 10 * 60, 3, festivos2026, corte) === utc(2026, 12, 17),
  "Lunes 10:00 vence el jueves");
assert(Calendario.fechaVencimiento(lunes, 18 * 60, 3, festivos2026, corte) === utc(2026, 12, 18),
  "Lunes 18:00 vence el viernes");
assert(Calendario.fechaVencimiento(lunes, null, 3, festivos2026, corte) === utc(2026, 12, 17),
  "Sin hora se asume antes de las 5:00 p. m.");
assert(Calendario.fechaVencimiento(utc(2026, 12, 12), 11 * 60, 3, festivos2026, corte) === utc(2026, 12, 17),
  "Sábado empieza el lunes y vence el jueves");
assert(Calendario.diasHabilesHasta(utc(2026, 12, 14), utc(2026, 12, 17), festivos2026) === 3,
  "De lunes a jueves hay 3 días hábiles");

function etiquetaRespondida(llegada, minutos, respuesta) {
  if (llegada == null || respuesta == null) return "contestadas";
  var vencimiento = Calendario.fechaVencimiento(llegada, minutos, 3, festivos2026, corte);
  return respuesta > vencimiento ? "contestadas vencidas" : "contestadas";
}

assert(etiquetaRespondida(lunes, 10 * 60, utc(2026, 12, 17)) === "contestadas",
  "Respuesta el mismo jueves del vencimiento es contestadas");
assert(etiquetaRespondida(lunes, 10 * 60, utc(2026, 12, 18)) === "contestadas vencidas",
  "Respuesta el viernes, con llegada el lunes a las 10:00, es contestadas vencidas");
assert(etiquetaRespondida(lunes, 18 * 60, utc(2026, 12, 18)) === "contestadas",
  "Llegada el lunes a las 18:00 vence el viernes; responder ese día es contestadas");
assert(etiquetaRespondida(lunes, 18 * 60, utc(2026, 12, 21)) === "contestadas vencidas",
  "Responder el lunes siguiente a un corte de las 18:00 es contestadas vencidas");
assert(etiquetaRespondida(lunes, 10 * 60, null) === "contestadas",
  "Sin fecha de respuesta queda en contestadas");
assert(Calendario.diasHabilesHasta(utc(2026, 12, 17), utc(2026, 12, 18), festivos2026) === 1,
  "Del jueves al viernes hay 1 día hábil de atraso");

if (fallos.length) {
  console.error(fallos.join("\n"));
  process.exit(1);
}
console.log("PRUEBAS CALENDARIO OK");
