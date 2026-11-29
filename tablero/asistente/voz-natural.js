// Cliente de la voz natural (habla con voz-natural-worker.js). Todas las funciones devuelven promesas.
import { VOCES_NATURALES } from "./voz.js";

let worker = null;
let n = 0;
const pendientes = new Map();

function w() {
  if (!worker) {
    worker = new Worker(new URL("./voz-natural-worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (e) => {
      const { id, progreso, total } = e.data || {};
      const p = pendientes.get(id);
      if (!p) return;
      if (progreso !== undefined) { if (p.alProgreso) p.alProgreso(progreso, total); return; }
      pendientes.delete(id);
      if (e.data.ok) p.ok(e.data); else p.mal(new Error(e.data.error || "error de la voz natural"));
    };
    worker.onerror = (e) => { for (const p of pendientes.values()) p.mal(new Error(e.message || "no se pudo iniciar la voz natural")); pendientes.clear(); worker = null; };
  }
  return worker;
}

function pedir(tipo, extra = {}, alProgreso = null) {
  const id = ++n;
  return new Promise((ok, mal) => { pendientes.set(id, { ok, mal, alProgreso }); w().postMessage({ id, tipo, ...extra }); });
}

export const VOCES = VOCES_NATURALES;
export const disponible = () => typeof Worker !== "undefined" && !!(navigator.storage && navigator.storage.getDirectory);
// Voces naturales guardadas en este navegador (ids).
export const instaladas = async () => { try { return (await pedir("estado")).instaladas || []; } catch { return []; } };
export const instalar = (voz, alProgreso) => pedir("instalar", { voz }, alProgreso);
export const quitar = (voz) => pedir("quitar", { voz });
// Devuelve { pcm: Float32Array, sr } ya sin silencios en las orillas.
export const sintetizar = (texto, voz, velocidad = 1) => pedir("decir", { texto, voz, velocidad });
export const CREDITO = "Voces naturales: Piper es_MX (conjuntos de datos de dominio público) con vits-web y ONNX Runtime (MIT).";
