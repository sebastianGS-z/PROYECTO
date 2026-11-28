// Voz natural en la página: Piper (VITS) corriendo en el navegador con @diffusionstudio/vits-web (licencia MIT).
// Se ejecuta en un Web Worker para que el chat no se congele mientras se genera el audio.
// Voz: es_MX-ald-medium (Piper, conjunto de datos "Ald", Unlicense / dominio público). El modelo (~63 MB) se descarga
// una sola vez a pedido del productor y queda guardado en el navegador (OPFS).
const LIB = "https://cdn.jsdelivr.net/npm/@diffusionstudio/vits-web@1.0.3/+esm"; // versión fija
const VOZ = "es_MX-ald-medium";
let tts = null;
const lib = async () => (tts ??= await import(LIB));

self.onmessage = async (e) => {
  const { id, tipo, texto } = e.data || {};
  try {
    const t = await lib();
    if (tipo === "estado") {
      self.postMessage({ id, ok: true, instalada: (await t.stored()).includes(VOZ) });
    } else if (tipo === "instalar") {
      await t.download(VOZ, (p) => { if (p && p.total) self.postMessage({ id, progreso: p.loaded / p.total }); });
      self.postMessage({ id, ok: true });
    } else if (tipo === "decir") {
      const wav = await t.predict({ text: texto, voiceId: VOZ });
      self.postMessage({ id, ok: true, wav });
    } else if (tipo === "quitar") {
      await t.remove(VOZ);
      self.postMessage({ id, ok: true });
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.message) || err) });
  }
};
