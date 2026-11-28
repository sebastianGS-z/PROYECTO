// Cliente de la voz natural (habla con voz-natural-worker.js). Todas las funciones devuelven promesas.
let worker = null;
let n = 0;
const pendientes = new Map();

function w() {
  if (!worker) {
    worker = new Worker(new URL("./voz-natural-worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (e) => {
      const { id, progreso } = e.data || {};
      const p = pendientes.get(id);
      if (!p) return;
      if (progreso !== undefined) { if (p.alProgreso) p.alProgreso(progreso); return; }
      pendientes.delete(id);
      if (e.data.ok) p.ok(e.data); else p.mal(new Error(e.data.error || "error de la voz natural"));
    };
    worker.onerror = (e) => { for (const p of pendientes.values()) p.mal(new Error(e.message || "no se pudo iniciar la voz natural")); pendientes.clear(); };
  }
  return worker;
}

function pedir(tipo, extra = {}, alProgreso = null) {
  const id = ++n;
  return new Promise((ok, mal) => { pendientes.set(id, { ok, mal, alProgreso }); w().postMessage({ id, tipo, ...extra }); });
}

export const disponible = () => typeof Worker !== "undefined" && !!(navigator.storage && navigator.storage.getDirectory);
export const instalada = async () => { try { return (await pedir("estado")).instalada; } catch { return false; } };
export const instalar = (alProgreso) => pedir("instalar", {}, alProgreso);
export const quitar = () => pedir("quitar");
export const sintetizar = async (texto) => (await pedir("decir", { texto })).wav;
export const TAMANO_MB = 63;
export const CREDITO = "Voz natural: Piper es_MX-ald-medium (datos Ald, dominio público) con vits-web (MIT).";
