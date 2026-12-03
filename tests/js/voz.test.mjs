// Pruebas de la voz del asistente (node --test tests/js/voz.test.mjs): texto pronunciable, frases cortas y elección de voz.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const V = await import(path.join(raiz, "tablero/asistente/voz.js"));

test("el texto se vuelve fácil de pronunciar", () => {
  const t = V.pronunciable("Limón c/semilla # 5 · Guadalajara — 21.67 MXN/kg (+5 %), 8 t en 3 ha; s/semilla -20 %");
  assert.match(t, /con semilla número 5/);
  assert.match(t, /21 pesos con 67 el kilo/);
  assert.match(t, /más 5 por ciento/);
  assert.match(t, /8 toneladas en 3 hectáreas/);
  assert.match(t, /sin semilla menos 20 por ciento/);
  assert.doesNotMatch(t, /[·—()#/]/);
});

test("siglas y emojis no se leen letra por letra ni como símbolos", () => {
  const t = V.pronunciable("🟢 Fuente: SNIIM y DENUE (INEGI) · SIAP");
  assert.doesNotMatch(t, /🟢|SNIIM|DENUE|INEGI|SIAP/);
});

test("se divide en frases cortas para que no se corte ni suene atropellado", () => {
  const largo = "Primera frase con algo de texto. " + "Segunda frase, que es bastante más larga y tiene comas, varias comas, muchas comas, y sigue y sigue hasta pasar el límite de caracteres permitido. " + "Tercera.";
  const f = V.frases(largo, 120);
  assert.ok(f.length >= 3, JSON.stringify(f));
  assert.ok(f.every((x) => x.length <= 120 && x.trim() === x && x.length > 0));
  assert.equal(f.join(" ").replace(/\s+/g, " "), largo.trim().replace(/\s+/g, " "));
});

const voces = [
  { name: "eSpeak Spanish (Latin America)", lang: "es-419", localService: true },
  { name: "Microsoft Raul - Spanish (Mexico)", lang: "es-MX", localService: true },
  { name: "Google español de Estados Unidos", lang: "es-US", localService: false },
  { name: "Microsoft Dalia Online (Natural) - Spanish (Mexico)", lang: "es-MX", localService: false },
  { name: "Google US English", lang: "en-US", localService: false },
];

test("elige la voz más natural en español de México y evita espeak", () => {
  assert.equal(V.elegirVoz(voces).name, "Microsoft Dalia Online (Natural) - Spanish (Mexico)");
  assert.equal(V.elegirVoz(voces.filter((v) => !/Natural/.test(v.name))).name, "Google español de Estados Unidos");
  assert.equal(V.elegirVoz([voces[0], voces[4]]).name, "eSpeak Spanish (Latin America)"); // si solo hay espeak en español, mejor que inglés
  assert.equal(V.elegirVoz([voces[4]]), null);
  assert.equal(V.elegirVoz(voces, "Microsoft Raul - Spanish (Mexico)").name, "Microsoft Raul - Spanish (Mexico)"); // la que eligió el productor manda
});

test("calidad estimada de la voz para avisar al productor", () => {
  assert.equal(V.calidad(voces[3]), "natural");
  assert.equal(V.calidad(voces[0]), "robotica");
  assert.equal(V.calidad(voces[1]), "normal");
});

test("no corta la frase después de dos puntos (evita pausas raras antes de una cifra)", () => {
  assert.deepEqual(V.frases("Donde mejor pagan es La Paz: 46 pesos con 50 el kilo."), ["Donde mejor pagan es La Paz: 46 pesos con 50 el kilo."]);
});

test("elige el motor: voz natural si está instalada y el productor no la apagó; si no, la del navegador", () => {
  assert.equal(V.motorVoz({}, true, true), "natural");
  assert.equal(V.motorVoz({ motor: "navegador" }, true, true), "navegador");
  assert.equal(V.motorVoz({}, false, true), "navegador");
  assert.equal(V.motorVoz({}, true, false), "natural");
  assert.equal(V.motorVoz({}, false, false), null);
});

test("en la voz natural, la velocidad se aplica al reproducir y se limita a un rango cómodo", () => {
  assert.equal(V.velocidadReproduccion(0.95), 0.95);
  assert.equal(V.velocidadReproduccion(3), 1.2);
  assert.equal(V.velocidadReproduccion(0.1), 0.7);
  assert.equal(V.velocidadReproduccion(undefined), 1);
});

test("voz natural: quita el silencio de las orillas y deja un margen corto", () => {
  const sr = 1000;
  const pcm = new Float32Array(1000); // 1 s: 300 ms de silencio, 400 ms de voz, 300 ms de silencio
  for (let i = 300; i < 700; i++) pcm[i] = Math.sin(i) * 0.5;
  const r = V.recortarSilencio(pcm, sr, { inicioMs: 20, finMs: 60, fundidoMs: 0 });
  assert.ok(r.length >= 400 && r.length <= 400 + 20 + 60 + 2, `largo ${r.length}`);
  assert.equal(V.recortarSilencio(new Float32Array(50), sr).length, 0, "solo silencio: nada que sonar");
});

test("voz natural: pausas como al hablar y elección de la voz instalada", () => {
  assert.ok(V.pausaTras("¿Vendo?") > V.pausaTras("Limón hoy.") && V.pausaTras("Limón hoy.") > V.pausaTras("en Guadalajara,"));
  assert.ok(V.pausaTras("Hola.", 1.2) < V.pausaTras("Hola.", 0.8), "más rápido, pausas más cortas");
  assert.equal(V.vozNaturalElegida([]), null);
  assert.equal(V.vozNaturalElegida(["es_MX-ald-medium"]), "es_MX-ald-medium");
  assert.equal(V.vozNaturalElegida(["es_MX-ald-medium", "es_MX-claude-high"]), "es_MX-claude-high", "sin preferencia: la de mejor calidad");
  assert.equal(V.vozNaturalElegida(["es_MX-ald-medium", "es_MX-claude-high"], "es_MX-ald-medium"), "es_MX-ald-medium");
  assert.equal(V.vozNaturalElegida(["es_MX-ald-medium"], "es_MX-claude-high"), "es_MX-ald-medium", "la preferida ya no está instalada");
});

test("frases: corta por oraciones completas, no a media frase", () => {
  const t = "En Mercado de Abasto de Guadalajara, la central más cercana, está en 21 pesos con 67 el kilo. ¿Quiere que le diga si conviene esperar?";
  assert.deepEqual(V.frases(t), ["En Mercado de Abasto de Guadalajara, la central más cercana, está en 21 pesos con 67 el kilo.", "¿Quiere que le diga si conviene esperar?"]);
});

test("voz: lo que escribe la IA se dice bien (negritas, cuentas, rangos, fechas, razones sociales, números en palabras)", () => {
  const d = (t) => V.frases(V.paraDecir(t));
  assert.deepEqual(d("Le quedaría **40,000 MXN**. – Ingreso bruto: 2,000 kg × 21.50 = 43,000 MXN."),
    ["Le quedaría cuarenta mil pesos.", "Ingreso bruto: dos mil kilos por veintiún pesos con cincuenta, igual a cuarenta y tres mil pesos."]);
  assert.deepEqual(d("Contacte a \"Empaque Del Pacífico S.A. de C.V.\" (56 km)."), ["Contacte a Empaque Del Pacífico, cincuenta y seis kilómetros."]);
  assert.deepEqual(d("Ingreso por ha (≈ $409 mil), con 53 t/ha."), ["Ingreso por hectárea, unos cuatrocientos nueve mil pesos, con cincuenta y tres toneladas por hectárea."]);
  assert.deepEqual(d("Merma de 2–5 %. Baja a 18.9 MXN/kg en 2026-12. Hay 21 compradores y 1 central."),
    ["Merma de dos a cinco por ciento.", "Baja a dieciocho pesos con noventa el kilo en diciembre de dos mil veintiséis.", "Hay veintiún compradores y una central."]);
  assert.deepEqual(d("Empaque Sa De Cv, en Coahuayana, Mich., aprox. 43 km"), ["Empaque, en Coahuayana, Michoacán, aproximadamente cuarenta y tres kilómetros."]);
});

test("números en palabras", () => {
  assert.equal(V.numeroEnPalabras(0), "cero");
  assert.equal(V.numeroEnPalabras(100), "cien");
  assert.equal(V.numeroEnPalabras(2026), "dos mil veintiséis");
  assert.equal(V.numeroEnPalabras(21000), "veintiún mil");
  assert.equal(V.numeroEnPalabras(1500000), "un millón quinientos mil");
  assert.equal(V.numeroEnPalabras(144264), "ciento cuarenta y cuatro mil doscientos sesenta y cuatro");
  assert.equal(V.enPalabras("21 pesos con 67"), "veintiún pesos con sesenta y siete");
  assert.equal(V.enPalabras("el 1 de diciembre"), "el uno de diciembre");
});

test("voz del navegador: une oraciones en bloques para no hacer huecos", () => {
  assert.deepEqual(V.bloques(["Uno.", "Dos.", "Tres.", "x".repeat(230)]), ["Uno.", "Dos. Tres.", "x".repeat(230)]); // la primera va sola: empieza a hablar enseguida
});

test("voz: cifras grandes redondeadas, 'pesos kg', 'peso' en plural y decimales que no son dinero", () => {
  const d = (t) => V.paraDecir(t);
  assert.equal(d("Le quedan unos 210,199 pesos."), "Le quedan unos doscientos diez mil pesos.");
  assert.equal(d("Le quedan 40,000 pesos."), "Le quedan cuarenta mil pesos.");
  assert.equal(d("En La Paz, 46 pesos kg."), "En La Paz, cuarenta y seis pesos el kilo.");
  assert.equal(d("a 21 peso el kilo"), "a veintiún pesos el kilo.");
  assert.equal(d("1.50 t de guayaba"), "uno punto cinco toneladas de guayaba.");
});

test("voz: 'por kilogramo' se dice 'el kilo' y un precio con centavos antes de 'el kilo' lleva 'pesos'", () => {
  const d = (t) => V.paraDecir(t);
  assert.equal(d("El limón se paga 21.67 pesos por kilogramo en la central."), "El limón se paga veintiún pesos con sesenta y siete el kilo en la central.");
  assert.equal(d("a 18.85 el kilo"), "a dieciocho pesos con ochenta y cinco el kilo.");
  assert.equal(d("pida al menos 6 pesos por kilogramo"), "pida al menos seis pesos el kilo.");
});

test("voz: palabras en mayúsculas que no son siglas se leen como palabra; precios con MXN/kg sin 'pesos' doble", () => {
  assert.equal(V.sinFormato("Central de Abasto INDIA, Tijuana, según el SNIIM."), "Central de Abasto India, Tijuana, según el SNIIM.");
  assert.equal(V.paraDecir("$21.50 MXN/kg"), "veintiún pesos con cincuenta el kilo.");
  assert.equal(V.paraDecir("35.00 MXN/pieza"), "treinta y cinco pesos la pieza.");
  assert.equal(V.paraDecir("Pagan $ 21.50 pesos el kilo."), "Pagan veintiún pesos con cincuenta el kilo.");
});

test("voz: '$8 pesos', '$7.50/kg ($150.00 la caja)', coma decimal y miles con espacio", () => {
  assert.equal(V.paraDecir("La oferta de $8 pesos el kilo es normal."), "La oferta de ocho pesos el kilo es normal.");
  assert.equal(V.paraDecir("Limón · 400 kg · en huerta · $7.50/kg ($150.00 la caja)."), "Limón, cuatrocientos kilos, en huerta, siete pesos con cincuenta el kilo, ciento cincuenta pesos la caja.");
  assert.equal(V.paraDecir("El mamón cuesta 21,50 pesos el kilo."), "El mamón cuesta veintiún pesos con cincuenta el kilo.");
  assert.equal(V.paraDecir("obtendría unos 65 200 pesos."), "obtendría unos sesenta y cinco mil pesos.");
});

test("voz por la vía del motor: '$7 pesos', '67 000' con espacio angosto y siglas que se pueden decir", async () => {
  const M = await import(path.join(raiz, "tablero/asistente/motor.js"));
  const dicho = (t) => V.paraDecir(M.vozMensajes([{ texto: "x", voz: t }]));
  assert.equal(dicho("La oferta de $7 pesos el kilo es normal."), "La oferta de siete pesos el kilo es normal.");
  assert.equal(dicho("Le queda 67 000 pesos."), "Le queda sesenta y siete mil pesos.");
  assert.equal(dicho("Salen del SIAP y de las empresas registradas en el INEGI."), "Salen del servicio de estadística agrícola y de las empresas registradas en el INEGI.");
  assert.equal(V.siglasDichas("precios del SNIIM y compradores del DENUE"), "precios de la Secretaría de Economía y compradores del directorio de empresas del INEGI");
});

test("elige sola la mejor voz del aparato: Google en Android y Chrome, Natural de Microsoft en Edge; Piper de respaldo", () => {
  const android = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
  const vAndroid = { name: "Español (México)", lang: "es-MX", localService: true, voiceURI: "es-mx-x-esc-local" };
  assert.equal(V.calidad(vAndroid, android), "natural"); // motor de voz de Google
  assert.equal(V.calidad(vAndroid, "Mozilla/5.0 (X11; Linux x86_64) Firefox/133.0"), "normal");
  // Con voz natural en el aparato, la usa aunque Piper esté instalado (si el productor no eligió otra cosa).
  assert.equal(V.motorVoz({}, true, true, voces[3]), "navegador");
  assert.equal(V.motorVoz({}, true, true, vAndroid, android), "navegador");
  // Aparato con voz robótica o normal (Firefox en Linux, espeak): Piper si está instalado.
  assert.equal(V.motorVoz({}, true, true, voces[0]), "natural");
  assert.equal(V.motorVoz({}, true, true, null), "natural");
  assert.equal(V.motorVoz({}, false, true, voces[0]), "navegador");
  // Lo que eligió el productor manda.
  assert.equal(V.motorVoz({ motor: "natural" }, true, true, voces[3]), "natural");
  assert.equal(V.motorVoz({ motor: "navegador" }, true, true, voces[0]), "navegador");
  // En Edge, entre varias Natural gana la de México.
  const edge = [{ name: "Microsoft Elvira Online (Natural) - Spanish (Spain)", lang: "es-ES", localService: false }, voces[1], voces[3]];
  assert.equal(V.elegirVoz(edge).name, "Microsoft Dalia Online (Natural) - Spanish (Mexico)");
});

test("la primera oración va sola y corta para empezar a hablar enseguida", () => {
  const p = V.primeraCorta(["Limón hoy en Guadalajara: 21 pesos con 67 el kilo, frente a 19 pesos la semana pasada en la misma central.", "Dos."]);
  assert.equal(p[0], "Limón hoy en Guadalajara: 21 pesos con 67 el kilo,");
  assert.deepEqual(V.primeraCorta(["Corta.", "Dos."]), ["Corta.", "Dos."]);
});

test("se calla si la persona habla: nivel sostenido sobre el fondo, no un golpe ni el eco", () => {
  const d = V.detectorInterrupcion();
  let t = 0, corta = false;
  for (; t < 450; t += 50) corta ||= d(0.02, t); // calibración: eco y ruido de fondo
  for (let i = 0; i < 2; i++, t += 50) corta ||= d(0.2, t); // un golpe de 100 ms
  corta ||= d(0.02, (t += 50));
  assert.equal(corta, false);
  for (let i = 0; i < 8; i++, t += 50) corta ||= d(0.15, t); // habla 400 ms
  assert.equal(corta, true);
  const d2 = V.detectorInterrupcion();
  let c2 = false;
  for (let x = 0; x < 3000; x += 50) c2 ||= d2(0.03 + 0.01 * Math.sin(x), x); // solo el eco del asistente
  assert.equal(c2, false);
});

test("cifras como persona: un decimal en pesos, 'veintiuno el kilo' y sin símbolos de la IA", () => {
  assert.equal(V.paraDecir("La papaya está a 4.6 MXN/kg."), "La papaya está a cuatro pesos con sesenta el kilo.");
  assert.equal(V.paraDecir("Limón: 21 el kilo."), "Limón: veintiuno el kilo.");
  assert.equal(V.paraDecir("El precio mediano es ≈ 20.5 MXN por kg."), "El precio mediano es unos veinte pesos con cincuenta el kilo.");
});

test("voz: un precio sin la palabra pesos se dice en pesos, no 'punto cinco' (y lo que no es precio se queda igual)", () => {
  const d = (t) => V.paraDecir(t);
  assert.equal(d("El limón en Monterrey está a 17.5 y en Guadalajara a 20.5."), "El limón en Monterrey está a diecisiete pesos con cincuenta y en Guadalajara a veinte pesos con cincuenta.");
  assert.equal(d("Central de Pachuca, 15 pesos; Tampico, 16.32"), "Central de Pachuca, quince pesos, Tampico, dieciséis pesos con treinta y dos.");
  assert.equal(d("Le ofrecen 7.5 por kilo de mango."), "Le ofrecen siete pesos con cincuenta el kilo de mango.");
  assert.match(d("El limón subió 14.21 % y se paga a 18 pesos."), /catorce punto veintiuno por ciento/);
  assert.match(d("Se paga bien y rinde 17.5 toneladas por hectárea."), /diecisiete punto cinco toneladas/);
  assert.match(d("La merma fue de 3.5 y le pagan 40,000 pesos."), /tres punto cinco/);
  assert.equal(d("Mañana: máxima de 31.5 y mínima de 19.5."), "Mañana: máxima de treinta y uno punto cinco y mínima de diecinueve punto cinco.");
});
