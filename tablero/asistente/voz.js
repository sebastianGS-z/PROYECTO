// Voz del asistente: texto fácil de pronunciar, frases cortas y elección de la mejor voz del dispositivo.
// Funciones puras (se prueban en Node). La síntesis la hace el navegador (Web Speech API), así que la calidad depende
// de las voces instaladas: en Android y Chrome hay voces naturales; en Linux suele haber solo espeak (robótica).

const SIGLAS = /\b(SNIIM|SIAP|DENUE|INEGI|UN Comtrade|Comtrade|OAIC|SCIAN|HS \d+)\b/g;

// Convierte el texto de pantalla en algo que una voz sintética lea con claridad.
export function pronunciable(t) {
  return String(t || "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .replace(/Fuente:[^.\n]*/g, " ")
    .replace(SIGLAS, " ")
    .replace(/\bc\/semilla\b/gi, "con semilla").replace(/\bs\/semilla\b/gi, "sin semilla")
    .replace(/#\s*(\d+)/g, "número $1")
    .replace(/(\d[\d,]*)\.(\d{2})\s*MXN\/kg/g, "$1 pesos con $2 el kilo").replace(/(\d[\d,]*)\.(\d{2})\s*MXN\/pieza/g, "$1 pesos con $2 la pieza")
    .replace(/MXN\/kg/g, "pesos el kilo").replace(/MXN\/pieza/g, "pesos la pieza").replace(/\bMXN\b/g, "pesos")
    .replace(/\$\s?(\d[\d,]*)\.(\d{2})/g, "$1 pesos con $2").replace(/\$\s?(\d[\d,]*)/g, "$1 pesos")
    .replace(/\+\s?(\d+(?:\.\d+)?)\s*%/g, "más $1 por ciento").replace(/(^|[\s(])-\s?(\d+(?:\.\d+)?)\s*%/g, "$1menos $2 por ciento")
    .replace(/(\d)\s*%/g, "$1 por ciento")
    .replace(/(\d)\s*t\/ha\b/g, "$1 toneladas por hectárea").replace(/(\d)\s*t\b/g, "$1 toneladas").replace(/(\d)\s*ha\b/g, "$1 hectáreas")
    .replace(/(\d)\s*km\b/g, "$1 kilómetros").replace(/(\d)\s*kg\b/g, "$1 kilos")
    .replace(/(\d),(\d{3})\b/g, "$1$2")
    .replace(/\s*[·—–|]\s*/g, ", ").replace(/[()[\]{}#/*_~•]/g, " ").replace(/\s*;\s*/g, ", ")
    .replace(/\s+([,.:!?])/g, "$1").replace(/([,.])\1+/g, "$1").replace(/,\s*\./g, ".").replace(/\s{2,}/g, " ").trim();
}

// Divide en frases de hasta ``max`` caracteres (por punto, luego por coma): la voz suena más pausada y en Chrome
// evita que una lectura larga se corte a los 15 segundos.
export function frases(texto, max = 180) {
  const out = [];
  const partes = String(texto || "").replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/);
  for (const p of partes) {
    if (p.length <= max) { if (p) out.push(p); continue; }
    let actual = "";
    for (const trozo of p.split(/(?<=,)\s+/)) {
      if ((actual + " " + trozo).trim().length > max && actual) { out.push(actual.trim()); actual = ""; }
      if (trozo.length > max) {
        for (const pal of trozo.split(" ")) {
          if ((actual + " " + pal).trim().length > max && actual) { out.push(actual.trim()); actual = ""; }
          actual = (actual + " " + pal).trim();
        }
      } else actual = (actual + " " + trozo).trim();
    }
    if (actual) out.push(actual.trim());
  }
  return out;
}

export function calidad(v) {
  if (!v) return "sin voz";
  const n = v.name || "";
  if (/espeak|robot|festival|mbrola/i.test(n)) return "robotica";
  if (/natural|neural|online|premium|enhanced|mejorad/i.test(n) || /^Google /.test(n)) return "natural";
  return "normal";
}

function puntos(v) {
  const lang = (v.lang || "").replace("_", "-");
  if (!/^es/i.test(lang)) return -1;
  let p = { natural: 300, normal: 200, robotica: 50 }[calidad(v)];
  p += /^es-MX$/i.test(lang) ? 30 : /^es-(US|419)$/i.test(lang) ? 20 : /^es-ES$/i.test(lang) ? 5 : 10;
  if (/paulina|dalia|jorge|sabina|monica|mónica|raul|raúl/i.test(v.name || "")) p += 5;
  return p;
}

// La mejor voz en español; la que eligió el productor tiene prioridad. Sin voces en español: null.
export function elegirVoz(voces, preferida = null) {
  const lista = voces || [];
  if (preferida) { const x = lista.find((v) => v.name === preferida); if (x) return x; }
  const es = lista.filter((v) => puntos(v) >= 0).sort((a, b) => puntos(b) - puntos(a));
  return es[0] || null;
}

export function vocesEspanol(voces) {
  return (voces || []).filter((v) => puntos(v) >= 0).sort((a, b) => puntos(b) - puntos(a));
}

// Motor a usar: la voz natural (Piper en la página) cuando está instalada, salvo que el productor elija la del navegador.
export function motorVoz(pref, naturalLista, hayNavegador) {
  if (naturalLista && (pref || {}).motor !== "navegador") return "natural";
  if (hayNavegador) return "navegador";
  return naturalLista ? "natural" : null;
}

export function velocidadReproduccion(v) {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(1.2, Math.max(0.7, x)) : 1;
}
