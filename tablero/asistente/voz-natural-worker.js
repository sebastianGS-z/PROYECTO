// Voz natural en la página: Piper (VITS) corriendo en el navegador, en un Web Worker para que el chat no se congele.
// De @diffusionstudio/vits-web (MIT) se usan las rutas de los modelos, la lista de voces guardadas y el borrado;
// la descarga y la síntesis las hacemos aquí para:
//  - guardar el modelo solo cuando la descarga terminó completa;
//  - cargar el modelo UNA vez y reutilizarlo (vits-web lo vuelve a cargar en cada frase, lo que mete pausas largas);
//  - controlar la velocidad con ``length_scale`` del modelo (no cambia el tono de la voz, como sí pasa al acelerar el audio);
//  - devolver el audio crudo sin los silencios de inicio y fin, para que la página una las frases sin huecos.
// Voces: es_MX-ald-medium y es_MX-claude-high (Piper; datos de dominio público). Se descargan a pedido del productor.
import { recortarSilencio } from "./voz.js";

const VERSION = "1.0.3"; // versión fija
const LIB = `https://cdn.jsdelivr.net/npm/@diffusionstudio/vits-web@${VERSION}/+esm`;
const PIPER = `https://cdn.jsdelivr.net/npm/@diffusionstudio/vits-web@${VERSION}/dist/piper-DeOu3H9E.js`;
const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/+esm";

let lib = null, ort = null, piper = null;
const cargarLib = async () => (lib ??= await import(LIB));
const modelos = new Map(); // voz → { sesion, config }

async function archivo(nombre) {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("piper");
  return (await dir.getFileHandle(nombre)).getFile();
}

// Descarga el modelo y su configuración y los guarda en OPFS con los mismos nombres que usa vits-web
// (así ``stored`` y ``remove`` siguen sirviendo). Se espera a que la escritura termine antes de avisar "listo".
async function descargar(voz, alProgreso) {
  const t = await cargarLib();
  const ruta = t.PATH_MAP[voz];
  if (!ruta) throw new Error(`voz desconocida: ${voz}`);
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("piper", { create: true });
  for (const url of [`${t.HF_BASE}/${ruta}.json`, `${t.HF_BASE}/${ruta}`]) {
    const r = await fetch(url);
    if (!r.ok || !r.body) throw new Error(`no se pudo descargar (${r.status})`);
    const total = Number(r.headers.get("Content-Length") || 0);
    const nombre = url.split("/").at(-1);
    const temporal = await dir.getFileHandle(`${nombre}.descarga`, { create: true });
    const w = await temporal.createWritable();
    const lector = r.body.getReader();
    let llevado = 0;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      await w.write(value);
      llevado += value.length;
      if (url.endsWith(".onnx") && total) alProgreso(llevado / total, total);
    }
    await w.close();
    if (total && llevado !== total) throw new Error("la descarga quedó incompleta");
    // Se copia al nombre definitivo solo cuando está completo: una descarga cortada nunca parece instalada.
    const final = await (await dir.getFileHandle(nombre, { create: true })).createWritable();
    await final.write(await temporal.getFile());
    await final.close();
    await dir.removeEntry(`${nombre}.descarga`);
  }
}

async function modelo(voz) {
  if (modelos.has(voz)) return modelos.get(voz);
  const t = await cargarLib();
  ort ??= await import(ORT);
  ort.env.allowLocalModels = false;
  ort.env.wasm.numThreads = Math.max(1, Math.min(4, (self.navigator && navigator.hardwareConcurrency) || 1));
  ort.env.wasm.wasmPaths = t.ONNX_BASE;
  const ruta = t.PATH_MAP[voz];
  if (!ruta) throw new Error(`voz desconocida: ${voz}`);
  const nombre = ruta.split("/").at(-1);
  const config = JSON.parse(await (await archivo(`${nombre}.json`)).text());
  const sesion = await ort.InferenceSession.create(await (await archivo(nombre)).arrayBuffer());
  const m = { sesion, config };
  modelos.set(voz, m);
  return m;
}

async function fonemas(texto, config) {
  const t = await cargarLib();
  piper ??= await import(PIPER);
  return new Promise((ok, mal) => {
    piper.createPiperPhonemize({
      print: (l) => { try { ok(JSON.parse(l).phoneme_ids); } catch (e) { mal(e); } },
      printErr: (l) => mal(new Error(l)),
      locateFile: (f) => (f.endsWith(".wasm") ? `${t.WASM_BASE}.wasm` : f.endsWith(".data") ? `${t.WASM_BASE}.data` : f),
    }).then((p) => p.callMain(["-l", config.espeak.voice, "--input", JSON.stringify([{ text: texto }]), "--espeak_data", "/espeak-ng-data"])).catch(mal);
  });
}

async function decir(texto, voz, velocidad) {
  const { sesion, config } = await modelo(voz);
  const ids = await fonemas(texto.trim(), config);
  const inf = config.inference || {};
  const v = Math.min(1.25, Math.max(0.7, Number(velocidad) || 1));
  const entradas = {
    input: new ort.Tensor("int64", ids, [1, ids.length]),
    input_lengths: new ort.Tensor("int64", [ids.length]),
    scales: new ort.Tensor("float32", [inf.noise_scale ?? 0.667, (inf.length_scale ?? 1) / v, inf.noise_w ?? 0.8]),
  };
  if (Object.keys(config.speaker_id_map || {}).length) entradas.sid = new ort.Tensor("int64", [0]);
  const { output } = await sesion.run(entradas);
  const sr = config.audio.sample_rate;
  return { pcm: recortarSilencio(output.data, sr), sr };
}

// Una síntesis a la vez: la página pide la frase siguiente mientras suena la actual.
let cola = Promise.resolve();
self.onmessage = (e) => {
  const { id, tipo, texto, voz, velocidad } = e.data || {};
  cola = cola.then(async () => {
    try {
      const t = await cargarLib();
      if (tipo === "estado") {
        self.postMessage({ id, ok: true, instaladas: await t.stored() });
      } else if (tipo === "instalar") {
        await descargar(voz, (progreso, total) => self.postMessage({ id, progreso, total }));
        self.postMessage({ id, ok: true });
      } else if (tipo === "decir") {
        const { pcm, sr } = await decir(texto, voz, velocidad);
        self.postMessage({ id, ok: true, pcm, sr }, [pcm.buffer]);
      } else if (tipo === "quitar") {
        modelos.delete(voz);
        await t.remove(voz);
        self.postMessage({ id, ok: true });
      }
    } catch (err) {
      self.postMessage({ id, ok: false, error: String((err && err.message) || err) });
    }
  });
};
