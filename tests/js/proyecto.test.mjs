// Asistente en todo el proyecto (node --test tests/js/proyecto.test.mjs): contexto de la página, herramienta de todas las
// secciones y explicación de la página sin IA. Usan los datos publicados en data/publico/asistente.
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
const D0 = { base, frutas: Object.fromEntries(base.frutas.map((f) => [f.clave, leer(`fruta_${f.clave}.json`)])), proyecto: leer("proyecto.json"), compradores: { empresas: [] } };
const HOY = new Date(2026, 10, 27);
const MAPA = { pagina: "mapa.html", titulo: "Mapa del observatorio · OAIC", encabezado: "Mapa del observatorio", selecciones: [{ control: "Cultivo", valor: "Limón" }, { control: "Año", valor: "2025" }],
  activos: ["Producción en Colima"], visible: "Producción en Colima 324,350 t Tecomán 206,006", seccion: null };

test("proyecto.json: páginas, producción de las 56 frutas que el SIAP registra, aciertos, frescura y clima", () => {
  const P = D0.proyecto;
  for (const p of ["inicio.html", "cliente.html", "mapa.html", "preguntas.html", "inteligencia.html", "index.html", "laboratorio.html", "admin.html"]) assert.ok(P.paginas[p] && P.paginas[p].muestra, p);
  assert.ok(Object.keys(P.produccion).length >= 40);
  assert.ok(P.produccion.limon.colima.some((m) => m.municipio === "Tecomán"));
  assert.ok(P.aciertos.series.length && P.aciertos.series[0].variante);
  assert.ok(P.frescura.precios_sniim && P.clima.ultimo_dato);
  assert.ok(JSON.stringify(P).length < 120000, "resumen ligero para el teléfono");
});

test("consulta_proyecto: cada sección con datos reales, filtros por fruta y estado, y error claro si falta algo", () => {
  const D = { ...D0, pagina: MAPA };
  const pg = IA.consultaProyecto(D, {}, { seccion: "pagina" });
  assert.equal(pg.pagina, "mapa.html");
  assert.match(pg.que_muestra, /color más oscuro es más producción/);
  assert.deepEqual(pg.selecciones[0], { control: "Cultivo", valor: "Limón" });
  const pr = IA.consultaProyecto(D, {}, { seccion: "produccion", fruta: "limon", estado: "Michoacán" });
  assert.ok(pr.estados.every((e) => /Michoac/.test(e.estado)) && pr.estados.length === 1);
  assert.equal(pr.municipios_colima, undefined);
  const col = IA.consultaProyecto(D, {}, { seccion: "produccion", estado: "Colima" });
  assert.ok(col.frutas[0].vol_t >= col.frutas[1].vol_t);
  assert.ok(IA.consultaProyecto(D, {}, { seccion: "produccion", fruta: "kiwi" }).error);
  assert.ok(IA.consultaProyecto(D, {}, { seccion: "pronosticos", fruta: "aguacate" }).series.every((s) => /^Aguacate/.test(s.variante)));
  assert.match(IA.consultaProyecto(D, {}, { seccion: "frescura" }).hoy, /Precios al|precios son del/);
  assert.match(IA.consultaProyecto(D, {}, { seccion: "clima" }).nota, /Manzanillo/);
  assert.ok(IA.consultaProyecto(D, {}, { seccion: "centrales", estado: "Jalisco" }).centrales.every((c) => c.estado === "Jalisco"));
  assert.ok(IA.consultaProyecto(D, {}, { seccion: "paginas" }).paginas.length >= 8);
  assert.ok(IA.consultaProyecto({ ...D0 }, {}, { seccion: "pagina" }).aviso);
  assert.ok(IA.consultaProyecto(D, {}, { seccion: "inventada" }).error);
  // la herramienta pasa por ejecutar y el servidor la permite
  assert.equal(IA.ejecutar(D, {}, "consulta_proyecto", { seccion: "pagina" }).datos.pagina, "mapa.html");
  assert.ok(W.HERRAMIENTAS_PERMITIDAS.includes("consulta_proyecto"));
});

test("contexto de la IA: dice la página y lo que tiene elegido; la herramienta va cuando hay página o se pregunta por otra sección", () => {
  const D = { ...D0, pagina: MAPA };
  const c = IA.contexto(D, { perfil: {} }, HOY, "¿por qué Tecomán está más oscuro?");
  assert.match(c, /Página que está viendo: Mapa del observatorio · OAIC \(mapa\.html\); tiene elegido: Cultivo: Limón, Año: 2025; activo: Producción en Colima/);
  assert.ok(IA.herramientasPara(D, "¿por qué Tecomán está más oscuro?").some((t) => t.function.name === "consulta_proyecto"));
  assert.ok(IA.herramientasPara(D0, "¿qué estados producen más aguacate?").some((t) => t.function.name === "consulta_proyecto"));
  assert.ok(!/Página que está viendo/.test(IA.contexto(D0, { perfil: {} }, HOY, "hola")));
  assert.match(W.INSTRUCCIONES, /Página que está viendo/);
});

test("sin IA: '¿qué es esta página?' explica la página y lo elegido; sin página no se inventa", () => {
  const D = { ...D0, pagina: MAPA };
  const r = M.responder(D, { perfil: {} }, "¿qué es esta página?", HOY);
  assert.match(r[0].texto, /^\*\*Mapa\.\*\* Mapa de México con pestañas/);
  assert.match(r[0].texto, /Ahora tiene elegido: Producción en Colima · Cultivo: Limón, Año: 2025/);
  const otra = M.responder({ ...D0, pagina: { pagina: "admin.html", titulo: "Operación", selecciones: [], activos: [] } }, { perfil: {} }, "¿qué significa esta gráfica?", HOY);
  assert.match(otra[0].texto, /Operación y calidad/);
  assert.ok(!/Mapa de México/.test(M.responder(D0, { perfil: {} }, "¿qué es esta página?", HOY).map((m) => m.texto).join(" ")));
});

test("capa de clima del mapa (variables del hilo del mapa): va en el contexto y en la explicación", () => {
  const D = { ...D0, pagina: { ...MAPA, clima: { estado: "Colima", variable: "lluvia", dia: "2026-11-30" } } };
  assert.match(IA.contexto(D, { perfil: {} }, HOY, "¿llueve mucho?"), /capa de clima: Colima, lluvia, 2026-11-30/);
  assert.match(M.responder(D, { perfil: {} }, "¿qué estoy viendo?", HOY)[0].texto, /Capa de clima: Colima, lluvia, 2026-11-30/);
});

test("diferencias entre centrales: no se presentan como precio, y la herramienta las etiqueta", () => {
  const datos = [IA.ejecutar(D0, { perfil: { municipio: "Tecomán" } }, "comparar_centrales", { fruta: "limon" }).datos];
  assert.match(datos[0].aviso_cifras, /DIFERENCIAS/);
  const difs = IA.diferenciasDeDatos(datos);
  assert.ok(difs.length > 0);
  const d = difs[0];
  const permitidas = [...difs, 1, 2, 3, 13, 60, 82];
  const malo = `El precio en Monterrey es ${d.toFixed(2)} pesos el kilo. Le conviene Guadalajara.`;
  const v1 = IA.verificarCifras(malo, null, permitidas, difs);
  assert.equal(v1.quitadas, 1);
  assert.ok(!v1.texto.includes(d.toFixed(2)));
  const bueno = `Monterrey paga ${d.toFixed(2)} pesos menos por kilo que Guadalajara. Le conviene Guadalajara.`;
  assert.equal(IA.verificarCifras(bueno, null, permitidas, difs).quitadas, 0);
  assert.match(W.INSTRUCCIONES, /es diferencia, no precio/);
});

test("mostrar_en_mapa: formato estable del mapa, cifras del SIAP y botón; en el mapa no presume que ya se ve", () => {
  const v = M.vistaMapa(D0, { pestana: "produccion_municipal", estado: "Michoacán", fruta: "limon", anio: 2025 });
  assert.equal(v.url, "mapa.html#produccion/estado=16/cultivo=limon/anio=2025");
  assert.equal(M.vistaMapa(D0, { pestana: "produccion_estados", fruta: "aguacate" }).url, "mapa.html#mexico/cultivo=aguacate");
  assert.equal(M.vistaMapa(D0, { pestana: "clima", estado: "Chihuahua", variable: "tmin", dia: 1 }).url, "mapa.html#clima/estado=08/variable=tmin/dia=1");
  assert.equal(M.vistaMapa(D0, { pestana: "centrales", fruta: "papaya" }).url, "mapa.html#centrales/fruta=papaya");
  assert.equal(M.vistaMapa(D0, { pestana: "exportacion", fruta: "limon" }).url, "mapa.html#exportacion/fruta=limon");
  const fuera = M.responder(D0, { perfil: {} }, "¿cuánto limón produce Michoacán?", HOY)[0];
  assert.match(fuera.texto, /^Michoacán produjo \*\*[\d,]+ toneladas\*\* de limón en \d{4} \(SIAP\)/);
  assert.match(fuera.texto, /Ver en el mapa/);
  assert.equal(fuera.botones[0].accion.tipo, "mapa");
  assert.equal(fuera.botones[0].accion.url, "mapa.html#produccion/estado=16/cultivo=limon");
  const enMapa = M.responder({ ...D0, pagina: MAPA }, { perfil: {} }, "¿cuánta papaya se produce en Veracruz?", HOY)[0];
  assert.match(enMapa.texto, /^Veracruz produjo/);
  assert.match(enMapa.texto, /Muevo el mapa a producción por municipio de Veracruz, papaya/);
  assert.ok(!/Le acomodé|ya se ve/.test(enMapa.texto));
  const ia = IA.ejecutar({ ...D0, pagina: MAPA }, {}, "mostrar_en_mapa", { pestana: "produccion_municipal", estado: "Michoacán", fruta: "limon" }, HOY);
  assert.equal(ia.datos.mapa.enlace, "mapa.html#produccion/estado=16/cultivo=limon");
  assert.equal(ia.mostrar[0].mapa.estado, "16");
  assert.ok(W.HERRAMIENTAS_PERMITIDAS.includes("mostrar_en_mapa"));
  assert.ok(IA.herramientasPara(D0, "¿dónde se produce más mango?").some((t) => t.function.name === "mostrar_en_mapa"));
});

// ---------------------------------------------------------------- consulta general de precios (tops, dónde comprar, comparar)
const P = await import(path.join(raiz, "tablero/asistente/precios.js"));
const DP = { ...D0, precios: leer("precios.json") };
test("consulta_precios: tops por producto con fecha y MXN/kg, frutas frescas y verduras sin secos, sin mezclar unidades", () => {
  const caras = P.consultaPrecios(DP, { categoria: "fruta", orden: "desc", limite: 5 });
  assert.equal(caras.resultados.length, 5);
  assert.match(caras.unidad, /MXN\/kg/);
  assert.match(caras.fecha_datos, /^\d{4}-\d{2}-\d{2}$/);
  for (let i = 1; i < caras.resultados.length; i++) assert.ok(caras.resultados[i - 1].precio_mediano_kg >= caras.resultados[i].precio_mediano_kg);
  assert.ok(caras.resultados.every((x) => !/pasa/i.test(x.producto)), "sin ciruela pasa");
  const verdu = P.consultaPrecios(DP, { categoria: "verdura", orden: "desc", limite: 20 });
  assert.ok(verdu.resultados.every((x) => !/^(Nuez|Cacahuate|Jamaica)/.test(x.producto)), "sin nueces ni secos");
  const baratas = P.consultaPrecios(DP, { categoria: "verdura", orden: "asc", limite: 3 });
  assert.ok(baratas.resultados[0].precio_mediano_kg <= baratas.resultados[2].precio_mediano_kg);
});

test("consulta_precios: dónde comprar barato y dónde pagan mejor un producto, con sinónimos de campo", () => {
  const jit = P.consultaPrecios(DP, { productos: "jitomate", agrupar: "central", orden: "asc", limite: 3 });
  assert.equal(jit.agrupado_por, "central");
  assert.ok(jit.resultados.every((x) => x.productos.some((p) => /^Tomate (Saladette|Bola)/.test(p))), "jitomate = tomate saladette o bola");
  assert.ok(jit.resultados[0].precio_mediano_kg <= jit.resultados[1].precio_mediano_kg);
  const lim = P.consultaPrecios(DP, { productos: "limones", agrupar: "central", orden: "desc", limite: 3 });
  assert.ok(lim.resultados[0].precio_mediano_kg >= lim.resultados[2].precio_mediano_kg);
  assert.ok(P.consultaPrecios(DP, { productos: "nectarina" }).error, "lo que el SNIIM no tiene, lo dice");
  assert.ok(P.consultaPrecios(DP, { productos: "limon", central: "Narnia" }).error);
  const gdl = P.consultaPrecios(DP, { central: "Guadalajara", categoria: "fruta", orden: "desc", limite: 3 });
  assert.ok(gdl.resultados.length >= 1);
});

test("consulta_precios: sin sacar fruta para comparar fechas, el cambio lo dice claro; la herramienta y el motor sin IA", () => {
  const c = P.consultaPrecios(DP, { categoria: "fruta", calculo: "cambio", dias: 30 });
  assert.ok(c.error || c.resultados.every((x) => typeof x.cambio_pct === "number"));
  assert.ok(W.HERRAMIENTAS_PERMITIDAS.includes("consulta_precios"));
  assert.ok(IA.herramientasPara(DP, "top 5 de verduras más caras").some((t) => t.function.name === "consulta_precios"));
  assert.equal(IA.ejecutar(DP, {}, "consulta_precios", { categoria: "fruta", limite: 3 }).datos.resultados.length, 3);
  const sinIA = M.responder(DP, { perfil: {} }, "¿dónde está más barato el jitomate?", HOY)[0].texto;
  assert.match(sinIA, /^Dónde está más barato tomate (saladette|bola) \(MXN\/kg/);
  assert.match(M.responder(DP, { perfil: {} }, "top 3 frutas más caras", HOY)[0].texto, /^Los más caros \(frutas\)[\s\S]*\n1\. .*\n2\. .*\n3\. /);
});

test("si la IA dice que no tiene precios de algo que la tabla sí tiene, contesta el motor con los datos", async () => {
  const D = { ...D0, precios: leer("precios.json") };
  const resp = (content) => ({ ok: true, json: async () => ({ proveedor: "groq", message: { content } }) });
  let llamadas = 0;
  const fetchFn = async () => { llamadas++; return resp("Lo siento, no dispongo de precios para chile habanero."); };
  const r = await IA.conversar({ D, est: {}, texto: "chile habanero, ¿dónde está más barato y dónde más caro?", url: "https://x/chat", fetchFn, ahora: HOY });
  assert.equal(llamadas, 1, "la IA sí leyó la pregunta");
  assert.equal(r.origen, "motor");
  assert.equal(r.motivo, "la IA no encontró datos que sí hay");
  const t = r.mensajes.map((m) => m.texto).join("\n");
  assert.match(t, /Más barato:[\s\S]*Más caro:/);
  assert.doesNotMatch(t, /no dispongo/);
});

// ---------------------------------------------------------------- comparar ciudades y grupos de frutas (2 dic)
// Tabla de juguete: Guadalajara cotiza limón; "Monterrey" (la central de Guadalupe) no publica precios, pero el Mercado
// Estrella de San Nicolás, a 14 km, sí. Morelia queda lejos.
const DJ = {
  base: { frutas: [], estados: [], centrales: [
    { id: "140", nombre: "Jalisco: Mercado de Abasto de Guadalajara", ciudad: "Guadalajara", estado: "Jalisco", lat: 20.6286, lon: -103.3326 },
    { id: "X07", nombre: "Nuevo León: Central de Abastos de Monterrey (Guadalupe)", ciudad: "Guadalupe, Nuevo León", estado: "Nuevo León", lat: 25.6649, lon: -100.2638, sniim: false },
    { id: "190", nombre: "Nuevo León: Mercado Estrella de San Nicolás de los Garza", ciudad: "San Nicolás de los Garza", estado: "Nuevo León", lat: 25.7558, lon: -100.2896 },
    { id: "160", nombre: "Michoacán: Mercado de Abasto de Morelia", ciudad: "Morelia", estado: "Michoacán", lat: 19.70, lon: -101.19 }] },
  precios: { fechas: ["2026-12-01"], centrales: {
    140: { nombre: "Mercado de Abasto de Guadalajara", ciudad: "Guadalajara", estado: "Jalisco" },
    X07: { nombre: "Central de Abastos de Monterrey (Guadalupe)", ciudad: "Guadalupe, Nuevo León", estado: "Nuevo León" },
    190: { nombre: "Mercado Estrella de San Nicolás de los Garza", ciudad: "San Nicolás de los Garza", estado: "Nuevo León" },
    160: { nombre: "Mercado de Abasto de Morelia", ciudad: "Morelia", estado: "Michoacán" } },
  filas: [
    ["2026-12-01", "140", "Limón c/semilla # 5", "f", 25, null, null], ["2026-12-01", "140", "Limón s/semilla", "f", 19, null, null],
    ["2026-12-01", "190", "Limón c/semilla # 5", "f", 17.5, null, null], ["2026-12-01", "160", "Limón s/semilla", "f", 20, null, null],
    ["2026-12-01", "140", "Papa alpha", "o", 18, null, null], ["2026-12-01", "140", "Papaya Maradol", "f", 22, null, null],
    ["2026-12-01", "140", "Piña mediana", "f", 14, null, null], ["2026-12-01", "140", "Pera Piña", "f", 40, null, null],
    ["2026-12-01", "140", "Mango Ataulfo", "f", 30, null, null], ["2026-12-01", "140", "Fresa", "f", 90, null, null],
    ["2026-12-01", "140", "Tamarindo", "f", 70, null, null], ["2026-12-01", "140", "Chile de árbol seco", "o", 270, null, null]] },
};
test("comparar un producto en dos ciudades: precio de cada una, diferencia y la central de la misma zona si una no publica", () => {
  const r = P.consultaPrecios(DJ, { productos: "limon", central: "Guadalajara, Monterrey" });
  const c = r.comparacion;
  assert.deepEqual(c.lugares.map((l) => l.lugar), ["Guadalajara", "Monterrey"]);
  assert.equal(c.lugares[0].precio_mediano_kg, 25, "las mismas variedades: limón #5 contra limón #5");
  assert.equal(c.lugares[1].precio_mediano_kg, 17.5);
  assert.equal(c.diferencia_kg, 7.5);
  assert.equal(c.mas_caro_en, "Guadalajara");
  assert.match(r.avisos.join(" "), /Monterrey: el SNIIM no publica .*Mercado Estrella.*misma zona/);
  // "contra", "vs" y la ciudad lejana que no cotiza se dice sin inventar precio.
  assert.deepEqual(P.partirLugares("Guadalajara contra Monterrey vs. Morelia"), ["Guadalajara", "Monterrey", "Morelia"]);
  const m = P.consultaPrecios(DJ, { productos: "papaya", central: "Guadalajara, Morelia" }).comparacion;
  assert.equal(m.lugares[1].sin_precio, true);
  assert.equal(m.diferencia_kg, undefined);
  // El motor (sin IA) lee la pregunta y contesta las dos ciudades y la diferencia.
  const q = P.preguntaDePrecios(DJ, "compara el limón de Guadalajara contra Monterrey");
  assert.equal(q.central, "Guadalajara, Monterrey");
  assert.equal(q.comparar, true);
  assert.deepEqual(P.lugaresEn(DJ, "jitomate en cdmx vs monterrey"), ["Monterrey"], "sin central de CDMX en la tabla de juguete, solo Monterrey");
});

test("grupos de frutas: tropicales se filtran por sus frutas; papa no es papaya ni piña es Pera Piña", () => {
  // Con IA, la herramienta no trae una lista armada: le pide a la IA que razone qué frutas son tropicales.
  assert.match(P.consultaPrecios(DJ, { productos: "frutas tropicales", categoria: "fruta" }).error, /es un grupo.*decida usted/);
  const t = P.consultaPrecios(DJ, { productos: "mango, papaya, piña, tamarindo, coco", categoria: "fruta" });
  assert.deepEqual(t.resultados.map((x) => x.producto).sort(), ["Mango", "Papaya", "Piña", "Tamarindo"]);
  const q = P.preguntaDePrecios(DJ, "de las frutas tropicales, ¿cuál paga mejor?");
  assert.match(q.productos, /mango/);
  assert.doesNotMatch(q.productos, /fresa/);
  assert.equal(q.limite, 5);
  assert.deepEqual(P.consultaPrecios(DJ, { productos: "papa", agrupar: "producto" }).resultados.map((x) => x.producto), ["Papa alpha"]);
  assert.deepEqual(P.consultaPrecios(DJ, { productos: "piña", agrupar: "producto" }).resultados.map((x) => x.producto), ["Piña"]);
  assert.deepEqual(P.consultaPrecios(DJ, { productos: "ataulfo", agrupar: "producto" }).resultados.map((x) => x.producto), ["Mango"], "la variedad dicha sola");
});

test("la IA no se equivoca de campo ni de cálculo: producto = productos; ranking por precio mediano; 'fruta' filtra fruta", async () => {
  const r = P.consultaPrecios(DJ, { producto: "limon", calculo: "minimo", orden: "asc", limite: 1 });
  assert.equal(r.agrupado_por, "central");
  assert.ok(r.resultados.every((x) => x.productos.every((p) => /^Limón/.test(p))), "nunca otro producto por un campo mal nombrado");
  assert.equal(P.consultaPrecios(DJ, { categoria: "fruta", calculo: "maximo", agrupar: "producto" }).calculo, "precio");
  // "¿qué fruta se paga mejor en Guadalajara?" sin categoría de la IA: no sale el chile seco.
  const cuerpos = [];
  const fetchFn = async (u, o) => { const b = JSON.parse(o.body); cuerpos.push(b);
    return { ok: true, json: async () => (cuerpos.length === 1 ? { proveedor: "groq", message: { content: "", tool_calls: [{ id: "1", function: { name: "consulta_precios", arguments: JSON.stringify({ central: "Guadalajara", orden: "desc", limite: 3 }) } }] } }
      : { proveedor: "groq", message: { content: "La fruta que mejor se paga hoy en Guadalajara es la fresa." } }) }; };
  await IA.conversar({ D: { ...D0, precios: DJ.precios, base: { ...D0.base, centrales: [...D0.base.centrales, ...DJ.base.centrales] } }, est: {}, texto: "¿qué fruta se paga mejor en Guadalajara hoy?", url: "https://x/chat", fetchFn, ahora: HOY });
  const resultado = JSON.parse(cuerpos[1].messages.at(-1).content);
  assert.ok(resultado.resultados.length && resultado.resultados.every((x) => !/Chile/.test(x.producto)), JSON.stringify(resultado).slice(0, 200));
});

test("la voz de una lista dice los tres primeros renglones con su precio, sin viñetas ni paréntesis", () => {
  const v = M.paraVoz({ texto: "Dónde está más barato cebolla bola (MXN/kg, martes 1 de diciembre):\n1. Central de Abasto de Toluca (Toluca de Lerdo): **16.67**\n2. Central de Abasto de León (León): **17.00**\n3. Mercado de Morelia (Morelia): **18.50**\n4. Otra: **19.00**\nFuente: SNIIM" });
  assert.equal(v, "Dónde está más barato cebolla bola: Central de Abasto de Toluca, 16 pesos con 67 el kilo. Central de Abasto de León, 17 pesos el kilo. Mercado de Morelia, 18 pesos con 50 el kilo.");
  assert.doesNotMatch(v, /Otra|\*\*|\(/);
  assert.equal(M.paraVoz({ texto: "El limón está caro hoy.\n• dato" }), "El limón está caro hoy.", "sin lista anunciada, solo el encabezado");
});
