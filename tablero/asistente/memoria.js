// Memoria privada del productor: vive solo en este navegador (IndexedDB). Nada se envía al observatorio.
// Si el navegador no permite IndexedDB (modo privado estricto), funciona en memoria y lo avisa.
const DB = "oaic-vende", TIENDA = "kv";
let disponible = true;

function abrir() {
  return new Promise((ok, mal) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(TIENDA);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => mal(r.error);
    } catch (e) { mal(e); }
  });
}

const enMemoria = {};

export async function leer(clave, porDefecto) {
  try {
    const db = await abrir();
    return await new Promise((ok) => {
      const q = db.transaction(TIENDA).objectStore(TIENDA).get(clave);
      q.onsuccess = () => ok(q.result === undefined ? porDefecto : q.result);
      q.onerror = () => ok(porDefecto);
    });
  } catch {
    disponible = false;
    return clave in enMemoria ? enMemoria[clave] : porDefecto;
  }
}

export async function guardar(clave, valor) {
  enMemoria[clave] = valor;
  try {
    const db = await abrir();
    await new Promise((ok, mal) => {
      const t = db.transaction(TIENDA, "readwrite");
      t.objectStore(TIENDA).put(JSON.parse(JSON.stringify(valor)), clave);
      t.oncomplete = ok; t.onerror = () => mal(t.error);
    });
  } catch { disponible = false; }
}

export async function borrarTodo() {
  for (const k of Object.keys(enMemoria)) delete enMemoria[k];
  try { await new Promise((ok) => { const r = indexedDB.deleteDatabase(DB); r.onsuccess = r.onerror = r.onblocked = ok; }); } catch { /* sin IndexedDB */ }
}

export function persistente() { return disponible; }

// Recordatorio semanal de respaldo: solo si hay ofertas guardadas, si nunca exportó o lo hizo hace más de 7 días, y si
// no lo descartó en los últimos 7 días. (Las ofertas viven solo en este teléfono: si lo pierde, las pierde.)
const SEMANA = 7 * 86400000;
export function necesitaRespaldo(estado, ultimoRespaldo, descartado, ahora = new Date()) {
  const ofertas = ((estado && estado.ofertas) || []).filter((o) => o && o.estado !== "cancelada");
  if (!ofertas.length) return false;
  const t = ahora.getTime();
  const hace = (iso) => { const x = iso ? new Date(iso).getTime() : NaN; return Number.isFinite(x) ? t - x : Infinity; };
  if (hace(descartado) < SEMANA) return false;
  if (hace(ultimoRespaldo) < SEMANA) return false;
  // Si ya respaldó, solo hace falta otra vez si hay ofertas nuevas o cambiadas después de ese respaldo.
  if (Number.isFinite(hace(ultimoRespaldo))) return ofertas.some((o) => hace(((o.historial || []).slice(-1)[0] || {}).fecha || o.creada) < hace(ultimoRespaldo));
  return true;
}

export function exportar(estado, chat) {
  const blob = new Blob([JSON.stringify({ esquema: "oaic-vende/1", exportado: new Date().toISOString(), estado, chat }, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `oaic-vende-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Revisa TODO el respaldo antes de tocar nada. Si algo no cuadra (tipos, largos, rangos, fechas), no se carga nada.
// Devuelve una copia limpia: solo los campos conocidos, el chat como texto plano (sin marcas de color) y sin el
// historial de la IA (un respaldo ajeno podría traer respuestas falsas "del asistente").
const ESTADOS_OFERTA = ["borrador", "lista", "contactando", "negociando", "acordada", "entregada", "cobrada", "cerrada", "cancelada"];
const NO_VALIDO = "El archivo no es un respaldo válido.";
const texto = (x, max, opcional = true) => (x === undefined || x === null ? opcional : typeof x === "string" && x.length <= max);
const numero = (x, min, max, opcional = true) => (x === undefined || x === null ? opcional : typeof x === "number" && Number.isFinite(x) && x >= min && x <= max);
const fechaIso = (x) => x === undefined || x === null || (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(new Date(`${x}T00:00:00`).getTime()) && new Date(`${x}T00:00:00`).toISOString().slice(0, 10) === x);
const sinMarcas = (t) => String(t || "").replace(/\{\{[vra]\|([^}]*)\}\}/g, "$1");

export function validarRespaldo(d) {
  const mal = () => { throw new Error(NO_VALIDO); };
  if (!d || typeof d !== "object" || d.esquema !== "oaic-vende/1" || !d.estado || typeof d.estado !== "object" || Array.isArray(d.estado)) mal();
  const e = d.estado;
  const p = e.perfil || {};
  if (typeof p !== "object" || Array.isArray(p)) mal();
  if (!texto(p.nombre, 200) || !texto(p.municipio, 200) || !texto(p.estado, 200) || !texto(p.municipio_cve, 10)) mal();
  if (p.cultivos !== undefined && (!Array.isArray(p.cultivos) || p.cultivos.length > 20 || !p.cultivos.every((c) => typeof c === "string" && /^[a-z]{2,20}$/.test(c)))) mal();
  const perfil = {};
  for (const k of ["nombre", "municipio", "estado", "municipio_cve"]) if (p[k]) perfil[k] = p[k];
  if (p.cultivos) perfil.cultivos = p.cultivos.slice();
  // Revisión general de cada oferta (tipos, tamaños y profundidad) más los campos clave con sus rangos.
  const seguro = (x, prof = 0) => {
    if (prof > 6) return false;
    if (x === null || typeof x === "boolean") return true;
    if (typeof x === "string") return x.length <= 2000;
    if (typeof x === "number") return Number.isFinite(x) && Math.abs(x) <= 1e12;
    if (Array.isArray(x)) return x.length <= 500 && x.every((y) => seguro(y, prof + 1));
    if (typeof x === "object") { const ks = Object.keys(x); return ks.length <= 60 && ks.every((k) => k.length <= 40 && seguro(x[k], prof + 1)); }
    return false;
  };
  const ofertas = [];
  if (e.ofertas !== undefined && (!Array.isArray(e.ofertas) || e.ofertas.length > 500)) mal();
  for (const o of e.ofertas || []) {
    if (o === null || typeof o !== "object" || Array.isArray(o)) continue; // entradas vacías o raras: se ignoran
    const t = o.trato;
    const ok = seguro(o) && typeof o.id === "string" && /^[\w-]{1,60}$/.test(o.id) && typeof o.fruta === "string" && /^[a-z]{2,20}$/.test(o.fruta) &&
      ESTADOS_OFERTA.includes(o.estado) && numero(o.kg, 1, 10000000) && numero(o.piezas, 1, 10000000) && numero(o.precio, 0, 100000) &&
      numero(o.precio_caja, 0, 1000000) && numero(o.ofrecido, 0, 100000) && fechaIso(o.fecha) && texto(o.municipio, 200) &&
      (o.entrega === undefined || o.entrega === null || ["huerta", "destino"].includes(o.entrega) || (typeof o.entrega === "object" && numero(o.entrega.kg_recibidos, 0, 10000000))) &&
      (o.historial === undefined || Array.isArray(o.historial)) &&
      (o.contactos === undefined || (Array.isArray(o.contactos) && o.contactos.every((c) => c && typeof c === "object" && texto(c.nombre, 200) && texto(c.tel, 20)))) &&
      (t === undefined || t === null || (typeof t === "object" && texto(t.comprador, 200) && numero(t.precio, 0, 100000) && numero(t.anticipo_pct, 0, 100)));
    if (!ok) mal();
    ofertas.push(JSON.parse(JSON.stringify(o)));
  }
  if (e.fruta !== undefined && e.fruta !== null && !(typeof e.fruta === "string" && /^[a-z]{2,20}$/.test(e.fruta))) mal();
  if (d.chat !== undefined && !Array.isArray(d.chat)) mal();
  const chat = [];
  for (const h of (d.chat || []).slice(-300)) {
    if (!h || typeof h !== "object" || !["bot", "yo"].includes(h.q) || !h.m || typeof h.m !== "object") continue; // raras: se ignoran
    if (typeof h.m.texto !== "string") continue;
    if (h.m.texto.length > 2000) mal();
    chat.push({ q: h.q, m: { texto: sinMarcas(h.m.texto) } }); // solo texto plano: sin tarjetas, botones ni marcas de color
  }
  return { estado: { perfil, ofertas, ...(e.fruta ? { fruta: e.fruta } : {}), ...(typeof e.oferta_activa === "string" && e.oferta_activa.length <= 60 ? { oferta_activa: e.oferta_activa } : {}) }, chat };
}

export async function importar(archivo) {
  let d;
  try { d = JSON.parse(await archivo.text()); } catch { throw new Error(NO_VALIDO); }
  return validarRespaldo(d);
}
