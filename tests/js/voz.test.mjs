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
