// Voz del asistente: texto fácil de pronunciar, frases cortas y elección de la mejor voz del dispositivo.
// Funciones puras (se prueban en Node). La síntesis la hace el navegador (Web Speech API), así que la calidad depende
// de las voces instaladas: en Android y Chrome hay voces naturales; en Linux suele haber solo espeak (robótica).

const SIGLAS = /\b(SNIIM|SIAP|DENUE|INEGI|UN Comtrade|Comtrade|OAIC|SCIAN|HS \d+)\b/g;
// En vez de borrar las siglas (dejaba "del y de las empresas registradas en el"), se dicen con palabras.
const SIGLA_DICHA = { SIAP: ["el", "servicio de estadística agrícola"], SNIIM: ["la", "Secretaría de Economía"], INEGI: ["el", "INEGI"],
  DENUE: ["el", "directorio de empresas del INEGI"], OAIC: ["el", "observatorio"], SCIAN: ["el", "catálogo de actividades del INEGI"],
  "UN Comtrade": ["el", "registro de comercio de la ONU"], Comtrade: ["el", "registro de comercio de la ONU"] };
export function siglasDichas(t) {
  return String(t || "").replace(/\b(?:(del|de la|de|el|la|al|en el|en la)\s+)?(SNIIM|SIAP|DENUE|INEGI|UN Comtrade|Comtrade|OAIC|SCIAN)\b/g, (m, pre, sig) => {
    const [art, nom] = SIGLA_DICHA[sig];
    const p = (pre || "").toLowerCase();
    const con = /^(del|de la|de)$/.test(p) ? (art === "el" ? "del" : "de la") : p === "al" ? (art === "el" ? "al" : "a la") : /^en/.test(p) ? `en ${art}` : art;
    return `${con} ${nom}`;
  }).replace(/\bHS \d+\b/g, " ");
}

// Siglas que sí se deletrean (o que quita ``pronunciable``); cualquier otra palabra en mayúsculas se lee como palabra.
const SIGLAS_LETRAS = new Set(["SNIIM", "SIAP", "DENUE", "INEGI", "OAIC", "SADER", "SENASICA", "CONAGUA", "SAGARPA", "TECNM", "SCIAN", "CDMX"]);

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MES_CORTO = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, sept: 9, oct: 10, nov: 11, dic: 12 };

// Abreviaturas que la voz no sabe leer (y cuyo punto cortaría la frase a la mitad).
const ABREVIATURAS = [
  [/\baprox\.?(?=\s|$)/gi, "aproximadamente"], [/\bp\.\s?ej\./gi, "por ejemplo"], [/\betc\./gi, "etcétera"], [/\bvs\.?(?=\s)/gi, "contra"],
  [/\b(?:No|Núm|núm)\.\s?(?=\d)/g, "número "], [/\bSr\./g, "señor"], [/\bSra\./g, "señora"], [/\bIng\./g, "ingeniero"], [/\bLic\./g, "licenciado"],
  [/\bDr\./g, "doctor"], [/\bCd\./g, "Ciudad"], [/\bEdo\./g, "Estado"], [/\bMich\./g, "Michoacán"], [/\bJal\./g, "Jalisco"], [/\bCol\.(?=[\s,)]|$)/g, "Colima"],
  [/\bGto\./g, "Guanajuato"], [/\bSin\.(?=[\s,)]|$)/g, "Sinaloa"], [/\bB\.?\s?C\.?\s?S\.?(?=[\s,)]|$)/g, "Baja California Sur"], [/\bQ\.?\s?Roo\b/g, "Quintana Roo"],
  [/\bEE\.?\s?UU\.?|\bEUA\b|\bUSA\b/g, "Estados Unidos"], [/\bCDMX\b/g, "Ciudad de México"], [/\bUS\$\s?(\d[\d,.]*)/g, "$1 dólares"], [/\bUSD\b/g, "dólares"],
  [/\bhrs?\.?(?=[\s,.]|$)/gi, "horas"], [/(\d)\s?min\b\.?/g, "$1 minutos"], [/(\d)\s?°\s?C\b/g, "$1 grados"], [/(\d)\s?°/g, "$1 grados"],
  [/(\d)\s?mm\b/g, "$1 milímetros"], [/(\d)\s?(?:lt|L)\b/g, "$1 litros"], [/(\d)\s?[kK]\b(?!g)/g, "$1 mil"],
];

// Un precio sin la palabra "pesos" ("en Monterrey está a 17.5 y en Guadalajara a 20.5") se dice "17 pesos con 50", no
// "diecisiete punto cinco". Solo si el mensaje habla de dinero o de a cómo está algo ("está a 17.5"), y si la cifra no
// lleva otra unidad (%, toneladas, kilómetros, grados…) ni es un rendimiento, una merma o una temperatura.
const HABLA_DE_DINERO = /\$|(?<![\p{L}])(?:pesos?|precios?|pag\p{L}*|cuest\p{L}*|vale|valen|cotiz\p{L}*|barat\p{L}*|car[oa]s?|compr\p{L}*|vend\p{L}*|ofrec\p{L}*|oferta|centra(?:l|les)|mercados?|abastos?|MXN|est[aá]n? a \d)(?![\p{L}])/iu;
const OTRA_UNIDAD = /^\s*(?:%|por\s?ciento|t\b|ton|tonelad|kg|kilos?\b|km|kil[oó]metro|ha\b|hect[aá]rea|°|grados|mm\b|cm\b|m\b|metros|litros|veces|d[ií]as|horas|semanas|meses|años|cajas|piezas|mil(?:es|lones|lón)?\b|pesos|MXN|[\d/x×*])/i;
const NO_ES_PRECIO = /(?:rind\p{L}*|rend\p{L}*|produc\p{L}*|temperatura|máxima|mínima|grados|lluvia|llov\p{L}*|merma|número|#)(?:\s+(?:es|fue|será|de|del|a|en|un|una|el|la|unos?|como))*\s*$/iu;
export function preciosSueltos(s) {
  if (!HABLA_DE_DINERO.test(s)) return s;
  return s.replace(/(?<![\d.,$#])\b(\d{1,4})\.(\d{1,2})\b(?![.,]?\d)/g, (m, e, d, i, todo) => {
    if (OTRA_UNIDAD.test(todo.slice(i + m.length)) || NO_ES_PRECIO.test(todo.slice(Math.max(0, i - 30), i))) return m;
    const c = d.length === 1 ? `${d}0` : d;
    return c === "00" ? `${e} pesos` : `${e} pesos con ${c}`;
  });
}

// Pasa a texto hablado lo que un modelo de IA escribe con formato: negritas, viñetas, comillas, símbolos de cuentas,
// rangos, fechas, teléfonos y razones sociales (S.A. de C.V.). Va antes de ``pronunciable``.
export function sinFormato(t) {
  let s = String(t || "").replace(/\r/g, "").replace(/[\u00A0\u202F\u2007\u2009]/g, " ") // Groq escribe "67 000" con espacio angosto
    .replace(/,?\s*con su huella SHA-256/gi, "").replace(/\b(\d[\d,]*(?:\.\d+)?)\s?t\b(?![\/\w])/g, "$1 toneladas"); // "10,000 t" → "10,000 toneladas"
  // Renglones: viñetas y encabezados fuera; cada renglón termina como oración para que la voz haga una pausa corta.
  s = s.split("\n").map((l) => l.replace(/^\s*(?:[-*•–—>]+|#{1,6}|\d+[.)])\s+/, "").trim()).filter(Boolean)
    .map((l) => (/[.!?:,;]$/.test(l) ? l : `${l}.`)).join(" ");
  s = s.replace(/([.!?:;])\s+[-–—•]\s+/g, "$1 ") // viñetas en el mismo renglón: "… precio. – Ingreso …"
    .replace(/\*\*|__|`+/g, "").replace(/(^|\s)[*_]([^*_]+)[*_](?=[\s.,;:!?]|$)/g, "$1$2")
    .replace(/[“”"«»„‘’]/g, "").replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, " ")
    .replace(/,?\s*\bS\.?\s?(?:A\.?\s?P\.?\s?I\.?|A\.?|de\s?R\.?\s?L\.?)\s?(?:de\s?C\.?\s?V\.?)?(?=[\s,.;)]|$)/gi, " ")
    .replace(/\s*\(([^()]*)\)/g, ", $1,") // un paréntesis se dice como inciso, con pausas cortas
    .replace(/\s*(?:→|⇒|->)\s*/g, ", ").replace(/\s&\s/g, " y ").replace(/±\s?/g, "más o menos ").replace(/(?:≈|~)\s?/g, "unos ");
  for (const [re, por] of ABREVIATURAS) s = s.replace(re, por);
  // "Central de Abasto INDIA" → "India" (no es sigla: se lee como palabra).
  s = s.replace(/\b([A-ZÁÉÍÓÚÑ])([A-ZÁÉÍÓÚÑ]{3,})\b/g, (m, a, b) => (SIGLAS_LETRAS.has(m) ? m : a + b.toLowerCase()));
  // Un solo decimal en dinero: "4.6 MXN/kg" se dice "4 pesos con 60", no "cuatro punto seis".
  s = s.replace(/(\$\s?)?\b(\d+)\.(\d)(?!\d)(?=\s*(?:MXN|pesos|el kilo|por kilo)|(?<=\$\s?\d+\.\d))/g, (m, sig, e, d) => `${sig || ""}${e}.${d}0`);
  // Dinero: $409 mil → 409 mil pesos; 21.50 pesos → 21 pesos con 50; 40,000.00 → 40,000.
  // "21,50" (coma decimal) → 21.50; "65 200 pesos" (miles con espacio) → 65200; "$8 pesos" → "8 pesos" (sin "pesos pesos").
  s = s.replace(/\b(\d+),(\d{2})(?!\d)/g, "$1.$2").replace(/\b(\d{1,3}) (\d{3})\b(?=\s*(?:pesos|mxn|kg|kilos|toneladas|mil)\b)/gi, "$1$2")
    .replace(/\$\s?(\d[\d,]*(?:\.\d+)?)\s*(pesos|mxn)\b/gi, "$1 $2");
  // "$7.50/kg" → "7 pesos con 50 el kilo"; "$150.00 la caja" → "150 pesos la caja".
  s = s.replace(/(?:\$\s?)?\b(\d[\d,]*)\.(\d{2})\s*\/\s*(kg|pieza)\b/g, (_, e, c, u) => `${e} pesos${c === "00" ? "" : ` con ${c}`} ${u === "kg" ? "el kilo" : "la pieza"}`)
    .replace(/\$\s?(\d[\d,]*)(?:\.(\d{2}))?\s+(la|el|por)\s+(caja|reja|arpilla|pieza|kilo|tonelada)\b/g, (_, e, c, a, u) => `${e} pesos${c && c !== "00" ? ` con ${c}` : ""} ${a} ${u}`);
  // "$21.50 MXN/kg" → "21 pesos con 50 el kilo" (sin "pesos" dos veces).
  s = s.replace(/(?:\$\s?)?\b(\d[\d,]*)\.(\d{2})\s*MXN\s?\/\s?(kg|pieza)\b/g, (_, e, c, u) => `${e} pesos${c === "00" ? "" : ` con ${c}`} ${u === "kg" ? "el kilo" : "la pieza"}`);
  s = s.replace(/(\d)\.00\b/g, "$1").replace(/\$\s?(\d[\d,.]*)\s?(mil|millones?)\b/g, "$1 $2 de pesos").replace(/(\d) millones? de pesos/g, (m) => m)
    .replace(/(\d) mil de pesos/g, "$1 mil pesos")
    .replace(/(?:\$\s?)?\b(\d[\d,]*)\.(\d{2})\s*(?:MXN|pesos)(?!\s?\/)/g, "$1 pesos con $2").replace(/\$\s?(\d[\d,]*)\.(\d{2})\b/g, "$1 pesos con $2");
  // "46 pesos kg" → "46 pesos el kilo"; "21 peso" → "21 pesos".
  // "18.85 el kilo" → "18 pesos con 85 el kilo"; "21 pesos con 67 por kilogramo" → "… el kilo"; "kilogramos" → "kilos".
  s = s.replace(/\b(\d[\d,]*)\.(\d{2})\s+(?:el|por)\s+(?:kilo|kilogramo|kg)\b/g, "$1 pesos con $2 el kilo")
    .replace(/\b(pesos con \d+)\s+(?:por|el)\s+(?:kilogramo|kilo|kg)\b/g, "$1 el kilo").replace(/\bkilogramos\b/gi, "kilos").replace(/\bkilogramo\b/gi, "kilo");
  s = s.replace(/\bpesos\s*(?:por|el|\/)?\s*(?:kgs?|kilos?|kilogramos?)\b/gi, "pesos el kilo").replace(/\b(\d+)\s+peso\b/g, (m, n) => (n === "1" ? m : `${n} pesos`));
  s = preciosSueltos(s);
  // Cifras grandes se dicen redondeadas: 210,199 → unos 210 mil (nadie dice "doscientos diez mil ciento noventa y nueve").
  s = s.replace(/(^|[^\d.,])(\d{1,3}(?:,\d{3}){1,2}|\d{5,7})(?![\d.,]*\d)/g, (m, pre, num) => {
    const v = Number(num.replace(/,/g, ""));
    if (v < 10000) return m;
    if (v >= 1000000) return `${pre}${v % 1000000 === 0 ? "" : "unos "}${Math.round(v / 100000) / 10} millones`.replace(/\.0 millones/, " millones").replace(/^(.*?)1 millones/, "$1un millón");
    if (v % 1000 === 500) return `${pre}${Math.floor(v / 1000)} mil quinientos`; // 22,500 → "veintidós mil quinientos", no "unos veintitrés mil"
    return `${pre}${v % 1000 === 0 ? "" : "unos "}${Math.round(v / 1000)} mil`;
  }).replace(/\bunos unos\b/g, "unos").replace(/\b(alrededor de|cerca de|aproximadamente) unos\b/g, "$1");
  // Teléfonos: como se dictan (312, 123, 45, 67).
  s = s.replace(/\b(\d{2,3})[\s-](\d{3,4})[\s-](\d\d)(\d\d)\b/g, "$1, $2, $3, $4");
  // Fechas.
  s = s.replace(/\b(20\d\d)-(\d\d)-(\d\d)\b/g, (_, a, m, d) => `${Number(d)} de ${MESES[Number(m) - 1]} de ${a}`)
    .replace(/\b(20\d\d)-(\d\d)\b/g, (_, a, m) => `${MESES[Number(m) - 1]} de ${a}`)
    .replace(/\b(\d{1,2})\/(\d{1,2})(?:\/(20\d\d))?\b/g, (x, d, m, a) => (Number(m) >= 1 && Number(m) <= 12 && Number(d) <= 31 ? `${Number(d)} de ${MESES[Number(m) - 1]}${a ? ` de ${a}` : ""}` : x))
    .replace(/\b(\d{1,2})\s(?:de\s)?(ene|feb|mar|abr|may|jun|jul|ago|sept?|oct|nov|dic)\b\.?/gi, (_, d, m) => `${d} de ${MESES[MES_CORTO[m.toLowerCase()] - 1]}`);
  // Cuentas: 2,000 kg × 21.50 = 43,000 y 43,000 – 3,000 = 40,000.
  s = s.replace(/\s*×\s*/g, " por ").replace(/(\d)\s*[x*]\s*(?=\$?\d)/g, "$1 por ").replace(/\s*=\s*/g, ", igual a ")
    .replace(/(\d)\s+[–—−-]\s+(?=\$?\d[\d,.]*\s*(?:pesos|MXN|kg|kilos)?\s*,\s*igual)/g, "$1 menos ")
    .replace(/(\d)\s+\+\s+(?=\$?\d)/g, "$1 más ");
  // Rangos: "2–5 %" → "de 2 a 5 %"; si ya dice "de" o "entre", no se repite.
  s = s.replace(/(\b(?:de|entre)\s)?(\$?)(\d[\d,.]*)\s?[–—-]\s?(\$?)(\d[\d,.]*)(?![\d-])/g,
    (_, pre, a1, a, b1, b) => { const p = a1 || b1 ? " pesos" : ""; return pre && /entre/.test(pre) ? `entre ${a} y ${b}${p}` : `de ${a} a ${b}${p}`; });
  // Por unidad (MXN/kg lo resuelve pronunciable).
  s = s.replace(/\bkg\/ha\b/g, "kilos por hectárea").replace(/\bpor ha\b/g, "por hectárea").replace(/(?<!MXN)\s?\/\s?kg\b/g, " el kilo")
    .replace(/(?<!MXN)\s?\/\s?(?:t|ton)\b/g, " la tonelada").replace(/\s?\/\s?caja\b/g, " la caja").replace(/(?<!MXN)\s?\/\s?pieza\b/g, " la pieza")
    .replace(/(\d)\s?ton\b\.?/g, "$1 toneladas");
  return s.replace(/,\s*([,.;:!?])/g, "$1").replace(/\s{2,}/g, " ").trim();
}

// Convierte el texto de pantalla en algo que una voz sintética lea con claridad.
export function pronunciable(t) {
  return siglasDichas(sinFormato(t))
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .replace(/Fuente:[^.\n]*/g, " ")
    .replace(/\bHS \d+\b/g, " ") // las siglas ya se dijeron con palabras en siglasDichas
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
    .replace(/\s+([,.:!?])/g, "$1").replace(/([,.])\1+/g, "$1").replace(/,\s*\./g, ".").replace(/\.\s*,/g, ".").replace(/\s{2,}/g, " ").trim();
}

// ---- Números en palabras: así todas las voces (Piper, Google, espeak) los dicen igual y sin trabarse.
const U = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince",
  "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis",
  "veintisiete", "veintiocho", "veintinueve"];
const DEC = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const CEN = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];
const apocope = (w) => w.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");

function hasta999(n) {
  if (n < 30) return U[n];
  if (n < 100) return DEC[Math.floor(n / 10)] + (n % 10 ? ` y ${U[n % 10]}` : "");
  if (n === 100) return "cien";
  return CEN[Math.floor(n / 100)] + (n % 100 ? ` ${hasta999(n % 100)}` : "");
}

// 0 a 999 999 999 999. ``corto``: "un"/"veintiún" (antes de un sustantivo: "veintiún pesos").
export function numeroEnPalabras(n, corto = false) {
  n = Math.floor(Math.abs(Number(n)));
  if (!Number.isFinite(n) || n > 999999999999) return String(n);
  if (n === 0) return "cero";
  const partes = [];
  const millones = Math.floor(n / 1e6), miles = Math.floor((n % 1e6) / 1000), resto = n % 1000;
  if (millones) partes.push(millones === 1 ? "un millón" : `${apocope(numeroEnPalabras(millones))} millones`);
  if (miles) partes.push(miles === 1 ? "mil" : `${apocope(hasta999(miles))} mil`);
  if (resto) partes.push(corto ? apocope(hasta999(resto)) : hasta999(resto));
  return partes.join(" ");
}

const FEMENINO = /^(?:central(?:es)?|toneladas?|hectáreas?|cajas?|empresas?|semanas?|horas?|piezas?|opci(?:ón|ones)|ofertas?|personas?|huertas?|veces|vez)$/i;
const NO_SUSTANTIVO = /^(?:por|y|o|de|del|a|al|en|con|que|punto|coma|más|menos|entre|para|veces|el|la|los|las|cada)$/i;

// Cambia las cifras del texto por palabras: 40000 → cuarenta mil; 18.9 → dieciocho punto nueve; 21 pesos → veintiún pesos.
export function enPalabras(t) {
  let s = String(t || "");
  while (/(\d),(\d{3})\b/.test(s)) s = s.replace(/(\d),(\d{3})\b/g, "$1$2");
  s = s.replace(/\b\d{8,}\b/g, (m) => m.split("").map((d) => U[Number(d)]).join(" ")); // claves largas: cifra por cifra
  s = s.replace(/(\d+)\.(\d+)/g, (m, e, d0) => { const d = d0.replace(/0+$/, ""); return !d ? numeroEnPalabras(e) : `${numeroEnPalabras(e)} punto ${/^0|^\d{3,}$/.test(d) ? d.split("").map((x) => U[Number(x)]).join(" ") : numeroEnPalabras(d)}`; });
  return s.replace(/(\d+)(\s+([a-záéíóúñ]+))?/gi, (_, num, esp, sig) => {
    const corto = !!sig && !NO_SUSTANTIVO.test(sig);
    let w = numeroEnPalabras(num, corto);
    if (corto && FEMENINO.test(sig)) w = w.replace(/veintiún$/, "veintiuna").replace(/\bun$/, "una");
    return w + (esp || "");
  });
}

// Lo que finalmente se manda a la voz: sin formato, sin siglas y con los números en palabras.
export const paraDecir = (t) => enPalabras(pronunciable(t));

// Une oraciones seguidas hasta ``max`` caracteres: la voz del navegador hace un hueco entre una lectura y otra, así
// que conviene darle bloques más largos (Chrome corta lecturas de más de unos 15 segundos, por eso el tope).
// La primera oración va sola (y si es larga, hasta su primera coma): así la voz empieza a hablar en cuanto llega la
// respuesta, sin esperar a preparar un bloque largo (las voces en línea de Chrome bajan todo el audio antes de sonar).
export function primeraCorta(partes, primero = 90) {
  const lista = [...(partes || [])];
  if (lista.length && lista[0].length > primero) {
    const m = lista[0].match(new RegExp(`^(.{20,${primero}}?,)\\s+(.+)$`));
    if (m) lista.splice(0, 1, m[1], m[2]);
  }
  return lista;
}
export function bloques(partes, max = 220, primero = 90) {
  const out = [];
  const lista = primeraCorta(partes, primero);
  for (const [i, p] of lista.entries()) {
    if (i > 1 && out.length && (out[out.length - 1] + " " + p).length <= max) out[out.length - 1] += " " + p;
    else out.push(p);
  }
  return out;
}

// Divide en oraciones completas (solo corta por coma si una oración pasa de ``max``): cada pedazo conserva su
// entonación natural. En Chrome además evita que una lectura larga se corte a los 15 segundos.
export function frases(texto, max = 240) {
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

// En Android las voces del sistema son las de Google (motor de voz de Google): suenan naturales aunque su nombre no lo
// diga ("Español (México)", "es-mx-x-…-local"). En Edge, las "Natural" de Microsoft; en Chrome de escritorio, "Google …".
export const esAndroid = (ua = globalThis.navigator ? globalThis.navigator.userAgent : "") => /Android/i.test(String(ua || ""));
export function calidad(v, ua) {
  if (!v) return "sin voz";
  const n = `${v.name || ""} ${v.voiceURI || ""}`;
  if (/espeak|robot|festival|mbrola|pico/i.test(n)) return "robotica";
  if (/natural|neural|online|premium|enhanced|mejorad|wavenet/i.test(n) || /^Google /.test(v.name || "")) return "natural";
  if (esAndroid(ua) && !/samsung|sec_tts/i.test(n)) return "natural";
  return "normal";
}

function puntos(v, ua) {
  const lang = (v.lang || "").replace("_", "-");
  if (!/^es/i.test(lang)) return -1;
  let p = { natural: 300, normal: 200, robotica: 50 }[calidad(v, ua)];
  if (v.localService === false) p += 3; // en línea (Google, Microsoft Natural): mejor que la local del mismo nivel
  p += /^es-MX$/i.test(lang) ? 30 : /^es-(US|419)$/i.test(lang) ? 20 : /^es-ES$/i.test(lang) ? 5 : 10;
  if (/paulina|dalia|jorge|sabina|monica|mónica|raul|raúl/i.test(v.name || "")) p += 5;
  return p;
}

// La mejor voz en español; la que eligió el productor tiene prioridad. Sin voces en español: null.
export function elegirVoz(voces, preferida = null, ua) {
  const lista = voces || [];
  if (preferida) { const x = lista.find((v) => v.name === preferida); if (x) return x; }
  const es = lista.filter((v) => puntos(v, ua) >= 0).sort((a, b) => puntos(b, ua) - puntos(a, ua));
  return es[0] || null;
}

export function vocesEspanol(voces, ua) {
  return (voces || []).filter((v) => puntos(v, ua) >= 0).sort((a, b) => puntos(b, ua) - puntos(a, ua));
}

// Motor a usar. Lo que el productor eligió manda. Si no eligió: la mejor voz del aparato cuando es natural (Google en
// Android y Chrome, "Natural" de Microsoft en Edge); si la del aparato es normal o robótica, la voz natural de la página
// (Piper) cuando está instalada; y si no, la del aparato.
export function motorVoz(pref, naturalLista, hayNavegador, vozAparato = undefined, ua) {
  const m = (pref || {}).motor;
  if (m === "navegador" && hayNavegador) return "navegador";
  if (m === "natural" && naturalLista) return "natural";
  if (hayNavegador && vozAparato !== undefined && calidad(vozAparato, ua) === "natural") return "navegador";
  if (naturalLista) return "natural";
  return hayNavegador ? "navegador" : null;
}

// Interrumpir hablando: mientras el asistente habla, el micrófono (con cancelación de eco) mide el nivel cada 50 ms.
// Los primeros ``calibrarMs`` fijan el ruido de fondo y el eco que se cuela; después, si el nivel pasa claramente de ese
// fondo durante ``sostenidoMs`` seguidos, es la persona hablando: el asistente se calla y la escucha.
export function detectorInterrupcion({ calibrarMs = 450, sostenidoMs = 300, minimo = 0.045, factor = 2.6 } = {}) {
  let t0 = null, fondo = 0, n = 0, desde = null;
  return (nivel, t) => {
    if (t0 === null) t0 = t;
    if (t - t0 < calibrarMs) { fondo = (fondo * n + nivel) / (n + 1); n++; return false; }
    const umbral = Math.max(minimo, fondo * factor);
    if (nivel > umbral) { if (desde === null) desde = t; return t - desde >= sostenidoMs; }
    desde = null;
    fondo = fondo * 0.98 + nivel * 0.02; // el fondo se ajusta despacio a lo que no es voz
    return false;
  };
}

export function velocidadReproduccion(v) {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(1.2, Math.max(0.7, x)) : 1;
}

// Quita el silencio del principio y del final del audio de una frase y deja un margen corto, para que al unir frases
// no se oigan huecos. Se recorta con un umbral relativo al volumen de la frase y un pequeño desvanecido en las orillas.
export function recortarSilencio(pcm, sr, { umbral = 0.02, inicioMs = 20, finMs = 60, fundidoMs = 8 } = {}) {
  const n = pcm.length;
  if (!n) return new Float32Array(0);
  let pico = 0;
  for (let i = 0; i < n; i++) { const a = Math.abs(pcm[i]); if (a > pico) pico = a; }
  const lim = Math.max(1e-4, pico * umbral);
  let a = 0, b = n - 1;
  while (a < n && Math.abs(pcm[a]) < lim) a++;
  while (b > a && Math.abs(pcm[b]) < lim) b--;
  if (a >= b) return new Float32Array(0);
  a = Math.max(0, a - Math.round(sr * inicioMs / 1000));
  b = Math.min(n - 1, b + Math.round(sr * finMs / 1000));
  const out = Float32Array.from(pcm.subarray ? pcm.subarray(a, b + 1) : pcm.slice(a, b + 1));
  const f = Math.min(Math.round(sr * fundidoMs / 1000), Math.floor(out.length / 2));
  for (let i = 0; i < f; i++) { const g = i / f; out[i] *= g; out[out.length - 1 - i] *= g; }
  return out;
}

// Pausa entre una frase y la siguiente, como al hablar: más larga tras punto o pregunta que tras coma.
export function pausaTras(frase, velocidad = 1) {
  const base = /[?!]$/.test(frase || "") ? 0.2 : /\.$/.test(frase || "") ? 0.16 : 0.06;
  return base / Math.min(1.25, Math.max(0.7, Number(velocidad) || 1));
}

// Voces naturales que se pueden instalar (Piper, mexicanas). El tamaño es aproximado; la descarga muestra el real.
export const VOCES_NATURALES = [
  { id: "es_MX-ald-medium", nombre: "Mexicana · calidad media", mb: 63 },
  { id: "es_MX-claude-high", nombre: "Mexicana · calidad alta", mb: 110 },
];

// Voz natural a usar: la que eligió el productor si está instalada; si no, la de mejor calidad instalada.
export function vozNaturalElegida(instaladas, preferida = null) {
  const ok = (instaladas || []).filter((id) => VOCES_NATURALES.some((v) => v.id === id));
  if (preferida && ok.includes(preferida)) return preferida;
  for (const v of [...VOCES_NATURALES].reverse()) if (ok.includes(v.id)) return v.id;
  return null;
}
