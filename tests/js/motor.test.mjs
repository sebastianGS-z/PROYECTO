// Pruebas del motor del asistente (node --test tests/js/motor.test.mjs). Usan los datos reales publicados en data/publico/asistente.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const M = await import(path.join(raiz, "tablero/asistente/motor.js"));
const dir = path.join(raiz, "data/publico/asistente");
const leer = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
const base = leer("base.json");
// El directorio puede venir en un solo archivo (versión anterior) o por estado con un índice (versión nacional).
const indice = leer("compradores.json");
const compradores = indice.archivos ? { ...indice, empresas: Object.values(indice.archivos).flatMap((x) => leer(x.archivo).empresas) } : indice;
const D = { base, frutas: Object.fromEntries(base.frutas.map((f) => [f.clave, leer(`fruta_${f.clave}.json`)])), compradores };
const HOY = new Date(2026, 10, 27); // viernes 27 de noviembre de 2026

// ------------------------------------------------------------ 150 frases de productor: intención esperada
const FRASES = [
  ["a cuanto esta el limon", "precio_hoy"], ["¿A cuánto está el limón?", "precio_hoy"], ["a como esta la papaya", "precio_hoy"],
  ["cuanto pagan el platano", "precio_hoy"], ["precio del coco", "precio_hoy"], ["como anda el precio del mango", "precio_hoy"],
  ["cuanto se paga la guayaba hoy", "precio_hoy"], ["cotizacion del aguacate", "precio_hoy"], ["a cuanto la sandia", "precio_hoy"],
  ["precio de la guanabana", "precio_hoy"], ["presio del limon", "precio_hoy"], ["a cuanto esta el limón en guadalajara", "precio_hoy"],
  ["vendo o espero", "vender_o_esperar"], ["me conviene vender ahora o esperar", "vender_o_esperar"], ["vendo ya o me espero un mes", "vender_o_esperar"],
  ["conviene esperar con la papaya", "vender_o_esperar"], ["aguantar o vender el limon", "vender_o_esperar"], ["espero o vendo", "vender_o_esperar"],
  ["el proximo mes a cuanto va a estar", "pronostico"], ["va a subir el limon", "pronostico"], ["va a bajar la papaya", "pronostico"],
  ["pronostico del platano", "pronostico"], ["que va a pasar con el precio", "pronostico"], ["como va a estar el mes que entra", "pronostico"],
  ["a que central mando mi limon", "mejor_central"], ["donde me pagan mas la papaya", "mejor_central"], ["cual central conviene", "mejor_central"],
  ["a donde mando el platano", "mejor_central"], ["en que plaza pagan mejor", "mejor_central"], ["que central me conviene", "mejor_central"],
  ["donde vendo mi coco", "mejor_central"], ["mejor central para guayaba", "mejor_central"], ["precios en otras centrales", "precio_hoy"],
  ["quien compra coco", "compradores"], ["quien me compra el limon", "compradores"], ["compradores de papaya", "compradores"],
  ["necesito una empacadora", "compradores"], ["bodegas que compren platano", "compradores"], ["a quien le vendo mi tamarindo", "compradores"],
  ["telefonos de compradores", "compradores"], ["dame contactos de clientes", "compradores"], ["quien compra guanabana", "compradores"],
  ["comprador de aguacate en monterrey", "compradores"], ["con quien vendo la sandia", "compradores"],
  ["puedo exportar", "exportar"], ["quiero exportar aguacate", "exportar"], ["venderle a estados unidos", "exportar"],
  ["exportacion de limon", "exportar"], ["mandar mango al extranjero", "exportar"], ["vender a otros paises", "exportar"], ["exportar a europa", "exportar"],
  ["cual es el mejor mes", "temporada"], ["en que temporada se paga mejor", "temporada"], ["que meses conviene vender papaya", "temporada"],
  ["cuando se paga mejor el limon", "temporada"], ["en que mes vendo el mango", "temporada"],
  ["hay demanda de aguacate", "demanda"], ["cuanto compran de limon", "demanda"], ["hay compradores para la guayaba", "demanda"], ["se vende bien el coco", "demanda"],
  ["cuanto deja una hectarea", "ingreso_ha"], ["cuanto deja una hectárea de limón", "ingreso_ha"], ["rendimiento por hectarea de papaya", "ingreso_ha"],
  ["me conviene sembrar otro cultivo", "cambiar_cultivo"], ["que sembrar en lugar de limon", "cambiar_cultivo"], ["cambiar de cultivo", "cambiar_cultivo"],
  ["que tanto puede bajar el precio", "riesgo"], ["que riesgo hay", "riesgo"], ["quien es la competencia", "competencia"], ["de donde llega mas limon", "competencia"],
  ["cuanto se produce en mi municipio", "produccion"], ["afecta la lluvia al precio", "clima"], ["el calor sube el precio", "clima"], ["y si viene un huracan", "clima"],
  ["esta caro o barato el limon", "caro_barato"], ["esta barato el platano", "caro_barato"], ["cuanto le llega al productor", "margen"],
  ["cuanto se queda el coyote", "margen"], ["cuanto me queda a mi", "margen"], ["como ha cambiado el precio en los ultimos años", "historia"],
  ["ha acertado el pronostico", "aciertos"], ["le atina el pronostico", "aciertos"], ["por que creerle a estos numeros", "confianza"], ["de donde salen los datos", "confianza"],
  ["es confiable", "confianza"],
  ["quiero vender", "vender"], ["quiero vender limon", "vender"], ["tengo papaya para vender", "vender"], ["ofrecer mi cosecha", "vender"],
  ["hacer una oferta", "vender"], ["tengo cosecha lista", "vender"], ["quiero colocar mi platano", "vender"], ["vendo coco", "vender"],
  ["mis ofertas", "mis_ofertas"], ["como van mis ventas", "mis_ofertas"], ["historial", "mis_ofertas"], ["seguimiento de mi oferta", "mis_ofertas"],
  ["soy de armeria", "perfil"], ["me llamo Juan", "perfil"], ["siembro limon y papaya", "perfil"],
  ["ayuda", "ayuda"], ["que puedes hacer", "ayuda"], ["menu", "ayuda"], ["como funciona", "ayuda"],
  ["hola", "saludo"], ["buenas tardes", "saludo"], ["buenos dias", "saludo"], ["que tal", "saludo"],
  ["gracias", "gracias"], ["muy amable", "gracias"], ["borrar mis datos", "borrar"], ["borra mis datos por favor", "borrar"],
  ["k onda cuanto pagan el limon", "precio_hoy"], ["cuanto esta pagando la central", "precio_hoy"], ["precio de hoy del tamarindo", "precio_hoy"],
  ["como esta el precio de la papaya maradol", "precio_hoy"], ["a como estan pagando el platano macho", "precio_hoy"],
  ["subira el precio del limon el mes que entra", "pronostico"], ["donde pagan mas el aguacate", "mejor_central"],
  ["quien compra limon en tecoman", "compradores"], ["necesito clientes para mi papaya", "compradores"], ["exportar papaya a canada", "exportar"],
  ["cuando conviene vender la sandia", "temporada"], ["cuanto me queda despues del intermediario", "margen"], ["quiero vender mi papaya", "vender"],
  ["buen dia", "saludo"], ["instrucciones", "ayuda"], ["como va mi oferta", "mis_ofertas"], ["opciones", "ayuda"],
];
// Ofertas completas: el motor debe reconocerlas como venta aunque traigan otras palabras.
const OFERTAS = [
  ["tengo 8 toneladas de limon #5 para el lunes en tecoman", { fruta: "limon", kg: 8000, calibre: "5", municipio: "Tecomán", fecha: "2026-11-30" }],
  ["tengo ocho toneladas de limón número 5 para el lunes", { fruta: "limon", kg: 8000, calibre: "5", fecha: "2026-11-30" }],
  ["vendo 500 kilos de papaya maradol mañana", { fruta: "papaya", kg: 500, variedad: "maradol", fecha: "2026-11-28" }],
  ["tengo 20 toneladas de platano macho en armeria", { fruta: "platano", kg: 20000, variedad: "macho", municipio: "Armería" }],
  ["traigo 3 mil piezas de coco para el viernes", { fruta: "coco", piezas: 3000, fecha: "2026-12-04" }],
  ["tengo 200 cajas de mango ataulfo de 20 kilos cada caja", { fruta: "mango", cajas: 200, kg_por_caja: 20, variedad: "ataulfo" }],
  ["tengo tonelada y media de tamarindo", { fruta: "tamarindo", kg: 1500 }],
  ["ofrezco 12 toneladas de limon a 15 pesos el kilo", { fruta: "limon", kg: 12000, precio: 15 }],
  ["tengo 2 toneladas de guayaba en coquimatlan para la proxima semana", { fruta: "guayaba", kg: 2000, municipio: "Coquimatlán", fecha: "2026-12-04" }],
  ["tengo 5 toneladas de aguacate hass", { fruta: "aguacate", kg: 5000, variedad: "hass" }],
  ["tengo 10 toneladas de sandia en ixtlahuacan para el 5 de diciembre", { fruta: "sandia", kg: 10000, municipio: "Ixtlahuacán", fecha: "2026-12-05" }],
  ["vendo 300 kg de guanabana en 3 dias", { fruta: "guanabana", kg: 300, fecha: "2026-11-30" }],
  ["tengo 8 toneladas de limon de segunda puesto en guadalajara", { fruta: "limon", kg: 8000, calidad: "segunda", entrega: "destino" }],
  ["tengo 4 toneladas de papaya en huerta", { fruta: "papaya", kg: 4000, entrega: "huerta" }],
  ["tengo 6 tons de limon para hoy", { fruta: "limon", kg: 6000, fecha: "2026-11-27" }],
  ["tengo cincuenta toneladas de limon", { fruta: "limon", kg: 50000 }],
  ["tengo 1,500 kilos de limon", { fruta: "limon", kg: 1500 }],
  ["tengo 7.5 toneladas de platano dominico", { fruta: "platano", kg: 7500, variedad: "dominico" }],
  ["tengo 9 toneladas de lemon", { fruta: "limon", kg: 9000 }],
  ["tengo 3 toneladas de papalla", { fruta: "papaya", kg: 3000 }],
  ["tengo 2 toneladas de platano para pasado mañana", { fruta: "platano", kg: 2000, fecha: "2026-11-29" }],
  ["vendo 100 cajas de limon", { fruta: "limon", cajas: 100 }],
  ["tengo 25 toneladas de limon en tecoman para el 2/12", { fruta: "limon", kg: 25000, municipio: "Tecomán", fecha: "2026-12-02" }],
  ["tengo 1 tonelada de coco pelado", { fruta: "coco", kg: 1000 }],
  ["tengo 40 toneladas de limon y lo llevo a la central", { fruta: "limon", kg: 40000, entrega: "destino" }],
];

test("reconoce la intención de 120 frases de productor (≥ 95 %)", () => {
  const fallos = FRASES.filter(([f, esperado]) => {
    const it = M.intencion(f);
    const ex = M.extraer(f, base, HOY);
    const efectivo = (ex.kg || ex.cajas || ex.piezas) && ex.fruta && !["precio_hoy", "vender_o_esperar", "pronostico", "mejor_central"].includes(it) ? "vender" : it;
    return efectivo !== esperado;
  });
  assert.ok(FRASES.length >= 120, `hay ${FRASES.length} frases`);
  assert.ok(fallos.length / FRASES.length <= 0.05, `fallan ${fallos.length}: ${JSON.stringify(fallos)}`);
});

test("extrae fruta, cantidad, precio, municipio y fecha de 25 ofertas", () => {
  for (const [frase, esperado] of OFERTAS) {
    const ex = M.extraer(frase, base, HOY);
    for (const [k, v] of Object.entries(esperado)) assert.deepEqual(ex[k], v, `${frase} → ${k}: ${ex[k]} ≠ ${v}`);
    const r = M.responder(D, {}, frase, HOY);
    assert.ok(r.length && r[r.length - 1].texto, frase);
  }
});

test("los números escritos con letra se convierten a cifras", () => {
  assert.equal(M.numerosALetra("ocho toneladas"), "8 toneladas");
  assert.equal(M.numerosALetra("dos mil kilos"), "2000 kilos");
  assert.equal(M.numerosALetra("veinte toneladas y media"), "20.5 toneladas");
  assert.equal(M.numerosALetra("una tonelada"), "1 tonelada");
  assert.equal(M.numerosALetra("quiero una oferta"), "quiero una oferta");
});

test("fechas relativas y por día de la semana", () => {
  assert.equal(M.fecha("manana", HOY), "2026-11-28");
  assert.equal(M.fecha("el lunes", HOY), "2026-11-30");
  assert.equal(M.fecha("el viernes", HOY), "2026-12-04"); // hoy es viernes: el próximo
  assert.equal(M.fecha("el 3 de enero", HOY), "2027-01-03");
  assert.equal(M.fecha("sin fecha", HOY), null);
});

// ------------------------------------------------------------ garantía de cifras
const numerosDe = (obj) => {
  const s = new Set();
  const visita = (x) => { if (typeof x === "number") { s.add(Math.abs(x).toFixed(2)); s.add(String(Math.round(x))); } else if (x && typeof x === "object") Object.values(x).forEach(visita); else if (typeof x === "string") (x.match(/\d+(?:\.\d+)?/g) || []).forEach((n) => { s.add(Number(n).toFixed(2)); s.add(String(Math.round(Number(n)))); }); };
  visita(obj);
  return s;
};

test("toda cifra de precio que dice el asistente existe en los datos del observatorio", () => {
  const consultas = ["a cuanto esta el limon", "precio de la papaya", "a que central mando mi platano", "vendo o espero el limon", "pronostico del aguacate",
    "puedo exportar aguacate", "hay demanda de guayaba", "esta caro el limon", "cuanto le llega al productor de papaya", "precio del coco", "precio de la sandia"];
  for (const q of consultas) {
    const est = { perfil: { municipio: "Tecomán" } };
    const msgs = M.responder(D, est, q, HOY);
    const fruta = est.fruta;
    const permitidos = numerosDe([D.frutas[fruta], base.municipios.find((m) => m.nombre === "Tecomán").km]);
    for (const m of msgs) {
      const precios = (m.texto.match(/\d[\d,]*\.\d{2}/g) || []).map((x) => x.replace(/,/g, ""));
      for (const p of precios) assert.ok(permitidos.has(Number(p).toFixed(2)), `"${q}": ${p} no aparece en los datos`);
    }
  }
});

// ------------------------------------------------------------ venta completa
test("una venta recorre los 8 estados y no permite saltos", () => {
  const est = {};
  M.responder(D, est, "soy de Tecomán", HOY);
  M.responder(D, est, "tengo 8 toneladas de limon #5 para el lunes", HOY);
  M.responder(D, est, "en huerta", HOY);
  M.responder(D, est, "que propongan", HOY);
  const r = M.responder(D, est, "si", HOY);
  const o = est.ofertas[0];
  assert.equal(o.estado, "lista");
  const c = r[0].tarjetas.lista.find((x) => x.tel);
  assert.ok(c, "hay al menos un comprador con teléfono");
  assert.throws(() => M.cambiarEstado(o, "cobrada"), /No se puede/);
  const a = M.accion(D, est, { tipo: "contactar", oferta: o.id, comprador: c.id, canal: "whatsapp" }, HOY);
  assert.match(a.abrir, /^https:\/\/wa\.me\/52\d{10}\?text=/);
  assert.match(decodeURIComponent(a.abrir), /8 toneladas de limón #5/);
  M.accion(D, est, { tipo: "anotar", oferta: o.id, comprador: c.id }, HOY);
  const ev = M.responder(D, est, "ofrece 9 pesos el kilo", HOY);
  assert.match(ev[0].texto, /\$9\.00/);
  M.accion(D, est, { tipo: "aceptar", oferta: o.id, comprador: c.id }, HOY);
  assert.equal(est.ofertas[0].trato.total, 72000);
  M.accion(D, est, { tipo: "entrega", oferta: o.id }, HOY);
  M.responder(D, est, "7800", HOY);
  M.accion(D, est, { tipo: "cobro", oferta: o.id }, HOY);
  const fin = M.responder(D, est, "70200", HOY);
  assert.match(fin[0].texto, /Venta cerrada/);
  assert.deepEqual(est.ofertas[0].historial.map((h) => h.estado), ["borrador", "lista", "contactando", "negociando", "acordada", "entregada", "cobrada", "cerrada"]);
  assert.match(M.documentoAcuerdo(D, est, est.ofertas[0]), /Acuerdo de compraventa/);
});

test("cancelar a mitad del flujo no guarda nada y un comprador que no quiso baja en la lista", () => {
  const est = {};
  M.responder(D, est, "quiero vender limon", HOY);
  M.responder(D, est, "cancelar", HOY);
  assert.equal(est.ofertas.length, 0);
  assert.equal(est.flujo, null);
  const o = M.nuevaOferta({ fruta: "limon", kg: 1000, municipio: "Tecomán" }, HOY);
  const primero = M.compradoresSugeridos(D, est, o)[0];
  est.ofertas = [{ ...o, contactos: [{ comprador_id: primero.id, respuesta: "no_interesa" }] }];
  assert.notEqual(M.compradoresSugeridos(D, est, o)[0].id, primero.id);
});

test("los compradores sugeridos son empresas con contacto y fuente DENUE", () => {
  const lista = M.compradoresSugeridos(D, { perfil: { municipio: "Tecomán" } }, { fruta: "coco" }, 10);
  assert.equal(lista.length, 10);
  for (const c of lista) assert.ok(c.tel || c.correo, c.nombre);
  assert.match(D.compradores.fuente, /DENUE/);
});

test("el precio sugerido usa referencias reales y el rango en huerta es menor que el mayoreo", () => {
  const s = M.sugerirPrecio(D, { perfil: { municipio: "Tecomán" } }, { fruta: "limon", calibre: "5", entrega: "huerta" });
  assert.ok(s.precio_central > 0 && s.huerta[1] <= s.precio_central && s.huerta[0] < s.huerta[1]);
  assert.ok(D.frutas.limon.hoy.some((h) => h.precio === s.precio_central));
});

// ------------------------------------------------------------ semáforo, voz y contacto (versión para gente de campo)
const COLORES = ["verde", "amarillo", "rojo"];

test("las respuestas principales traen semáforo verde, amarillo o rojo coherente con los datos", () => {
  for (const q of ["a cuanto esta el limon", "vendo o espero el limon", "pronostico de la papaya", "esta caro el platano", "puedo exportar aguacate", "a que central mando mi papaya", "hay demanda de guayaba"]) {
    const est = { perfil: { municipio: "Tecomán" } };
    const m = M.responder(D, est, q, HOY).find((x) => x.semaforo);
    assert.ok(m, `"${q}" sin semáforo`);
    assert.ok(COLORES.includes(m.semaforo.color) && m.semaforo.titulo, q);
  }
  // precio: el color sigue al percentil histórico de la señal
  const s = D.frutas.limon.senales.find((x) => /Guadalajara/.test(x.central));
  const esperado = s.percentil >= 60 ? "verde" : s.percentil <= 40 ? "rojo" : "amarillo";
  assert.equal(M.precioHoy(D, { perfil: { municipio: "Tecomán" } }, "limon").semaforo.color, esperado);
  // exportación: prima ≥ 20 % es verde
  const e = D.frutas.aguacate.exportacion;
  assert.equal(M.responder(D, {}, "puedo exportar aguacate", HOY).find((x) => x.semaforo).semaforo.color, e.prima_exportacion_pct >= 20 ? "verde" : e.prima_exportacion_pct < 0 ? "rojo" : "amarillo");
});

test("una contraoferta baja se pinta en rojo y una alta en verde", () => {
  const est = { perfil: { municipio: "Tecomán" } };
  const o = { fruta: "limon", calibre: "5", entrega: "huerta" };
  const s = M.sugerirPrecio(D, est, o);
  assert.equal(M.evaluarPropuesta(D, est, o, s.huerta[0] * 0.5).semaforo.color, "rojo");
  assert.equal(M.evaluarPropuesta(D, est, o, s.huerta[1] * 1.2).semaforo.color, "verde");
  assert.equal(M.evaluarPropuesta(D, est, o, (s.huerta[0] + s.huerta[1]) / 2).semaforo.color, "amarillo");
});

test("los precios de la lista llevan color frente a la central de referencia", () => {
  const m = M.precioHoy(D, { perfil: { municipio: "Tecomán" } }, "limon");
  assert.match(m.texto, /\{\{(v|r|a)\|/);
});

test("texto para voz: sin marcas, con pesos y por ciento dichos en palabras", () => {
  const v = M.paraVoz({ voz: "**Limón**: {{v|21.67}} MXN/kg, +5 % · Guadalajara ~260 km" });
  assert.doesNotMatch(v, /\*\*|\{\{|•|·|MXN/);
  assert.match(v, /21 pesos con 67/);
  assert.match(v, /por ciento/);
  assert.match(v, /kilómetros/);
  // Sin frase propia se lee solo lo esencial: el encabezado, sin listas ni paréntesis.
  const e = M.paraVoz({ texto: "**Limón**: {{v|21.67}} MXN/kg (SNIIM, mayoreo)\n• Guadalajara ~260 km\n• Colima ~40 km" });
  assert.equal(e, "Limón: 21 pesos con 67 el kilo.");
  assert.equal(M.paraVoz({ texto: "largo", voz: "corto" }), "corto");
  const r = M.precioHoy(D, { perfil: { municipio: "Tecomán" } }, "limon");
  assert.ok(r.voz && r.voz.length < 400, "el precio trae un resumen corto para leer en voz alta");
});

test("contacto: número y correo visibles y enlaces reales de WhatsApp, llamada y correo", () => {
  const c = D.compradores.empresas.find((x) => x.tel && x.correo);
  const e = M.enlacesContacto(D, { perfil: { municipio: "Tecomán" } }, { fruta: "limon", kg: 8000, fecha: "2026-11-30", entrega: "huerta" }, c);
  assert.match(e.telefono_visible, /^\d{3} \d{3} \d{4}$/);
  assert.equal(e.correo_visible, c.correo);
  assert.equal(e.llamar, `tel:+52${c.tel}`);
  assert.match(e.whatsapp, /^https:\/\/wa\.me\/52\d{10}\?text=/);
  assert.match(e.correo, /^mailto:.+\?subject=.+&body=/);
});

test("si el productor cambia de tema mientras anota una respuesta, el chat no se atora", () => {
  const est = { perfil: { municipio: "Tecomán" } };
  M.responder(D, est, "tengo 8 toneladas de limon para el lunes", HOY);
  M.responder(D, est, "en huerta", HOY);
  M.responder(D, est, "que propongan", HOY);
  const r = M.responder(D, est, "si", HOY);
  const o = est.ofertas[0];
  const c = r[0].tarjetas.lista.find((x) => x.tel);
  M.accion(D, est, { tipo: "contactar", oferta: o.id, comprador: c.id, canal: "whatsapp", soloRegistrar: true }, HOY);
  const a = M.accion(D, est, { tipo: "anotar", oferta: o.id, comprador: c.id }, HOY);
  assert.equal(a.mensajes[0].escribir, undefined, "no deja texto a medias en la caja");
  const p = M.responder(D, est, "a cuanto esta el limon", HOY);
  assert.match(p[0].texto, /precios del/);
  assert.equal(est.flujo, null);
  // y sigue pudiendo anotar después
  M.accion(D, est, { tipo: "anotar", oferta: o.id, comprador: c.id }, HOY);
  assert.match(M.responder(D, est, "me ofrecio 10 pesos", HOY)[0].texto, /\$10\.00/);
});

// ------------------------------------------------------------ todo el país
// Base sintética con municipios de varios estados (los de Colima conservan su nombre); no depende de la descarga del DENUE.
const colimaMun = base.municipios.filter((m) => !m.estado || m.estado === "Colima").map((m, i) => ({ ...m, estado: "Colima", cve: m.cve || `060${String(i + 1).padStart(2, "0")}`, n: m.n || 100 }));
const NAC = { ...D, base: { ...base,
  municipios: [...colimaMun,
    { cve: "16006", nombre: "Apatzingán", clave: "apatzingan", estado: "Michoacán", lat: 19.088, lon: -102.351, n: 9000 },
    { cve: "16102", nombre: "Uruapan", clave: "uruapan", estado: "Michoacán", lat: 19.411, lon: -102.052, n: 20000 },
    { cve: "08037", nombre: "Juárez", clave: "juarez", estado: "Chihuahua", lat: 31.69, lon: -106.42, n: 50000 },
    { cve: "19031", nombre: "Juárez", clave: "juarez", estado: "Nuevo León", lat: 25.65, lon: -100.09, n: 8000 }],
  estados: [{ clave: "06", nombre: "Colima", lat: 19.1, lon: -103.8 }, { clave: "16", nombre: "Michoacán", lat: 19.5, lon: -101.8 },
    { clave: "08", nombre: "Chihuahua", lat: 28.6, lon: -106.1 }, { clave: "19", nombre: "Nuevo León", lat: 25.7, lon: -100.3 }] } };

test("ubica productores de cualquier estado y calcula distancias a las centrales", () => {
  const e1 = {};
  M.responder(NAC, e1, "soy de Apatzingán, Michoacán", HOY);
  assert.equal(e1.perfil.municipio, "Apatzingán");
  assert.equal(e1.perfil.estado, "Michoacán");
  const r = M.precioHoy(NAC, e1, "limon");
  assert.match(r.texto, /Más cerca de Apatzingán/);
  const morelia = NAC.base.centrales.find((c) => /Morelia/.test(c.nombre));
  const gdl = NAC.base.centrales.find((c) => c.id === "140");
  assert.ok(M.kmA(NAC, e1, morelia.id) < M.kmA(NAC, e1, gdl.id) + 200);
  // mismo nombre en dos estados: gana el que se menciona
  const e2 = {};
  M.responder(NAC, e2, "soy de juarez nuevo leon", HOY);
  assert.equal(e2.perfil.municipio_cve, "19031");
  // solo el estado: se usa el centro del estado
  const e3 = {};
  M.responder(NAC, e3, "soy de michoacan", HOY);
  assert.equal(e3.perfil.estado, "Michoacán");
  assert.equal(e3.perfil.municipio, undefined);
  assert.ok(M.kmA(NAC, e3, morelia.id) < 150);
  // Colima sigue tolerando faltas
  const e4 = {};
  M.responder(NAC, e4, "soy de tecoman", HOY);
  assert.equal(e4.perfil.municipio, "Tecomán");
  assert.equal(e4.perfil.estado, "Colima");
  // una variedad de fruta no se confunde con un estado
  const e5 = {};
  M.responder(NAC, e5, "soy de tecoman y siembro platano tabasco", HOY);
  assert.equal(e5.perfil.municipio, "Tecomán");
  // una palabra cualquiera no se confunde con un municipio de otro estado
  assert.equal(M.extraer("tengo limon de primera", NAC.base, HOY).municipio, undefined);
});

test("el precio sugerido usa el precio al productor del estado del productor (SIAP)", () => {
  const e = { perfil: { municipio: "Apatzingán", municipio_cve: "16006", estado: "Michoacán" } };
  const F = { ...NAC.frutas.limon, rural_estados: { Michoacán: { anio: 2025, precio_kg: 7.5, vol_t: 1000 } } };
  const N2 = { ...NAC, frutas: { ...NAC.frutas, limon: F } };
  const s = M.sugerirPrecio(N2, e, { fruta: "limon", entrega: "huerta" });
  assert.equal(s.rural.precio_kg, 7.5);
  assert.match(M.textoPrecioSugerido(N2, e, { fruta: "limon", entrega: "huerta" }, s), /Michoacán.+7\.50/);
});

test("voz: cada respuesta se lee corta, solo lo esencial y sin marcas de pantalla", () => {
  const est = { perfil: { municipio: "Tecomán" } };
  const turnos = FRASES.map(([f]) => M.responder(D, {}, f, HOY));
  for (const f of ["tengo ocho toneladas de limón número 5 para el lunes", "en huerta", "que propongan", "si", "mis ofertas", "quien compra coco"]) turnos.push(M.responder(D, est, f, HOY));
  for (const ms of turnos) {
    const v = M.vozMensajes(ms);
    assert.ok(v.length > 0, `sin voz: ${JSON.stringify(ms[0].texto).slice(0, 80)}`);
    assert.ok(v.length <= M.MAX_VOZ + 80, `voz larga (${v.length}): ${v}`);
    assert.doesNotMatch(v, /\*\*|\{\{|•|MXN|\bpesos pesos\b|\n/, v);
    for (const m of ms) if (m.tarjetas) assert.equal(typeof m.voz, "string", "las tarjetas se ven, no se leen: el mensaje trae su frase hablada");
  }
  assert.equal(M.hablarPesos(21.67), "21 pesos con 67");
  assert.equal(M.hablarPesos(35), "35 pesos");
  assert.equal(M.hablarPesos(470.5), "471 pesos");
  assert.equal(M.recortarVoz("Uno. Dos. " + "x".repeat(300), 20), "Uno. Dos.");
});

test("exportación: se ofrecen como opción los países que sí compran a México, y se dice cuando no hay registro", () => {
  const op = M.responder(D, {}, "puedo exportar limon", HOY);
  assert.match(op[0].texto, /opciones.+Estados Unidos/s);
  assert.ok(op[0].botones.some((b) => /Exportar a /.test(b.texto)));
  const si = M.responder(D, {}, "quiero mandar papaya a Canadá", HOY)[0];
  assert.match(si.texto, /Sí: Canadá sí compra papaya de México/);
  assert.match(si.texto, /opción\*\*, no una venta segura/);
  assert.match(si.texto, /inspection\.canada\.ca/); // portal oficial del país
  assert.match(si.texto, /SENASICA/);
  const no = M.responder(D, {}, "exportar coco a rusia", HOY)[0];
  assert.match(no.texto, /No encontré compras de coco de México en Rusia/);
  assert.match(no.texto, /no quiere decir que esté prohibido/i);
  const eu = M.responder(D, {}, "vender aguacate en europa", HOY)[0];
  assert.match(eu.texto, /países de Europa/);
  for (const m of [op[0], si, no, eu]) assert.doesNotMatch(M.paraVoz(m), /\[|\]\(|https?:/, "la voz no lee enlaces");
});

test("centrales activas sin precio SNIIM: se ubican, no se inventa precio y sirven para buscar compradores", () => {
  const extra = base.centrales.filter((c) => c.sniim === false);
  assert.ok(extra.length >= 10);
  const r = M.responder(D, {}, "a como esta el limon en Mexicali", HOY)[0];
  assert.match(r.texto, /SNIIM no publica precios de Central de Abastos de Mexicali/);
  assert.match(r.texto, /no sé cuánto pagan/);
  const c = M.responder(D, {}, "quien compra papaya en Los Mochis", HOY)[0];
  assert.ok(c.tarjetas.lista.slice(0, 3).every((x) => x.municipio === "Ahome"), "primero los compradores de La Yarda");
});

// ------------------------------------------------------------ venta directa con el equipo (AGROCOL)
function ofertaLista() {
  const est = {};
  M.responder(D, est, "soy de Tecomán", HOY);
  M.responder(D, est, "tengo 2 toneladas de papaya para el lunes", HOY);
  M.responder(D, est, "en huerta", HOY);
  M.responder(D, est, "que propongan", HOY);
  const r = M.responder(D, est, "si", HOY);
  return { est, r, o: est.ofertas[0] };
}

test("al guardar una oferta aparece el botón para que el equipo la venda", () => {
  const { r, o } = ofertaLista();
  const b = r[0].botones.find((x) => x.texto === "Que el equipo me la venda");
  assert.deepEqual(b.accion, { tipo: "vender_equipo", oferta: o.id });
});

test("sin WhatsApp del equipo no se abre ningún contacto y se manda a Vender directo", () => {
  const { est, o } = ofertaLista();
  const a = M.accion({ ...D, whatsapp_equipo: "" }, est, { tipo: "vender_equipo", oferta: o.id }, HOY);
  assert.equal(a.abrir, undefined);
  assert.match(a.mensajes[0].texto, /Vender directo/);
  assert.equal(est.ofertas[0].estado, "lista");
  assert.equal(M.accion(D, est, a.mensajes[0].botones[0].accion, HOY).abrir, "directo.html");
});

test("con WhatsApp del equipo se abre el mensaje con la oferta y pasa a contactando", () => {
  const { est, o } = ofertaLista();
  const a = M.accion({ ...D, whatsapp_equipo: "312 000 0000" }, est, { tipo: "vender_equipo", oferta: o.id }, HOY);
  assert.match(a.abrir, /^https:\/\/wa\.me\/523120000000\?text=/);
  assert.match(decodeURIComponent(a.abrir), /AGROCOL/);
  assert.match(decodeURIComponent(a.abrir), /Papaya/);
  assert.equal(est.ofertas[0].estado, "contactando");
});

test("un comprador que quiere surtirse va al formulario de pedido", () => {
  for (const q of ["quiero comprar papaya para mi restaurante", "necesito comprar fruta", "busco proveedor de platano"]) {
    assert.equal(M.intencion(q), "comprar_directo", q);
  }
  const r = M.responder(D, {}, "quiero comprar papaya", HOY);
  const b = r[0].botones.find((x) => x.texto === "Hacer pedido");
  assert.deepEqual(b.accion, { tipo: "pedido_directo", fruta: "papaya", estado: null });
  const a = M.accion(D, {}, b.accion, HOY);
  assert.equal(a.abrir, "directo.html?vista=comprador&fruta=papaya");
  const sinFruta = M.responder(D, {}, "necesito comprar fruta", HOY);
  assert.equal(M.accion(D, {}, sinFruta[0].botones[0].accion, HOY).abrir, "directo.html?vista=comprador");
  // Si el asistente ya sabe su estado, el formulario abre en él.
  const enJalisco = M.responder(D, { perfil: { estado: "Jalisco" } }, "quiero comprar mango", HOY);
  assert.equal(M.accion(D, {}, enJalisco[0].botones[0].accion, HOY).abrir, "directo.html?vista=comprador&fruta=mango&estado=Jalisco");
});
