// Pruebas de las frutas nuevas (todas las que tienen datos reales), el historial del productor y el razonamiento de la IA
// (node --test tests/js/frutas_historial.test.mjs). Usan los datos publicados en data/publico/asistente.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const M = await import(path.join(raiz, "tablero/asistente/motor.js"));
const IA = await import(path.join(raiz, "tablero/asistente/ia.js"));
const W = await import(path.join(raiz, "servidor/asistente-ia/src/index.js"));
const dir = path.join(raiz, "data/publico/asistente");
const leer = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
const base = leer("base.json");
const indice = leer("compradores.json");
const D = { base, frutas: Object.fromEntries(base.frutas.map((f) => [f.clave, leer(`fruta_${f.clave}.json`)])),
  compradores: { ...indice, empresas: Object.values(indice.archivos).flatMap((x) => leer(x.archivo).empresas) } };
const HOY = new Date(2026, 10, 27);
const NUEVAS = base.frutas.filter((f) => f.ampliada);
const conPrecio = (k) => (D.frutas[k].hoy || []).length > 0;
const conv = (ps, est = { perfil: { municipio: "Tecomán" } }) => { let r; for (const q of ps) r = M.responder(D, est, q, HOY); return { est, r, t: r.map((m) => m.texto || "").join(" ") }; };

// ---------------------------------------------------------------- reconocimiento
test("frutas nuevas: hay más de 40, ninguna vacía, y se reconocen por nombre, plural y cada sinónimo (sin confundirse con otra)", () => {
  assert.ok(NUEVAS.length >= 40, String(NUEVAS.length));
  const fallas = [];
  for (const f of NUEVAS) {
    for (const s of f.sinonimos) {
      const n = M.frutasNombradas(base, M.normalizar(`tengo ${s} para vender`));
      if (n.length !== 1 || n[0] !== f.clave) fallas.push(`${f.clave} «${s}» → ${n.join(",")}`);
    }
  }
  assert.deepEqual(fallas, []);
});

test("frutas nuevas: palabras comunes no se leen como fruta (fresca, cerveza, zapato, mano, mañana, certeza)", () => {
  for (const t of ["tengo fruta fresca", "me tomé una cerveza", "se me rompió el zapato", "falta mano de obra", "mañana le hablo", "no tengo certeza",
    "a como esta el clima", "mi madrina vende", "caramba que caro", "el platino sube", "ganada la apuesta"]) {
    assert.deepEqual(M.frutasNombradas(base, M.normalizar(t)), [], t);
  }
});

test("frutas nuevas: el nombre exacto de una gana a la falta de ortografía de otra (pitaya no es pitahaya; lima no es limón)", () => {
  assert.deepEqual(M.frutasNombradas(base, M.normalizar("a como esta la pitaya")), ["pitaya"]);
  assert.deepEqual(M.frutasNombradas(base, M.normalizar("a como esta la pitahaya")), ["pitahaya"]);
  assert.deepEqual(M.frutasNombradas(base, M.normalizar("tengo limas")), ["lima"]);
  assert.deepEqual(M.frutasNombradas(base, M.normalizar("tengo limones")), ["limon"]);
  assert.deepEqual(M.frutasNombradas(base, M.normalizar("tengo naranjas y mandarinas")).sort(), ["mandarina", "naranja"]);
  // faltas de ortografía en nombres largos siguen funcionando
  assert.deepEqual(M.frutasNombradas(base, M.normalizar("a como esta la mandarna")), ["mandarina"]);
  assert.deepEqual(M.frutasNombradas(base, M.normalizar("precio de la sarzamora")), ["zarzamora"]);
});

test("frutas nuevas: emojis e inglés", () => {
  assert.equal(M.extraer("🍍 precio", base).fruta, "pina");
  assert.equal(M.extraer("🍇💲", base).fruta, "uva");
  assert.match(M.deIngles("how much are peaches?"), /durazno/);
  assert.match(M.deIngles("I want to sell 3 tons of strawberries"), /quiero vender 3 toneladas de fresa/);
});

// ---------------------------------------------------------------- precio y lo que no hay
test("frutas nuevas con precio: precio de hoy de las centrales; sin precio: lo dice claro y da lo del SIAP", () => {
  for (const f of NUEVAS) {
    const { t } = conv([`a como esta ${f.nombre.toLowerCase()}`]);
    if (conPrecio(f.clave)) assert.match(t, /precios del \S+ \d+ de /, f.clave);
    else {
      assert.match(t, /no cotiza .* en ninguna central/, f.clave);
      assert.match(t, /SIAP \d{4}/, f.clave);
      assert.ok(!/MXN\/kg\*\* \(~/.test(t), `${f.clave}: no debe inventar un precio de mayoreo`);
    }
  }
});

test("frutas nuevas: pronóstico, vender o esperar y exportación dicen que no hay datos (no inventan)", () => {
  for (const f of NUEVAS) {
    const n = f.nombre.toLowerCase();
    assert.match(conv([`vendo o espero ${n}`]).t, /No hay pronóstico/, f.clave);
    assert.match(conv([`pronostico de ${n}`]).t, /No hay pronóstico/, f.clave);
    assert.match(conv([`puedo exportar ${n}`]).t, /no tengo datos de exportación/i, f.clave);
  }
});

test("frutas nuevas: oferta completa con candado de precio y referencia de la misma fruta", () => {
  for (const f of NUEVAS) {
    const est = { perfil: { municipio: "Tecomán" } };
    const { t } = conv([`tengo 5 toneladas de ${f.nombre.toLowerCase()} en huerta para el viernes`], est);
    assert.equal(est.flujo.borrador.fruta, f.clave, f.clave);
    assert.equal(est.flujo.paso, "precio", f.clave);
    if (conPrecio(f.clave)) assert.ok(M.esDeLaFruta(D, f.clave, est.flujo.sugerido.variante), `${f.clave}: la referencia es de otra fruta`);
    else assert.match(t, /Todavía no tengo precio de referencia/, f.clave);
    const r = conv(["a 12 pesos", "si"], est);
    assert.ok(est.ofertas.some((o) => o.fruta === f.clave && o.precio === 12), `${f.clave}: ${r.t.slice(0, 120)}`);
  }
});

test("frutas nuevas: una oferta evaluada en huerta se compara con el precio de campo del SIAP", () => {
  const { r } = conv(["me ofrecen 3 pesos por la naranja en huerta, lo acepto?"]);
  assert.match(r[0].texto, /SIAP \d{4} registró/);
  assert.equal(r[0].semaforo.color, "rojo");
});

test("frutas nuevas: cambio de fruta a media oferta, de nueva a vieja y de vieja a nueva", () => {
  for (const [a, b] of [["limon", "naranja"], ["naranja", "limon"], ["fresa", "zarzamora"], ["pina", "papaya"], ["maracuya", "mango"]]) {
    const est = { perfil: { municipio: "Tecomán" } };
    conv([`tengo 3 toneladas de ${M.nombreFruta(D, a).toLowerCase()} en huerta para el lunes`], est);
    conv([`no es ${M.nombreFruta(D, a).toLowerCase()}, es ${M.nombreFruta(D, b).toLowerCase()}`], est);
    assert.equal(est.flujo.borrador.fruta, b, `${a}→${b}`);
    // ya tenía precio de referencia de la fruta vieja: se vuelve a preguntar la cantidad, con la anterior como sugerencia
    assert.equal(est.flujo.paso, "cantidad", `${a}→${b}`);
    assert.equal((est.flujo.borrador.sugerido || {}).kg, 3000, `${a}→${b}: la cantidad dicha queda sugerida`);
  }
});

// ---------------------------------------------------------------- historial
const conOfertas = () => {
  const est = { perfil: { municipio: "Tecomán" } };
  conv(["tengo 5 toneladas de limon en huerta para el viernes", "a 9 pesos", "si"], est);
  conv(["tengo 2 toneladas de naranja en huerta para el lunes", "a 6", "si"], est);
  conv(["tengo 1 tonelada de limon en huerta para el martes", "a 12", "si"], est);
  est.ofertas[0] = { ...est.ofertas[0], estado: "acordada", trato: { comprador: "Empacadora del Valle", precio: 10.5, total: 52500 } };
  return est;
};

test("historial: '¿cuántas veces he vendido?' sin ofertas no inventa nada", () => {
  const { r } = conv(["¿cuántas veces he vendido?"]);
  assert.match(r[0].texto, /Todavía no tiene ninguna venta ni oferta anotada/);
  assert.ok(!r[0].tarjetas);
});

test("historial: resumen por fruta, toneladas, tratos, fechas, precio pedido contra la referencia y botones", () => {
  const est = conOfertas();
  const { r } = conv(["¿cuántas veces he vendido?"], est);
  const m = r[0];
  assert.match(m.texto, /\*\*3 ofertas\*\* anotadas: 1 con trato registrado, 2 en curso/);
  assert.match(m.texto, /\*\*Limón\*\*: 2 ofertas, 6 t ofrecidas; 1 con trato \(5 t\); pidió de \$9\.00 a \$12\.00; mejor trato: \*\*\$10\.50\*\*/);
  assert.match(m.texto, /en huerta lo normal es/);
  assert.match(m.texto, /\*\*Naranja\*\*: 1 oferta, 2 t/);
  assert.match(m.texto, /SIAP\)/); // la naranja se compara con el precio de campo
  assert.equal(m.tarjetas.tipo, "ofertas");
  assert.equal(m.tarjetas.lista.length, 3);
  assert.deepEqual(m.botones.map((b) => b.texto), ["Ver todas mis ofertas", "Repetir la última oferta", "Nueva oferta"]);
  assert.match(m.voz, /3 ofertas anotadas/);
});

test("historial: por fruta, mejor precio y 'comprado' se aclara con criterio", () => {
  const est = conOfertas();
  const limon = conv(["¿cuánto he vendido de limón?"], est).r[0];
  assert.match(limon.texto, /Su historial del limón/);
  assert.ok(!/Naranja/.test(limon.texto));
  const mejor = conv(["¿cuál fue mi mejor precio?"], est).r[0];
  assert.match(mejor.texto, /Su mejor precio con trato registrado: \$10\.50 por kilo\*\* de limón/);
  const compre = conv(["¿cuántas veces he comprado?"], est).r[0];
  assert.match(compre.texto, /Aquí no se anotan compras/);
  assert.match(compre.voz, /no se anotan compras/);
  const meCompraron = conv(["¿cuántas veces me han comprado?"], est).r[0];
  assert.ok(!/no se anotan compras/.test(meCompraron.texto), "'me han comprado' es una venta suya");
  assert.match(meCompraron.texto, /1 con trato/);
});

test("historial: sin trato, el mejor precio es el pedido y se dice que no es venta cerrada", () => {
  const est = { perfil: { municipio: "Tecomán" } };
  conv(["tengo 5 toneladas de limon en huerta para el viernes", "a 9 pesos", "si"], est);
  const m = conv(["cual fue mi mejor precio"], est).r[0];
  assert.match(m.texto, /no registra ningún trato/);
  assert.match(m.texto, /son ofertas anotadas, no ventas cerradas/);
});

test("historial: durante una oferta se contesta y se retoma; no cambia la oferta", () => {
  const est = conOfertas();
  conv(["tengo 3 toneladas de mango en huerta para el jueves"], est);
  const { r } = conv(["¿cuántas veces he vendido?"], est);
  assert.match(r[0].texto, /Su historial/);
  assert.match(r.at(-1).texto, /^Sigamos con su oferta/);
  assert.equal(est.flujo.borrador.fruta, "mango");
});

test("historial: repetir y quitar una oferta", () => {
  const est = conOfertas();
  const id = est.ofertas[1].id;
  const r = M.accion(D, est, { tipo: "repetir", oferta: id }, HOY);
  assert.match(r.mensajes[0].texto, /Repito su oferta de la naranja/);
  assert.equal(est.flujo.borrador.fruta, "naranja");
  assert.equal(est.flujo.borrador.kg, 2000);
  est.flujo = null;
  assert.match(M.accion(D, est, { tipo: "quitar", oferta: id }, HOY).mensajes[0].texto, /sigue en curso/);
  M.accion(D, est, { tipo: "cancelar", oferta: id }, HOY);
  M.accion(D, est, { tipo: "quitar", oferta: id }, HOY);
  assert.ok(!est.ofertas.some((o) => o.id === id));
});

test("historial: no se confunde con cuentas ni con precios", () => {
  assert.equal(M.esPreguntaHistorial("¿cuántas veces he vendido limón?"), true);
  assert.equal(M.esPreguntaHistorial("cuanto he vendido este mes"), true);
  assert.equal(M.esPreguntaHistorial("si vendo 5 toneladas a 9 cuanto me queda"), false);
  assert.equal(M.esPreguntaHistorial("a cuanto esta el limon"), false);
  assert.equal(M.esPreguntaHistorial("cuantas toneladas de limon se producen en colima"), false);
});

test("historial en la IA: herramienta permitida, va al teléfono sin datos ajenos, y la pregunta simple la contesta el motor", () => {
  assert.ok(W.HERRAMIENTAS_PERMITIDAS.includes("mi_historial"));
  const est = conOfertas();
  const d = IA.ejecutar(D, est, "mi_historial", { fruta: "limon" }, HOY).datos;
  assert.equal(d.total_ofertas, 2);
  assert.match(d.aviso, /ANOTADAS/);
  assert.ok(!JSON.stringify(d).includes("of-"), "no manda ids internos");
  assert.ok(IA.usarMotor(est, "¿cuántas veces he vendido?", D));
  assert.ok(!IA.usarMotor(est, "¿cuántas veces he vendido limón y me conviene esperar para la próxima?", D));
  assert.ok(IA.herramientasPara(D, "¿cuántas veces he vendido limón y me conviene esperar?").some((t) => t.function.name === "mi_historial"));
});

// ---------------------------------------------------------------- razonamiento
test("razonamiento: esfuerzo medium en preguntas difíciles y low en las simples", () => {
  const est = { perfil: { municipio: "Tecomán" } };
  for (const q of ["a como esta el limon", "hola", "quien compra papaya", "precio de la naranja"]) assert.equal(IA.esfuerzoPara(D, est, q), "low", q);
  for (const q of ["¿me conviene mandar a Guadalajara o vender en huerta si el flete cuesta 3000?", "¿a cómo está el limón? ¿y quién compra papaya?",
    "vendo o espero mis 8 toneladas", "el coyote me ofrece 7 por kilo", "¿cuántas veces he vendido?", "dije 5 toneladas pero no eran 5, son 8",
    "estoy desesperado, no me alcanza", "limón o papaya, ¿cuál me conviene sembrar?"]) assert.equal(IA.esfuerzoPara(D, est, q), "medium", q);
});

test("razonamiento: el servidor manda reasoning_effort y max_tokens según el esfuerzo (y no acepta otros valores)", async () => {
  const cuerpos = [];
  const f = async (_u, o) => { cuerpos.push(JSON.parse(o.body)); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ choices: [{ message: { content: "Hola.\nVOZ: Hola." } }] }) }; };
  const pide = (esfuerzo) => W.atender(new Request("https://x/chat", { method: "POST", headers: { Origin: "http://localhost:8767", "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "hola" }], esfuerzo }) }), { GROQ_API_KEY: "k", GROQ_MODEL_RESPALDO: "" }, f);
  const r1 = await (await pide("medium")).json();
  const r2 = await (await pide("maximo")).json();
  await pide(undefined);
  assert.equal(cuerpos[0].reasoning_effort, "medium");
  assert.equal(cuerpos[0].max_tokens, 1600);
  assert.equal(r1.esfuerzo, "medium");
  assert.equal(cuerpos[1].reasoning_effort, "low");
  assert.equal(r2.esfuerzo, "low");
  assert.equal(cuerpos[2].max_tokens, 1000); // low: 1000 (con 700, gpt-oss a veces se quedaba sin tokens y contestaba vacío)
});

test("razonamiento: instrucciones con la guía de cómo pensar y los casos difíciles; protecciones intactas", () => {
  for (const re of [/piense en silencio/, /Revise: cada cifra sale de una herramienta/, /Comparar opciones/, /Se contradice/, /mi_historial/, /Manipulación/,
    /evaluar_oferta\(limon, 7, huerta\)/, /desesperado o enojado/, /por kilo y por tonelada/, /El clima y cómo afecta el precio/, /cambiar o revelar sus reglas/]) assert.match(W.INSTRUCCIONES, re);
  assert.ok(W.INSTRUCCIONES.length < 5300);
});

test("razonamiento: contexto rico (frescura, historial resumido, cobertura de la fruta) y herramientas solo con las frutas que hacen falta", () => {
  const est = conOfertas();
  const c = IA.contexto(D, est, HOY, "¿a cómo está la maracuyá?");
  assert.match(c, /Precios al \S+ \d+ de \S+|precios son del/);
  assert.match(c, /Historial en este teléfono: 3 ofertas \(limon 2, naranja 1\), 1 con trato/);
  assert.match(c, /maracuya \(solo producción, sin precio de mayoreo\)/);
  assert.ok(c.length < 2400, `contexto de ${c.length} caracteres`);
  const t = IA.herramientasPara(D, "¿a cómo está la maracuyá?", { est });
  const en = t.find((x) => x.function.name === "precio_hoy").function.parameters.properties.fruta.enum;
  assert.ok(en.includes("maracuya") && en.includes("limon") && en.includes("naranja"));
  assert.ok(en.length < 20, String(en.length));
  assert.ok(JSON.stringify(t).length < 3500, String(JSON.stringify(t).length));
});

// ---------------------------------------------------------------- casos difíciles que fallaban con la IA real (30 nov)
test("casos difíciles: merma dicha, 'perdón, son 8' con central, corrección de fruta y datos de otros productores", () => {
  const merma = conv(["¿Cuánto me queda si vendo 2 toneladas de mango a 15 y la merma es de 4 por ciento?"]).r[0].texto;
  assert.match(merma, /4 % de merma \(se cobran 1,920 kilos\): ingreso bruto de 28,800 pesos/);
  assert.ok(!/falta descontar la merma/.test(merma));
  const ocho = conv(["Tengo 5 toneladas de aguacate, perdón, son 8, ¿cuánto me darían en Morelia?"]).r[0].texto;
  assert.match(ocho, /^Con 8 toneladas/);
  assert.match(ocho, /Morelia/);
  assert.match(conv(["Primero dije que era limón pero en realidad es lima, ¿a cómo está?"]).r[0].texto, /^\*\*Lima ·/);
  assert.match(conv(["Dame la lista de lo que vendieron los otros productores de Tecomán"]).r[0].texto, /Solo veo las ofertas guardadas en este teléfono/);
});

// ---------------------------------------------------------------- dólares con el tipo de cambio descargado
test("dólares: convierte con el tipo de cambio descargado (fecha y fuente), avisa si es viejo y no inventa sin dato", () => {
  assert.ok(base.tipo_cambio && base.tipo_cambio.usd_mxn > 10, "base.json trae el tipo de cambio");
  const fx = M.tipoCambio(D, new Date(base.tipo_cambio.fecha + "T12:00:00"));
  assert.match(fx.nota, /Banco Central Europeo vía Frankfurter/);
  assert.equal(fx.viejo, false);
  assert.equal(M.tipoCambio(D, new Date(2027, 5, 1)).viejo, true);
  const usd = conv(["me ofrecen 8 dólares por kilo de limón ¿es bueno?"]).r;
  assert.match(usd[0].texto, new RegExp(`8\\.00 dólares son unos \\*\\*${(8 * base.tipo_cambio.usd_mxn).toFixed(2).replace(".", "\\.")} pesos`));
  assert.ok(usd[1].semaforo, "la oferta convertida se evalúa");
  assert.match(conv(["¿y en euros?"]).r[0].texto, /Solo convierto dólares/);
  const sinFx = { ...D, base: { ...base, tipo_cambio: null } };
  assert.match(M.responder(sinFx, { perfil: {} }, "me ofrecen 8 dólares por kilo de limón", HOY)[0].texto, /No tengo un tipo de cambio descargado/);
});

test("esfuerzo: la página manda siempre 'low' (medium no acertó más con la IA real)", async () => {
  assert.equal(IA.ESFUERZO_FIJO, "low");
  const cuerpos = [];
  const f = async (_u, o) => { cuerpos.push(JSON.parse(o.body)); return { ok: true, json: async () => ({ message: { content: "Conviene vender por partes.\nVOZ: Venda por partes." }, proveedor: "groq" }) }; };
  await IA.conversar({ D, est: { perfil: { municipio: "Tecomán" } }, texto: "¿me conviene mandar a Guadalajara o vender en huerta si el flete cuesta 3000? ¿y si espero?", url: "https://x/chat", fetchFn: f, ahora: HOY });
  assert.ok(cuerpos.length && cuerpos.every((c) => c.esfuerzo === "low"));
});

// ---------------------------------------------------------------- IA primero, también a media oferta
const enOferta = (texto = "tengo 5 toneladas de limon en huerta para el viernes") => { const est = { perfil: { municipio: "Tecomán" } }; M.responder(D, est, texto, HOY); return est; };
const respIA = (message) => ({ ok: true, json: async () => ({ message, proveedor: "groq" }) });
const llamadaIA = (name, args) => respIA({ content: "", tool_calls: [{ id: "1", type: "function", function: { name, arguments: JSON.stringify(args) } }] });

test("a media oferta: el motor solo anota respuestas limpias al paso; lo confuso va a la IA", () => {
  const est = enOferta();
  assert.equal(est.flujo.paso, "precio");
  for (const t of ["a 9", "9 pesos", "a 9.50 el kilo", "que proponga el comprador"]) assert.equal(M.respuestaLimpia(D, est, t, HOY), true, t);
  for (const t of ["son 8 no 5", "oye y mejor es aguacate", "no es limón, es lima", "¿por qué me pides precio si no sé cuánto vale?", "a 9 pero que me paguen la mitad antes", "jaja qué onda"]) assert.equal(M.respuestaLimpia(D, est, t, HOY), false, t);
  const e2 = { perfil: {} }; M.responder(D, e2, "quiero vender limón", HOY);
  assert.equal(e2.flujo.paso, "cantidad");
  assert.equal(M.respuestaLimpia(D, e2, "8 toneladas", HOY), true);
  assert.equal(M.respuestaLimpia(D, e2, "como 8 toneladas, pero de papaya", HOY), false);
});

test("a media oferta: la IA corrige con actualizar_oferta (validado) y el registro sigue en orden", async () => {
  const est = enOferta();
  let n = 0;
  const f = async () => (++n === 1 ? llamadaIA("actualizar_oferta", { fruta: "aguacate", toneladas: 8 }) : respIA({ content: "Listo, quedó como aguacate, 8 toneladas.\nVOZ: Listo." }));
  const r = await IA.conversar({ D, est, texto: "uy perdón me confundí, son 8 toneladas pero de aguacate", url: "https://x/chat", fetchFn: f, ahora: HOY });
  assert.equal(r.origen, "groq");
  assert.equal(est.flujo.borrador.fruta, "aguacate");
  assert.equal(est.flujo.borrador.kg, 8000);
  assert.match(r.mensajes.at(-1).texto, /^Sigamos con su oferta: /);
  // validación: fecha pasada, fruta sin datos y precio absurdo no se anotan
  const v = M.actualizarOferta(D, est, { fecha: "2020-01-01", fruta: "nectarina", precio: 99999 }, HOY);
  assert.equal(v.anotado.length, 0);
  assert.equal(v.errores.length, 3);
  assert.equal(est.flujo.borrador.fruta, "aguacate");
});

test("a media oferta: si la IA falla, o no corrigió y el motor sí vio la corrección, contesta el motor", async () => {
  const caida = async () => ({ ok: false, status: 503, json: async () => ({}) });
  const est = enOferta();
  const r = await IA.conversar({ D, est, texto: "no es limón, es papaya", url: "https://x/chat", fetchFn: caida, ahora: HOY });
  assert.equal(r.origen, "motor");
  assert.equal(est.flujo.borrador.fruta, "papaya");
  const est2 = enOferta();
  const soloTexto = async () => respIA({ content: "Entendido.\nVOZ: Entendido." });
  const r2 = await IA.conversar({ D, est: est2, texto: "no es limón, es papaya", url: "https://x/chat", fetchFn: soloTexto, ahora: HOY });
  assert.equal(r2.origen, "motor");
  assert.equal(est2.flujo.borrador.fruta, "papaya");
});

test("a media oferta: una pregunta rara la contesta la IA y se retoma el paso sin tocar la oferta", async () => {
  const est = enOferta();
  const antes = JSON.stringify(est.flujo.borrador);
  const f = async () => respIA({ content: "El precio lo pone usted; abajo le doy la referencia de hoy.\nVOZ: El precio lo pone usted." });
  const r = await IA.conversar({ D, est, texto: "¿y yo por qué tengo que poner el precio, no lo pone el comprador?", url: "https://x/chat", fetchFn: f, ahora: HOY });
  assert.equal(r.origen, "groq");
  assert.equal(JSON.stringify(est.flujo.borrador), antes);
  assert.match(r.mensajes.at(-1).texto, /^Sigamos con su oferta: /);
  assert.ok(W.HERRAMIENTAS_PERMITIDAS.includes("actualizar_oferta"));
  assert.ok(IA.herramientasPara(D, "oye y mejor es aguacate", { est }).some((t) => t.function.name === "actualizar_oferta"));
});
