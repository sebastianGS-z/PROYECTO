// Dictado propio: graba lo que dice el productor y lo convierte en texto en el servidor del asistente (Whisper en Groq,
// con Workers AI de respaldo). Sirve donde el reconocimiento de voz del navegador no funciona: Firefox, Chromium y
// Brave en Linux, la app de escritorio… (ahí el navegador dice que hay voz, pero falla con el error "network").
// El audio no se guarda en ningún lado: se manda, se transcribe y se descarta.

export const MAX_MS = 15000; // una pregunta hablada cabe de sobra en 15 segundos
export const MAX_BYTES = 1500000;

export function urlDictado(iaUrl) {
  return iaUrl ? String(iaUrl).replace(/\/chat\/?$/, "/voz") : null;
}

// ¿El reconocimiento de voz del navegador funciona de verdad? Google Chrome (con su servicio de voz), Edge fuera de
// Linux y Safari sí. Chromium, Brave, Opera, Firefox o la app de escritorio dicen tenerlo pero contestan "network".
export function reconocimientoNativoConfiable(nav = {}) {
  const ua = String(nav.userAgent || "");
  const marcas = ((nav.userAgentData && nav.userAgentData.brands) || []).map((b) => b.brand);
  const linux = /Linux/.test(ua) && !/Android/.test(ua);
  if (/Firefox\//.test(ua) || /Electron\//.test(ua) || nav.brave) return false;
  if (marcas.includes("Google Chrome")) return true;
  if (marcas.includes("Microsoft Edge")) return !linux;
  if (marcas.length) return false; // Chromium, Brave, Opera…: sin el servicio de voz de Google
  if (/Android/.test(ua) && /Chrome\//.test(ua)) return true; // Chrome de Android viejo sin userAgentData
  if (/Safari\//.test(ua) && !/Chrome\/|Chromium\//.test(ua)) return true; // Safari (iPhone, Mac)
  return false;
}

// ¿Se puede grabar en este navegador? (micrófono y MediaRecorder; en http solo en localhost)
export function puedeGrabar(w = globalThis) {
  return !!(w.MediaRecorder && w.navigator && w.navigator.mediaDevices && w.navigator.mediaDevices.getUserMedia);
}

export function formatoGrabacion(MR) {
  for (const t of ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4"]) if (MR && MR.isTypeSupported && MR.isTypeSupported(t)) return t;
  return "";
}

// Mensaje cuando el reconocimiento del navegador falla: dice la causa probable sin culpar al internet si sí hay.
export function mensajeErrorMic(error, { enLinea = true, hayDictado = false } = {}) {
  if (error === "not-allowed" || error === "service-not-allowed") return "No tengo permiso para usar el micrófono. Permítalo en el candado de la barra de direcciones.";
  if (error === "audio-capture") return "No encuentro un micrófono. Revise que esté conectado y que ninguna otra aplicación lo esté usando.";
  if (error === "network") {
    if (!enLinea) return "Se perdió la conexión a internet. Revise su señal o escriba su pregunta.";
    return hayDictado ? "El reconocimiento de voz de este navegador no funciona; ya lo cambié por el del asistente. Repítame su pregunta, por favor."
      : "Este navegador no trae el reconocimiento de voz. Ábralo en Google Chrome o escriba su pregunta.";
  }
  return "";
}

// Graba hasta que el productor deja de hablar (~1.5 s de silencio después de hablar), hasta MAX_MS, o hasta detener().
// Devuelve { listo: Promise<Blob|null>, detener }. null = no se oyó nada.
export function grabar({ onEstado = () => {}, maxMs = MAX_MS, silencioMs = 1500, sinVozMs = 7000, w = globalThis } = {}) {
  let detenerYa = () => {};
  const listo = (async () => {
    const flujo = await w.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const tipo = formatoGrabacion(w.MediaRecorder);
    const rec = new w.MediaRecorder(flujo, tipo ? { mimeType: tipo, audioBitsPerSecond: 32000 } : undefined);
    const partes = [];
    let hablo = false;
    rec.ondataavailable = (e) => { if (e.data && e.data.size) partes.push(e.data); };
    // Detector de silencio con el nivel del micrófono
    let ctx = null, timer = null;
    try {
      const AC = w.AudioContext || w.webkitAudioContext;
      ctx = new AC();
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      ctx.createMediaStreamSource(flujo).connect(an);
      const buf = new Float32Array(an.fftSize);
      const inicio = Date.now();
      let ultimaVoz = 0;
      timer = setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let s = 0; for (const x of buf) s += x * x;
        const nivel = Math.sqrt(s / buf.length);
        const ahora = Date.now();
        if (nivel > 0.02) { if (!hablo) onEstado("escuchando"); hablo = true; ultimaVoz = ahora; }
        if ((hablo && ahora - ultimaVoz > silencioMs) || (!hablo && ahora - inicio > sinVozMs) || ahora - inicio > maxMs) parar();
      }, 100);
    } catch { timer = setTimeout(() => parar(), maxMs); }
    const fin = new Promise((ok) => { rec.onstop = ok; });
    function parar() { clearInterval(timer); clearTimeout(timer); if (rec.state !== "inactive") rec.stop(); }
    detenerYa = parar;
    rec.start(250);
    onEstado("hable");
    await fin;
    for (const t of flujo.getTracks()) t.stop();
    if (ctx) ctx.close().catch(() => {});
    const blob = new w.Blob(partes, { type: rec.mimeType || tipo || "audio/webm" });
    return hablo || blob.size > 8000 ? blob : null;
  })();
  return { listo, detener: () => detenerYa() };
}

// Manda el audio al servidor y devuelve el texto ("" si no entendió).
export async function transcribir(blob, url, fetchFn = fetch, tiempoMs = 20000) {
  if (!blob || !url) return "";
  if (blob.size > MAX_BYTES) throw new Error("audio demasiado largo");
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const t = ctl ? setTimeout(() => ctl.abort(), tiempoMs) : null;
  try {
    const r = await fetchFn(url, { method: "POST", headers: { "Content-Type": blob.type || "audio/webm" }, body: blob, signal: ctl ? ctl.signal : undefined });
    if (!r.ok) throw new Error(`dictado ${r.status}`);
    const j = await r.json();
    return String((j && j.texto) || "").trim();
  } finally { if (t) clearTimeout(t); }
}
