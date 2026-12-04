// AGROCOL sin conexión: si se cae el internet, el sitio sigue abriendo con los últimos datos que se vieron.
// Estrategia: primero la red (datos frescos) con un tiempo límite; si falla, la copia guardada.
const VERSION = "agrocol-v2";
const BASICOS = [
  "inicio.html", "colima.html", "directo.html", "cliente.html", "mapa.html", "preguntas.html", "inteligencia.html", "asistente.html",
  "manifest.webmanifest", "marca/icono.svg", "marca/icono-192.png",
  "asistente/config.js", "asistente/liquidacion.js", "asistente/flotante.js", "asistente/motor.js",
  "asistente/motor/texto.js", "asistente/motor/mercado.js", "asistente/motor/mapa.js", "asistente/motor/ofertas.js",
  "asistente/ia.js",
  "asistente/precios.js", "asistente/voz.js", "asistente/memoria.js", "asistente/dictado.js",
  "../data/publico/asistente/base.json", "../data/publico/asistente/frutas_estados.json", "../data/publico/asistente/precios.json", "../data/publico/asistente/proyecto.json",
  ...["papaya", "platano", "mango", "sandia", "pina", "tamarindo", "melon", "aguacate", "coco", "guanabana", "guayaba", "limon"]
    .map((f) => `../data/publico/asistente/fruta_${f}.json`),
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => Promise.allSettled(BASICOS.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

function conLimite(promesa, ms) {
  return new Promise((ok, mal) => { const t = setTimeout(() => mal(new Error("lento")), ms); promesa.then((r) => { clearTimeout(t); ok(r); }, (e) => { clearTimeout(t); mal(e); }); });
}

self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== self.location.origin) return;  // la IA y los mapas externos van directo
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const resp = await conLimite(fetch(r), 4000);
      if (resp.ok) cache.put(r, resp.clone());
      return resp;
    } catch {
      const guardada = await cache.match(r, { ignoreSearch: true });
      if (guardada) return guardada;
      if (r.mode === "navigate") return (await cache.match("inicio.html")) || Response.error();
      return Response.error();
    }
  })());
});
