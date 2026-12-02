// Pruebas de la pestaña Clima del mapa (node --test tests/js/clima.test.mjs), sin red: se simula Open-Meteo.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const codigo = fs.readFileSync(path.join(raiz, "tablero/clima.js"), "utf8");

function cargar(fetchFalso) {
  const ctx = { fmt: (v, d = 0) => (v == null ? "—" : Number(v).toFixed(d)), esc: (s) => String(s ?? ""), fetch: fetchFalso,
    URLSearchParams, Date, Math, Object, Array, Number, String, Error, JSON, console };
  vm.createContext(ctx);
  // Las declaraciones de nivel superior de un script clásico quedan visibles con este epílogo.
  vm.runInContext(codigo + "\n;globalThis.__C={colorClima,cieloWMO,centroClima,agrupar,pedirPronostico,ALERTAS_CLIMA,MAX_PUNTOS};", ctx);
  return ctx.__C;
}

function respuesta(lat, lon, tmin = 10) {
  const n = lat.length, dia = (v) => Array(7).fill(v);
  return lat.map((_, i) => ({ daily: { time: ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"],
    temperature_2m_max: dia(25 + i), temperature_2m_min: dia(tmin), precipitation_sum: dia(0), precipitation_probability_max: dia(5), weather_code: dia(0) } }))
    .slice(0, n);
}

test("colores: temperatura de frío a calor y lluvia de seco a mucha", () => {
  const C = cargar();
  assert.equal(C.colorClima(-5, "tmin"), "#313695");
  assert.equal(C.colorClima(45, "tmax"), "#a50026");
  assert.equal(C.colorClima(0, "lluvia"), "#f7fbff");
  assert.equal(C.colorClima(80, "lluvia"), "#08519c");
  assert.equal(C.colorClima(null, "tmax"), "#8a9690");
});

test("cielo WMO en palabras", () => {
  const C = cargar();
  assert.equal(C.cieloWMO(0)[1], "despejado");
  assert.equal(C.cieloWMO(63)[1], "lluvia");
  assert.equal(C.cieloWMO(95)[1], "tormenta");
});

test("centro de un polígono y de la parte más grande de un multipolígono", () => {
  const C = cargar();
  const cuadro = (x, y, d) => [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]];
  assert.equal(JSON.stringify(Array.from(C.centroClima({ type: "Polygon", coordinates: cuadro(-104, 19, 2) }), (v) => +v.toFixed(6))), "[20,-103]");
  const c = C.centroClima({ type: "MultiPolygon", coordinates: [cuadro(-115, 18, 0.1), cuadro(-104, 19, 2)] });
  assert.ok(c[1] > -105, "la isla chica no mueve el centro");
});

test("avisos de helada, calor y lluvia fuerte", () => {
  const C = cargar();
  const ok = (k, x) => C.ALERTAS_CLIMA.find((a) => a.k === k).prueba(x);
  assert.ok(ok("helada", { tmin: 3 }) && !ok("helada", { tmin: 3.1 }));
  assert.ok(ok("calor", { tmax: 38 }) && !ok("calor", { tmax: 37.9 }));
  assert.ok(ok("lluvia", { lluvia: 50 }) && !ok("lluvia", { lluvia: null }));
});

test("muchos municipios se agrupan en una rejilla de a lo más MAX_PUNTOS consultas y todos reciben pronóstico", async () => {
  const pedidos = [];
  const C = cargar(async (url) => {
    const q = new URL(url).searchParams, lat = q.get("latitude").split(","), lon = q.get("longitude").split(",");
    pedidos.push(lat.length);
    return { ok: true, status: 200, json: async () => (lat.length === 1 ? respuesta(lat, lon)[0] : respuesta(lat, lon)) };
  });
  const puntos = Array.from({ length: 570 }, (_, i) => ({ id: `20${String(i).padStart(3, "0")}`, lat: 16 + (i % 30) * 0.05, lon: -98 + Math.floor(i / 30) * 0.15 }));
  const g = C.agrupar(puntos);
  assert.ok(g.celdas.length <= C.MAX_PUNTOS && g.km > 0);
  const P = await C.pedirPronostico("20", puntos);
  assert.equal(P.datos.length, 570);
  assert.ok(P.datos.every((d) => d.dias.length === 7 && d.id.startsWith("20")));
  assert.equal(pedidos.reduce((a, b) => a + b, 0), g.celdas.length);
  // Pocos puntos: uno por consulta, sin rejilla; y la respuesta se reutiliza 30 minutos.
  const P2 = await C.pedirPronostico("06", puntos.slice(0, 10));
  assert.equal(P2.km, 0);
  const antes = pedidos.length;
  await C.pedirPronostico("06", puntos.slice(0, 10));
  assert.equal(pedidos.length, antes);
});

test("demasiadas consultas: mensaje claro", async () => {
  const C = cargar(async () => ({ ok: false, status: 429, json: async () => ({}) }));
  await assert.rejects(C.pedirPronostico("MX", [{ id: "01", lat: 21, lon: -102 }]), /demasiadas consultas/);
});
