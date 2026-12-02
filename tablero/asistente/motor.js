import { consultaPrecios, preguntaDePrecios } from "./precios.js";
// OAIC Vende · motor del asistente (sin IA, sin servidor).
// Funciones puras: reciben el estado del productor y los datos publicados por el observatorio y devuelven
// mensajes. Toda cifra que se muestra sale de los datos (data/publico/asistente/*.json); nunca se inventa.
// Se usa en el navegador (tablero/asistente.html) y en Node (tests/js/motor.test.mjs).

export const ESTADOS = ["borrador", "lista", "contactando", "negociando", "acordada", "entregada", "cobrada", "cerrada", "cancelada"];
const TRANSICIONES = {
  borrador: ["lista", "cancelada"],
  lista: ["contactando", "cancelada"],
  contactando: ["contactando", "negociando", "cancelada"],
  negociando: ["negociando", "contactando", "acordada", "cancelada"],
  acordada: ["entregada", "cancelada"],
  entregada: ["cobrada"],
  cobrada: ["cerrada"],
  cerrada: [],
  cancelada: [],
};
export const NOMBRE_ESTADO = {
  borrador: "Borrador", lista: "Lista para ofrecer", contactando: "Contactando compradores", negociando: "En negociación",
  acordada: "Trato acordado", entregada: "Entregada", cobrada: "Cobrada", cerrada: "Cerrada", cancelada: "Cancelada",
};
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const CATEGORIA = {
  mayorista: "Mayorista de frutas y verduras", empacadora: "Empacadora", procesadora: "Procesadora", frio: "Almacén frío",
  abarrotes: "Mayorista de abarrotes", supermercado: "Supermercado", fruteria: "Frutería grande",
};

// ---------------------------------------------------------------- texto
// Emojis de fruta y de dinero cuentan como palabras ("🍋💲❓" = precio del limón).
const EMOJIS = { "🍎": " manzana ", "🍏": " manzana ", "🍊": " naranja ", "🍓": " fresa ", "🍋": " limon ", "🥭": " mango ", "🥑": " aguacate ", "🍌": " platano ", "🍉": " sandia ", "🥥": " coco ", "🍐": " pera ", "🍑": " durazno ", "🍒": " cereza ", "🍇": " uva ", "🍈": " melon ", "🍍": " pina ", "🥝": " kiwi ", "🫐": " arandano ", "💲": " precio ", "💰": " precio ", "💵": " precio " };
export function normalizar(t) {
  return String(t || "").replace(/🍎|🍏|🍊|🍓|🍋|🥭|🥑|🍌|🍉|🥥|🍐|🍑|🍒|🍇|🍈|🍍|🥝|🫐|💲|💰|💵/gu, (e) => EMOJIS[e] || " ").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/(\d),(\d{3})\b/g, "$1$2").replace(/(\d),(\d{1,2})\b/g, "$1.$2")
    .replace(/[¿?¡!,;:()"“”]/g, " ").replace(/([a-z])\1{2,}/g, "$1").replace(/(?<!\d)\.|\.(?!\d)/g, " ")
    // Cómo llega por voz o escrito de prisa: "vacates", "guacates", "ahuacates" = aguacates
    .replace(/\b(?:vacate|guacate|ahuacate|auacate|awacate|aguacat|abacate|avocate|aguakate|wacate)(s?)\b/g, "aguacate$1").replace(/\s+/g, " ").trim(); // "platanoooo" → "platano"; el punto final no estorba
}

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

// ¿Aparece ``clave`` (una o varias palabras) en el texto, tolerando faltas de ortografía en palabras largas?
// Ortografía "fonética" frecuente al escribir rápido: ll/y, v/b, z/c/s, h muda.
const fon = (w) => w.replace(/ll/g, "y").replace(/v/g, "b").replace(/z/g, "s").replace(/c([ei])/g, "s$1").replace(/^h/, "");

const NO_TOLERAR = new Set(["playa", "playas", "plato", "platos", "colima", "comala", "reportar", "reporte", "reportes", "importar", "importa", "soportar", "aportar", "limpia", "lima"]);
function contiene(textoNorm, clave) {
  const k = normalizar(clave);
  // La clave debe empezar una palabra: "hola" no está dentro de "pueden volar" (antes los pingüinos recibían el saludo).
  if ((` ${textoNorm}`).includes(` ${k}`)) return true;
  if ((` ${fon(textoNorm)}`).includes(` ${fon(k)}`)) return true;
  const palabras = textoNorm.split(" ");
  const ks = k.split(" ");
  // Faltas de ortografía solo en palabras largas, y nunca con nombres que se parecen a otra clave ("Colima" no es "clima",
  // "reportar" no es "exportar").
  if (ks.length === 1) return k.length >= 5 && palabras.some((p) => p.length >= 4 && !NO_TOLERAR.has(p) && lev(p, k) <= (k.length >= 9 ? 2 : 1));
  for (let i = 0; i + ks.length <= palabras.length; i++) {
    if (ks.every((w, j) => w === palabras[i + j] || (w.length >= 5 && lev(w, palabras[i + j]) <= 1))) return true;
  }
  return false;
}

// Para frutas se pide más: la palabra completa (no "lima" dentro de "clima") y solo se toleran faltas de ortografía en
// los nombres principales largos. Antes "mañana" pasaba por "banana", "mucho" por "macho" y "falta" por "palta".
const PALABRAS_COMUNES = new Set(["manana", "mananas", "semana", "semanas", "mucho", "mucha", "muchos", "falta", "faltan", "domingo", "hagan",
  "mando", "manda", "mande", "manga", "mangas", "limpio", "limpia", "lamina", "mismo", "misma", "sandias", "llama", "cama", "como", "poco", "loco",
  // Con las frutas nuevas: "fruta fresca" no es fresa, "cerveza" no es cereza, "zapato" no es zapote, "melón" no es "mejor".
  "fresca", "frescas", "fresco", "frescos", "cerveza", "cervezas", "certeza", "zapato", "zapatos", "zapata", "durazo", "pelon", "tunel", "nancy",
  "mano", "manos", "manto", "manso", "mago", "manco", "aguante", "abandono", "madrina", "margarina", "caramba", "ganada", "caracola", "carabela", "tecolote", "platino",
  "papada", "limar", "pinzas", "tuyas", "guayas", "pitada", "jacal", "mangosta", "maraca", "maracas", "granda", "chirigota", "frisa", "magosta"]);
export function nombraFruta(textoNorm, sinonimo, tolerar = false, exactas = null) {
  const k = normalizar(sinonimo);
  const enPalabras = (t, w) => (` ${t} `).includes(` ${w} `);
  if (enPalabras(textoNorm, k) || enPalabras(fon(textoNorm), fon(k))) return true;
  if (!tolerar || k.includes(" ") || k.length < 5) return false;
  // Una palabra que ya es el nombre exacto de otra fruta no es falta de ortografía de esta ("pitaya" no es "pitahaya").
  return textoNorm.split(" ").some((p) => p.length >= 4 && p[0] === k[0] && !PALABRAS_COMUNES.has(p) && !(exactas && exactas.has(p)) && lev(p, k) <= (k.length >= 8 ? 2 : 1));
}
// Todas las palabras sueltas que son nombre exacto de alguna fruta (se calcula una vez por catálogo).
const cacheExactas = new WeakMap();
export function palabrasDeFruta(base) {
  if (!cacheExactas.has(base)) cacheExactas.set(base, new Set(sinonimosNorm(base).filter((e) => e.n === 1).map((e) => e.k)));
  return cacheExactas.get(base);
}
// Solo el nombre de la fruta y su plural admiten faltas de ortografía; variedades y otros nombres van exactos.
const tolera = (f, s) => [f.clave, normalizar(f.nombre || ""), `${f.clave}s`, `${f.clave}es`].includes(normalizar(s));
// Los nombres de varias palabras van primero y "se comen" sus palabras: "zapote mamey" es mamey (no también zapote),
// "mora azul" es arándano (no zarzamora), "chico zapote" es chicozapote.
const cacheCompuestos = new WeakMap();
function compuestos(base) {
  if (!cacheCompuestos.has(base)) cacheCompuestos.set(base, base.frutas.flatMap((f) => f.sinonimos.map((s) => [f.clave, normalizar(s)])).filter(([, s]) => s.includes(" ")).sort((a, b) => b[1].length - a[1].length));
  return cacheCompuestos.get(base);
}
export function frutasNombradas(base, textoNorm) {
  let t = ` ${textoNorm} `;
  const halladas = new Set();
  for (const [f, s] of compuestos(base)) if (t.includes(` ${s} `)) { halladas.add(f); t = t.split(` ${s} `).join(" ¤ "); }
  const resto = t.trim();
  const ex = palabrasDeFruta(base);
  for (const e of sinonimosNorm(base)) if (e.n === 1 && !halladas.has(e.f) && nombraNorm(resto, e, ex)) halladas.add(e.f);
  return base.frutas.filter((f) => halladas.has(f.clave)).map((f) => f.clave);
}
// Sinónimos ya normalizados (con 56 frutas, normalizar cada sinónimo en cada palabra de cada mensaje costaba ~45 ms).
const cacheSinonimos = new WeakMap();
function sinonimosNorm(base) {
  if (!cacheSinonimos.has(base)) cacheSinonimos.set(base, base.frutas.flatMap((f) => f.sinonimos.map((s) => { const k = normalizar(s); return { f: f.clave, k, fk: fon(k), n: k.split(" ").length, tol: tolera(f, s) }; })));
  return cacheSinonimos.get(base);
}
// Igual que nombraFruta, con el sinónimo ya normalizado.
function nombraNorm(textoNorm, e, exactas) {
  if ((` ${textoNorm} `).includes(` ${e.k} `) || (` ${fon(textoNorm)} `).includes(` ${e.fk} `)) return true;
  if (!e.tol || e.n > 1 || e.k.length < 5) return false;
  return textoNorm.split(" ").some((p) => p.length >= 4 && p[0] === e.k[0] && !PALABRAS_COMUNES.has(p) && !(exactas && exactas.has(p)) && lev(p, e.k) <= (e.k.length >= 8 ? 2 : 1));
}

export const f2 = (x) => (x == null || Number.isNaN(x) ? "—" : Number(x).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const f0 = (x) => (x == null || Number.isNaN(x) ? "—" : Math.round(Number(x)).toLocaleString("es-MX"));
const pct = (x) => `${x > 0 ? "+" : ""}${Math.round(x)} %`;
const corto = (n) => String(n || "").split(" · ")[0].split(":").slice(-1)[0].trim();

// ---------------------------------------------------------------- números
const UNIDADES = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20,
  veintiuno: 21, veintiun: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60,
  setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700,
  ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900 };

// Convierte números escritos con letra a cifras: "ocho toneladas y media" → "8.5 toneladas".
export function numerosALetra(textoNorm) {
  const t = textoNorm.split(" ");
  const out = [];
  for (let i = 0; i < t.length; i++) {
    const previoEsNumero = /^\d+(\.\d+)?$/.test(out[out.length - 1] || "");
    if (t[i] in UNIDADES || (t[i] === "mil" && i > 0 && !previoEsNumero)) {
      let total = 0, actual = 0, j = i, usado = false;
      while (j < t.length && (t[j] in UNIDADES || t[j] === "mil" || t[j] === "millon" || t[j] === "millones" || (t[j] === "y" && t[j + 1] in UNIDADES && t[j + 1] !== "media"))) {
        if (t[j] === "mil") { total += (actual || 1) * 1000; actual = 0; } else if (t[j] === "millon" || t[j] === "millones") { total = (total + (actual || 1)) * 1000000; actual = 0; } else if (t[j] !== "y") actual += UNIDADES[t[j]];
        j++; usado = true;
      }
      if (usado && !(j === i + 1 && ["un", "una"].includes(t[i]) && !/^(tonelada|kilo|caja|kg|ton|peso|millar|media)/.test(t[j] || ""))) {
        out.push(String(total + actual)); i = j - 1; continue;
      }
    }
    if (t[i] === "mil" && /^\d+(\.\d+)?$/.test(out[out.length - 1] || "")) { out[out.length - 1] = String(Number(out[out.length - 1]) * 1000); continue; }
    out.push(t[i]);
  }
  return out.join(" ").replace(/(^|\s)(tonelada|kilo) y media\b/g, (_, e, u) => `${e}1.5 ${u}s`).replace(/(\d+(?:\.\d+)?) (toneladas?|tons?|kilos?|kilogramos?|cajas?) y media/g, (_, n, u) => `${Number(n) + 0.5} ${u}`)
    .replace(/(toneladas?|kilos?) y media/g, "$1 .5").replace(/\bmedia tonelada\b/g, "0.5 toneladas").replace(/\bmedio kilo\b/g, "0.5 kilos");
}

function numero(s) { return Number(String(s).replace(/,/g, "")); }

// Ciudades con central que también son municipio (Morelia, Monterrey, Toluca…): cuentan como central solo si se
// pregunta por precio o destino ("¿y en Morelia?", "a cómo pagan en Monterrey"), no si dice de dónde es.
const ALIAS_CENTRAL = { monterrey: "190", "san nicolas": "190", jalapa: "301", xalapa: "301", juarez: "63", "ciudad juarez": "63", "la laguna": "50",
  toluca: "150", pachuca: "130", oaxaca: "200", queretaro: "220", culiacan: "250", acapulco: "121", obregon: "261", ecatepec: "151", tuxtla: "70", iztapalapa: "100",
  // Centrales activas sin precio SNIIM (config/centrales_adicionales.json)
  huixcolotla: "X08", cammsa: "X07", "la yarda": "X09", "los mochis": "X09", mochis: "X09", "abastos olimpico": "X10", "mercado olimpico": "X10" };
export function centralNombrada(n, base, contextoPrecio = false) {
  if (/\b(soy de|vivo en|estoy en|mi huerta esta en|mi rancho esta en|somos de|mi ciudad es|nunca he vivido)\b/.test(n)) return undefined;
  if (!contextoPrecio && !/\b(precio|precios|a como|cuanto|pagan|paga|cotiza|central|mercado|abasto|mando|mandar|llevo|llevar|puesto|vender|vendo|esta|compradores|comprador|quien compra|quien me compra)\b|(^|\s)y (en|a|para|pa)\b|^(ahora |mejor |entonces )?(en|a|para|pa) /.test(n)) return undefined;
  const nombres = Object.entries(ALIAS_CENTRAL).filter(([, id]) => base.centrales.some((c) => c.id === id));
  for (const c of base.centrales) {
    // "en Colima" casi siempre es el municipio del productor; cuenta como central solo si pregunta el precio ahí.
    if (c.estado === "Colima" && !/\b(a como|precio|precios|cuanto|cotiza|pagan)\b/.test(n)) continue;
    const ciudad = normalizar(c.ciudad).split(",")[0].split("-")[0].trim();
    if (ciudad.length >= 4) nombres.push([ciudad, c.id]);
  }
  nombres.sort((a, b) => b[0].length - a[0].length);
  for (const [nombre, id] of nombres) {
    if (new RegExp(`\\b(en|a|al|para|pa|hasta|de|del) (la central de (abasto(s)? de )?|el mercado de (abasto(s)? de )?)?${nombre}\\b`).test(n)) return id;
  }
  return undefined;
}

// ---------------------------------------------------------------- extracción
const CORRIGE_FRUTA = /\b(en realidad|mas bien|quise decir|me equivoque|no era|realmente es|primero dije|corrijo)\b/;
export function extraer(texto, base, hoy = new Date()) {
  const n = numerosALetra(normalizar(texto)).replace(/(\d),(\d{3})\b/g, "$1$2").replace(/(\d),(\d{1,2})\b/g, "$1.$2");
  const r = {};
  // La fruta de la que habla, en el orden en que la dice y sin las que niega ("no vendo limón, vendo aguacate" → aguacate).
  const dichas = frutasDichas(base, texto);
  if (dichas.afirmadas.length) r.fruta = dichas.afirmadas[0];
  // "Primero dije limón pero en realidad es lima": con una corrección, vale la última fruta que nombró.
  if (dichas.afirmadas.length > 1 && CORRIGE_FRUTA.test(n)) r.fruta = dichas.afirmadas.at(-1);
  else if (!dichas.negadas.length) { const e = sinonimosNorm(base).find((x) => nombraNorm(n, x, palabrasDeFruta(base))); if (e) r.fruta = e.f; }
  // variedad / calidad
  const mlim = n.match(/(?:#|numero|num\.?|no\.)\s*([2-5])\b|\bcalibre\s*([2-5])\b/); // "no, 2 toneladas" no es el calibre 2
  if (mlim) r.calibre = mlim[1] || mlim[2];
  for (const v of ["ataulfo", "manila", "tommy", "haden", "hass", "maradol", "macho", "dominico", "tabasco", "chiapas", "sangria", "rayada", "negra"]) if (nombraFruta(n, v)) r.variedad = v;
  if (/\b(primera|1ra)\b/.test(n)) r.calidad = "primera"; else if (/\b(segunda|2da)\b/.test(n)) r.calidad = "segunda"; else if (/\b(tercera|3ra|rezaga)\b/.test(n)) r.calidad = "tercera";
  // cantidad
  // "5kg pero 2 no 3 bueno 8": vale el último número que dijo (con la unidad del primero).
  const auto = n.match(/(\d+(?:\.\d+)?)\s*(kg|kilos?|toneladas?|tons?|t|cajas?)\b(?:\s+de\s+[a-z]+)?((?:\s+(?:pero|no|bueno|mejor|digo|o sea|perdon|mas bien)(?:\s+(?:son|eran|serian))?\s+\d+(?:\.\d+)?)+)/);
  const nq = auto ? n.replace(auto[0], `${auto[3].match(/(\d+(?:\.\d+)?)\s*$/)[1]} ${auto[2]}`) : n;
  if (auto) r.autocorrigio = true;
  const mq = nq.match(/(\d+(?:\.\d+)?)\s*(toneladas?|tons?|tn|t|kilos?|kilogramos?|kgs?|k|cajas?|arpillas?|rejas?|huacales?|huacal|costales?|costal|piezas?|millar(?:es)?|gramos?|grs?|g|libras?|lbs?|lb)\b/); // ("millares?" no aceptaba "millar")
  if (mq) {
    const v = numero(mq[1]), u = mq[2];
    if (/^(gramo|grs?$|g$)/.test(u)) r.kg = v / 1000;
    else if (/^(libra|lbs?$|lb$)/.test(u)) { r.kg = Math.round(v * 0.45359237 * 10) / 10; r.libras = v; }
    else if (/^(ton|tn|t$)/.test(u)) r.kg = v * 1000;
    else if (/^(kilo|kg|k$)/.test(u)) r.kg = v;
    else if (/^millar/.test(u)) { r.piezas = v * 1000; }
    else if (/^pieza/.test(u)) r.piezas = v;
    else { r.cajas = v; r.unidad = ({ huacales: "huacal", costales: "costal" })[u] || u.replace(/s$/, ""); }
  }
  // "5 mil cocos", "300 cocos": el coco se vende por pieza
  const mcoco = numerosALetra(n).match(/(\d+(?:\.\d+)?)\s*(?:de\s+)?cocos?\b/);
  if (mcoco && !r.kg && !r.cajas) r.piezas = numero(mcoco[1]);
  const mpk = n.match(/(\d+(?:\.\d+)?)\s*(?:kilos?|kg)\s*(?:cada|por)\s*(?:caja|arpilla|reja)/) || n.match(/\b(?:caja|arpilla|reja|huacal)s?\s*(?:de|con)\s*(\d+(?:\.\d+)?)\s*(?:kilos?|kg)/);
  if (mpk) { r.kg_por_caja = numero(mpk[1]); if (r.kg === r.kg_por_caja && mq && mq.index === mpk.index) r.kg = undefined; } // "20 kilos cada caja" no es la cantidad
  // precio (sin contar lo que cuesta el flete, el empaque o la comisión: "el flete cuesta 3000 pesos" no es el precio)
  // Lo que le ofrecen ("el coyote me ofrece 7") se guarda aparte para evaluarlo; ni eso ni lo que le pagaron antes es el precio que pide.
  const mo = n.match(/\b(?:me ofrecen|me ofrece|el coyote (?:me )?(?:ofrece|da|paga)|me quieren dar|me quiere dar)\D{0,15}?\$?\s*(\d+(?:\.\d+)?)(\s*(?:pesos\s*)?(?:la|por|cada|x|el)\s*(?:tonelada|ton)\b)?/);
  if (mo) {
    r.ofrecido = numero(mo[1]);
    // "me ofrecen 9 mil la tonelada" = 9 pesos el kilo
    if (mo[2] && r.ofrecido >= 100) { r.ofrecidoTonelada = r.ofrecido; r.ofrecido = Math.round(r.ofrecido / 10) / 100; }
    // "me ofrecen 180 pesos la caja de 20 kilos" = 9 pesos el kilo; sin saber cuánto trae la caja, se pregunta
    const despues = n.slice(mo.index + mo[0].length, mo.index + mo[0].length + 40);
    if (/^\s*(?:pesos\s*)?(?:la|por|cada|x)\s*(?:caja|arpilla|reja|huacal)/.test(despues)) {
      const kc = despues.match(/(?:caja|arpilla|reja|huacal)s?\s*(?:de|con)\s*(\d+(?:\.\d+)?)\s*(?:kilos?|kg)/);
      r.ofrecidoCaja = r.ofrecido;
      if (kc) { r.ofrecidoKgCaja = numero(kc[1]); r.ofrecido = Math.round((r.ofrecido / r.ofrecidoKgCaja) * 100) / 100; } else delete r.ofrecido;
    }
  }
  const sinCostos = n.replace(/\b(?:fletes?|empaques?|transporte|acarreo|comision|maniobras?)\b\D{0,25}\$?\s*\d+(?:\.\d+)?\s*(?:pesos|mxn|varos)?/g, " ")
    .replace(/\$?\s*\d+(?:\.\d+)?\s*(?:pesos\s*)?(?:de|del|en|por)\s*(?:fletes?|transporte|acarreo|empaque|comision)\b/g, " ")
    .replace(/\b(?:el ano pasado|el otro ano|la vez pasada|me pagaron|me pagan|me ofrecen|me ofrece|el coyote|me quieren dar|me quiere dar)\b\D{0,40}?\$?\s*\d+(?:\.\d+)?\s*(?:pesos|mxn|varos)?/g, " ");
  const mp = sinCostos.match(/\$\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:pesos|mxn|varos)|(?:a|en)\s+(\d+(?:\.\d+)?)\s*(?:el|por)\s*(?:kilo|kg)|(\d+(?:\.\d+)?)\s*(?:el|por|\/)\s*(?:kilo|kg)\b/);
  // "a 150 pesos la caja" es precio por caja (el precio por kilo se calcula cuando se sepa cuántos kilos trae)
  const mpc = sinCostos.match(/\$?\s*(\d+(?:\.\d+)?)\s*(?:pesos|mxn)?\s*(?:la|por|cada|x)\s*(caja|arpilla|reja)\b/);
  // "a 9 mil la tonelada" = 9 pesos el kilo
  const mton = sinCostos.match(/(\d+(?:\.\d+)?)\s*(?:pesos\s*)?(?:la|por|cada|x|el)\s*(?:tonelada|ton)\b/);
  // Moneda extranjera: no se toma como pesos (no hay tipo de cambio confiable para convertir).
  const mon = n.match(/\b(dolares?|dolar|usd|dlls?|euros?|yenes?|yen|libras esterlinas|reales|quetzales)\b/);
  if (mon) r.moneda = mon[1].startsWith("dol") || /^(usd|dll)/.test(mon[1]) ? "dólares" : mon[1].startsWith("euro") ? "euros" : mon[1].startsWith("yen") ? "yenes" : mon[1];
  if (mpc) r.precio_caja = numero(mpc[1]);
  else if (mton) { const v = numero(mton[1]); r.precio = v >= 100 ? Math.round(v / 10) / 100 : v; }
  else if (mp) r.precio = numero(mp[1] || mp[2] || mp[3] || mp[4]);
  // "1.5 toneladas de aguacate a 28.50": con una cantidad dicha, "a N" (sin "pesos") es el precio por kilo
  if (r.precio === undefined && r.precio_caja === undefined && (r.kg || r.piezas)) {
    const ma = sinCostos.match(/\ba\s+\$?(\d+(?:\.\d+)?)\b(?!\s*(?:toneladas?|tons?|kilos?|kg|t\b|cajas?|dias|semanas|meses|km|kilometros|%|por ciento|de (?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)))/);
    if (ma && Number(ma[1]) > 0 && Number(ma[1]) <= 500) r.precio = numero(ma[1]);
  }
  if (r.moneda) {
    const mm = n.match(/(\d+(?:\.\d+)?)\s*(?:dolares?|dolar|usd|dlls?|euros?|yenes?|yen)/);
    if (mm) { r.precioMoneda = numero(mm[1]); if (r.precio === numero(mm[1])) delete r.precio; if (r.ofrecido === numero(mm[1])) delete r.ofrecido; }
  }
  // Lugares fuera de México: no hay precios ni huertas que anotar ahí.
  const fuera = n.match(/\b(la luna|marte|el espacio|tokio|tokyo|paris|nueva york|new york|madrid|londres|london|los angeles|chicago|miami|houston|texas|california|espana|japon|francia|china|alemania|italia|brasil|bogota|buenos aires|lima peru|toronto|vancouver)\b/);
  if (fuera) r.lugarExtranjero = fuera[1];
  // estado (para desempatar municipios con el mismo nombre o ubicar solo por estado)
  if (/\b(cdmx|ciudad de mexico|df)\b/.test(n)) r.estado = "Ciudad de México";
  else for (const e of base.estados || []) {
    const en = normalizar(e.nombre);
    // Solo como lugar ("de Michoacán", "en Sinaloa", "…, Jalisco"): "plátano Tabasco" o "plátano Chiapas" son variedades, no estados.
    const alFinal = n.match(new RegExp(`(?:^|(\\S+) )${en}$`));
    const variedad = alFinal && alFinal[1] && base.frutas.some((f) => f.sinonimos.some((x) => normalizar(x) === alFinal[1]));
    const conComa = en !== "mexico" && new RegExp(`,\\s*${en}\\b`).test(String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()); // "en Tlajomulco, Jalisco, lista…"
    if (en === "mexico" ? /\b(estado de mexico|edomex|edo mex)\b/.test(n) : new RegExp(`\\b(de|en|desde|del estado de) ${en}\\b`).test(n) || (alFinal && !variedad) || conComa) { r.estado = e.nombre; break; }
  }
  // municipio: los de Colima toleran faltas; los del resto del país, nombre exacto después de "de", "en" o "desde"
  const deColima = base.municipios.filter((m) => !m.estado || m.estado === "Colima");
  for (const m of deColima) if (contiene(n, m.clave) && !(r.estado && r.estado !== "Colima")) { r.municipio = m.nombre; r.municipio_cve = m.cve; r.municipio_estado = "Colima"; break; }
  if (!r.municipio && r.estado && r.estado !== "Colima") {
    // "en Tlajomulco, Jalisco": el municipio por el principio de su nombre, dentro del estado que dijo
    const w = n.match(/\b(?:en|de|desde)\s+([a-z]{5,})\b/g) || [];
    for (const frase of w) {
      const pal = frase.split(/\s+/)[1];
      const ms = base.municipios.filter((m) => m.estado === r.estado && m.clave.startsWith(pal));
      if (ms.length === 1) { r.municipio = ms[0].nombre; r.municipio_cve = ms[0].cve; r.municipio_estado = ms[0].estado; break; }
    }
  }
  if (!r.municipio) {
    const cands = base.municipios.filter((m) => m.estado && m.estado !== "Colima" && m.clave.length >= 4 && n.includes(m.clave) &&
      new RegExp(`\\b(de|en|desde|por) ${m.clave.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(n) &&
      // "la recogen en la huerta" no es el municipio La Huerta, Jalisco
      (m.clave !== "la huerta" || /\b(la huerta,? jalisco|soy de la huerta|municipio de la huerta)\b/.test(n)));
    if (cands.length) {
      const enEstado = cands.filter((m) => r.estado && m.estado === r.estado);
      const m = (enEstado.length ? enEstado : cands).sort((a, b) => b.clave.length - a.clave.length || (b.n || 0) - (a.n || 0))[0];
      r.municipio = m.nombre; r.municipio_cve = m.cve; r.municipio_estado = m.estado;
    }
  }
  // central de destino
  for (const c of base.centrales) {
    const ciudad = normalizar(c.ciudad);
    if (ciudad.length >= 5 && contiene(n, ciudad) && !base.municipios.some((m) => normalizar(m.nombre) === ciudad)) { r.central = c.id; break; }
  }
  if (!r.central && /\b(cdmx|df|iztapalapa|ciudad de mexico)\b/.test(n)) r.central = (base.centrales.find((c) => /Iztapalapa/i.test(c.nombre)) || {}).id;
  // "puesto en la Central de Abasto de Iztapalapa": Iztapalapa es el destino, no el municipio de la huerta.
  if (r.central && r.municipio && /\b(central|mercado|abasto|puesto en|puesta en|llevo a|entrego en)\b/.test(n)) {
    const c = base.centrales.find((x) => x.id === String(r.central));
    if (c && normalizar(c.ciudad).includes(normalizar(r.municipio))) { delete r.municipio; delete r.municipio_cve; delete r.municipio_estado; if (r.estado === "Ciudad de México" && !/\b(soy de|vivo en|huerta en)\b/.test(n)) delete r.estado; }
  }
  if (!r.central && /\b(guadalajara|gdl)\b/.test(n)) r.central = (base.centrales.find((c) => /Mercado de Abasto/i.test(c.nombre) && /Guadalajara/i.test(c.ciudad)) || {}).id;
  if (!r.central) { const c = centralNombrada(n, base); if (c) r.central = c; }
  // entrega
  if (/\b(en (la )?huerta|en (el )?rancho|a pie de huerta|en parcela|ellos recogen|que (lo |la )?recojan)\b/.test(n)) r.entrega = "huerta";
  else if (/\b(puesto en|llevo|lo llevo|la llevo|entrego en)\b/.test(n)) r.entrega = "destino";
  if (/\b(granel)\b/.test(n)) r.empaque = "granel"; else if (/\b(caja|cajas|arpillas?|rejas?|huacal|huacales|costal|costales)\b/.test(n)) r.empaque = r.empaque || "caja";
  // "una troca", "un tortón", "media carga": abre la venta, pero sin suponer cuánto cabe (se pregunta la cantidad).
  const veh = n.match(/\b(troca|trocas|camioneta|torton|trailer|media carga|una carga)\b/);
  if (veh) r.vehiculo = veh[1].replace(/^una /, "");
  // Cantidad negativa ("-5 toneladas"): no se toma.
  if (/(^|\s)-\s*\d+(?:\.\d+)?\s*(toneladas?|tons?|t|kilos?|kg|cajas?)\b/.test(n) || /\b(vendo|tengo|son)\s+-\s*\d/.test(n)) { r.cantidadNegativa = true; delete r.kg; delete r.cajas; delete r.piezas; }
  if (r.kg > 50000000 || r.piezas > 50000000) { r.cantidadAbsurda = r.kg || r.piezas; delete r.kg; delete r.piezas; }
  // Un número suelto ("tengo 300", "como 20"): se guarda y se pregunta si son kilos, cajas o toneladas.
  const suelto = n.match(/^(?:tengo|como|unos|unas|son|traigo)?\s*(\d+(?:\.\d+)?)$/);
  if (suelto && !r.kg && !r.cajas && !r.piezas) r.cantidadSinUnidad = numero(suelto[1]);
  // fecha: un año dicho ("3 de enero de 2020") se respeta; si ya pasó, se avisa en vez de moverla a otro año
  const fy = n.match(/\b(\d{1,2})\s*de\s*([a-z]+)\s*(?:de|del)\s*(20\d\d)\b/);
  const mesFy = fy ? MESES.findIndex((m) => m.startsWith(fy[2].slice(0, 3))) : -1;
  if (fy && mesFy >= 0) {
    const x = new Date(Number(fy[3]), mesFy, Number(fy[1]));
    if (x < new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) r.fechaPasada = true; else r.fecha = iso(x);
  } else {
    const mesAnio = n.match(/\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s*(?:de|del)\s*(20\d\d)\b/);
    if (mesAnio) {
      const x = new Date(Number(mesAnio[2]), MESES.indexOf(mesAnio[1]), 1);
      if (x < new Date(hoy.getFullYear(), hoy.getMonth(), 1)) r.fechaPasada = true;
      else { r.fecha = iso(x); if (x - hoy > 400 * 86400000) r.fechaLejana = true; }
    } else if (/\b(ayer|antier|anteayer|la semana pasada|el mes pasado)\b/.test(n) && !/\b(de ayer|precio de ayer|como estaba|estuvo)\b/.test(n)) r.fechaPasada = true;
    else {
      const f = fecha(n, hoy);
      if (f) r.fecha = f;
    }
  }
  return r;
}

function iso(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }

export function fecha(n, hoy = new Date()) {
  const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  n = n.replace(/\btomorrow\b/g, "manana").replace(/\btoday\b/g, "hoy").replace(/\bnext (week)\b/g, "proxima semana").replace(/\bnext\b/g, "proximo")
    .replace(/\bmonday\b/g, "lunes").replace(/\btuesday\b/g, "martes").replace(/\bwednesday\b/g, "miercoles").replace(/\bthursday\b/g, "jueves").replace(/\bfriday\b/g, "viernes").replace(/\bsaturday\b/g, "sabado").replace(/\bsunday\b/g, "domingo");
  if (/\bpasado manana\b/.test(n)) { d.setDate(d.getDate() + 2); return iso(d); }
  if (/\bmanana\b/.test(n)) { d.setDate(d.getDate() + 1); return iso(d); }
  if (/\b(hoy|ya esta lista|ya lista|de inmediato|inmediato)\b/.test(n)) return iso(d);
  const PLAZO = "(?:en|dentro de|para dentro de|de aqui a|aproximadamente en|como en|en unos|en unas|dentro de unos|dentro de unas)";
  const en = n.match(new RegExp(`${PLAZO} (\\d+) dias`)); if (en) { d.setDate(d.getDate() + Number(en[1])); return iso(d); }
  const ens = n.match(new RegExp(`${PLAZO} (\\d+|una|un) semanas?`)); if (ens) { d.setDate(d.getDate() + 7 * (Number(ens[1]) || 1)); return iso(d); }
  const enm = n.match(new RegExp(`${PLAZO} (\\d+|un) mes(?:es)?`)); if (enm) { d.setMonth(d.getMonth() + (Number(enm[1]) || 1)); return iso(d); }
  if (new RegExp(`${PLAZO} quince dias`).test(n)) { d.setDate(d.getDate() + 15); return iso(d); }
  const ultimo = (y, m) => new Date(y, m + 1, 0);
  if (/\b(fin de mes|fines de mes|final de mes|fin del mes)\b/.test(n)) {
    let u = ultimo(d.getFullYear(), d.getMonth());
    if (u.getDate() === d.getDate()) u = ultimo(d.getFullYear(), d.getMonth() + 1);
    return iso(u);
  }
  if (/\bquincena\b/.test(n)) { // el próximo 15 o el último del mes, lo que llegue primero
    const quince = d.getDate() < 15 ? new Date(d.getFullYear(), d.getMonth(), 15) : new Date(d.getFullYear(), d.getMonth() + 1, 15);
    const u = ultimo(d.getFullYear(), d.getMonth());
    return iso(u > d && u < quince ? u : quince);
  }
  const otro = n.match(/\b(?:el|para el|pal) otro (domingo|lunes|martes|miercoles|jueves|viernes|sabado)\b/);
  if (otro) { const k = DIAS.indexOf(otro[1]); let s = (k - d.getDay() + 7) % 7; if (s === 0) s = 7; d.setDate(d.getDate() + s + 7); return iso(d); }
  const elDia = n.match(/\b(?:el|para el|pal)\s+(\d{1,2})\b(?!\s*(?:de|toneladas?|tons?|kilos?|kg|cajas?|pesos|%|t\b|por|mil))/);
  if (elDia && Number(elDia[1]) >= 1 && Number(elDia[1]) <= 31) {
    const dia = Number(elDia[1]);
    let x = new Date(d.getFullYear(), d.getMonth(), dia);
    if (x <= d || x.getDate() !== dia) { x = new Date(d.getFullYear(), d.getMonth() + 1, dia); if (x.getDate() !== dia) x = new Date(d.getFullYear(), d.getMonth() + 2, dia); }
    return iso(x);
  }
  if (/(proxima|siguiente|otra) semana/.test(n)) { d.setDate(d.getDate() + 7); return iso(d); }
  for (let k = 0; k < 7; k++) if (new RegExp(`\\b${DIAS[k]}\\b`).test(n)) { let s = (k - d.getDay() + 7) % 7; if (s === 0) s = 7; d.setDate(d.getDate() + s); return iso(d); }
  // "calibre 5 de primera, … para el 15 de diciembre": se revisa cada "N de X" hasta dar con un mes.
  for (const dm of n.matchAll(/\b(\d{1,2})\s*(?:\/|-|de)\s*(\d{1,2}|[a-z]+)\b/g)) {
    const dia = Number(dm[1]);
    const mes = /^\d+$/.test(dm[2]) ? Number(dm[2]) - 1 : MESES.findIndex((m) => m.startsWith(dm[2].slice(0, 3)) && dm[2].length >= 3 && m.startsWith(dm[2].slice(0, Math.min(dm[2].length, m.length))));
    if (mes >= 0 && mes <= 11 && dia >= 1 && dia <= 31) { const x = new Date(d.getFullYear(), mes, dia); if (x < d) x.setFullYear(x.getFullYear() + 1); return iso(x); }
  }
  return null;
}

export function fechaLarga(isoTxt) {
  if (!isoTxt) return "—";
  const [y, m, d] = isoTxt.split("-").map(Number);
  const x = new Date(y, m - 1, d);
  return `${DIAS[x.getDay()].replace("miercoles", "miércoles").replace("sabado", "sábado")} ${d} de ${MESES[m - 1]}`;
}

// ---------------------------------------------------------------- frescura de los datos
// Días hábiles (lunes a viernes) entre dos fechas ISO, sin contar la primera. El SNIIM no publica en fin de semana.
export function diasHabiles(desdeIso, hasta = new Date()) {
  if (!desdeIso) return null;
  const [y, m, d] = desdeIso.split("-").map(Number);
  const x = new Date(y, m - 1, d), fin = new Date(hasta.getFullYear(), hasta.getMonth(), hasta.getDate());
  let n = 0;
  while (x < fin) { x.setDate(x.getDate() + 1); if (x.getDay() !== 0 && x.getDay() !== 6) n++; }
  return n;
}
// Fecha del último precio publicado (el más reciente de todas las frutas) y si ya está viejo (> 2 días hábiles).
export function frescura(D, ahora = new Date()) {
  const fechas = Object.values(D.frutas || {}).flatMap((F) => (F.hoy || []).map((h) => h.fecha)).filter(Boolean).sort();
  const fecha = fechas[fechas.length - 1] || null;
  const dias = diasHabiles(fecha, ahora);
  const viejo = dias != null && dias > 2;
  const texto = !fecha ? "Sin precios publicados por ahora." : viejo
    ? `⚠ Los precios son del ${fechaLarga(fecha)} (${dias} días hábiles de atraso): la captura o el SNIIM se retrasaron. Úselos con cuidado.`
    : `Precios al ${fechaLarga(fecha)} (SNIIM).`;
  return { fecha, dias, viejo, texto };
}

// ---------------------------------------------------------------- intenciones
const INTENCIONES = [
  // Un comprador de Colima que quiere surtirse directo del productor (venta directa de AGROCOL).
  ["comprar_directo", ["quiero comprar", "necesito comprar", "quisiera comprar", "busco proveedor", "busco quien me venda", "quien me vende", "hacer un pedido", "surtir mi", "para mi restaurante", "para mi negocio", "para mi fruteria", "para mi hotel"]],
  ["borrar", ["borrar mis datos", "borra mis datos", "borrar todo", "eliminar mis datos"]],
  ["mis_ofertas", ["lista todas las ofertas", "lista las ofertas", "todas las ofertas guardadas", "ofertas guardadas", "mis ofertas", "mis ventas", "mis tratos", "seguimiento", "historial", "como van", "como va mi", "que tengo anotado", "que anotaste", "que llevo anotado"]],
  ["temporada", ["mejor mes", "temporada", "que meses", "cuando se paga mejor", "cuando conviene", "en que mes"]],
  ["vender_o_esperar", ["vendo o espero", "vender o esperar", "conviene vender", "conviene esperar", "me espero", "aguantar", "espero o vendo", "vendo ya", "vender ahora", "si espero", "y si espero", "esperarme", "si aguanto", "me aguanto"]],
  ["aciertos", ["ha acertado", "acierta", "atinado", "le atina"]],
  ["confianza", ["por que creer", "de donde salen", "confiable", "confiar", "creerle"]],
  ["ingreso_ha", ["hectarea", "por ha", "cuanto deja", "rendimiento"]],
  ["cambiar_cultivo", ["otro cultivo", "sembrar otra", "sembrar otro", "cambiar de cultivo", "que sembrar"]],
  ["riesgo", ["puede bajar", "que tanto baja", "riesgo", "caer el precio"]],
  ["competencia", ["competencia", "otros estados", "de donde llega", "quien mas vende"]],
  ["produccion", ["cuanto se produce", "produccion de mi municipio", "cuanto se cosecha"]],
  ["clima", ["lluvia", "calor", "clima", "temperatura", "huracan", "frio", "llueve", "llover", "sequia"]],
  ["caro_barato", ["caro", "barato", "comparado con otros anos", "esta alto", "esta bajo"]],
  ["margen", ["cuanto le llega", "intermediario", "coyote", "cuanto me queda", "comision", "acaparador"]],
  ["historia", ["ha cambiado", "ultimos anos", "hace anos", "como estuvo el precio", "el ano pasado", "historico", "como ha estado"]],
  ["exportar", ["exportar", "exportacion", "extranjero", "estados unidos", "otro pais", "otros paises", "europa", "canada", "japon", "corea", "alemania", "francia",
    "espana", "holanda", "paises bajos", "reino unido", "inglaterra", "italia", "emiratos", "dubai", "arabia saudita", "australia", "nueva zelanda", "singapur", "hong kong", "suiza", "china"]],
  ["demanda", ["demanda", "cuanto compran", "quien necesita", "hay compradores", "se vende bien"]],
  ["compradores", ["comprador", "compradores", "quien compra", "quien me compra", "empacadora", "bodega", "bodeguero", "clientes", "a quien le vendo", "a quien se la vendo", "a quien se las vendo", "a quien se lo vendo", "a quien se los vendo", "contactos", "telefonos de", "numeros de telefono", "con quien vendo"]],
  ["mejor_central", ["que central", "cual central", "a donde mando", "donde vendo", "a que mercado", "plaza", "donde pagan mas", "donde me pagan", "mejor central"]],
  ["tendencia_diaria", ["va subiendo", "va bajando", "esta subiendo", "esta bajando", "sigue subiendo", "sigue bajando", "sube o baja", "subiendo o bajando",
    "ha subido", "ha bajado", "ultimos dias", "en la semana", "esta semana el precio", "como ha ido", "como ha venido", "tendencia"]],
  ["pronostico", ["proximo mes", "siguiente mes", "va a subir", "va a bajar", "pronostico", "que va a pasar", "como va a estar", "el mes que entra"]],
  ["precio_hoy", ["otras centrales", "precio", "a cuanto", "cuanto pagan", "cuanto esta", "cuanto se paga", "cotiza", "como esta el", "como estaba", "como esta la", "como anda", "a como", "cuanto cuesta", "cuanto vale", "cuanto anda"]],
  ["vender", ["vender", "vendo", "ofrecer", "oferta", "tengo", "cosecha lista", "quiero colocar", "colocar mi", "salir de mi"]],
  ["perfil", ["mi perfil", "soy de", "me llamo", "mi nombre", "mi municipio", "mis cultivos", "siembro", "cultivo ", "mi ciudad es", "vivo en"]],
  ["ayuda", ["ayuda", "que puedes", "que haces", "menu", "opciones", "como funciona", "instrucciones"]],
  ["saludo", ["hola", "buenas", "buenos dias", "buen dia", "que tal", "buenas tardes", "buenas noches"]],
  ["gracias", ["gracias", "muy amable", "excelente", "perfecto", "merci", "danke", "grazie", "obrigado", "obrigada", "thanks", "thank you", "arigato"]],
];
// Índice de la pregunta del observatorio (preguntas_productor.json) que contesta cada intención.
const PREGUNTA = { pronostico: 0, vender_o_esperar: 1, aciertos: 2, caro_barato: 3, temporada: 4, mejor_central: 5, margen: 7, historia: 8,
  ingreso_ha: 9, cambiar_cultivo: 10, riesgo: 11, competencia: 12, produccion: 13, exportar: 14, clima: 15, confianza: 16 };

// "¿Cuántas veces he vendido?", "¿cuánto he vendido de limón?", "¿cuál fue mi mejor precio?", "¿cuántas veces he comprado?":
// preguntas sobre SU historial guardado en este teléfono (no sobre precios del mercado).
const HISTORIAL = /\b(cuantas (veces|ofertas|ventas)\b|cuantas he (hecho|vendido|anotado)|cuanto (he|llevo) (vendido|ofrecido|cobrado)|cuantos? (kilos|toneladas|tons?) (he|llevo) (vendido|ofrecido)|cuanto vendi\b|que he vendido|lo que he vendido|lo que llevo vendido|mi(s)? mejor(es)? precios?|mejor precio (que|al que|en que|a que) (he|me|lo|la|vendi|pedi)|a como (he|lo he|la he) vendido|resumen de mis (ventas|ofertas|tratos)|historial de (mis )?(ventas|ofertas|compras|tratos)|mi historial|(he|ha|hemos|me han|le han|han) comprado|mis compras|ventas (que he|anteriores|pasadas)|ofertas (anteriores|pasadas)|cuanto (he|llevo) (ganado|cobrado)|cuanto me han pagado)/;
export const esPreguntaHistorial = (texto) => HISTORIAL.test(numerosALetra(normalizar(texto))) && !/\b(si vendo|si le vendo|cuanto me (queda|darian|dan)|cuanto (gano|ganaria) si)\b/.test(normalizar(texto));

export function intencion(texto) {
  const n = numerosALetra(normalizar(texto));
  if (esPreguntaHistorial(texto)) return "historial";
  for (const [nombre, claves] of INTENCIONES) if (claves.some((k) => contiene(n, k))) return nombre;
  return null;
}

// ---------------------------------------------------------------- utilidades de datos
const datosFruta = (D, clave) => (D.frutas || {})[clave];
export const nombreFruta = (D, clave) => (D.base.frutas.find((f) => f.clave === clave) || {}).nombre || clave;
const articulo = (D, clave) => (D.base.frutas.find((f) => f.clave === clave) || {}).articulo || clave;
// "de" + artículo sin "de el": "del limón", "de la papaya".
const delFruta = (D, clave) => `de ${articulo(D, clave)}`.replace(/^de el /, "del ");
// Ubicación del productor: su municipio (por clave INEGI o por nombre), o el centro de su estado, o Tecomán por omisión.
export function ubicacionProductor(D, est) { return municipioDe(D, est); }
export function distanciaKm(a1, o1, a2, o2) { return kmLinea(a1, o1, a2, o2) * 1.3; }
function municipioDe(D, est) {
  const b = est.flujo && est.flujo.tipo === "oferta" && est.flujo.borrador;
  const p0 = est.perfil || {};
  // Sin municipio en el perfil, cuenta el que dijo en la oferta que está anotando ("mi huerta en Xochimilco").
  const p = !p0.municipio && !p0.municipio_cve && b && (b.municipio || b.estado) ? { ...p0, municipio: b.municipio, municipio_cve: b.municipio_cve, estado: b.estado || p0.estado } : p0;
  const ms = D.base.municipios;
  const porCve = p.municipio_cve && ms.find((m) => m.cve === p.municipio_cve);
  if (porCve) return porCve;
  if (p.municipio) {
    const x = ms.find((m) => m.nombre === p.municipio && (!p.estado || !m.estado || m.estado === p.estado));
    if (x) return x;
  }
  if (p.estado && p.estado !== "Colima") {
    const e = (D.base.estados || []).find((k) => k.nombre === p.estado);
    if (e) return { nombre: e.nombre, estado: e.nombre, lat: e.lat, lon: e.lon, esEstado: true };
  }
  return ms.find((m) => m.nombre === "Tecomán" && (!m.estado || m.estado === "Colima")) || ms[0];
}

export function kmA(D, est, idCentral) {
  const m = municipioDe(D, est);
  if (!m) return null;
  if (m.km && m.km[String(idCentral)] != null) return m.km[String(idCentral)];
  const c = D.base.centrales.find((x) => x.id === String(idCentral));
  return c && m.lat != null ? Math.round(kmLinea(m.lat, m.lon, c.lat, c.lon) * 1.3) : null;
}

// ---------------------------------------------------------------- semáforo y colores (para leer de un vistazo)
// En el texto, {{v|12.50}} se pinta en verde, {{r|…}} en rojo y {{a|…}} en ámbar. La voz lo lee como número.
const col = (x, ref, tol = 0.03) => (x == null || ref == null ? "a" : x > ref * (1 + tol) ? "v" : x < ref * (1 - tol) ? "r" : "a");
const pinta = (c, txt) => `{{${c}|${txt}}}`;
const SEM = { verde: "🟢", amarillo: "🟡", rojo: "🔴" };
const semaforo = (color, titulo, detalle) => ({ color, icono: SEM[color], titulo, detalle });
const senalRef = (F) => (F.senales || []).find((x) => /Guadalajara/.test(x.central)) || (F.senales || [])[0];

function semaforoPrecio(F) {
  const s = senalRef(F);
  if (!s || s.percentil == null) return null;
  if (s.percentil >= 60) return semaforo("verde", "Buen precio: está más alto que de costumbre", `Más alto que en ${f0(s.percentil)} de cada 100 meses.`);
  if (s.percentil <= 40) return semaforo("rojo", "Precio bajo: está más barato que de costumbre", `Más bajo que en ${f0(100 - s.percentil)} de cada 100 meses.`);
  return semaforo("amarillo", "Precio normal para esta época", "Ni alto ni bajo comparado con otros años.");
}

function semaforoTendencia(F) {
  const s = senalRef(F);
  const p = (F.pronostico || []).find((x) => x.horizonte === 1);
  if (p && p.supera_ingenuo === false) return semaforo("amarillo", "Sin pronóstico confiable: el mejor estimado es el precio actual",
    "El modelo no le ganó a repetir el precio del mes pasado; vea cómo va el precio en los últimos días.");
  if (!s || !p || !s.precio) return null;
  const cambio = (p.precio / s.precio - 1) * 100;
  if (cambio <= -5) return semaforo("rojo", "El precio probablemente baje: mejor venda pronto", `Se espera ${pct(cambio)} para ${p.mes}.`);
  if (cambio >= 5) return semaforo("verde", "El precio probablemente suba: si su fruta aguanta, espere", `Se espera ${pct(cambio)} para ${p.mes}.`);
  return semaforo("amarillo", "El precio se mantiene: venda por partes", `Cambio esperado ${pct(cambio)}.`);
}

// Texto para leer en voz alta. Cada respuesta puede traer su propia frase hablada (``voz``): una o dos oraciones con lo
// esencial, como lo diría una persona. Si no la trae, se lee el semáforo y el encabezado; las listas, los detalles,
// las tarjetas y las fuentes se quedan solo en pantalla. ``voz: ""`` significa no decir nada.
export const MAX_VOZ = 260;

// Cantidades dichas como las diría una persona: "21 pesos con 67", "35 pesos", "470 pesos"; los rangos en pesos enteros.
export function hablarPesos(x) {
  if (x == null || Number.isNaN(Number(x))) return "";
  const v = Math.round(Number(x) * 100) / 100;
  const ent = Math.trunc(v), cent = Math.round((v - ent) * 100);
  return v >= 100 || cent === 0 ? `${Math.round(v)} pesos` : `${ent} pesos con ${String(cent).padStart(2, "0")}`;
}
const rangoPesos = (a, b) => `entre ${Math.round(a)} y ${Math.round(b)} pesos`;

function limpiarVoz(t) {
  return String(t || "").replace(/[\u00A0\u202F\u2007\u2009]/g, " ").replace(/,?\s*con su huella SHA-256/gi, "")
    .replace(/\$\s?(\d[\d,]*(?:\.\d+)?)\s*(pesos|mxn)\b/gi, "$1 $2") // "$7 pesos": un solo "pesos"
    .replace(/\b(\d{1,3}) (\d{3})\b(?=\s*(?:pesos|mxn|kg|kilos|toneladas|mil|[.,;]|$))/gi, "$1$2") // "67 000 pesos"
    .replace(/(\d)\.00\b/g, "$1").replace(/\bUSA\b/g, "Estados Unidos").replace(/\bCDMX\b/g, "Ciudad de México")
    .replace(/(^|[\s(])\+\s?(\d)/g, "$1más $2").replace(/(^|[\s(])-\s?(\d+(?:\.\d+)?\s*%)/g, "$1menos $2").replace(/\{\{[vra]\|([^}]*)\}\}/g, "$1").replace(/\*\*/g, "").replace(/[🟢🟡🔴▲▼●]/gu, "")
    .replace(/\b(20\d\d)-(\d\d)\b/g, (_, a, m) => `${MESES[Number(m) - 1]} de ${a}`).replace(/\$\s?(\d[\d,]*)(?![\d.,]*\d)(?!\.\d)/g, "$1 pesos")
    .replace(/t\/ha/g, "toneladas por hectárea").replace(/\/ha\b/g, " por hectárea")
    .replace(/\$\s?(\d[\d,]*)\.(\d{2})/g, "$1 pesos con $2").replace(/(\d[\d,]*)\.(\d{2})\s*MXN\/kg/g, "$1 pesos con $2 el kilo")
    .replace(/(\d[\d,]*)\.(\d{2})\s*MXN\/pieza/g, "$1 pesos con $2 la pieza").replace(/(\d[\d,]*)\.(\d{2})\s*(?:pesos|MXN)\b/g, "$1 pesos con $2")
    .replace(/MXN\/kg/g, "pesos el kilo").replace(/MXN\/pieza/g, "pesos la pieza").replace(/MXN/g, "pesos").replace(/\$(\d)/g, "$1")
    .replace(/(\d)\s*%/g, "$1 por ciento").replace(/~\s*/g, "unos ").replace(/(\d)\s*km\b/g, "$1 kilómetros").replace(/\bkg\b/g, "kilos")
    .replace(/(\d),(\d{3})/g, "$1$2").replace(/\s*[•·]\s*/g, ", ").replace(/\n+/g, ". ").replace(/:\s*$/g, ".").replace(/([?:!])\./g, "$1")
    .replace(/\s+([.,])/g, "$1").replace(/,\./g, ".").replace(/\.{2,}/g, ".").replace(/\s{2,}/g, " ").trim();
}

// Recorta a oraciones completas que quepan en ``max`` caracteres (nunca corta a media frase si se puede evitar).
export function recortarVoz(t, max = MAX_VOZ) {
  t = String(t || "").trim();
  if (t.length <= max) return t;
  const oraciones = t.split(/(?<=[.!?])\s+/);
  let out = "";
  for (const o of oraciones) { if ((out + " " + o).trim().length > max) break; out = (out + " " + o).trim(); }
  if (out) return out;
  const corte = t.slice(0, max).lastIndexOf(", ");
  return (corte > 60 ? t.slice(0, corte) : t.slice(0, max)).trim() + ".";
}

export function paraVoz(m) {
  if (!m) return "";
  if (typeof m.voz === "string") return recortarVoz(limpiarVoz(m.voz));
  const sem = m.semaforo ? `${m.semaforo.titulo}. ` : "";
  // Solo el encabezado: la primera línea que no sea un renglón de lista, sin paréntesis ni la fuente.
  const lineas = String(m.texto || "").split("\n").map((l) => l.trim()).filter(Boolean);
  let cab = lineas.find((l) => !/^([•\-–]|\d+\)|[🟢🟡🔴])/u.test(l)) || "";
  cab = cab.replace(/\s*\([^)]*\)/g, "").replace(/\bFuente:.*$/i, "");
  // Si el encabezado presenta una lista ("Top 5 frutas más caras:"), se dicen los tres primeros renglones como se
  // hablan, sin viñetas ni paréntesis: "Cereza, 267 pesos el kilo; kiwi, 102 pesos con 50…".
  const items = lineas.filter((l) => /^(\d+[.)]|[•\-–])\s/.test(l)).slice(0, 3)
    .map((l) => l.replace(/^(\d+[.)]|[•\-–])\s+/, "").replace(/\s*\([^)]*\)/g, "").replace(/\*\*/g, "").replace(/\s*[–—]\s*/g, ", ").replace(/:\s*/, ", ").replace(/[.;]\s*$/, "").trim());
  const linCab = lineas.find((l) => l.startsWith(cab.slice(0, 12))) || cab;
  const porKilo = /MXN\/kg|el kilo|por kilo/i.test(linCab) ? " MXN/kg" : ""; // "Toluca: 16.67" → "16 pesos con 67 el kilo"
  if (items.length >= 2 && /:\s*$|\b(son|siguientes)\s*:?\s*$/i.test(linCab)) cab = `${cab.replace(/[:.]\s*$/, "")}: ${items.map((x) => (/\d$/.test(x) ? `${x}${porKilo}` : x)).join(". ")}.`;
  const t = limpiarVoz(`${sem}${cab}`);
  return recortarVoz(/[.!?]$/.test(t) || !t ? t : `${t}.`);
}

// Lo que se dice de un turno con varios mensajes: las frases habladas de cada uno, sin repetir y sin pasar del límite.
export function vozMensajes(mensajes, max = MAX_VOZ + 80) {
  // "Sigamos con su oferta: ¿…?" al final: esa pregunta se dice completa; si hay que recortar, se recorta lo de antes.
  const ult = (mensajes || [])[(mensajes || []).length - 1];
  if (ult && /^Sigamos con su oferta/.test(ult.texto || "") && mensajes.length > 1) {
    const cola = paraVoz(ult);
    const antes = vozMensajes(mensajes.slice(0, -1), Math.max(0, max - cola.length - 1));
    return antes && antes !== cola ? `${antes} ${cola}` : cola;
  }
  const partes = [];
  for (const m of mensajes || []) { const v = paraVoz(m); if (v && !partes.includes(v)) partes.push(v); }
  return recortarVoz(partes.join(" "), max);
}

const telVisible = (t) => (t ? `${t.slice(0, 3)} ${t.slice(3, 6)} ${t.slice(6)}` : null);

// Enlaces reales para el comprador: WhatsApp (wa.me), llamada (tel:) y correo (mailto:), más el número y el correo visibles.
export function enlacesContacto(D, est, oferta, c) {
  const texto = mensajeOferta(D, est, oferta, c);
  return { texto, telefono_visible: telVisible(c.tel), correo_visible: c.correo || null,
    whatsapp: c.tel ? enlaceWhatsApp(c.tel, texto) : null, llamar: c.tel ? enlaceTelefono(c.tel) : null,
    correo: c.correo ? enlaceCorreo(c.correo, `Oferta de ${nombreFruta(D, oferta.fruta).toLowerCase()}`, texto) : null };
}

function idCentralPorNombre(D, nombre) {
  const c = corto(nombre).toLowerCase();
  const x = D.base.centrales.find((k) => normalizar(k.ciudad) === normalizar(c)) || D.base.centrales.find((k) => normalizar(k.nombre).includes(normalizar(c)));
  return x ? x.id : null;
}

export const TEMAS_OBSERVATORIO = () => Object.keys(PREGUNTA);
export function respuestaObservatorio(D, fruta, intent) {
  const F = datosFruta(D, fruta);
  const q = F && F.respuestas[PREGUNTA[intent]];
  if (!q) return null;
  let sem = null;
  if (intent === "vender_o_esperar") {
    const m = q.respuesta.match(/\*\*(\d+) %\*\*/);
    if (m) { const p = Number(m[1]); sem = p < 40 ? semaforo("rojo", "Lo más probable es que baje: mejor venda ya", `Solo ${p} de cada 100 veces subió.`)
      : p > 60 ? semaforo("verde", "Lo más probable es que suba: si su fruta aguanta, espere", `${p} de cada 100 veces subió.`)
        : semaforo("amarillo", "No está claro si sube o baja: venda por partes", `${p} de cada 100 veces subió.`); }
    else sem = semaforoTendencia(F);
  } else if (intent === "pronostico") sem = semaforoTendencia(F);
  else if (intent === "caro_barato" || intent === "temporada") sem = semaforoPrecio(F);
  else if (intent === "exportar") {
    const e = F.exportacion || {};
    if (e.disponible && e.prima_exportacion_pct != null) sem = e.prima_exportacion_pct >= 20 ? semaforo("verde", "Exportar paga más que vender en México", `${pct(e.prima_exportacion_pct)} frente al precio nacional.`)
      : e.prima_exportacion_pct < 0 ? semaforo("rojo", "Exportar no paga más que el mercado nacional", `${pct(e.prima_exportacion_pct)} frente al precio nacional.`)
        : semaforo("amarillo", "Exportar paga parecido al mercado nacional", `${pct(e.prima_exportacion_pct)} frente al precio nacional.`);
  } else if (intent === "ingreso_ha") {
    const m = q.respuesta.match(/cambió \*\*([+-]?\d+) %\*\*/);
    if (m) sem = Number(m[1]) > 5 ? semaforo("verde", "Este cultivo deja más que antes", `${m[1]} % en pesos de hoy.`) : Number(m[1]) < -5 ? semaforo("rojo", "Este cultivo deja menos que antes", `${m[1]} % en pesos de hoy.`) : semaforo("amarillo", "Deja más o menos lo mismo que antes", `${m[1]} % en pesos de hoy.`);
  }
  let veredicto = (q.veredicto || q.respuesta.split(". ")[0]).replace(/\*\*/g, "");
  // El veredicto del clima viene técnico ("la mayor correlación… -0.26"): se dice en palabras de campo.
  if (intent === "clima" && (!q.veredicto || /correlaci/i.test(veredicto))) {
    const del = articulo(D, fruta).replace(/^el /, "del ").replace(/^la /, "de la ");
    veredicto = /no es estad/i.test(q.respuesta) ? `Con los datos que hay, no se puede demostrar que el calor o la lluvia muevan el precio ${del}; por eso el pronóstico no usa el clima.`
      : `El clima parece mover el precio ${del}, pero con poca seguridad.`;
  }
  return { texto: `**${veredicto}**`, detalle: `${q.pregunta}\n${q.respuesta}`, accion: q.accion, fuente: q.fuente, confianza: q.confianza, confianza_pct: q.confianza_pct,
    actualizado: q.actualizado, semaforo: sem,
    voz: intent === "vender_o_esperar" && sem && sem.detalle ? `${sem.titulo}. ${sem.detalle}` : `${sem ? sem.titulo + ". " : ""}${paraVoz({ texto: veredicto })}` };
}

function preguntarFruta(D, motivo) {
  return { texto: `¿De qué fruta? ${motivo || ""}`.trim(), botones: D.base.frutas.map((f) => ({ texto: f.nombre, enviar: f.nombre })) };
}

// ---------------------------------------------------------------- tipo de cambio (solo dólar, con fecha y fuente)
// El tipo de cambio sale de lo que el observatorio descargó (referencia diaria del Banco Central Europeo, vía Frankfurter).
// Nunca se inventa: sin dato, no se convierte. Si tiene más de 5 días hábiles, se avisa.
export function tipoCambio(D, ahora = new Date()) {
  const t = (D.base || {}).tipo_cambio;
  if (!t || !(t.usd_mxn > 0) || !t.fecha) return null;
  const dias = diasHabiles(t.fecha, ahora);
  return { ...t, dias, viejo: dias != null && dias > 5,
    nota: `tipo de cambio de referencia del ${fechaLarga(t.fecha)}: ${f2(t.usd_mxn)} pesos por dólar, del Banco Central Europeo vía Frankfurter${dias != null && dias > 5 ? `; ojo, tiene ${dias} días hábiles de atraso` : ""}` };
}
const esDolar = (m) => /^d[oó]lar/.test(String(m || ""));
function sinTipoCambio(moneda) {
  return esDolar(moneda) ? "No tengo un tipo de cambio descargado para convertir dólares, y no quiero darle una cifra inventada. Los precios del SNIIM están en pesos mexicanos."
    : `Solo convierto dólares (con el tipo de cambio que descarga el observatorio); no tengo tipo de cambio de ${moneda}. Los precios del SNIIM están en pesos mexicanos.`;
}

// ---------------------------------------------------------------- respuestas calculadas
// Fruta con producción pero sin precio de mayoreo: lo que paga el campo según el SIAP (estado del productor o el país).
export function soloProduccion(D, est, fruta) {
  const F = datosFruta(D, fruta) || {};
  const p = F.produccion || {};
  const nom = nombreFruta(D, fruta).toLowerCase();
  let t = `El SNIIM no cotiza ${articulo(D, fruta)} en ninguna central de abasto, así que no tengo precio de mayoreo de hoy.`;
  if (!p.anio) return `${t} Tampoco hay producción registrada en el SIAP.`;
  const edo = ubicacionProductor(D, est).estado || "Colima";
  const r = (F.rural_estados || {})[edo];
  t += `\nLo que sí tengo (SIAP ${p.anio}): `;
  t += r ? `en ${edo} al productor se le pagó en promedio **${f2(r.precio_kg)} MXN/kg** (${f0(r.vol_t)} t). ` : `en ${edo} no se registra ${nom}. `;
  t += `En el país se produjeron ${f0(p.total_t)} t a un promedio de ${f2(p.precio_kg)} MXN/kg en campo`;
  const top = (p.estados || []).slice(0, 3).map((e) => `${e.estado} (${f0(e.vol_t)} t)`);
  if (top.length) t += `; producen más: ${top.join(", ")}`;
  return `${t}.\nEse es precio al productor de un año, no precio de hoy: úselo para no aceptar menos, y pida cotización a compradores directos.`;
}

export function precioHoy(D, est, fruta) {
  const F = datosFruta(D, fruta);
  if (!F) return { texto: "No tengo datos de esa fruta." };
  const todas = F.hoy || [];
  if (!todas.length) {
    // Frutas de las que solo hay producción (SIAP): se dice claro y se da lo que sí hay, sin inventar un precio de mayoreo.
    if (F.ampliada) {
      const t = soloProduccion(D, est, fruta);
      return { texto: t, voz: paraVoz({ texto: t.split("\n")[0] }), semaforo: semaforo("amarillo", "Sin precio de mayoreo", "El SNIIM no la cotiza en ninguna central."), botones: [{ texto: "Compradores", enviar: `compradores ${nombreFruta(D, fruta).toLowerCase()}` }] };
    }
    return { texto: `Hoy el SNIIM no publicó cotizaciones ${delFruta(D, fruta)} en las centrales que sigo.` };
  }
  // Variedad principal de Colima (la del pronóstico o la señal); si no hay cotización de ella, todas.
  const principal = ((F.pronostico || [])[0] || (F.senales || [])[0] || {}).variante;
  const familia = principal ? principal.split(" - ")[0].replace(/ # ?\d+$/, "") : null;
  const hoy = familia && todas.some((h) => h.variante.startsWith(familia)) ? todas.filter((h) => h.variante.startsWith(familia)) : todas;
  const unidad = hoy[0].unidad;
  const conKm = hoy.map((h) => ({ ...h, km: kmA(D, est, h.central) }));
  const cercanas = [...conKm].filter((h) => h.km != null).sort((a, b) => a.km - b.km).slice(0, 4);
  const altas = conKm.slice(0, 3);
  const m = municipioDe(D, est);
  // Referencia para colorear: Guadalajara (Mercado de Abasto) si cotizó hoy; si no, la mediana del día.
  const gdl = hoy.find((h) => /Mercado de Abasto de Guadalajara/.test(h.nombre));
  const orden = hoy.map((h) => h.precio).sort((a, b) => a - b);
  const ref = gdl ? gdl.precio : orden[Math.floor(orden.length / 2)];
  const refNombre = gdl ? "Guadalajara" : "la mitad de las centrales";
  const linea = (h) => `• ${corto(h.nombre)} — ${h.variante.replace(" - Primera", "")}: **${pinta(col(h.precio, ref), f2(h.precio))} ${unidad}**${h.km != null ? ` (~${f0(h.km)} km)` : ""}`;
  let txt = `**${nombreFruta(D, fruta)} · precios del ${fechaLarga(hoy[0].fecha)}** (SNIIM, mayoreo)\n` +
    `🟢 verde = paga más que ${refNombre} · 🔴 rojo = paga menos\n` +
    `Más cerca de ${m.nombre}:\n${cercanas.map(linea).join("\n")}\nDonde mejor pagan:\n${altas.map(linea).join("\n")}`;
  const s = senalRef(F);
  // Lo de más números va plegado en "Ver explicación"; a la vista queda el semáforo y los precios de color.
  const detalle = (s ? `En ${corto(s.central)} el último mes cerrado (${s.mes}) fue ${f2(s.precio)} ${unidad}: ${s.lectura} (más alto que en ${f0(s.percentil)} de cada 100 de los últimos ${s.meses} meses).\n` : "") +
    "Es precio de mayoreo en la central; en huerta se paga menos (flete, empaque, merma y comisión).";
  const sem = semaforoPrecio(F);
  const cerca = cercanas[0];
  const mejor = altas[0];
  const u = /pieza/.test(unidad) ? "la pieza" : "el kilo";
  const voz = `${nombreFruta(D, fruta)} hoy${sem ? `: ${sem.titulo.charAt(0).toLowerCase()}${sem.titulo.slice(1)}` : ""}. ` +
    (cerca ? `En ${corto(cerca.nombre)}, la central más cercana, está en ${hablarPesos(cerca.precio)} ${u}. ` : "") +
    (mejor && mejor !== cerca ? `Donde mejor pagan es ${corto(mejor.nombre)}, con ${hablarPesos(mejor.precio)}.` : "");
  const ciudadCerca = cerca ? corto(cerca.nombre).replace(/^(Mercado|Central|Centro|Módulo)[^,]*? de (Abasto|Abastos|distribución)( de)? /i, "") : "";
  const corta = cerca ? `${nombreFruta(D, fruta)}: ${hablarPesos(cerca.precio)} ${u} en ${ciudadCerca}.` : null;
  return { texto: txt, detalle, corta, fuente: "SNIIM · precios del día y señal histórica", confianza: "alta", semaforo: sem, voz,
    botones: [{ texto: "¿Vendo o espero?", enviar: `vendo o espero ${nombreFruta(D, fruta)}` }, { texto: "Quiero vender", enviar: `quiero vender ${nombreFruta(D, fruta)}` },
      { texto: "¿Qué central me conviene?", enviar: `que central me conviene ${nombreFruta(D, fruta)}` }] };
}

// ---------------------------------------------------------------- precio de los últimos días (serie diaria publicada)
// F.diario = { idCentral: { variante, serie: [[fecha, precio], …], cambio_7d_pct, cambio_30d_pct } }. Solo días que el
// SNIIM publicó: "ayer" es el día publicado anterior, y si no fue ayer de calendario se dice la fecha.
function centralDiaria(D, est, F) {
  const ids = Object.keys(F.diario || {});
  if (!ids.length) return null;
  if (est && est.ultimaCentral && ids.includes(String(est.ultimaCentral))) return String(est.ultimaCentral);
  if (ids.includes("140")) return "140"; // Guadalajara, la referencia de Colima
  const conKm = ids.map((id) => ({ id, km: kmA(D, est || {}, id) })).filter((x) => x.km != null).sort((a, b) => a.km - b.km);
  return conKm.length ? conKm[0].id : ids.sort((a, b) => F.diario[b].serie.length - F.diario[a].serie.length)[0];
}

export function tendenciaDiaria(D, est, fruta, modo = "tendencia") {
  const F = datosFruta(D, fruta) || {};
  const id = centralDiaria(D, est, F);
  if (!id) {
    const del = delFruta(D, fruta);
    const t = `${del.charAt(0).toUpperCase()}${del.slice(1)} no tengo precios día por día: el SNIIM no lo publica a diario en las centrales que sigo. Le muestro el último precio publicado.`;
    return { ...precioHoy(D, est, fruta), texto: `${t}\n\n${precioHoy(D, est, fruta).texto}`, voz: t };
  }
  const x = F.diario[id];
  const c = D.base.centrales.find((k) => k.id === id);
  const lugar = c ? corto(c.nombre) : `central ${id}`;
  const serie = x.serie || [];
  const [fu, pu] = serie[serie.length - 1];
  const variedad = String(x.variante || "").replace(" - Primera", "");
  if (modo === "ayer") {
    if (serie.length < 2) return { texto: `Solo tengo un día publicado ${delFruta(D, fruta)} en ${lugar}: ${f2(pu)} el ${fechaLarga(fu)}.` };
    const [fa, pa] = serie[serie.length - 2];
    const cambio = pa ? (pu / pa - 1) * 100 : 0;
    const dif = Math.abs(cambio) < 1 ? "casi igual" : cambio > 0 ? `subió ${pct(cambio)}` : `bajó ${pct(cambio)}`;
    const t = `**${nombreFruta(D, fruta)} en ${lugar}** (${variedad}): el ${fechaLarga(fa)} estaba en **${f2(pa)}** y el ${fechaLarga(fu)}, último día publicado, en **${pinta(col(pu, pa, 0.01), f2(pu))} MXN/kg**: ${dif}.`;
    return { texto: t, fuente: "SNIIM · precios diarios publicados", confianza: "alta",
      voz: `${nombreFruta(D, fruta)} en ${lugar}: el ${fechaLarga(fa)} estaba en ${hablarPesos(pa)} y el ${fechaLarga(fu)} en ${hablarPesos(pu)}; ${dif.replace("+", "")}.`,
      botones: [{ texto: "¿Va subiendo?", enviar: `va subiendo el ${nombreFruta(D, fruta).toLowerCase()}` }, { texto: "Precio de hoy", enviar: `precio ${nombreFruta(D, fruta)}` }] };
  }
  const c7 = x.cambio_7d_pct, c30 = x.cambio_30d_pct;
  const base = c7 != null ? c7 : c30;
  const sem = base == null ? null : base >= 3 ? semaforo("verde", "Va subiendo", `${pct(base)} en ${c7 != null ? "una semana" : "tres semanas"}.`)
    : base <= -3 ? semaforo("rojo", "Va bajando", `${pct(base)} en ${c7 != null ? "una semana" : "tres semanas"}.`)
      : semaforo("amarillo", "Se mantiene estable", `${pct(base)} en ${c7 != null ? "una semana" : "tres semanas"}.`);
  const ultimos = serie.slice(-6).map(([f, p]) => `${f.slice(8)}/${f.slice(5, 7)}: ${f2(p)}`).join(" · ");
  const precios = serie.map((s2) => s2[1]);
  const t = `**${nombreFruta(D, fruta)} en ${lugar}: ${sem ? sem.titulo.toLowerCase() : "sin cambio medible"}**\n` +
    `Último precio: **${f2(pu)} MXN/kg** (${fechaLarga(fu)}, ${variedad}).\n` +
    (c7 != null ? `• Frente a hace una semana: ${pinta(c7 >= 3 ? "v" : c7 <= -3 ? "r" : "a", pct(c7))}\n` : "") +
    (c30 != null ? `• Frente a hace tres semanas: ${pinta(c30 >= 3 ? "v" : c30 <= -3 ? "r" : "a", pct(c30))}\n` : "") +
    `• En ${serie.length} días publicados (30 días): mínimo ${f2(Math.min(...precios))}, máximo ${f2(Math.max(...precios))}.\n` +
    `Últimos días: ${ultimos}`;
  return { texto: t, semaforo: sem, fuente: "SNIIM · precios diarios publicados (no se rellenan los días sin dato)", confianza: "alta",
    detalle: "Solo cuenta lo que ya pasó; no es un pronóstico. Para el mes que entra pregunte por el pronóstico.",
    voz: `${nombreFruta(D, fruta)} en ${lugar}: ${sem ? sem.titulo.toLowerCase() : "sin cambio medible"}. Está en ${hablarPesos(pu)} el kilo${c7 != null && Math.abs(c7) >= 1 ? `; en una semana ${c7 > 0 ? "subió" : "bajó"} ${Math.abs(Math.round(c7))} por ciento` : ""}.`,
    botones: [{ texto: "¿Vendo o espero?", enviar: `vendo o espero ${nombreFruta(D, fruta)}` }, { texto: "Precio de hoy", enviar: `precio ${nombreFruta(D, fruta)}` }] };
}

// "¿A cómo está el limón en Monterrey?": el precio de esa central (y las de la misma ciudad); si hoy no cotizó, se dice
// y se muestra la más cercana a esa ciudad que sí tiene precio, en vez de la tabla general.
export function precioEnCentral(D, est, fruta, idCentral) {
  if (est) { if (est.ultimaCentral && est.ultimaCentral !== String(idCentral)) est.centralAnterior = est.ultimaCentral; est.ultimaCentral = String(idCentral); }
  const F = datosFruta(D, fruta);
  const c = D.base.centrales.find((x) => x.id === String(idCentral));
  if (!F || !c) return precioHoy(D, est, fruta);
  const ciudad = corto(c.nombre).length > 3 && !/Abasto|Mercado|Central|Módulo|Centro/.test(corto(c.nombre)) ? corto(c.nombre) : c.ciudad.split(",")[0];
  const lugar = /Iztapalapa/.test(c.ciudad) ? "la Ciudad de México (Iztapalapa)" : ciudad;
  const todas = F.hoy || [];
  const mismas = D.base.centrales.filter((x) => x.ciudad === c.ciudad).map((x) => x.id);
  const aqui = todas.filter((h) => mismas.includes(String(h.central)));
  const u = (h) => (/pieza/.test(h.unidad) ? "la pieza" : "el kilo");
  const botones = [{ texto: "Todas las centrales", enviar: `precio ${nombreFruta(D, fruta)}` }, { texto: "¿Vendo o espero?", enviar: `vendo o espero ${nombreFruta(D, fruta)}` },
    { texto: "Quiero vender", enviar: `quiero vender ${nombreFruta(D, fruta)}` }];
  const km = kmA(D, est, c.id);
  const lejos = km != null ? ` Queda a unos ${f0(km)} km de ${municipioDe(D, est).nombre}: cuente el flete.` : "";
  if (aqui.length) {
    const orden = todas.map((h) => h.precio).sort((a, b) => a - b);
    const mediana = orden[Math.floor(orden.length / 2)];
    const lineas = aqui.slice(0, 6).map((h) => `• ${corto(h.nombre)} — ${h.variante.replace(" - Primera", "")}: **${pinta(col(h.precio, mediana), f2(h.precio))} ${h.unidad}**`).join("\n");
    const p = aqui[0];
    const t = `**${nombreFruta(D, fruta)} en ${lugar} · precios del ${fechaLarga(p.fecha)}** (SNIIM, mayoreo)\n${lineas}\n` +
      `🟢 verde = paga más que la mitad de las centrales · 🔴 rojo = paga menos.${lejos}`;
    return { texto: t, fuente: "SNIIM · precios del día", confianza: "alta", detalle: "Es precio de mayoreo en la central; en huerta se paga menos (flete, empaque, merma y comisión).",
      voz: `${nombreFruta(D, fruta)} en ${lugar}: ${hablarPesos(p.precio)} ${u(p)} de mayoreo.${km != null ? ` Queda a unos ${f0(km)} kilómetros: cuente el flete.` : ""}`, botones };
  }
  // Sin precio hoy en esa ciudad: la central más cercana a ella que sí cotizó.
  const cerca = todas.map((h) => { const x = D.base.centrales.find((k) => k.id === String(h.central)); return { ...h, d: x && x.lat != null && c.lat != null ? distanciaKm(c.lat, c.lon, x.lat, x.lon) : null }; })
    .filter((h) => h.d != null).sort((a, b) => a.d - b.d)[0];
  const sinSniim = c.sniim === false;
  const t = (sinSniim ? `El SNIIM no publica precios de ${corto(c.nombre)}: la tengo en el mapa porque está activa (el DENUE registra ${f0(c.negocios_denue)} negocios de fruta ahí), pero no sé cuánto pagan. Ahí puede buscar compradores.`
    : `Hoy el SNIIM no publicó precio ${delFruta(D, fruta)} en ${lugar}.`) +
    (cerca ? ` La central más cercana a ${lugar} con precio hoy es ${corto(cerca.nombre)} (a unos ${f0(cerca.d)} km): **${f2(cerca.precio)} ${cerca.unidad}** (${cerca.variante.replace(" - Primera", "")}, ${fechaLarga(cerca.fecha)}).` : "");
  if (sinSniim) botones.unshift({ texto: "Compradores ahí", enviar: `compradores de ${nombreFruta(D, fruta).toLowerCase()} en ${c.ciudad.split(",")[0]}` });
  return { texto: t, voz: `${sinSniim ? `No tengo precios de ${corto(c.nombre)}` : `Hoy no hay precio ${delFruta(D, fruta)} en ${lugar}`}.${cerca ? ` La más cercana con precio es ${corto(cerca.nombre)}, con ${hablarPesos(cerca.precio)} ${u(cerca)}.` : ""}`,
    fuente: "SNIIM · precios del día", botones };
}

export function mejorCentral(D, est, fruta) {
  const F = datosFruta(D, fruta);
  const obs = respuestaObservatorio(D, fruta, "mejor_central");
  const filas = (F.centrales || []).filter((c) => c.confianza !== "baja" || c.diferencia > 0).map((c) => ({ ...c, km: kmA(D, est, c.id) }))
    .sort((a, b) => (b.diferencia || 0) - (a.diferencia || 0)).slice(0, 5);
  if (!filas.length) {
    const h = precioHoy(D, est, fruta);
    const aviso = `Todavía no tengo suficientes meses de datos para decir qué central paga mejor por ${articulo(D, fruta)} en general. Estos son los precios de hoy:`;
    return { ...h, texto: `${aviso}\n\n${h.texto}`, voz: `Todavía no tengo suficientes datos para comparar centrales. ${h.voz || ""}`.trim() };
  }
  const m = municipioDe(D, est);
  const tx = filas.map((c) => `• ${corto(c.central)}: ${pinta(c.diferencia > 0 ? "v" : c.diferencia < 0 ? "r" : "a", `${c.diferencia >= 0 ? "+" : ""}${f2(c.diferencia)}`)} MXN/kg frente a ${corto(c.referencia)} en ${c.meses} meses ` +
    `(confianza ${c.confianza_pct} %)${c.km != null ? `, ~${f0(c.km)} km desde ${m.nombre}` : ""}` +
    (c.diferencia > 0 ? `. Conviene si el flete extra cuesta menos de ${f2(c.flete_equilibrio)} MXN/kg` : "")).join("\n");
  return { texto: `**¿A qué central mandar ${articulo(D, fruta)}?** Comparación con ${corto(filas[0].referencia)} (misma fruta, mismos meses):\n${tx}` +
      (obs ? `\n\nResumen del observatorio: ${obs.texto.replace(/\*\*/g, "")}` : ""),
    detalle: obs && obs.detalle,
    semaforo: filas.some((c) => c.diferencia > 0 && c.confianza !== "baja") ? semaforo("verde", `${corto(filas[0].central)} paga más que ${corto(filas[0].referencia)}`, "Le conviene si el flete extra cuesta menos que la diferencia.")
      : semaforo("amarillo", `${corto(filas[0].referencia)} sigue siendo de las que mejor pagan`, "Ninguna otra central paga claramente más."),
    voz: filas.some((c) => c.diferencia > 0 && c.confianza !== "baja") ? `${corto(filas[0].central)} paga ${paraVoz({ texto: `${f2(filas[0].diferencia)}` })} más por kilo que ${corto(filas[0].referencia)}. Le conviene si el flete extra le cuesta menos que eso.`
      : `${corto(filas[0].referencia)} sigue siendo de las centrales que mejor pagan.`,
    fuente: "SNIIM · prueba de diferencia entre centrales", confianza: obs ? obs.confianza : "media", confianza_pct: obs && obs.confianza_pct,
    botones: [{ texto: "Ver compradores", enviar: `compradores de ${nombreFruta(D, fruta)}` }, { texto: "Quiero vender", enviar: `quiero vender ${nombreFruta(D, fruta)}` }] };
}

// ---------------------------------------------------------------- exportación: países que de verdad compran la fruta a México
// Sale de UN Comtrade (lo que cada país declaró haber importado de México en el último año): se ofrece como OPCIÓN,
// nunca como venta segura, y siempre con dónde revisar los requisitos. Si no hay registro, se dice tal cual.
const ALIAS_PAIS = { "estados unidos": 840, "usa": 840, "eua": 840, "gringo": 840, "gabacho": 840, "el otro lado": 840, holanda: 528, inglaterra: 826,
  corea: 410, emiratos: 784, dubai: 784, arabia: 682, europa: "UE", "union europea": "UE" };
const EUROPA_FUERA_UE = [826, 756, 578];
function paisesConocidos(D) {
  const m = new Map();
  for (const F of Object.values(D.frutas || {})) {
    const e = (F && F.exportacion) || {};
    for (const p of e.paises || []) m.set(normalizar(p.pais), { iso: p.iso, pais: p.pais });
    for (const o of e.oportunidades || []) if (o.pais_es) m.set(normalizar(o.pais_es), { iso: o.iso, pais: o.pais_es });
  }
  for (const [k, v] of Object.entries(D.base.paises || {})) if (!m.has(k)) m.set(k, { iso: v.iso, pais: v.nombre });
  for (const [k, iso] of Object.entries(ALIAS_PAIS)) if (!m.has(k)) {
    const x = [...m.values()].find((v) => v.iso === iso);
    m.set(k, { iso, pais: iso === "UE" ? "Europa" : x ? x.pais : k });
  }
  return m;
}
// País que nombró el productor ("¿puedo mandar limón a Japón?") → { iso, pais } o null.
export function paisNombrado(D, textoNorm) {
  const lista = [...paisesConocidos(D).entries()].sort((a, b) => b[0].length - a[0].length);
  for (const [k, v] of lista) if (k.length >= 3 && new RegExp(`(^|\\s)${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(textoNorm)) return v;
  return null;
}
const millones = (usd) => (usd >= 1e6 ? `${f0(usd / 1e6)} millones de dólares` : `${f0(usd / 1e3)} mil dólares`);
function enlacesRequisitos(e, p) {
  const r = e.requisitos || {};
  const l = [...(p && p.portal && r.portales && r.portales[p.portal] ? [r.portales[p.portal]] : []), ...(r.mexico ? [r.mexico] : [])];
  return l.map((x) => `• [${x.nombre}](${x.url})`).join("\n");
}
export function exportarA(D, est, fruta, destino) {
  const e = (datosFruta(D, fruta) || {}).exportacion || {};
  const nom = nombreFruta(D, fruta).toLowerCase();
  const paises = e.paises || [];
  const botonesPais = (excluir) => paises.filter((p) => !excluir.includes(p.iso)).slice(0, 3).map((p) => ({ texto: `¿Y a ${p.pais}?`, enviar: `exportar ${nom} a ${p.pais}` }));
  const fuente = `UN Comtrade · ${e.anio || "último año"}`;
  if (!e.disponible) {
    const t = `No tengo datos de exportación ${delFruta(D, fruta)}: ${e.nota || "UN Comtrade no la registra"}. No le puedo decir a qué países se vende.`;
    return { texto: t, voz: t, botones: [{ texto: "Precio de hoy", enviar: `precio ${nom}` }] };
  }
  if (destino.iso === "UE") {
    const eu = paises.filter((p) => p.portal === "UE" || EUROPA_FUERA_UE.includes(p.iso));
    if (!eu.length) { const t = `No encontré compras de ${nom} de México en países de Europa en ${e.anio} (UN Comtrade).`; return { texto: t, voz: t, fuente, botones: botonesPais([]) }; }
    const ton = eu.reduce((a, p) => a + (p.toneladas || 0), 0);
    const t = `**Sí hay países de Europa que compran ${nom} de México.** En ${e.anio} fueron ${eu.length}: ${eu.slice(0, 6).map((p) => `${p.pais} (${f0(p.toneladas)} t)`).join(", ")}${eu.length > 6 ? ` y ${eu.length - 6} más` : ""}; en total unas ${f0(ton)} toneladas.\n` +
      `Es una opción, no una venta segura: necesita un comprador allá y cumplir las reglas de la Unión Europea. Revise aquí:\n${enlacesRequisitos(e, { portal: "UE" })}`;
    return { texto: t, voz: `Sí. En ${e.anio}, ${eu.length} países de Europa compraron ${nom} de México, unas ${f0(ton)} toneladas. Es una opción, pero necesita comprador y cumplir sus reglas.`,
      fuente, confianza: "alta", botones: eu.slice(0, 3).map((p) => ({ texto: `¿Y a ${p.pais}?`, enviar: `exportar ${nom} a ${p.pais}` })) };
  }
  const p = paises.find((x) => x.iso === destino.iso);
  const opp = (e.oportunidades || []).find((x) => x.iso === destino.iso);
  const pais = p ? p.pais : destino.pais;
  if (p) {
    const crece = p.crecimiento_pct == null ? "" : p.crecimiento_pct >= 10 ? `, y le compra ${f0(p.crecimiento_pct)} % más que en ${e.anio_base_crecimiento}` : p.crecimiento_pct <= -10 ? `, aunque le compra ${f0(-p.crecimiento_pct)} % menos que en ${e.anio_base_crecimiento}` : "";
    const parte = p.participacion_mexico_pct != null ? ` De cada 100 dólares de ${nom} que importa ${pais}, ${f0(p.participacion_mexico_pct)} se los vende México.` : "";
    const t = `**Sí: ${pais} sí compra ${nom} de México.** En ${e.anio} le compró ${p.toneladas < 1 ? "menos de 1 tonelada" : `${f0(p.toneladas)} toneladas`} (${millones(p.valor_usd)})${p.mxn_kg != null ? `, a unos **${f2(p.mxn_kg)} pesos el kilo** en aduana` : ""}${crece}.${parte}` +
      `${p.anios_con_compras ? ` Le ha comprado en ${p.anios_con_compras} de los últimos ${(e.serie_exportaciones && Object.keys(e.serie_exportaciones).length) || 6} años.` : ""}` +
      `${opp ? " Además, ahí México todavía vende poco frente a lo que ese país importa: hay espacio para crecer." : ""}\n` +
      `Es una **opción**, no una venta segura: necesita un comprador allá, certificado fitosanitario y cumplir las reglas de ${pais} para ${nom} (pueden pedir tratamiento, empaque o que la huerta esté registrada). Revise aquí:\n${enlacesRequisitos(e, p)}`;
    return { texto: t, voz: `Sí, ${pais} compra ${nom} de México: ${f0(p.toneladas)} toneladas en ${e.anio}${p.mxn_kg != null ? `, a unos ${hablarPesos(p.mxn_kg)} el kilo en aduana` : ""}. Es una opción, pero necesita comprador allá y cumplir sus requisitos.`,
      fuente, confianza: "alta", detalle: "Valor aduanal declarado por el país que importa: no es lo que le pagan al productor. Del valor en aduana hay que restar empaque, flete, certificación y la ganancia del exportador.",
      botones: [...botonesPais([p.iso]), { texto: "Mejor vender en México", enviar: `que central me conviene ${nom}` }] };
  }
  const top = paises.slice(0, 5).map((x) => x.pais).join(", ");
  if (opp) {
    const t = `**México casi no le vende ${nom} a ${pais}**, aunque ${pais} importa ${millones(opp.importa_del_mundo_usd)} al año de todo el mundo (México: ${f0(opp.participacion_mexico_pct)} %). Podría ser una oportunidad, pero no hay un camino probado: primero confirme que ${pais} acepta ${nom} de México y con qué condiciones.\n` +
      `Los que sí le compran a México son: ${top}.\nRequisitos:\n${enlacesRequisitos(e, opp)}`;
    return { texto: t, voz: `México casi no le vende ${nom} a ${pais}, aunque importa mucho. Podría ser oportunidad, pero primero confirme que lo acepta. Los que sí compran son ${paises.slice(0, 3).map((x) => x.pais).join(", ")}.`,
      fuente, confianza: "media", botones: botonesPais([]) };
  }
  const t = `**No encontré compras de ${nom} de México en ${pais} en ${e.anio}** (UN Comtrade). No quiere decir que esté prohibido, pero no es un destino probado: confirme antes si ${pais} acepta ${nom} de México.\n` +
    `Los países que sí le compran ${nom} a México son: ${top}${paises.length > 5 ? ` y ${paises.length - 5} más` : ""}.\n${enlacesRequisitos(e, null)}`;
  return { texto: t, voz: `No encontré compras de ${nom} de México en ${pais}. Los que sí compran son ${paises.slice(0, 3).map((x) => x.pais).join(", ")}.`, fuente, botones: botonesPais([]) };
}
// Sin país: qué tanto conviene (observatorio) y, como opciones, los países que sí la compran.
export function exportarOpciones(D, est, fruta) {
  const e = (datosFruta(D, fruta) || {}).exportacion || {};
  const nom = nombreFruta(D, fruta).toLowerCase();
  const r = respuestaObservatorio(D, fruta, "exportar") || { texto: "" };
  const paises = e.paises || [];
  if (!e.disponible || !paises.length) return { ...r, texto: r.texto || `No tengo datos de exportación ${delFruta(D, fruta)}.`, botones: [{ texto: "Precio de hoy", enviar: `precio ${nom}` }] };
  const lista = paises.slice(0, 6).map((p) => `• ${p.pais}: ${p.toneladas < 1 ? "menos de 1" : f0(p.toneladas)} t${p.mxn_kg != null ? ` · ~${f2(p.mxn_kg)} pesos/kg en aduana` : ""}`).join("\n");
  const opp = (e.oportunidades || []).filter((o) => !paises.slice(0, 6).some((p) => p.iso === o.iso)).slice(0, 3).map((o) => o.pais_es || o.pais);
  const extra = `\n\n**Si le interesa exportar, estas son opciones:** países que sí le compraron ${nom} a México en ${e.anio} (${paises.length} en total):\n${lista}` +
    (opp.length ? `\nMercados grandes donde México todavía vende poco: ${opp.join(", ")}.` : "") +
    `\nDígame un país y le digo cuánto compra y dónde ver sus requisitos.`;
  return { ...r, texto: `${r.texto}${extra}`, voz: `${r.voz || ""} Los países que más le compran ${nom} a México son ${paises.slice(0, 3).map((p) => p.pais).join(", ")}. Dígame un país y le cuento.`.trim(),
    botones: [...paises.slice(0, 3).map((p) => ({ texto: `Exportar a ${p.pais}`, enviar: `exportar ${nom} a ${p.pais}` })), { texto: "Quiero vender", enviar: `quiero vender ${nombreFruta(D, fruta)}` }] };
}

export function demanda(D, est, fruta) {
  const F = datosFruta(D, fruta);
  const dem = (F && F.demanda) || {};
  const partes = Object.entries(dem).map(([e, c]) => `• ${e}: ${f0(c.mayorista || 0)} mayoristas, ${f0(c.empacadora || 0)} empacadoras, ${f0(c.supermercado || 0)} supermercados grandes`);
  const temp = (F.temporada || []).slice().sort((a, b) => b.indice - a.indice);
  let txt = `**¿Hay demanda para ${articulo(D, fruta)}?**\nNadie publica cuánto compra cada central, así que lo veo con tres señales:\n` +
    `1) Empresas que compran fruta (DENUE, INEGI):\n${partes.join("\n")}`;
  if (temp.length) txt += `\n2) Temporada en ${corto(temp[0].central)}: se paga mejor en ${MESES[temp[0].mes - 1]} y ${MESES[temp[1].mes - 1]}, peor en ${MESES[temp[temp.length - 1].mes - 1]} (confianza ${f0(temp[0].confianza_pct)} %).`;
  const s = (F.senales || [])[0];
  if (s) txt += `\n3) Precio frente a su historia: ${s.lectura} en ${corto(s.central)}.`;
  const e = F.exportacion || {};
  if (e.disponible) txt += `\nAdemás, México exportó ${articulo(D, fruta)} a ${e.paises_destino} países en ${e.anio}.`;
  const sp = semaforoPrecio(F);
  const edo = (municipioDe(D, est) || {}).estado || "Colima";
  const propio = dem[edo] || dem.Colima || {};
  const semD = sp && { ...sp, titulo: sp.color === "verde" ? "Se está pagando bien: hay buena demanda" : sp.color === "rojo" ? "Se está pagando poco: hay mucha fruta o poca demanda" : "Demanda normal para la época" };
  const vozD = `${semD ? semD.titulo + ". " : ""}En ${edo} hay ${f0(propio.mayorista || 0)} mayoristas y ${f0(propio.empacadora || 0)} empacadoras que compran fruta.`;
  return { texto: txt, fuente: "DENUE (INEGI) · SNIIM · UN Comtrade", confianza: "media", semaforo: semD, voz: vozD,
    botones: [{ texto: "Ver compradores", enviar: `compradores de ${nombreFruta(D, fruta)}` }, { texto: "¿Puedo exportar?", enviar: `exportar ${nombreFruta(D, fruta)}` }] };
}

// Precio sugerido para una oferta: referencias reales, nunca una cifra sin fuente.
export function sugerirPrecio(D, est, oferta) {
  const F = datosFruta(D, oferta.fruta);
  if (!F) return null;
  const hoy = F.hoy || [];
  const unidad = hoy.length ? hoy[0].unidad : "MXN/kg";
  const filtrar = (h) => !oferta.calibre || h.variante.includes(`# ${oferta.calibre}`);
  let destino = oferta.central ? hoy.filter((h) => h.central === String(oferta.central) && filtrar(h)) : [];
  if (!destino.length) {
    const cerca = hoy.filter(filtrar).map((h) => ({ ...h, km: kmA(D, est, h.central) })).filter((h) => h.km != null).sort((a, b) => a.km - b.km);
    destino = cerca.slice(0, 1);
  }
  const ref = destino[0];
  if (!ref) return null;
  const pron = (F.pronostico || []).find((p) => p.horizonte === 1 && p.supera_ingenuo !== false);
  const parts = (F.margen || []).filter((m) => m.participacion_pct != null).map((m) => m.participacion_pct);
  const pmin = parts.length ? Math.min(...parts) : null, pmax = parts.length ? Math.max(...parts) : null;
  const huerta = parts.length ? [ref.precio * pmin / 100, ref.precio * pmax / 100] : null;
  const ultimoMargen = (F.margen || []).slice().sort((a, b) => b.anio - a.anio)[0];
  const edo = (municipioDe(D, est) || {}).estado || "Colima";
  // Sin precio rural en su estado (frutas que Colima no produce), el promedio nacional del SIAP.
  const prodN = F.produccion || {};
  const rural = (F.rural_estados || {})[edo] ? { estado: edo, ...(F.rural_estados || {})[edo] }
    : prodN.precio_kg ? { estado: "el país", anio: prodN.anio, precio_kg: prodN.precio_kg, vol_t: prodN.total_t } : null;
  return { unidad, central: ref.nombre, central_id: ref.central, variante: ref.variante, fecha: ref.fecha, precio_central: ref.precio, km: kmA(D, est, ref.central),
    pronostico: pron ? { mes: pron.mes, precio: pron.precio, min: pron.min80, max: pron.max80, central: pron.central } : null,
    huerta, participacion: parts.length ? [pmin, pmax] : null, margen_anio: ultimoMargen && ultimoMargen.anio,
    precio_rural: ultimoMargen && ultimoMargen.productor, rural };
}

export function textoPrecioSugerido(D, est, oferta, s) {
  if (!s) return "No encontré cotización de hoy para calcular un precio; puede poner el suyo.";
  let t = `**Precio de referencia (${fechaLarga(s.fecha)})**\n• En ${corto(s.central)} (${s.variante.replace(" - Primera", "")}): **${f2(s.precio_central)} ${s.unidad}** de mayoreo${s.km ? `, a ~${f0(s.km)} km` : ""}.`;
  if (s.pronostico) t += `\n• Pronóstico para ${s.pronostico.mes} en ${corto(s.pronostico.central)}: ${f2(s.pronostico.precio)} (rango probable ${f2(s.pronostico.min)}–${f2(s.pronostico.max)}).`;
  if (s.rural) t += `\n• En ${s.rural.estado}, el SIAP ${s.rural.anio} registró que al productor se le pagó en promedio **${pinta("a", f2(s.rural.precio_kg))} ${s.unidad}** (precio medio rural del año).`;
  if (s.huerta) t += `\n• Si lo venden **en huerta**, al productor de Colima le ha llegado entre el ${f0(s.participacion[0])} % y el ${f0(s.participacion[1])} % del precio de mayoreo (SIAP vs SNIIM): hoy equivaldría a **${f2(s.huerta[0])}–${f2(s.huerta[1])} ${s.unidad}**.`;
  t += oferta.entrega === "destino" ? `\nComo usted entrega en la central, pida cerca de ${f2(s.precio_central)} y descuente su flete y merma.` :
    "\nPida en la parte alta del rango en huerta si su fruta es de primera; el comprador paga flete y empaque.";
  return t;
}

// ---------------------------------------------------------------- compradores
const nombresNorm = new WeakMap(); // nombre normalizado de cada empresa (se calcula una vez, no en cada búsqueda)
export function compradoresSugeridos(D, est, oferta, n = 8) {
  const lista = (D.compradores || {}).empresas || [];
  const m = municipioDe(D, est);
  const sin = (D.base.frutas.find((f) => f.clave === oferta.fruta) || { sinonimos: [] }).sinonimos.map(normalizar);
  const previos = {};
  for (const o of est.ofertas || []) for (const c of o.contactos || []) previos[c.comprador_id] = c;
  const destino = oferta.central ? D.base.centrales.find((c) => c.id === String(oferta.central)) : null;
  const puntos = lista.filter((x) => x.tel || x.correo).map((x) => {
    let p = { mayorista: 30, empacadora: 28, procesadora: 18, frio: 10, supermercado: 14, abarrotes: 10, fruteria: 8 }[x.cat] || 0;
    let nom = nombresNorm.get(x);
    if (nom === undefined) { nom = normalizar(`${x.nombre} ${x.razon || ""}`); nombresNorm.set(x, nom); }
    if (sin.some((s) => s.length >= 4 && nom.includes(s))) p += 25;
    if (/fruta|frut|citric|abarrot|agro|export|empaque|hortaliz/.test(nom)) p += 8;
    if (x.central) p += 12;
    if (/51 a|101 a|251/.test(x.personal || "")) p += 8; else if (/31 a|11 a/.test(x.personal || "")) p += 5;
    const km = m && x.lat ? kmLinea(m.lat, m.lon, x.lat, x.lon) * 1.3 : null;
    // Si pidió compradores "en" una central, primero los de esa central y su zona.
    if (destino && x.lat) { const kd = kmLinea(destino.lat, destino.lon, x.lat, x.lon); p += kd < 25 ? 45 : kd < 100 ? 15 : kd > 300 ? -15 : 0; }
    else if (km != null) p += km < 60 ? 18 : km < 250 ? 10 : km < 600 ? 4 : 0;
    if (x.estado === "Colima" && ["limon", "coco", "papaya", "platano", "tamarindo"].includes(oferta.fruta) && x.cat === "empacadora") p += 10;
    const prev = previos[x.id];
    if (prev && prev.respuesta === "no_interesa") p -= 40;
    if (prev && ["interesado", "contraoferta", "muestra"].includes(prev.respuesta)) p += 15;
    if (x.tel) p += 4;
    return { ...x, puntos: p, km: km != null ? Math.round(km) : null, previo: prev || null };
  });
  return puntos.sort((a, b) => b.puntos - a.puntos).slice(0, n);
}

function kmLinea(a1, o1, a2, o2) {
  const r = (x) => x * Math.PI / 180;
  const a = Math.sin(r(a2 - a1) / 2) ** 2 + Math.cos(r(a1)) * Math.cos(r(a2)) * Math.sin(r(o2 - o1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

export function categoria(c) { return CATEGORIA[c] || c; }

// ---------------------------------------------------------------- mensajes de contacto
export function mensajeOferta(D, est, oferta, comprador) {
  const p = est.perfil || {};
  const cant = oferta.kg ? (oferta.kg >= 1000 ? `${f2(oferta.kg / 1000).replace(/\.00$/, "")} toneladas` : `${f0(oferta.kg)} kg`) : oferta.piezas ? `${f0(oferta.piezas)} piezas` : "";
  const fruta = nombreFruta(D, oferta.fruta).toLowerCase() + (oferta.calibre ? ` #${oferta.calibre}` : "") + (oferta.variedad ? ` ${oferta.variedad}` : "");
  return `Buen día${comprador && comprador.nombre ? `, ${comprador.nombre}` : ""}. ${p.nombre ? `Soy ${p.nombre}, productor` : "Soy productor"} de ${oferta.municipio || p.municipio || "Colima"}, Colima. ` +
    `Ofrezco ${cant} de ${fruta}${oferta.calidad ? ` de ${oferta.calidad}` : ""}, disponible el ${fechaLarga(oferta.fecha)}, ` +
    `${oferta.entrega === "destino" ? "puesto en su bodega" : "para recoger en huerta"}${oferta.empaque ? `, ${oferta.empaque}` : ""}. ` +
    (oferta.precio ? `Precio: $${f2(oferta.precio)} por ${oferta.piezas ? "pieza" : "kg"}. ` : "Acepto propuesta de precio. ") +
    "¿Le interesa? Puedo mandar fotos de la fruta.";
}

export function enlaceWhatsApp(tel, texto) { return `https://wa.me/52${tel}?text=${encodeURIComponent(texto)}`; }
export function enlaceCorreo(correo, asunto, texto) { return `mailto:${correo}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(texto)}`; }
export function enlaceTelefono(tel) { return `tel:+52${tel}`; }

// ---------------------------------------------------------------- ofertas y estados
let contadorOfertas = 0;
export function nuevaOferta(datos, ahora = new Date()) {
  // En el borrador, "estado" es el estado de la República ("Michoacán"); en la oferta guardada, "estado" es su situación
  // (borrador, lista…). El lugar se guarda aparte como estado_mx (antes se encimaba y truena "No se puede pasar de Michoacán a lista").
  const { estado: lugar, ...resto } = datos || {};
  // El id lleva un contador: dos ofertas guardadas en el mismo milisegundo (o con el mismo reloj en pruebas) no se enciman.
  return { id: `of-${ahora.getTime().toString(36)}${(contadorOfertas++).toString(36)}`, creada: ahora.toISOString(), contactos: [], ...resto,
    ...(lugar && !ESTADOS.includes(lugar) ? { estado_mx: lugar } : {}), estado: "borrador", historial: [{ estado: "borrador", fecha: ahora.toISOString(), motivo: "creada" }] };
}

export function cambiarEstado(oferta, nuevo, motivo = "", ahora = new Date()) {
  if (!(TRANSICIONES[oferta.estado] || []).includes(nuevo)) throw new Error(`No se puede pasar de ${oferta.estado} a ${nuevo}`);
  return { ...oferta, estado: nuevo, historial: [...oferta.historial, { estado: nuevo, fecha: ahora.toISOString(), motivo }] };
}

export function evaluarPropuesta(D, est, oferta, precio) {
  const s = sugerirPrecio(D, est, oferta);
  if (!s || !precio) return { texto: "Registré la propuesta." };
  const ref = oferta.entrega === "destino" ? s.precio_central : (s.huerta ? (s.huerta[0] + s.huerta[1]) / 2 : null);
  let t = `Le ofrecen **$${f2(precio)} ${s.unidad}**.`;
  let sem;
  if (oferta.entrega === "destino") {
    const dif = (precio / s.precio_central - 1) * 100;
    sem = dif >= 0 ? semaforo("verde", "Buena oferta: igual o más que el mayoreo de hoy") : dif >= -10 ? semaforo("amarillo", "Oferta un poco abajo del mayoreo: puede pedir algo más") : semaforo("rojo", "Le están pagando poco: pida más o busque otro comprador");
    t += ` En ${corto(s.central)} hoy se paga ${f2(s.precio_central)} de mayoreo (${pinta(dif >= 0 ? "v" : dif >= -10 ? "a" : "r", pct(dif))}).`;
  } else if (s.huerta) {
    sem = precio < s.huerta[0] ? semaforo("rojo", "Le están pagando poco: pida más o busque otro comprador") : precio > s.huerta[1] ? semaforo("verde", "Buena oferta: arriba de lo normal en huerta") : semaforo("amarillo", "Oferta normal para venta en huerta");
    t += ` En huerta, la referencia es ${f2(s.huerta[0])}–${f2(s.huerta[1])} (lo que históricamente le llega al productor de Colima del precio de ${corto(s.central)}).`;
    t += precio < s.huerta[0] ? " **Está por debajo de lo normal**: pida más o busque otro comprador." : precio > s.huerta[1] ? " **Está por arriba de lo normal**: es buena oferta." : " Está dentro de lo normal.";
  }
  else if (s.rural) {
    // Frutas sin margen histórico (solo precio de hoy y SIAP): se compara contra lo que el campo cobró en promedio el último año.
    const r = s.rural.precio_kg;
    sem = precio < r * 0.85 ? semaforo("rojo", "Le están pagando poco: pida más o busque otro comprador") : precio > r * 1.15 ? semaforo("verde", "Buena oferta: arriba de lo que se pagó en campo") : semaforo("amarillo", "Oferta normal para venta en huerta");
    t += ` En ${s.rural.estado}, el SIAP ${s.rural.anio} registró que al productor se le pagó en promedio ${f2(r)} por kilo en campo (dato de un año, no de hoy); hoy en ${corto(s.central)} el mayoreo está en ${f2(s.precio_central)}.`;
    t += precio < r * 0.85 ? " **Está por debajo** de ese promedio." : precio > r * 1.15 ? " **Está arriba** de ese promedio." : " Está cerca de ese promedio.";
  }
  if (oferta.precio) t += ` Usted pidió $${f2(oferta.precio)}.`;
  const mejor = (datosFruta(D, oferta.fruta).centrales || []).filter((c) => c.diferencia > 0 && c.confianza === "alta").sort((a, b) => b.diferencia - a.diferencia)[0];
  if (mejor) t += ` Alternativa: ${corto(mejor.central)} paga en promedio +${f2(mejor.diferencia)} MXN/kg sobre ${corto(mejor.referencia)}; le conviene si el flete extra cuesta menos.`;
  const u = oferta.piezas ? "la pieza" : "el kilo";
  const voz = `${sem ? `${sem.titulo}. ` : ""}Le ofrecen ${hablarPesos(precio)} ${u}. ` + (oferta.entrega === "destino" ? `En ${corto(s.central)} hoy se paga ${hablarPesos(s.precio_central)}.`
    : s.huerta ? `En huerta, lo normal es ${rangoPesos(s.huerta[0], s.huerta[1])}.` : s.rural ? `En campo se pagó en promedio ${hablarPesos(s.rural.precio_kg)} el kilo el año pasado.` : "");
  return { texto: t, referencia: ref, semaforo: sem, voz };
}

export function resumenOferta(D, o) {
  const cant = o.kg ? (o.kg >= 1000 ? `${f2(o.kg / 1000).replace(/\.00$/, "")} t` : o.kg < 10 ? `${String(Math.round(o.kg * 1000) / 1000)} kg` : `${f0(o.kg)} kg`) : o.piezas ? `${f0(o.piezas)} piezas` : "cantidad por definir";
  // Solo lo que se sabe: nunca "undefined" ni huecos.
  const partes = [o.fruta ? `${nombreFruta(D, o.fruta)}${o.calibre ? ` #${o.calibre}` : ""}${o.variedad ? ` ${o.variedad}` : ""}` : "fruta por definir", cant,
    o.fecha ? fechaLarga(o.fecha) : null, o.municipio || o.estado_mx || (o.estado && !ESTADOS.includes(o.estado) ? o.estado : null) || null, // en una oferta guardada, "estado" es su situación, no un lugar
    o.entrega === "destino" ? "puesto en destino" : o.entrega === "huerta" ? `en huerta${o.recoge ? ` (la recoge ${o.recoge})` : ""}` : "entrega por definir",
    o.precio ? `$${f2(o.precio)}/${o.piezas ? "pieza" : "kg"}${o.precio_caja ? ` ($${f2(o.precio_caja)} la ${o.unidad || "caja"})` : ""}` : o.precio_caja ? `$${f2(o.precio_caja)} la ${o.unidad || "caja"}` : null];
  return partes.filter(Boolean).join(" · ");
}

// ---------------------------------------------------------------- diálogo
const PASOS = ["fruta", "cantidad", "fecha", "municipio", "entrega", "precio", "confirmar"];

// Lo que se deduce de lo anotado: kilos de cajas × kilos por caja, y precio por kilo del precio por caja.
function deducir(b) {
  if (b.precio === 0) { b.precio = null; b.avisoCero = true; }
  if (b.kg || b.cajas || b.piezas) delete b.sinUnidad;
  if (b.cajas && b.kg_por_caja && !b.kg) b.kg = b.cajas * b.kg_por_caja;
  if (b.precio_caja && b.kg_por_caja && b.precio === undefined) b.precio = Math.round((b.precio_caja / b.kg_por_caja) * 100) / 100;
}

function siguientePaso(b) {
  deducir(b);
  if (!b.fruta) return "fruta";
  if (!b.kg && !b.piezas && !b.cajas) return "cantidad";
  if (b.cajas && !b.kg_por_caja && !b.kg) return "kg_por_caja";
  if (!b.fecha) return "fecha";
  if (!b.municipio) return "municipio";
  if (!b.entrega) return "entrega";
  if (b.precio === undefined) return "precio";
  return "confirmar";
}

// ---------------------------------------------------------------- oferta en curso: qué contesta el motor y qué la IA
// "IA primero" también a media oferta: el motor anota solo una respuesta LIMPIA al paso que se pidió (una cantidad cuando
// pidió cantidad, una fecha cuando pidió fecha, un sí al confirmar, un botón). Todo lo demás (otra fruta, una negación o
// queja, otro tema, varias cosas juntas o algo raro) lo lee la IA con la oferta como contexto y la corrige con
// actualizar_oferta; si la IA falla, contesta el motor con todas sus correcciones.
export function respuestaLimpia(D, est, texto, ahora = new Date()) {
  const f = est.flujo;
  if (!f || f.tipo !== "oferta") return false;
  const n = normalizar(texto);
  const pal = n.split(" ").filter(Boolean);
  if (!pal.length || pal.length > 7) return false;
  const b = f.borrador || {};
  const paso = f.paso || siguientePaso({ ...b });
  // Botones del registro: aclarar fruta, cambiar o anotar aparte, "Igual: …".
  if (f.aclararFruta) return pal.length <= 3 && frutasDichas(D.base, texto).afirmadas.length === 1 && !/\b(no|pero)\b/.test(n);
  if (f.otraFruta) return /^(cambiar|cambiala|las dos|son dos|dos ofertas|aparte|anotala aparte)$/.test(n);
  if (/^igual\b/.test(n)) return true;
  const dichas = frutasDichas(D.base, texto);
  if (dichas.negadas.length || dichas.afirmadas.some((x) => x !== b.fruta)) return false; // otra fruta o "no es limón"
  const ex = extraer(texto, D.base, ahora);
  const corto = /^(si|no|ok|va|dale|claro|correcto|esta bien|asi esta bien|guardala|guardar|cancelar|cancela)$/.test(n);
  if (paso === "confirmar") return corto || /^(si|ok|va|dale|claro)\b.{0,20}$/.test(n);
  if (/\b(no|pero|mejor|perdon|equivoque|cambia|cambiale|otra|otro|porque|por que|oye|nunca|ya te dije|te dije|que onda|ademas)\b/.test(n)) return false;
  switch (paso) {
    case "fruta": return dichas.afirmadas.length === 1 && pal.length <= 4;
    case "cantidad": return !!(ex.kg || ex.cajas || ex.piezas) || /^\d+(\.\d+)?$/.test(n);
    case "kg_por_caja": return !!ex.kg || /^\d+(\.\d+)?$/.test(n);
    case "fecha": return !!ex.fecha || /^(hoy|manana|pasado manana|ya|ahorita|esta semana|la otra semana)$/.test(n);
    case "municipio": return !!(ex.municipio || ex.estado);
    case "entrega": return /\b(huerta|destino|central|recogen|recoge|la llevo|lo llevo|yo la llevo|puesto|rancho)\b/.test(n);
    case "precio": return ex.precio !== undefined || /^(a )?\$?\d+(\.\d+)?( pesos)?( el kilo| por kilo)?$/.test(n) || /\b(que proponga|el comprador|no se|lo que den)\b/.test(n);
    default: return false;
  }
}

// La IA corrige campos del borrador (actualizar_oferta) con las mismas reglas del motor; después el registro sigue con el
// siguiente paso en orden. Devuelve lo que quedó anotado o el error de cada campo (nunca anota algo inválido).
export function actualizarOferta(D, est, campos = {}, ahora = new Date()) {
  const f = est.flujo;
  if (!f || f.tipo !== "oferta" || !f.borrador) return { error: "no hay una oferta en curso" };
  const b = f.borrador;
  const hechos = [], errores = [];
  if (campos.fruta) {
    const nueva = D.frutas[campos.fruta] ? campos.fruta : frutasNombradas(D.base, normalizar(String(campos.fruta)))[0];
    if (!nueva || !D.frutas[nueva]) errores.push(`fruta: no tengo datos de «${campos.fruta}»`);
    else if (nueva !== b.fruta) { cambiarFruta(D, est, nueva, {}, "", true); hechos.push(`fruta: ${nombreFruta(D, nueva)}`); }
  }
  const kg = campos.kg != null ? Number(campos.kg) : campos.toneladas != null ? Number(campos.toneladas) * 1000 : null;
  if (kg != null) {
    if (!(kg > 0) || kg > 5000000) errores.push("cantidad: debe ser mayor que cero y razonable");
    else { for (const k of ["cajas", "piezas", "unidad", "kg_por_caja", "sinUnidad"]) delete b[k]; b.kg = kg; hechos.push(`cantidad: ${kg >= 1000 ? `${kg / 1000} t` : `${kg} kg`}`); }
  }
  if (campos.fecha) {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(campos.fecha) ? new Date(`${campos.fecha}T12:00:00`) : null;
    const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
    if (!d || Number.isNaN(d.getTime()) || d < hoy || d - hoy > 366 * 864e5) errores.push("fecha: debe ser AAAA-MM-DD, de hoy a un año");
    else { b.fecha = campos.fecha; hechos.push(`fecha: ${fechaLarga(campos.fecha)}`); }
  }
  if (campos.municipio) {
    const ex = extraer(`en ${campos.municipio}`, D.base, ahora);
    if (!ex.municipio && !ex.estado) errores.push(`lugar: no reconozco «${campos.municipio}»`);
    else {
      if (ex.municipio) { b.municipio = ex.municipio; b.municipio_cve = ex.municipio_cve; b.estado = ex.municipio_estado || ex.estado || b.estado; } else b.estado = ex.estado;
      hechos.push(`lugar: ${ex.municipio || ex.estado}`);
    }
  }
  if (campos.entrega) {
    if (!["huerta", "destino"].includes(campos.entrega)) errores.push("entrega: huerta o destino");
    else { b.entrega = campos.entrega; hechos.push(`entrega: ${campos.entrega === "huerta" ? "en huerta" : "puesto en destino"}`); }
  }
  if (campos.precio != null) {
    const p = Number(campos.precio);
    if (!(p > 0) || p > 1000) errores.push("precio: por kilo, mayor que cero");
    else { b.precio = p; delete b.precio_caja; hechos.push(`precio: $${f2(p)}/kg`); }
  }
  f.paso = siguientePaso(b);
  return { anotado: hechos, errores, oferta: resumenOferta(D, b), siguiente_paso: f.paso,
    aviso: "No haga usted la pregunta del siguiente paso: el registro la hace en seguida." };
}

function pedir(D, est, paso) {
  const q = pedirBase(D, est, paso);
  const sug = est.flujo && est.flujo.borrador && est.flujo.borrador.sugerido;
  if (!sug) return q;
  const b = est.flujo.borrador;
  const boton = paso === "cantidad" && (sug.kg || sug.piezas) ? { texto: `Igual: ${sug.kg ? (sug.kg >= 1000 ? `${String(sug.kg / 1000)} toneladas` : `${sug.kg} kilos`) : `${sug.piezas} piezas`}`, enviar: sug.kg ? (sug.kg >= 1000 ? `${String(sug.kg / 1000)} toneladas` : `${sug.kg} kilos`) : `${sug.piezas} piezas` }
    : paso === "fecha" && sug.fecha ? { texto: `Igual: ${fechaLarga(sug.fecha)}`, enviar: `${Number(sug.fecha.slice(8))} de ${MESES[Number(sug.fecha.slice(5, 7)) - 1]}` }
      : paso === "entrega" && sug.entrega ? { texto: `Igual: ${sug.entrega === "destino" ? "la llevo a la central" : "en huerta"}`, enviar: sug.entrega === "destino" ? "puesto en la central" : "en huerta" } : null;
  void b;
  return boton ? { ...q, botones: [boton, ...(q.botones || [])] } : q;
}

function pedirBase(D, est, paso) {
  const b = est.flujo.borrador;
  const F = nombreFruta(D, b.fruta);
  switch (paso) {
    case "fruta": {
      const q = preguntarFruta(D, "Dígame qué quiere vender.");
      const c = (est.perfil || {}).cultivos || [];
      const clave = (x) => (D.base.frutas.find((f) => f.nombre === x.texto) || {}).clave;
      if (c.length) q.botones = [...q.botones.filter((x) => c.includes(clave(x))), ...q.botones.filter((x) => !c.includes(clave(x)))];
      return q;
    }
    case "cantidad": {
      if (b.sinUnidad) return { texto: `¿Son ${f0(b.sinUnidad)} kilos, cajas o toneladas?`, voz: `¿Son ${f0(b.sinUnidad)} kilos, cajas o toneladas?`,
        botones: ["kilos", "cajas", "toneladas"].map((u) => ({ texto: `${f0(b.sinUnidad)} ${u}`, enviar: `${b.sinUnidad} ${u}` })) };
      if (b.vehiculo) return { texto: `¿Cuántos kilos o toneladas trae ${/a$/.test(b.vehiculo) || b.vehiculo === "media carga" || b.vehiculo === "carga" ? "la" : "el"} ${b.vehiculo === "torton" ? "tortón" : b.vehiculo === "trailer" ? "tráiler" : b.vehiculo}?`,
        voz: "¿Cuántos kilos o toneladas trae?", botones: ["1 tonelada", "5 toneladas", "10 toneladas", "20 toneladas"].map((x) => ({ texto: x, enviar: x })) };
      const c = /a$/.test(F) ? "Cuánta" : "Cuánto";
      return { texto: `¿${c} ${F.toLowerCase()} tiene? Puede decir "8 toneladas", "500 kilos" o "200 cajas".`, voz: `¿${c} ${F.toLowerCase()} tiene?`,
        botones: ["1 tonelada", "5 toneladas", "10 toneladas", "20 toneladas"].map((x) => ({ texto: x, enviar: x })) };
    }
    case "kg_por_caja": return { texto: `¿Cuántos kilos trae cada ${b.unidad || "caja"}?`, botones: ["10 kilos", "15 kilos", "20 kilos", "25 kilos"].map((x) => ({ texto: x, enviar: `${x} cada ${b.unidad || "caja"}` })) };
    case "fecha": return { texto: "¿Cuándo está lista para entregar?", botones: ["Hoy", "Mañana", "Próxima semana", "En 15 días"].map((x) => ({ texto: x, enviar: x })) };
    case "municipio": {
      const edo = (est.perfil || {}).estado || "Colima";
      const ms = D.base.municipios.filter((m) => (m.estado || "Colima") === edo).sort((a, b) => (b.n || 0) - (a.n || 0)).slice(0, 10);
      return { texto: `¿En qué municipio está la huerta? Si no es de ${edo}, escriba "en" y el municipio con su estado (por ejemplo "en Apatzingán, Michoacán").`, voz: "¿En qué municipio está la huerta?",
        botones: ms.map((m) => ({ texto: m.nombre, enviar: edo === "Colima" ? m.nombre : `en ${m.nombre}, ${edo}` })) };
    }
    case "entrega": return { texto: "¿Cómo la entrega?", voz: "¿La recogen en la huerta, o usted la lleva a la central?", botones: [{ texto: "La recogen en huerta", enviar: "en huerta" }, { texto: "Yo la llevo a la central", enviar: "puesto en la central" }] };
    case "precio": {
      const s0 = sugerirPrecio(D, est, b);
      // Candado: la referencia tiene que ser de la fruta de la oferta (su variedad en el SNIIM la nombra).
      const s = s0 && esDeLaFruta(D, b.fruta, s0.variante) ? s0 : null;
      if (!s) {
        const t = `Todavía no tengo precio de referencia ${delFruta(D, b.fruta)} de hoy. ¿Qué precio quiere pedir por ${b.piezas ? "pieza" : "kilo"}? Escriba la cifra o deje que el comprador proponga.`;
        return { texto: t, voz: t, botones: [{ texto: "Que propongan ellos", enviar: "que propongan ellos" }] };
      }
      est.flujo.sugerido = s;
      const u = b.piezas ? "la pieza" : "el kilo";
      const ref = !s ? "" : b.entrega !== "destino" && s.huerta ? `En huerta, hoy le llegaría ${rangoPesos(s.huerta[0], s.huerta[1])} ${u}. `
        : `En ${corto(s.central)} hoy se paga ${hablarPesos(s.precio_central)} ${u} de mayoreo. `;
      // "El coyote me ofrece 7": se evalúa esa oferta antes de preguntar el precio que pide.
      const ev = b.ofrecido ? evaluarPropuesta(D, est, b, b.ofrecido) : null;
      const ofrecido = ev && ev.semaforo ? `Le ofrecen ${f2(b.ofrecido)}: ${ev.semaforo.titulo}.\n\n` : "";
      const ofrecidoVoz = ev && ev.semaforo ? `Le ofrecen ${hablarPesos(b.ofrecido)}: ${ev.semaforo.titulo}. ` : "";
      return { texto: `${ofrecido}${textoPrecioSugerido(D, est, b, s)}\n\n¿Qué precio quiere pedir por ${b.piezas ? "pieza" : "kilo"}? Escriba la cifra (por ejemplo "18 pesos") o deje que el comprador proponga.`,
        voz: `${ofrecidoVoz}${ref}¿Qué precio quiere pedir, o prefiere que el comprador proponga?`,
        botones: [...(s && s.huerta && b.entrega !== "destino" ? [{ texto: `$${f2(s.huerta[1])}`, enviar: `${s.huerta[1].toFixed(2)} pesos` }] : []),
          ...(s ? [{ texto: `$${f2(s.precio_central)}`, enviar: `${s.precio_central.toFixed(2)} pesos` }] : []), { texto: "Que propongan ellos", enviar: "que propongan" }] };
    }
    case "confirmar": {
      // Un precio muy lejos del mayoreo de hoy casi siempre es un error de dedo: se pregunta antes de guardar.
      const s = b.precio ? sugerirPrecio(D, est, b) : null;
      const r = s && s.precio_central ? b.precio / s.precio_central : 1;
      const raro = r > 2.5 || r < 0.3 ? `Ese precio está muy por ${r > 2.5 ? "encima" : "debajo"} de lo que se paga hoy en ${corto(s.central)} (${f2(s.precio_central)}). ¿Es correcto? ` : "";
      const raroVoz = raro ? `Ese precio está muy por ${r > 2.5 ? "encima" : "debajo"} de lo que se paga hoy en ${corto(s.central)}, ${hablarPesos(s.precio_central)}. ¿Es correcto? ` : "";
      const cero = b.avisoCero ? "Con precio 0 lo dejo como «que propongan ellos». " : "";
      delete b.avisoCero;
      const mucho = b.kg > 2000000 ? `¿Seguro que son ${f0(b.kg / 1000)} toneladas? ` : "";
      return { texto: `${cero}Así queda su oferta:\n**${resumenOferta(D, b)}**\n${mucho}${raro}¿La guardo y busco compradores?`, voz: `${cero}Así queda su oferta: ${resumenOferta(D, b)}. ${mucho}${raroVoz}¿La guardo y busco compradores?`,
      botones: [{ texto: "Sí, guardar", enviar: "si" }, { texto: "Cambiar algo", enviar: "cambiar" }, { texto: "Cancelar", enviar: "cancelar" }] };
    }
    default: return { texto: "" };
  }
}

// ¿Es claramente una pregunta (no un dato para el registro)? Con signos, o empieza como pregunta (así llega por voz).
// "como" solo no basta: en el campo "como en 15 días" es una respuesta.
const MULETILLAS = /[¿]?\s*\b(sabes|sabe|sabia|sabias|ves|verdad|eh|oye|oiga|mire|fijate|fijese)\b\s*(qu[eé])?\s*\?|¿\s*no\s*\?/gi;
export function preguntaClara(texto) {
  const sinMuletillas = String(texto || "").replace(MULETILLAS, " ");
  const n = normalizar(sinMuletillas);
  return /[?¿]/.test(sinMuletillas) || /^(?:y\s+)?(?:cuanto|cuanta|cuantos|cuantas|a como|como esta|como anda|donde|quien|a quien|cual|cuales|me conviene|conviene|que precio|y si|por que|sabe)\b/.test(n);
}

// Frutas que nombra, separando las que niega: "no es limón, es aguacate", "no estoy vendiendo limones",
// "limón no, aguacate", "ni limón". Un "no" niega solo la primera fruta que le sigue, y solo si es de lo que tiene o
// vende ("no me pagan bien el limón" no niega el limón).
const VERBO_NEGADO = /^(es|son|era|eran|vendo|tengo|traigo|ofrezco|estoy|quiero|voy|seria|sera|fue|hablo|dije|habia|le dije|siembro|cultivo|tengo sembrado|produzco)$/;
export function frutasDichas(base, texto) {
  const n = numerosALetra(normalizar(texto));
  const pal = n.split(" ");
  // "limones no, aguacates": un "no" seguido de coma o punto (o al final) va con la palabra de antes. Sin signos
  // ("es aguacate no mango", como llega por voz) el "no" va con lo que sigue.
  const conSignos = String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const nosConComa = [...conSignos.matchAll(/\bno\b(\s*[,.;!?])?/g)].map((m) => !!m[1]);
  const idxNo = []; pal.forEach((w, k) => { if (w === "no") idxNo.push(k); });
  const noSuelto = (j) => { const k = idxNo.indexOf(j); return k >= 0 && nosConComa[k] === true; };
  const noPospuesto = (w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "")}\\s+no\\s*([,.;!]|$)`).test(conSignos.trim());
  const nombradas = [];
  for (let i = 0; i < pal.length; i++) {
    // En cada palabra gana el nombre más largo que empieza ahí ("zapote mamey" antes que "zapote"), y sus palabras ya no cuentan.
    let mejor = null;
    const ex = palabrasDeFruta(base);
    for (const e of sinonimosNorm(base)) {
      if (mejor && e.n <= mejor.k) continue;
      const seg = pal.slice(i, i + e.n).join(" ");
      if (seg && nombraNorm(seg, e, ex)) mejor = { f: e.f, k: e.n };
    }
    if (mejor) { nombradas.push({ f: mejor.f, i }); i += mejor.k - 1; }
  }
  const negadas = new Set();
  for (const { f, i } of nombradas) {
    // "no … fruta": el "no" a menos de 5 palabras, sin otra fruta en medio, con un verbo de tener o vender, o "no fruta"
    for (let j = i - 1; j >= Math.max(0, i - 5); j--) {
      if (nombradas.some((x) => x.i > j && x.i < i)) break;
      if (pal[j] === "ni" && j === i - 1) { negadas.add(f); break; }
      if (pal[j] === "no" && nombradas.some((x) => x.i === j - 1) && noPospuesto(pal[j - 1])) break; // "limones no, aguacates": ese "no" es del limón
      if (pal[j] === "no" && noSuelto(j) && !nombradas.some((x) => x.i === j - 1)) break; // "jaja no, del coco": ese "no" contesta, no niega
      if (pal[j] === "no" || pal[j] === "nunca" || pal[j] === "jamas") {
        const medio = pal.slice(j + 1, i);
        if (!medio.length || medio.some((w) => VERBO_NEGADO.test(w)) || medio.every((w) => /^(el|la|los|las|de|del|un|una|unos|unas|mis|mi|son|es)$/.test(w))) negadas.add(f);
        break;
      }
    }
    // "fruta no", "limones no, aguacate"
    if (pal[i + 1] === "no" && noPospuesto(pal[i])) negadas.add(f);
  }
  const todas = [...new Set(nombradas.map((x) => x.f))];
  return { afirmadas: todas.filter((f) => !negadas.has(f)), negadas: [...negadas] };
}

// "no, son 8 no 10", "mejor que la recojan", "cámbiale el precio a 11": correcciones en cualquier paso del registro.
export function correccionOferta(texto, b) {
  const n = numerosALetra(normalizar(texto));
  const c = {};
  const mk = n.match(/\b(?:son|eran|mejor son|en realidad son|nada mas son|nomas son|mejor|perdon|quise decir|me equivoque son|no son \d+(?:\.\d+)? (?:toneladas?|kilos?|t)? ?son|corrijo son|siempre no son|te dije|ya te dije|dije|le dije)\s+(\d+(?:\.\d+)?)\s*(toneladas?|tons?|t|kilos?|kg|kilogramos?|pesos|varos|el kilo)?\b/);
  const esPrecio = mk && /^(pesos|varos|el kilo)$/.test(mk[2] || "");
  if (esPrecio && b.precio !== undefined) c.precio = Number(mk[1]);
  if (mk && !esPrecio && (b.kg || b.cajas || b.piezas)) {
    const v = Number(mk[1]), u = mk[2] || "";
    if (b.piezas && !u) c.piezas = v; // "perdón, son 5000" con cocos: son piezas
    else c.kg = /^(kilo|kg)/.test(u) ? v : /^(ton|t$)/.test(u) ? v * 1000 : (b.kg && b.kg < 1000 ? v : v < 1000 ? v * 1000 : v);
  }
  if (b.entrega && /\b(mejor|cambia|no|siempre no|en realidad|perdon|me equivoque|quise decir|ahora)\b/.test(n)) {
    if (/\b(que (me )?(la|lo|las|los) recojan|la recogen|lo recogen|la recojan|lo recojan|en (la )?huerta)\b/.test(n) && b.entrega !== "huerta") c.entrega = "huerta";
    else if (/\b((la|lo|las|los) llevo yo|yo (la|lo|las|los) llevo|(la|lo|las|los) llevo a la central|puesto en|puesta en|la entrego|lo entrego|yo entrego|en la central)\b/.test(n) && b.entrega !== "destino") c.entrega = "destino";
  }
  const mp = n.match(/\b(?:cambia(?:le|r)?(?: el)? precio a|mejor a|ponle(?: el precio)? a|que sea a|el precio a|precio a|mejor en|no a \d+(?:\.\d+)? (?:pesos )?(?:sino )?a|quiero|pido)\s*\$?\s*(\d+(?:\.\d+)?)\s*(?:pesos|varos|el kilo|por kilo)?/);
  if (mp && b.precio !== undefined) c.precio = Number(mp[1]);
  const mp2 = n.match(/^(?:y\s+)?(?:ahora|mejor|que sea|y si es|siempre no)\s+a\s+\$?(\d+(?:\.\d+)?)\s*(?:pesos)?(?:\s*el kilo)?$/);
  if (mp2 && b.precio !== undefined && !c.precio) c.precio = Number(mp2[1]);
  return Object.keys(c).length ? c : null;
}

function flujoOferta(D, est, texto, ex, ahora) {
  const paso0 = est.flujo.paso;
  const r = flujoOfertaBase(D, est, texto, ex, ahora);
  const avisos = [];
  if (ex.fechaPasada) avisos.push({ texto: "Esa fecha ya pasó. ¿Para cuándo está lista?", voz: "Esa fecha ya pasó." });
  if (ex.cantidadNegativa) avisos.push({ texto: "La cantidad no puede ser negativa.", voz: "La cantidad no puede ser negativa." });
  if (ex.autocorrigio) avisos.push({ texto: "Anoto la última cantidad que dijo.", voz: "Anoto la última cantidad que dijo." });
  if (ex.precio > 500 && !ex.piezas) avisos.push({ texto: `Ojo: ${f2(ex.precio)} pesos el kilo es mucho más de lo que se paga en cualquier central. Si es un error, dígame el precio correcto.`, voz: "Ojo, ese precio es mucho más alto que en cualquier central." });
  if (ex.cantidadAbsurda) avisos.push({ texto: "Esa cantidad no es posible (es más de lo que produce México en un año). ¿Cuánto tiene en realidad?", voz: "Esa cantidad no es posible. ¿Cuánto tiene en realidad?" });
  if (ex.fechaLejana && ex.fecha) avisos.push({ texto: `Ojo: anoté ${fechaLarga(ex.fecha)} de ${ex.fecha.slice(0, 4)}. Si no es así, dígame la fecha.`, voz: "Ojo con la fecha: es dentro de varios años." });
  if (!avisos.length) return r;
  const resto = r.filter((m) => !/^No le entendí bien\.?$/.test(m.texto || ""));
  return paso0 === "fecha" && ex.fechaPasada ? [...avisos, ...resto.filter((m) => !/^¿Cuándo está lista/.test(m.texto || ""))] : [...avisos, ...resto];
}

function flujoOfertaBase(D, est, texto, ex, ahora) {
  const b = est.flujo.borrador;
  const n = normalizar(texto);
  const paso = est.flujo.paso;
  if (/^(cancelar|cancela|ya no|olvidalo)\b/.test(n)) {
    est.flujo = null;
    const pend = est.pendienteVenta;
    delete est.pendienteVenta;
    if (pend) est.seguirCon = pend;
    return [{ texto: `Listo, cancelé la oferta.${pend ? ` ¿Seguimos con ${articulo(D, pend.fruta)}?` : " ¿En qué más le ayudo?"}`,
      botones: pend ? [{ texto: `Sí, seguir con ${articulo(D, pend.fruta)}`, enviar: pend.frase }, { texto: "No", enviar: "menu" }] : menu(D, est) }];
  }
  // "No es el 20, es el 22", "no son 6, son 8": vale lo que dice después (la fecha, cantidad, lugar o precio nuevo).
  const noEsSino = n.match(/\bno (?:es|son|era|eran)\b\s+(.+?)\s+(?:es|son|sino|mas bien|si no)\s+(.+)$/);
  if (noEsSino && !frutasDichas(D.base, texto).afirmadas.length) {
    const exN = extraer(noEsSino[2].replace(/^el /, "para el "), D.base, ahora);
    for (const k of ["fecha", "kg", "piezas", "cajas", "municipio", "municipio_cve", "precio", "entrega"]) if (exN[k] !== undefined) ex[k] = exN[k];
    if (/^\s*(?:el )?\d{1,2}$/.test(noEsSino[2]) && !exN.fecha && b.fecha) { const nf = fecha(`el ${noEsSino[2].replace(/\D/g, "")}`, ahora); if (nf) ex.fecha = nf; }
  }
  // Ya preguntó "¿Qué fruta quiere vender: aguacate o limón?": la respuesta (texto o botón) se atiende aquí.
  if (est.flujo.aclararFruta) {
    const op = est.flujo.aclararFruta;
    const dichas = frutasDichas(D.base, texto).afirmadas;
    const elegida = dichas.find((f) => op.includes(f)) || dichas[0];
    if (elegida) {
      delete est.flujo.aclararFruta;
      if (elegida !== b.fruta) return cambiarFruta(D, est, elegida, ex, texto, true);
      const t = `Va, sigo con ${articulo(D, b.fruta)}.`;
      return [{ texto: t, voz: t }, pedir(D, est, est.flujo.paso)];
    }
    if (!preguntaClara(texto)) { const t = `¿Cuál fruta quiere vender: ${op.map((f) => nombreFruta(D, f).toLowerCase()).join(" o ")}?`; return [{ texto: t, voz: t, botones: op.map((f) => ({ texto: nombreFruta(D, f), enviar: nombreFruta(D, f) })) }]; }
    delete est.flujo.aclararFruta;
  }
  // Ya preguntó "¿cambio la oferta o anoto aparte?": se atiende la respuesta.
  if (est.flujo.otraFruta) {
    const o = est.flujo.otraFruta;
    delete est.flujo.otraFruta;
    if (/^(si |)?(cambiar|cambia|cambiala|cambialo|si cambiar|la cambio|es la misma|me equivoque|cambiar a)\b/.test(n)) return cambiarFruta(D, est, o.fruta, extraer(o.texto, D.base, ahora), o.texto, false);
    if (/\b(aparte|las dos|los dos|son dos|ambas|ambos|otra oferta|tambien)\b/.test(n)) {
      const exo = extraer(o.texto, D.base, ahora);
      const cant = exo.kg ? `${exo.kg >= 1000 ? `${exo.kg / 1000} toneladas` : `${exo.kg} kilos`} de ` : "";
      est.pendienteVenta = { fruta: o.fruta, frase: `quiero vender ${cant}${nombreFruta(D, o.fruta).toLowerCase()}`, ...(exo.entrega ? { entrega: exo.entrega } : {}), ...(exo.fecha ? { fecha: exo.fecha } : {}) };
      const t = `Va: primero terminamos ${articulo(D, b.fruta)} y luego anoto ${articulo(D, o.fruta)}.`;
      return [{ texto: t, voz: t }, pedir(D, est, est.flujo.paso)];
    }
  }
  // "¿Por qué me das una oferta de limones si yo estoy vendiendo aguacates?": la fruta que dice que vende es la buena.
  if (b.fruta) {
    const vendida = frutaQueVende(D, texto);
    const otrasDichas = frutasDichas(D.base, texto).afirmadas.filter((f) => f !== b.fruta);
    if (vendida && vendida === b.fruta && otrasDichas.length && /\b(por que|porque|si yo|cuando yo|te dije|ya te dije|pero)\b/.test(n)) {
      const t = `Así es: su oferta ya es ${delFruta(D, b.fruta)} (${resumenOferta(D, b)}).`;
      return [{ texto: t, voz: t }, pedir(D, est, est.flujo.paso)];
    }
    if (vendida && vendida !== b.fruta && (frutasDichas(D.base, texto).afirmadas.includes(b.fruta) || /\b(por que|porque|si yo|cuando yo|te dije|ya te dije|le dije|no es|equivoc|pero es|pero son|oye pero)/.test(n))) return cambiarFruta(D, est, vendida, ex, texto, true);
  }
  // Otra fruta dicha a media oferta: si niega la anotada ("no es limón, es aguacate"), se corrigió o cambió de idea
  // ("¿sabes qué? tengo 15 toneladas de aguacate"), se cambia; si ya tenía cantidad y no queda claro, se pregunta.
  if (b.fruta) {
    const { afirmadas, negadas } = frutasDichas(D.base, texto);
    const otra = afirmadas.length === 1 && afirmadas[0] !== b.fruta ? afirmadas[0] : null;
    const niega = negadas.includes(b.fruta);
    const equivoco = /\b(me equivoque|quise decir|perdon|corrijo|no es|no son|era|eran|en realidad)\b/.test(n);
    const cambioIdea = /\b(sabes que|sabe que|mejor|siempre no|cambia|cambiar|ahora|en vez de|olvida|ya no)\b/.test(n);
    const vende = /\b(tengo|vendo|vender|vendiendo|ofrezco|traigo|cosecha|ofrecer)\b/.test(n) || ex.kg !== undefined || ex.cajas !== undefined || ex.piezas !== undefined;
    const sinCantidad = !b.kg && !b.cajas && !b.piezas;
    if (otra && (niega || equivoco || negadas.length)) return cambiarFruta(D, est, otra, ex, texto, true); // "mango no, papaya": corrige
    // Solo el nombre de otra fruta ("Aguacate", "es aguacate", "son papayas", "mejor mango"): es una corrección.
    const resto = n.replace(/\b(es|son|era|eran|la|el|los|las|de|del|un|una|unos|unas|puro|pura|puros|puras|mejor|no|si|sí|ok|pues|bueno|oye|ah|ya|entonces|mis|mi)\b/g, " ").trim().split(/\s+/).filter(Boolean);
    if (otra && resto.length <= 2 && !ex.kg && !ex.cajas && !ex.piezas && ex.precio === undefined) return cambiarFruta(D, est, otra, ex, texto, true);
    if (otra && vende && (cambioIdea || sinCantidad)) return cambiarFruta(D, est, otra, ex, texto, false);
    if (otra && vende) {
      est.flujo.otraFruta = { fruta: otra, texto };
      const aOtra = `a ${articulo(D, otra)}`.replace(/^a el /, "al ");
      const t = `Ya tengo anotada una oferta ${delFruta(D, b.fruta)} (${resumenOferta(D, b)}). ¿Cambio la oferta ${aOtra}, o anoto ${articulo(D, otra)} aparte?`;
      return [{ texto: t, voz: `Ya tengo anotada una oferta ${delFruta(D, b.fruta)}. ¿La cambio ${aOtra}, o anoto ${articulo(D, otra)} aparte?`,
        botones: [{ texto: `Cambiar a ${nombreFruta(D, otra).toLowerCase()}`, enviar: "cambiar" }, { texto: "Son dos ofertas", enviar: "las dos" }] }];
    }
    // "No vendo mango" cuando la oferta es de papaya: se confirma, no se borra nada.
    if (!otra && negadas.length && !niega) { const t = `Así es: su oferta es ${delFruta(D, b.fruta)}, no ${delFruta(D, negadas[0])}.`; return [{ texto: t, voz: t }, pedir(D, est, est.flujo.paso)]; }
    if (niega && !otra) {
      const vieja = b.fruta;
      const sinDatosDe = n.match(OTRAS_FRUTAS);
      if (sinDatosDe) {
        for (const k of ["fruta", "calibre", "variedad", "precio", "precio_caja"]) delete b[k];
        est.flujo.paso = "fruta";
        const t = `Quité ${articulo(D, vieja)}. Todavía no tengo datos de ${sinDatosDe[1]}, así que no la puedo anotar; puedo con limón, papaya, mango, aguacate, coco y otras.`;
        return [{ texto: t, voz: t }, pedir(D, est, "fruta")];
      }
      for (const k of ["fruta", "calibre", "variedad", "precio", "precio_caja"]) delete b[k];
      est.flujo.paso = "fruta";
      return [{ texto: `Quité ${articulo(D, vieja)}.`, voz: `Quité ${articulo(D, vieja)}.` }, pedir(D, est, "fruta")];
    }
  }
  // Correcciones primero (tienen prioridad sobre las demás rutas)
  const corr = correccionOferta(texto, b);
  if (corr) {
    if (corr.kg) { delete b.cajas; delete b.piezas; }
    if (corr.piezas) { delete b.kg; delete b.cajas; }
    Object.assign(b, corr);
    est.flujo.paso = siguientePaso(b);
    return est.flujo.paso === "confirmar" ? [pedir(D, est, "confirmar")] : [{ texto: `Anotado: ${resumenOferta(D, b)}.`, voz: "Anotado." }, pedir(D, est, est.flujo.paso)];
  }
  // Número sin unidad en el paso de la cantidad: se pregunta si son kilos, cajas o toneladas.
  if (paso === "cantidad" && !b.kg && !b.cajas && !b.piezas && ex.cantidadSinUnidad !== undefined) { b.sinUnidad = ex.cantidadSinUnidad; return [pedir(D, est, "cantidad")]; }
  if (paso === "confirmar") {
    if (/^(si|sí|ok|va|dale|claro|guardar|correcto|de acuerdo|si guardar)/.test(n)) {
      let o = nuevaOferta(b, ahora);
      o = cambiarEstado(o, "lista", "confirmada por el productor", ahora);
      est.ofertas = [...(est.ofertas || []), o];
      est.flujo = null;
      est.oferta_activa = o.id;
      const lista = compradoresSugeridos(D, est, o);
      const pend = est.pendienteVenta;
      delete est.pendienteVenta;
      const guardada = { texto: `Guardé su oferta (**${NOMBRE_ESTADO[o.estado]}**). Estos compradores pueden interesarse:`, tarjetas: { tipo: "compradores", oferta: o.id, lista },
        voz: lista.length ? `Listo, guardé su oferta. En la pantalla le dejo ${lista.length} compradores con su teléfono.` : "Listo, guardé su oferta.",
        botones: [{ texto: "Que el equipo me la venda", accion: { tipo: "vender_equipo", oferta: o.id } }, { texto: "Ver ficha de oferta", accion: { tipo: "documento", documento: "ficha", oferta: o.id } }, { texto: "Más compradores", enviar: "mas compradores" }] };
      if (!pend) return [guardada];
      // Dijo dos productos: la segunda oferta se arma ya, con lo que dijo para las dos, y se pregunta solo lo que falte.
      return [guardada, ...segundaOferta(D, est, pend, ahora, o)];
    }
    if (/cambiar|corregir|no\b/.test(n)) { est.flujo.paso = "cambiar"; return [{ texto: "¿Qué quiere cambiar?", botones: ["Cantidad", "Fecha", "Municipio", "Entrega", "Precio"].map((x) => ({ texto: x, enviar: `cambiar ${x.toLowerCase()}` })) }]; }
  }
  if (paso === "cambiar") {
    const campo = { cantidad: "cantidad", fecha: "fecha", municipio: "municipio", entrega: "entrega", precio: "precio" }[n.replace("cambiar ", "").trim()];
    if (campo) {
      if (campo === "cantidad") { delete b.kg; delete b.cajas; delete b.piezas; delete b.kg_por_caja; } else if (campo === "precio") delete b.precio; else delete b[campo];
      est.flujo.paso = campo === "cantidad" ? "cantidad" : campo;
      return [pedir(D, est, est.flujo.paso)];
    }
  }
  // Una pregunta a mitad del registro ("¿a cómo está hoy?") no es un dato: "hoy" no es la fecha de entrega.
  const pidePrecio = intencion(texto) === "precio_hoy" && ex.precio === undefined && !/\d/.test(n);
  if (paso !== "confirmar" && (preguntaClara(texto) || pidePrecio)) {
    const q = pedir(D, est, paso);
    const sigamos = { ...q, texto: `Sigamos con su oferta: ${q.texto}`, voz: `Sigamos con su oferta. ${q.voz || q.texto}` };
    const fp = ex.fruta || b.fruta;
    if (fp && (intencion(texto) === "precio_hoy" || /\b(a como|precio|cuanto pagan|cuanto esta)\b/.test(n))) return [enHuertaPedido(n) ? precioEnHuerta(D, est, fp) : precioHoy(D, est, fp), sigamos];
    // Lo que ya dijo: "¿qué te había dicho que vendía?", "¿quién la recoge?", "¿cómo me llamo?"
    if (/\b(cuanto (tengo|llevo) anotado|que (te |le )?(dije|habia dicho|he dicho)|que (tengo|llevo|lleva) anotado|que anotaste|que anoto|mi oferta|que vendo|que estoy vendiendo|que fruta (te |le )?dije)\b/.test(n)) return [{ texto: `Llevo anotado: ${resumenOferta(D, b)}.`, voz: `Llevo anotado: ${resumenOferta(D, b)}.` }, sigamos];
    if (/\bquien (la|lo|las|los) (recoge|va a recoger|recogera)\b/.test(n)) { const t = b.recoge ? `La recoge ${b.recoge}.` : "No me dijo quién la recoge."; return [{ texto: t, voz: t }, sigamos]; }
    const pp = preguntaPerfil(D, est, n);
    if (pp) return [{ texto: pp, voz: pp }, sigamos];
    // "¿y 750 kilos?", "¿y si son 4 toneladas?": la cuenta con esa cantidad, sin cambiar la oferta
    if ((ex.kg || ex.piezas) && /^(y|y si son|si son|y con|y si fueran|y para)\b/.test(n)) return [cuentaOferta(D, est, { ...b, kg: ex.kg, piezas: ex.piezas }), sigamos];
    if (/\b(en kilos|cuantos kilos|en toneladas|cuantas toneladas)\b/.test(n) && b.kg) { const t = `Son ${f0(b.kg)} kilos (${String(Math.round(b.kg / 10) / 100)} toneladas).`; return [{ texto: t, voz: t }, sigamos]; }
    if (/\blibras?\b/.test(n) && b.kg) { const t = `${f0(b.kg)} kilos son unas ${f0(b.kg * 2.20462)} libras.`; return [{ texto: t, voz: t }, sigamos]; }
    if (ex.moneda || /\b(dolares?|euros?|yenes?)\b/.test(n)) {
      const fx = tipoCambio(D);
      const m = ex.moneda || (/\beuros?\b/.test(n) ? "euros" : /\byen/.test(n) ? "yenes" : "dólares");
      if (!fx || !esDolar(m)) { const t = sinTipoCambio(m); return [{ texto: t, voz: t }, sigamos]; }
      const t = b.precio ? `Su precio de ${f2(b.precio)} pesos el kilo son unos ${f2(b.precio / fx.usd_mxn)} dólares (${fx.nota}). La oferta se anota en pesos.`
        : `Con el ${fx.nota}, un dólar son ${f2(fx.usd_mxn)} pesos. La oferta se anota en pesos.`;
      return [{ texto: t, voz: t.replace(/ \(.*\)/, "") }, sigamos];
    }
    if (ex.fruta && !intencion(texto) && n.replace(/^(ok|bueno|y|pues|en espanol)\s+/g, "").split(" ").length <= 6) return [precioHoy(D, est, ex.fruta), sigamos];
    const enTema = /\b(precio|central|centrales|comprador|compradores|vender|venta|fruta|flete|huerta|kilo|kilos|tonelada|toneladas|oferta|pagan|mercado|cosecha|merma|empaque|negocio|pinta|temporada)\b/.test(n);
    if (!enTema) { const t = "Eso no lo puedo contestar: solo le ayudo con la venta de fruta."; return [{ texto: t, voz: t }, sigamos]; }
    return [{ texto: "Primero terminemos de anotar su oferta. Al guardarla le muestro el precio de referencia y compradores con su teléfono.",
      voz: "Primero terminemos de anotar su oferta. Al guardarla le muestro el precio de referencia y compradores." }, q];
  }
  // Fruta de la que no hay datos: se dice claro y se vuelve a preguntar.
  if (paso === "fruta" && !ex.fruta && n.match(OTRAS_FRUTAS)) {
    const otra = n.match(OTRAS_FRUTAS)[1];
    return [{ texto: `Todavía no tengo datos de ${otra}.`, voz: `Todavía no tengo datos de ${otra}.` }, pedir(D, est, "fruta")];
  }
  if (paso === "kg_por_caja" && ex.kg && !ex.kg_por_caja && !ex.cajas) { ex.kg_por_caja = ex.kg; ex.kg = undefined; } // "20 kilos" = cada caja
  if (ex.lugarExtranjero && !ex.municipio) return [{ texto: "Solo puedo anotar huertas en México.", voz: "Solo puedo anotar huertas en México." }, pedir(D, est, paso)];
  if (ex.moneda && ex.precioMoneda !== undefined) {
    const fx = tipoCambio(D);
    if (!fx || !esDolar(ex.moneda)) return [{ texto: `El precio va en pesos mexicanos: ${sinTipoCambio(ex.moneda)} ¿Cuánto es en pesos?`, voz: "El precio va en pesos mexicanos. ¿Cuánto es en pesos?" }, pedir(D, est, paso)];
    const mxn = Math.round(ex.precioMoneda * fx.usd_mxn * 100) / 100;
    const t = `${f2(ex.precioMoneda)} dólares son unos ${f2(mxn)} pesos (${fx.nota}). La oferta va en pesos: si así le parece, escriba «a ${f2(mxn)}».`;
    return [{ texto: t, voz: `${hablarPesos(ex.precioMoneda).replace(/pesos?/, "dólares")} son unos ${hablarPesos(mxn)}. La oferta va en pesos.` }, pedir(D, est, paso)];
  }
  // "Mi compadre Juan la recoge", "no, la recoge Pedro": quién recoge (y entonces es en huerta)
  const rec = String(texto).match(/\b([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)\s+(?:la|lo|las|los)\s+recoge\b|\b(?:la|lo|las|los)\s+recoge\s+(?:mi\s+\w+\s+)?([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)/);
  if (rec) {
    const quien = rec[1] || rec[2];
    const antesR = b.recoge;
    b.recoge = quien; b.entrega = "huerta";
    est.flujo.paso = siguientePaso(b);
    const t = antesR && antesR !== quien ? `Anotado: ahora la recoge ${quien} (antes ${antesR}).` : `Anotado: la recoge ${quien}, en la huerta.`;
    return [{ texto: t, voz: t }, pedir(D, est, est.flujo.paso)];
  }
  if (b.precio === undefined && ex.precio === undefined) {
    const mpr = n.match(/^(?:a|en|por|lo doy a|la doy a|los doy a|las doy a|pido|quiero)\s+\$?(\d+(?:\.\d+)?)(?:\s*pesos)?(?:\s*(?:el|por)\s*kilo)?$/);
    if (mpr && Number(mpr[1]) > 0 && Number(mpr[1]) <= 1000) ex.precio = Number(mpr[1]);
  }
  const antes = JSON.stringify(b);
  // completa los campos con lo que se entienda del mensaje (la fecha y el municipio se pueden corregir en cualquier paso)
  const corregibles = ["fecha", "municipio", "municipio_cve", ...(ex.kg !== undefined || ex.cajas !== undefined || ex.piezas !== undefined ? ["kg", "cajas", "piezas", "unidad"] : []), ...(ex.precio !== undefined && b.precio !== undefined && !preguntaClara(texto) ? ["precio"] : [])];
  if (ex.kg !== undefined || ex.piezas !== undefined) { if (ex.kg !== undefined) { delete b.cajas; delete b.piezas; } else { delete b.kg; delete b.cajas; } }
  for (const k of ["fruta", "kg", "cajas", "unidad", "kg_por_caja", "piezas", "fecha", "municipio", "municipio_cve", "entrega", "empaque", "calibre", "variedad", "calidad", "central", "precio_caja", "ofrecido"]) if (ex[k] !== undefined && (b[k] === undefined || paso === k || k === "kg_por_caja" || corregibles.includes(k))) b[k] = ex[k];
  if (paso === "fecha" && !b.fecha && /15 dias|quince/.test(n)) { const d = new Date(ahora); d.setDate(d.getDate() + 15); b.fecha = iso(d); }
  const entregaDicha = /central|llevo|destino|puesto|la entrego/.test(n) && !/\bya no (la|lo|las|los) llevo\b|\bno (la|lo|las|los) llevo\b/.test(n) ? "destino" : /huerta|guerta|uerta|recog|recoj|rancho|parcela/.test(n) ? "huerta" : null;
  if (entregaDicha && (!b.entrega || (b.entrega !== entregaDicha && (paso === "entrega" || /\b(mejor|no|siempre no|ahora|cambia|en realidad|perdon)\b/.test(n))))) b.entrega = entregaDicha;
  if (paso !== "precio" && b.precio === undefined && ex.precio !== undefined) b.precio = ex.precio; // "a 12 pesos el kilo" dicho antes de tiempo
  if (paso === "precio" && b.precio === undefined) {
    if (/propon|propuesta|ellos|no se|no sé|sin precio|que ofrezcan|que me digan|que digan|piden/.test(n)) b.precio = null;
    else if (ex.precio !== undefined) b.precio = ex.precio;
    else if (precioHablado(n) !== null) b.precio = precioHablado(n);
    // Una cifra suelta ("12", "a 12") es el precio; pero no si es la cantidad, la fecha o lo que le ofrecen.
    else if (ex.kg === undefined && ex.ofrecido === undefined && ex.piezas === undefined && ex.cajas === undefined) { const m = n.match(/(\d+(?:\.\d+)?)/); if (m) b.precio = Number(m[1]); }
  }
  // (un número suelto en el paso de la cantidad ya no se supone en kilos o toneladas: se pregunta la unidad, arriba)
  const sig = siguientePaso(b);
  // Cambió algo que ya estaba anotado (cantidad, fecha, lugar, entrega o precio): se dice, para que vea que sí lo tomó.
  const previo = JSON.parse(antes);
  const cambio = ["kg", "piezas", "cajas", "fecha", "municipio", "entrega", "precio"].some((k) => previo[k] !== undefined && b[k] !== previo[k]);
  const corrigioConNoEs = /\bno (?:es|son|era|eran)\b.+\b(?:es|son|sino)\b/.test(n) && JSON.stringify(b) !== antes;
  if (cambio || corrigioConNoEs) { est.flujo.paso = sig; return [{ texto: `Anotado: ${resumenOferta(D, b)}.`, voz: "Anotado." }, pedir(D, est, sig)]; }
  if (sig === paso && paso !== "confirmar") {
    // Dijo algo que sí es de la oferta (otra fecha, su municipio…) aunque no conteste lo que se preguntó: se anota.
    if (JSON.stringify(b) !== antes) return [{ texto: `Anotado: ${resumenOferta(D, b)}.`, voz: "Anotado." }, pedir(D, est, sig)];
    // Repite algo que ya estaba ("en huerta" con la entrega ya en huerta, la misma fruta, cantidad, fecha o municipio).
    const repite = ["fruta", "kg", "fecha", "municipio"].some((k) => ex[k] !== undefined && ex[k] === b[k]) || (entregaDicha && entregaDicha === b.entrega);
    if (repite) {
      const neg = frutasDichas(D.base, texto).negadas.filter((f) => f !== b.fruta);
      const t = neg.length && ex.fruta === b.fruta ? `Así es: su oferta es ${delFruta(D, b.fruta)}, no ${delFruta(D, neg[0])}.` : "Eso ya lo tengo anotado.";
      return [{ texto: t, voz: t }, pedir(D, est, sig)];
    }
    return [{ texto: "No le entendí bien." }, pedir(D, est, sig)];
  }
  est.flujo.paso = sig;
  return [pedir(D, est, sig)];
}

function segundaOferta(D, est, pend, ahora, primera = {}) {
  const r = responder(D, est, pend.frase, ahora);
  if (!est.flujo || est.flujo.tipo !== "oferta") return r;
  const b = est.flujo.borrador;
  for (const k of ["fecha", "municipio", "municipio_cve", "estado", "entrega"]) if (pend[k] !== undefined && b[k] === undefined) b[k] = pend[k];
  // La huerta es la misma: el municipio que dijo en la primera vale para la segunda (se ve en el resumen y se puede cambiar).
  if (!b.municipio && primera.municipio) { b.municipio = primera.municipio; if (primera.municipio_cve) b.municipio_cve = primera.municipio_cve; if (primera.estado_mx && !b.estado) b.estado = primera.estado_mx; }
  est.flujo.paso = siguientePaso(b);
  const t = `Ahora la oferta ${delFruta(D, pend.fruta)}: ${resumenOferta(D, b)}.`;
  const q = pedir(D, est, est.flujo.paso);
  // Lo que contestó para la primera se ofrece como primer botón ("Igual: viernes 4 de diciembre").
  if (est.flujo.paso === "fecha" && primera.fecha) {
    const [, m, d] = primera.fecha.split("-").map(Number);
    q.botones = [{ texto: `Igual: ${fechaLarga(primera.fecha)}`, enviar: `${d} de ${MESES[m - 1]}` }, ...(q.botones || [])];
  }
  if (est.flujo.paso === "entrega" && primera.entrega) q.botones = [{ texto: `Igual: ${primera.entrega === "destino" ? "la llevo a la central" : "en huerta"}`, enviar: primera.entrega === "destino" ? "puesto en la central" : "en huerta" }, ...(q.botones || [])];
  return [{ texto: t, voz: `Ahora seguimos con ${articulo(D, pend.fruta)}.` }, q];
}

// La fruta que dice que vende o tiene ("yo estoy vendiendo aguacates", "lo que tengo es mango").
export function frutaQueVende(D, texto) {
  const n = numerosALetra(normalizar(texto));
  const re = /\b(estoy vendiendo|estamos vendiendo|vendo|vendemos|tengo|tenemos|traigo|ofrezco|lo que tengo es|lo que vendo es|lo mio es|es|son)\s+((?:de |el |la |los |las |puro |puros |pura |puras |mis |mi |unos |unas |\d+(?:\.\d+)? (?:toneladas?|kilos?|t|kg) (?:de )?)*\S+)/g;
  const hallados = [...n.matchAll(re)].filter((m) => !/\b(no|nunca|ni)\s+$/.test(n.slice(Math.max(0, m.index - 6), m.index)));
  for (const m of hallados.reverse()) {
    if (/^(es|son)$/.test(m[1]) && !/\b(no es|no son|pero es|pero son|si son|si es|que son|que es|son puros|es puro)\b/.test(n)) continue;
    const fs = frutasDichas(D.base, m[2]).afirmadas;
    if (fs.length) return fs[0];
  }
  return null;
}

// ¿Esta variedad del SNIIM ("Aguacate Hass", "Limón c/semilla # 5") es de la fruta? (candado contra mezclar frutas)
export function esDeLaFruta(D, fruta, variante) {
  const f = D.base.frutas.find((x) => x.clave === fruta);
  if (!f || !variante) return false;
  const v = normalizar(variante);
  return [f.clave, normalizar(f.nombre), ...f.sinonimos.map(normalizar)].some((k) => k.length >= 4 && v.includes(k.split(" ")[0]));
}

// Cambia la fruta del borrador. Si fue un error de dedo o de palabra ("es aguacate, no limón"), lo demás se queda;
// si cambió de idea ("¿sabes qué? tengo 15 toneladas de aguacate"), solo se queda el lugar: la cantidad, la fecha, la
// entrega y el precio eran de la otra fruta (se toma lo que diga ahora y se pregunta lo que falte).
function cambiarFruta(D, est, nueva, ex, texto, error) {
  const b = est.flujo.borrador;
  const vieja = b.fruta;
  b.fruta = nueva;
  for (const k of ["calibre", "variedad", "calidad", "precio", "precio_caja", "ofrecido"]) delete b[k];
  // Cantidad, fecha y entrega eran de la otra fruta: se vuelven a preguntar en orden (cantidad → fecha → lugar →
  // entrega → precio). Si fue un error de palabra, lo de antes queda como botón "Igual: …" para no volver a escribirlo.
  const previo = { kg: b.kg, piezas: b.piezas, fecha: b.fecha, entrega: b.entrega };
  for (const k of ["kg", "cajas", "piezas", "unidad", "kg_por_caja", "sinUnidad", "fecha", "entrega", "empaque", "sugerido"]) delete b[k];
  if (error && Object.values(previo).some((v) => v !== undefined)) b.sugerido = previo;
  // "No, son 6 de papaya": la cantidad dicha en la misma frase (con la unidad de antes) sí cuenta
  const corrC = correccionOferta(texto, { kg: previo.kg, piezas: previo.piezas });
  if (corrC && (corrC.kg || corrC.piezas) && ex.kg === undefined && ex.piezas === undefined) { if (corrC.kg) b.kg = corrC.kg; else b.piezas = corrC.piezas; }
  for (const k of ["kg", "cajas", "unidad", "kg_por_caja", "piezas", "fecha", "municipio", "municipio_cve", "estado", "entrega", "empaque", "calibre", "variedad", "calidad", "precio", "precio_caja"]) if (ex[k] !== undefined) b[k] = ex[k];
  if (!b.entrega) { const n = normalizar(texto); const e = /\b(huerta|recog|rancho|parcela)\b/.test(n) ? "huerta" : /\b(central|lo llevo|la llevo|puesto)\b/.test(n) ? "destino" : null; if (e) b.entrega = e; }
  est.flujo.paso = siguientePaso(b);
  const t = `Cambié su oferta: ahora es ${articulo(D, nueva)}, no ${articulo(D, vieja)}. ${resumenOferta(D, b)}.${b.sugerido ? " Le vuelvo a preguntar los datos, por si cambian." : ""}`;
  return [{ texto: t, voz: `Listo, cambié su oferta a ${articulo(D, nueva)}.` }, pedir(D, est, est.flujo.paso)];
}

// "¿cuánto pagan en huerta?", "a pie de huerta", "al productor": lo que le llega en huerta, no el mayoreo de la central.
export const enHuertaPedido = (n) => /\b(en (la )?huerta|a pie de huerta|pie de huerta|de huerta|en el rancho|al productor|en parcela|en la parcela)\b/.test(n);
export function precioEnHuerta(D, est, fruta) {
  const s = sugerirPrecio(D, est, { fruta, entrega: "huerta", municipio: ubicacionProductor(D, est).nombre });
  if (!s || !s.huerta) return precioHoy(D, est, fruta);
  const u = s.unidad && /pieza/.test(s.unidad) ? "la pieza" : "el kilo";
  const t = `**${nombreFruta(D, fruta)} en huerta:** hoy le llegaría ${rangoPesos(s.huerta[0], s.huerta[1])} ${u}. ` +
    `Sale de lo que históricamente le llega al productor de Colima del precio de mayoreo; la central de referencia es ${corto(s.central)}, hoy en ${f2(s.precio_central)} ${u}.`;
  return { texto: t, voz: `${nombreFruta(D, fruta)} en huerta: hoy le llegaría ${rangoPesos(s.huerta[0], s.huerta[1])} ${u}.`, fuente: "SNIIM · SIAP (margen histórico del productor)", confianza: "media",
    botones: [{ texto: "Precio en las centrales", enviar: `precio ${nombreFruta(D, fruta)}` }, { texto: "Quiero vender", enviar: `quiero vender ${nombreFruta(D, fruta)}` }] };
}

// "¿Cuánto me darían?" a media oferta: cuentas con los kilos de la oferta y los precios de referencia de hoy.
export const esPreguntaCuenta = (texto) => /\b(cuanto me (darian|daran|dan|pagarian|pagaran|pagan|queda|quedaria|tocaria)|cuanto (seria|serian|sale|saldria) en total|en total)\b/.test(normalizar(texto));
export function cuentaOferta(D, est, b) {
  const s = sugerirPrecio(D, est, b);
  const cant = b.kg ? (b.kg >= 1000 ? `${f2(b.kg / 1000).replace(/\.00$/, "")} toneladas` : `${f0(b.kg)} kilos`) : `${f0(b.piezas)} piezas`;
  const n = b.kg || b.piezas;
  if (!s || !n) return { texto: "Todavía no tengo el precio de referencia de hoy para hacer la cuenta." };
  const u = b.piezas ? "la pieza" : "el kilo";
  const partes = [], voz = [];
  if (b.entrega !== "destino" && s.huerta) {
    partes.push(`Con ${cant}, en huerta le darían entre ${f0(n * s.huerta[0])} y ${f0(n * s.huerta[1])} pesos (de ${f2(s.huerta[0])} a ${f2(s.huerta[1])} ${u}).`);
    voz.push(`Con ${cant}, en huerta le darían entre ${f0(n * s.huerta[0])} y ${f0(n * s.huerta[1])} pesos, de ${hablarPesos(s.huerta[0])} a ${hablarPesos(s.huerta[1])} ${u}.`);
  }
  const inicio = partes.length ? "Si" : `Con ${cant}, si`;
  partes.push(`${inicio} la lleva a ${corto(s.central)}, a ${f2(s.precio_central)} ${u}, serían ${f0(n * s.precio_central)} pesos antes de flete, merma y empaque.`);
  voz.push(`${inicio} la lleva a ${corto(s.central)}, a ${hablarPesos(s.precio_central)} ${u}, serían ${f0(n * s.precio_central)} pesos antes de flete, merma y empaque.`);
  return { texto: partes.join(" "), voz: voz.join(" ") };
}

// "a nueve cincuenta", "a 9 50", "nueve con cincuenta" → 9.50 (en el paso del precio).
const PALABRA_NUM = (w) => (w in UNIDADES ? UNIDADES[w] : /^\d+$/.test(w) ? Number(w) : null);
export function precioHablado(n) {
  const t = normalizar(n).replace(/\b(a|en|pesos?|el kilo|por kilo)\b/g, " ").replace(/\s+/g, " ").trim();
  const m = t.match(/^(\S+)\s+(?:con\s+)?(\S+(?:\s+y\s+\S+)?)$/);
  if (!m) return null;
  const e = PALABRA_NUM(m[1]);
  const c = m[2].split(/\s+y\s+/).map(PALABRA_NUM);
  if (e === null || c.some((x) => x === null)) return null;
  const cent = c.reduce((a, x) => a + x, 0);
  return e >= 1 && e <= 999 && cent >= 10 && cent <= 99 ? e + cent / 100 : null;
}

// "Tengo 2 t de papaya, ¿cuánto me queda si el flete cuesta 3000?": la cuenta, sin abrir el registro de venta.
export function cuentaVenta(D, est, { fruta, kg, piezas, precio, flete = 0, merma = 0, central = null }) {
  const n0 = kg || piezas;
  // Merma dicha ("la merma es de 4 %"): se descuenta de lo que se cobra; si no la dijo, se avisa que falta.
  const n = merma > 0 && merma < 100 ? n0 * (1 - merma / 100) : n0;
  const u = piezas ? "la pieza" : "el kilo";
  const cant = kg ? (kg === 1000 ? "1 tonelada" : kg >= 1000 ? `${f2(kg / 1000).replace(/\.00$/, "")} toneladas` : `${f0(kg)} kilos`) : `${f0(piezas)} piezas`;
  const conMerma = n !== n0 ? ` y ${f0(merma)} % de merma (se cobran ${f0(n)} ${piezas ? "piezas" : "kilos"})` : "";
  const aviso = n !== n0 ? "Todavía falta descontar el empaque." : "Todavía falta descontar la merma (suele ser de 2 a 5 %) y el empaque.";
  const menosFlete = flete ? `, menos ${f0(flete)} pesos de flete` : "";
  if (precio) {
    const bruto = n * precio, queda = bruto - flete;
    const t = `Con ${cant} a ${f2(precio)} ${u}${conMerma}: ingreso bruto de ${f0(bruto)} pesos${menosFlete}, le quedan ${f0(queda)} pesos. ${aviso}`;
    return { texto: t, voz: `Con ${cant} a ${hablarPesos(precio)} ${u}${conMerma ? ` y ${f0(merma)} por ciento de merma` : ""}: ingreso bruto de ${f0(bruto)} pesos${menosFlete}, le quedan ${f0(queda)} pesos. ${aviso.replace(" (suele ser de 2 a 5 %)", "")}` };
  }
  // Si nombró una central ("¿cuánto me darían en Morelia?"), la cuenta es con esa central.
  const s = sugerirPrecio(D, est, { fruta, kg, piezas, entrega: "huerta", municipio: (est.perfil || {}).municipio, ...(central ? { central } : {}) });
  if (!s) return { texto: `Todavía no tengo el precio de hoy ${delFruta(D, fruta)} para hacer la cuenta.` };
  const partes = [], voz = [];
  if (s.huerta) {
    partes.push(`Si se la compran en huerta, le darían entre ${f0(n * s.huerta[0])} y ${f0(n * s.huerta[1])} pesos (de ${f2(s.huerta[0])} a ${f2(s.huerta[1])} ${u}); ahí el flete lo paga el comprador.`);
    voz.push(`Si se la compran en huerta, le darían entre ${f0(n * s.huerta[0])} y ${f0(n * s.huerta[1])} pesos, de ${hablarPesos(s.huerta[0])} a ${hablarPesos(s.huerta[1])} ${u}.`);
  }
  partes.push(`Si la lleva a ${corto(s.central)}, a ${f2(s.precio_central)} ${u}, son ${f0(n * s.precio_central)} pesos${menosFlete}: le quedan ${f0(n * s.precio_central - flete)} pesos.`);
  voz.push(`Si la lleva a ${corto(s.central)}, a ${hablarPesos(s.precio_central)} ${u}, son ${f0(n * s.precio_central)} pesos${menosFlete}: le quedan ${f0(n * s.precio_central - flete)} pesos.`);
  // Huerta o central: con el flete dicho, cuál deja más (la central contra el rango de la huerta).
  let veredicto = "";
  if (s.huerta && flete) {
    const queda = n * s.precio_central - flete, minH = n * s.huerta[0], maxH = n * s.huerta[1];
    const equilibrio = queda / n;
    veredicto = queda > maxH ? ` **Le conviene llevarla a ${corto(s.central)}**: aun pagando el flete le quedan más que lo más alto que suele pagarse en huerta.`
      : queda < minH ? " **Le conviene venderla en huerta**: el flete se come la diferencia."
      : ` **Depende de lo que le ofrezcan en huerta**: si le pagan más de ${f2(equilibrio)} el kilo, véndala en huerta; si no, llévela.`;
    partes.push(veredicto.trim());
  }
  // Voz corta propia: lo esencial de las dos partes (la voz larga se cortaba por el tope de largo).
  const ciudad = (String(s.central).match(/de ([A-ZÁÉÍÓÚÑ][\wáéíóúñ. ]+)$/) || [])[1] || corto(s.central);
  const vozCorta = `${s.huerta ? `En huerta le darían entre ${f0(n * s.huerta[0])} y ${f0(n * s.huerta[1])} pesos; ` : ""}en ${ciudad} ${flete ? `le quedan ${f0(n * s.precio_central - flete)} pesos después del flete` : `serían ${f0(n * s.precio_central)} pesos`}. Falta descontar merma y empaque.`;
  void voz;
  const vozBase = vozCorta.charAt(0).toUpperCase() + vozCorta.slice(1);
  const vozFinal = veredicto ? `${vozBase} ${veredicto.replace(/\*\*/g, "").replace(/: .*$/, ".").trim()}` : vozBase;
  return { texto: `Con ${cant}: ${partes.join(" ")} ${aviso}`, voz: vozFinal };
}

// La pregunta del paso en que va el registro de la oferta (para retomarlo después de contestar otra cosa).
export function preguntaPendiente(D, est) {
  return est.flujo && est.flujo.tipo === "oferta" ? pedir(D, est, est.flujo.paso || siguientePaso(est.flujo.borrador || {})) : { texto: "" };
}
const sigamos = (q) => ({ ...q, texto: `Sigamos con su oferta: ${q.texto}`, voz: `Sigamos con su oferta. ${q.voz || q.texto}` });

// Inglés básico: "How much is lime today?", "I want to sell 5 tons of papaya", "who buys mango?" → se contesta en español.
const FRUTA_INGLES = { lime: "limon", limes: "limon", lemon: "limon", lemons: "limon", papaya: "papaya", papayas: "papaya", mango: "mango", mangoes: "mango", mangos: "mango",
  coconut: "coco", coconuts: "coco", avocado: "aguacate", avocados: "aguacate", watermelon: "sandia", watermelons: "sandia", guava: "guayaba", guavas: "guayaba", banana: "platano", bananas: "platano",
  tamarind: "tamarindo", soursop: "guanabana", apple: "manzana", apples: "manzana", orange: "naranja", oranges: "naranja", strawberry: "fresa", strawberries: "fresa", grape: "uva", grapes: "uva", pear: "pera", pears: "pera", pineapple: "pina", pineapples: "pina",
  peach: "durazno", peaches: "durazno", plum: "ciruela", plums: "ciruela", cherry: "cereza", cherries: "cereza", kiwi: "kiwi", kiwis: "kiwi", kiwifruit: "kiwi",
  pomegranate: "granada", pomegranates: "granada", fig: "higo", figs: "higo", blackberry: "zarzamora", blackberries: "zarzamora", raspberry: "frambuesa", raspberries: "frambuesa",
  blueberry: "arandano", blueberries: "arandano", melon: "melon", melons: "melon", cantaloupe: "melon", grapefruit: "toronja", grapefruits: "toronja",
  tangerine: "mandarina", tangerines: "mandarina", mandarin: "mandarina", mandarins: "mandarina", apricot: "chabacano", apricots: "chabacano", lychee: "litchi", lychees: "litchi",
  mangosteen: "mangostan", dragonfruit: "pitahaya", starfruit: "carambola", jackfruit: "jaca", quince: "membrillo", persimmon: "caqui", persimmons: "caqui", loquat: "nispero",
  sapodilla: "chicozapote", cherimoya: "chirimoya", rambutan: "rambutan", noni: "noni" };
// Francés, portugués, italiano, alemán y japonés: lo básico (fruta + precio o vender) se pasa a español.
const FRUTA_OTRAS = { citron: "limon", citrons: "limon", "citron vert": "limon", papaye: "papaya", mangue: "mango", mangues: "mango", avocat: "aguacate", avocats: "aguacate", "noix de coco": "coco", banane: "platano", bananes: "platano", pasteque: "sandia", goyave: "guayaba",
  limao: "limon", limoes: "limon", mamao: "papaya", manga: "mango", abacate: "aguacate", melancia: "sandia", goiaba: "guayaba",
  limone: "limon", limoni: "limon", papaia: "papaya", anguria: "sandia", cocco: "coco", guaiava: "guayaba",
  zitrone: "limon", zitronen: "limon", limette: "limon", limetten: "limon", kokosnuss: "coco", wassermelone: "sandia", guave: "guayaba", avocado: "aguacate", avocados: "aguacate",
  "レモン": "limon", "ライム": "limon", "パパイヤ": "papaya", "マンゴー": "mango", "アボカド": "aguacate", "ココナッツ": "coco", "バナナ": "platano", "スイカ": "sandia" };
export function deOtroIdioma(texto, base = null) {
  const t = String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const fruta = Object.keys(FRUTA_OTRAS).sort((a, b) => b.length - a.length).map((k) => (/^[a-z ]+$/.test(k) ? new RegExp(`\\b${k}\\b`).test(t) : t.includes(k)) && FRUTA_OTRAS[k]).find(Boolean)
    || (base && /\b(prix|combien|quanto|preco|prezzo|kostet|preis|wie viel|wieviel)\b/.test(t) ? frutasNombradas(base, normalizar(texto))[0] : null);
  if (!fruta) return null;
  const vende = /\b(vendre|vends|vender|quero vender|vendere|vendo|verkaufen|verkaufe)\b|売/.test(t);
  if (/\b(acheter|achete|comprar|quero comprar|comprare|kaufen|kaufe)\b|買/.test(t)) return `quiero comprar ${fruta}`;
  const precio = /\b(prix|combien|coute|quanto|preco|custa|prezzo|costa|kostet|preis|wie viel|wieviel)\b|値段|いくら|価格/.test(t);
  const num = t.match(/(\d+(?:\.\d+)?)\s*(toneladas?|tonnes?|tonnellate|tonnen|t|kg|kilos?)?/);
  if (vende) return `quiero vender ${num ? `${num[1]} ${num[2] && /^k/.test(num[2]) ? "kilos" : "toneladas"} de ` : ""}${fruta}`;
  if (precio || t.split(/\s+/).length <= 4) return `precio del ${fruta}`;
  return null;
}
export function deIngles(texto, frutaPlatica = null) {
  const t = String(texto || "").toLowerCase();
  const palabras = t.match(/[a-z]+/g) || [];
  const fruta = palabras.map((w) => FRUTA_INGLES[w]).find(Boolean);
  if (!fruta && frutaPlatica && /\b(price|prices|how much|cost)\b/.test(t) && !/[áéíóúñ]/.test(t)) return `precio del ${frutaPlatica}`;
  if (!fruta || !/\b(price|prices|how much|cost|sell|selling|buyer|buyers|buy|buys)\b/.test(t)) return null;
  const num = t.match(/(\d+(?:\.\d+)?)\s*(tons?|tonnes?|kilos?|kg|boxes|pieces)?/);
  const unidad = num && num[2] ? (/^ton/.test(num[2]) ? "toneladas" : /^(kilo|kg)/.test(num[2]) ? "kilos" : /^box/.test(num[2]) ? "cajas" : "piezas") : "";
  const lugarEn = (t.match(/\b(?:in|at)\s+(new york|los angeles|tokyo|paris|london|madrid|guadalajara|monterrey|mexico city|colima|morelia)\b/) || [])[1];
  const sufijo = lugarEn ? ` en ${lugarEn.replace("tokyo", "tokio").replace("mexico city", "la ciudad de mexico").replace("london", "londres")}` : "";
  if (/\b(buy|buying)\b/.test(t) && !/\b(who|buyer)\b/.test(t)) return `quiero comprar ${fruta}`;
  if (/\b(sell|selling)\b/.test(t)) return `quiero vender ${num ? `${num[1]} ${unidad || "toneladas"} de ` : ""}${fruta}`;
  if (/\b(buyer|buyers|buy|buys)\b/.test(t) && !/\bhow much\b/.test(t)) return `quien compra ${fruta}`;
  return `precio del ${fruta}${sufijo}`;
}

// Memoria corta de la plática: la fruta de la que habla, la anterior ("¿y el otro?") y lo último que preguntó.
export function recordarFruta(est, fruta) {
  if (!fruta) return;
  if (est.fruta && est.fruta !== fruta) est.frutaAnterior = est.fruta;
  est.fruta = fruta;
}
const FRASE_INTENCION = { tendencia_diaria: "como ha ido el precio de", precio_hoy: "precio de", compradores: "compradores de", demanda: "hay compradores de" };
// Una frase que el motor entiende para repetir una intención con otra fruta ("vendo o espero" + "mango").
export function fraseIntencion(D, it, fruta) {
  const claves = (INTENCIONES.find(([k]) => k === it) || [])[1];
  return `${FRASE_INTENCION[it] || (claves ? claves[0] : "precio de")} ${nombreFruta(D, fruta).toLowerCase()}`;
}
const INTENCIONES_POR_FRUTA = ["precio_hoy", "tendencia_diaria", "vender_o_esperar", "pronostico", "temporada", "mejor_central", "compradores", "caro_barato", "exportar",
  "ingreso_ha", "demanda", "clima", "riesgo", "margen", "historia", "competencia", "produccion"];
const VAGO_SOLO = /^(y|y que|y entonces|entonces|y luego|y que mas|que mas|y ahora|y bueno|aja|y pues|mmm+|y eso|y que paso)$/;
const VAGO_OTRO = /^(y )?(el|la|los|las|del|de la|por el|por la|cambialo por el|cambiala por la) (otro|otra|otros|otras|anterior|de antes)( fruta| producto)?( que te dije| que le dije| de antes)?$/;
const VAGO_ALLA = /^(y )?((cuanto|a como) (cuesta|esta|vale|pagan|se paga) )?(alla|aya|ahi|en ese lugar|en esa ciudad|en esa central|en la que te dije( antes)?|en la de antes|en la anterior|en la otra central)$/;
const VAGO_AQUI = /^(y )?((cuanto|a como) (cuesta|esta|vale|pagan|se paga) )?(aqui|aca|aki|por aqui|cerca de mi|en mi zona)$/;
const VAGO_AYER = /^((y|y el|y la|el|la) (de|del|precio de) (ayer|antier|anteayer)|(y )?(ayer|antier|anteayer)|(y )?(como|a como) (estaba|estuvo) ayer)$/;
// ¿Es un mensaje que solo se entiende con la plática ("¿y?", "¿y el otro?", "el de ayer", "¿y en Guadalajara?", "¿y el mango?")?
export function esVago(texto) {
  const n = normalizar(texto);
  return VAGO_SOLO.test(n) || VAGO_OTRO.test(n) || VAGO_AYER.test(n) || VAGO_ALLA.test(n) || VAGO_AQUI.test(n) || /^(y |ahora |mejor |y ahora |entonces |o sea )?(en|a|para|pa) [a-z]/.test(n) || /^y (el |la |los |las |de |del |de la )?[a-z]+$/.test(n);
}
function respuestaVaga(D, est, texto, ex, n, ahora) {
  const it0 = intencion(texto);
  const ult = INTENCIONES_POR_FRUTA.includes(est.ultimaIntencion) ? est.ultimaIntencion : "precio_hoy";
  const fruta = ex.fruta || est.fruta;
  if (VAGO_SOLO.test(n)) {
    if (!est.fruta) return [{ texto: "¿Qué quiere saber? Le digo el precio de hoy, si conviene vender o esperar, a qué central mandar o quién compra.", voz: "¿Qué quiere saber? Precio, si conviene vender o esperar, o quién compra.", botones: menu(D, est) }];
    const nom = nombreFruta(D, est.fruta);
    const del = articulo(D, est.fruta).replace(/^el /, "del ").replace(/^la /, "de la ");
    return [{ texto: `¿Qué más quiere saber ${del}?`, voz: `¿Qué más quiere saber ${del}?`,
      botones: [{ texto: "Precio de hoy", enviar: `precio ${nom}` }, { texto: "¿Vendo o espero?", enviar: `vendo o espero ${nom}` }, { texto: "¿Qué central conviene?", enviar: `que central me conviene ${nom}` },
        { texto: "Compradores", enviar: `compradores ${nom}` }, { texto: "Quiero vender", enviar: `quiero vender ${nom}` }] }];
  }
  if (VAGO_OTRO.test(n)) {
    const otra = est.frutaAnterior && est.frutaAnterior !== est.fruta ? est.frutaAnterior : null;
    if (!otra) return [{ texto: "¿De cuál otra fruta?", voz: "¿De cuál otra fruta?", botones: D.base.frutas.filter((f) => f.clave !== est.fruta).map((f) => ({ texto: f.nombre, enviar: fraseIntencion(D, ult, f.clave) })) }];
    return responder(D, est, fraseIntencion(D, ult, otra), ahora);
  }
  if (VAGO_AYER.test(n) || (/\b(ayer|antier|anteayer)\b/.test(n) && it0 === "precio_hoy" && !ex.kg)) {
    if (!fruta) return [preguntarFruta(D, "Le muestro el último precio publicado.")];
    const F = datosFruta(D, fruta) || {};
    recordarFruta(est, fruta);
    if (Object.keys(F.diario || {}).length) { est.ultimaIntencion = "tendencia_diaria"; return [tendenciaDiaria(D, est, fruta, "ayer")]; }
    const f0h = ((F.hoy || [])[0] || {}).fecha;
    const t = `De ${articulo(D, fruta)} el SNIIM no publica precio todos los días en las centrales que sigo: le muestro los del último día publicado${f0h ? ` (${fechaLarga(f0h)})` : ""}.`;
    recordarFruta(est, fruta); est.ultimaIntencion = "precio_hoy";
    return [{ texto: t, voz: t }, precioHoy(D, est, fruta)];
  }
  if (/^(y |ahora |mejor |y ahora |entonces )?(en|a) /.test(n) && ex.municipio && !ex.central && est.ultimaIntencion === "precio_hoy" && fruta) {
    const m = D.base.municipios.find((x) => x.cve === ex.municipio_cve) || {};
    const F = datosFruta(D, fruta) || {};
    const cerca = (F.hoy || []).map((h) => { const c = D.base.centrales.find((k) => k.id === String(h.central)); return { ...h, d: c && m.lat != null ? distanciaKm(m.lat, m.lon, c.lat, c.lon) : null }; }).filter((h) => h.d != null).sort((a, b) => a.d - b.d)[0];
    const t = `En ${ex.municipio} no hay una central de abasto que publique precios.${cerca ? ` La más cercana con precio ${delFruta(D, fruta)} hoy es ${corto(cerca.nombre)} (a unos ${f0(cerca.d)} km): **${f2(cerca.precio)} ${cerca.unidad}**.` : ""}`;
    return [{ texto: t, voz: t.replace(/\*\*/g, ""), botones: [{ texto: `Soy de ${ex.municipio}`, enviar: `soy de ${ex.municipio}` }] }];
  }
  if (VAGO_AQUI.test(n)) {
    if (!fruta) return [preguntarFruta(D)];
    recordarFruta(est, fruta); est.ultimaIntencion = "precio_hoy";
    return [precioHoy(D, est, fruta)]; // las centrales más cercanas a su municipio
  }
  if (VAGO_ALLA.test(n)) {
    if (!est.ultimaCentral) return [{ texto: "¿Dónde es «allá»? Dígame la ciudad (por ejemplo Guadalajara, Morelia o la Ciudad de México).", voz: "¿Dónde es allá? Dígame la ciudad." }];
    if (!fruta) return [preguntarFruta(D)];
    return [precioEnCentral(D, est, fruta, est.ultimaCentral)];
  }
  if (ex.central && (!it0 || it0 === "precio_hoy") && !ex.kg && !ex.cajas && !ex.piezas) {
    const c = D.base.centrales.find((x) => x.id === String(ex.central));
    const ciudad = c ? c.ciudad.split(",")[0] : "esa ciudad";
    if (!fruta) return [{ texto: `¿De qué fruta quiere el precio en ${ciudad}?`, voz: `¿De qué fruta quiere el precio en ${ciudad}?`, botones: D.base.frutas.map((f) => ({ texto: f.nombre, enviar: `precio de ${f.nombre.toLowerCase()} en ${ciudad}` })) }];
    recordarFruta(est, fruta); est.ultimaIntencion = "precio_hoy";
    return [precioEnCentral(D, est, fruta, ex.central)];
  }
  if (/^y\b/.test(n) && ex.fruta && !it0 && !ex.kg && !ex.cajas && !ex.piezas && ex.precio === undefined) return responder(D, est, fraseIntencion(D, ult, ex.fruta), ahora);
  return null;
}

// En respuestas de varias frutas, cada una lleva el nombre de su fruta si no lo dice ("Mango: no hay pronóstico…").
function conEtiqueta(D, fruta, msgs) {
  const nom = nombreFruta(D, fruta);
  if (!msgs.length || normalizar(msgs[0].texto || "").includes(normalizar(nom))) return msgs;
  const [m0, ...resto] = msgs;
  return [{ ...m0, texto: `**${nom}:** ${String(m0.texto || "").replace(/^\*\*(.*?)\*\*/, "$1")}`, voz: `${nom}: ${m0.voz || paraVoz(m0)}` }, ...resto];
}

// "¿A cómo está el limón? ¿Y quién compra papaya?": varias preguntas, cada una con su fruta (o la de la anterior).
// Devuelve las partes [{ it, fruta }] si son al menos dos distintas; si no, null.
export function partesDePregunta(D, texto) {
  const crudo = String(texto || "");
  if (crudo.length > 400) return null;
  const trozos = crudo.split(/[?¿;!]+|\.\s+|\n+/).flatMap((t) => normalizar(t).split(/\s+(?:y|e|tambien|ademas)\s+(?=(?:a como|cuanto|quien|quienes|que|donde|vendo|me conviene|conviene|cuando|como)\b)/)).map((t) => t.trim()).filter(Boolean);
  if (trozos.length < 2) return null;
  if (CORRIGE_FRUTA.test(normalizar(crudo))) return null; // "primero dije limón pero en realidad es lima": es una sola fruta
  const partes = [];
  let previa = null;
  for (const t of trozos) {
    const it = intencion(t);
    const fs = frutasNombradas(D.base, numerosALetra(t));
    if (it === "vender" || /\d/.test(t) && /\b(tengo|vendo)\b/.test(t)) return null;
    if (!it && !fs.length) continue;
    const intent = it && INTENCIONES_POR_FRUTA.includes(it) ? it : !it && previa ? previa.it : it || "precio_hoy";
    if (!INTENCIONES_POR_FRUTA.includes(intent)) continue;
    const frutas = fs.length ? fs : previa ? [previa.fruta] : [];
    for (const f of frutas.slice(0, 3)) { const p = { it: intent, fruta: f }; partes.push(p); previa = p; }
  }
  const unicas = partes.filter((p, i) => partes.findIndex((q) => q.it === p.it && q.fruta === p.fruta) === i).slice(0, 4);
  return unicas.length >= 2 && new Set(unicas.map((p) => p.fruta)).size >= 2 ? unicas : null;
}

// ---------------------------------------------------------------- QA adversarial: perfil, negocio, cuentas con memoria, rechazos
// Lo que el productor pregunta de sí mismo: se contesta con lo que dijo, y se dice claro lo que nunca dio.
export function preguntaPerfil(D, est, n) {
  // "¿cómo me llamo y dónde está mi rancho?": se contesta cada parte
  const partes = n.split(/\s+y\s+(?=(?:como|donde|de donde|que|cual)\b)/);
  if (partes.length > 1) { const rs = partes.map((x) => preguntaPerfil1(D, est, x)).filter(Boolean); if (rs.length) return rs.join(" "); }
  return preguntaPerfil1(D, est, n);
}
function preguntaPerfil1(D, est, n) {
  const p = est.perfil || {};
  const no = (x) => `No me ha dicho ${x}.`;
  if (/\b(como me llamo|cual es mi nombre|sabes mi nombre|sabe mi nombre|mi nombre cual es)\b/.test(n)) return p.nombre ? `Usted se llama ${p.nombre}.` : no("su nombre");
  if (/\b(de donde soy|donde vivo|cual es mi (ciudad|municipio)|donde esta mi (huerta|rancho|parcela)|en que municipio estoy)\b/.test(n)) return p.municipio ? `Usted es de ${p.municipio}, ${p.estado || "Colima"}.` : p.estado ? `Usted es de ${p.estado}.` : no("de dónde es");
  if (/\b(que siembro|que cultivo|cuales son mis cultivos|que tengo sembrado)\b/.test(n)) return p.cultivos && p.cultivos.length ? `Usted siembra ${p.cultivos.map((c) => nombreFruta(D, c).toLowerCase()).join(" y ")}.` : no("qué siembra");
  if (/\b(como se llama mi (tienda|negocio|fruteria|bodega|empresa)|nombre de mi (tienda|negocio|fruteria|bodega|empresa))\b/.test(n)) return p.negocio ? `Su negocio se llama ${p.negocio}.` : no("el nombre de su negocio");
  if (/\b(donde esta mi (tienda|negocio|fruteria|bodega|empresa))\b/.test(n)) return p.negocio && p.negocio_lugar ? `${p.negocio} está en ${p.negocio_lugar}.` : p.negocio ? `No me dijo dónde está ${p.negocio}.` : no("dónde está su negocio");
  if (/\b(cual es mi (telefono|numero|celular|correo)|mi (telefono|numero|celular|correo) cual es|sabes mi (telefono|numero|correo))\b/.test(n)) return no("su teléfono ni su correo (y no hace falta: sus datos se quedan en este teléfono)");
  return null;
}
// "Tengo una tienda que se llama Frutas El Paraíso en Tecomán", "ahora se llama Frutas La Gloria".
function negocioDicho(texto) {
  const t = String(texto || "").replace(/[.!]+$/, "");
  const m = t.match(/\b(?:tengo una|tengo un|mi)\s+(?:tienda|fruter[ií]a|negocio|bodega|empresa|local)\s+(?:que\s+)?(?:se llama|llamad[ao]|de nombre|es)\s+(.+?)(?:\s+en\s+([A-ZÁÉÍÓÚÑ][\wáéíóúñ ]{2,40}))?\s*$/i)
    || t.match(/^(?:ahora|ya)\s+(?:mi\s+(?:tienda|fruter[ií]a|negocio)\s+)?se llama\s+(.+?)\s*$/i)
    || t.match(/\ble cambi[eé] el nombre a\s+(.+?)\s*$/i);
  if (!m) return null;
  const nombre = m[1].replace(/[<>{}|$]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
  return nombre.length >= 2 ? { nombre, lugar: m[2] ? m[2].trim() : null } : null;
}
// El precio que dice el productor ("el precio del limón es de 20 pesos", "quise decir 250"): se recuerda y se compara.
export function precioDichoDe(texto, ex, n) {
  if (est_dummy(n)) return null;
  const m = n.match(/^(?:y\s+)?(?:el\s+|mi\s+)?precio\s+(?:de[l]?\s+(?:la\s+|el\s+)?[a-z]+\s+)?(?:ahora\s+)?(?:es|seria|sera|queda)\s+(?:de\s+)?\$?(\d+(?:\.\d+)?)/) || n.match(/(?:^|\s)(?:yo\s+)?(?:lo|la|los|las)\s+(?:vendo|doy|dejo)\s+a\s+\$?(\d+(?:\.\d+)?)/) || n.match(/\bvendo\s+(?:el|la)\s+[a-z]+\s+a\s+\$?(\d+(?:\.\d+)?)\s*(?:pesos)?(?:\s*(?:el|por)\s*kilo(?:gramo)?)?$/);
  return m ? Number(m[1]) : null;
}
const est_dummy = () => false;
// Un precio propio muy por encima del mayoreo no se celebra como "buena oferta": se avisa que casi nadie lo pagaría.
function evaluarConAviso(D, est, fruta, precio) {
  const ev = evaluarPropuesta(D, est, { fruta, entrega: "huerta", municipio: (est.perfil || {}).municipio }, precio);
  const s = sugerirPrecio(D, est, { fruta, entrega: "huerta", municipio: (est.perfil || {}).municipio });
  if (s && s.precio_central && precio > 2 * s.precio_central) {
    const t = `Ojo: ${f2(precio)} pesos el kilo es mucho más de lo que se paga hoy de mayoreo en ${corto(s.central)} (${f2(s.precio_central)}). A ese precio casi nadie se lo va a comprar.`;
    return { texto: t, voz: t, fuente: "SNIIM" };
  }
  return ev;
}
function recordarPrecioDicho(D, est, fruta, precio) {
  est.perfil = est.perfil || {};
  const ps = { ...(est.perfil.precios || {}) };
  const antes = ps[fruta];
  ps[fruta] = precio;
  est.perfil.precios = ps;
  est.perfil.preciosAnteriores = { ...(est.perfil.preciosAnteriores || {}), ...(antes !== undefined && antes !== precio ? { [fruta]: antes } : {}) };
  est.ultimoPrecioDicho = { fruta, precio };
  return antes;
}
// Carrito de compra o venta con varios productos: "compré 5 kg de manzana a 20", "agrega 3 kg de plátano a 15",
// "en realidad el plátano cuesta 25", "descuéntame 10 pesos", "agrega IVA del 16 %", "cambia el precio de la manzana a 30".
function nombreProducto(D, ex, n) {
  if (ex.fruta) return nombreFruta(D, ex.fruta).toLowerCase();
  const o = n.match(OTRAS_FRUTAS);
  return o ? o[1].replace(/s$/, "") : null;
}
function cuentaCarrito(D, c) {
  const lineas = c.items.map((it) => `• ${String(it.kg).replace(/\.0+$/, "")} kg de ${it.nombre} × ${f2(it.precio)} = ${f2(it.kg * it.precio)} pesos`);
  const sub = c.items.reduce((a, it) => a + it.kg * it.precio, 0);
  let total = sub;
  const extra = [];
  if (c.descuento) { total -= c.descuento; extra.push(`Descuento: −${f2(c.descuento)} pesos`); }
  if (c.descuentoPct) { const d = total * c.descuentoPct / 100; total -= d; extra.push(`Descuento ${f0(c.descuentoPct)} %: −${f2(d)} pesos`); }
  if (c.iva) { const i = total * c.iva / 100; total += i; extra.push(`IVA ${f0(c.iva)} %: +${f2(i)} pesos (ojo: la fruta fresca normalmente va con IVA de 0 %)`); }
  const t = `${lineas.join("\n")}\nSubtotal: ${f2(sub)} pesos${extra.length ? `\n${extra.join("\n")}` : ""}\n**Total: ${f2(total)} pesos**`;
  return { texto: t, voz: `El total es de ${f2(total)} pesos.`, total };
}
function carrito(D, est, texto, ex, n) {
  const c = est.carrito;
  const agrega = /^(compre|compré|agrega|agregale|agregue|anade|añade|suma|sumale|y )\b|\b(compre|compré)\b/.test(n);
  const cantidadYPrecio = (ex.kg !== undefined) && (ex.precio !== undefined);
  if (!c && !(agrega && cantidadYPrecio && /\b(compre|agrega|anade|suma)\b/.test(n))) return null;
  const nuevo = c ? { ...c, items: c.items.map((x) => ({ ...x })) } : { items: [] };
  const msgs = [];
  const nom = nombreProducto(D, ex, n);
  if (agrega && cantidadYPrecio) {
    const i = nuevo.items.findIndex((x) => x.nombre === nom);
    if (i >= 0) nuevo.items[i] = { nombre: nom || "producto", kg: ex.kg, precio: ex.precio }; else nuevo.items.push({ nombre: nom || "producto", kg: ex.kg, precio: ex.precio });
  } else if (c) {
    const cambiaPrecio = n.match(/\b(?:cuesta|cuestan|vale|valen|es a|son a|precio (?:de la |del |de )?[a-z]* ?a|a)\s+\$?(\d+(?:\.\d+)?)\b/);
    const descPesos = n.match(/\b(?:descuentame|descuenta|descuentale|quitale|rebaja|rebajame|menos)\s+\$?(\d+(?:\.\d+)?)\s*(pesos|%|por ciento)?/);
    const iva = n.match(/\biva\b(?:\D{0,10}(\d+(?:\.\d+)?)\s*%?)?/);
    if (iva && /\b(agrega|suma|mas|con|ponle|incluye|anade)\b/.test(n)) nuevo.iva = Number(iva[1] || 16);
    else if (descPesos) { if (/%|por ciento/.test(descPesos[2] || "")) nuevo.descuentoPct = Number(descPesos[1]); else nuevo.descuento = Number(descPesos[1]); }
    else if (cambiaPrecio && (nom || nuevo.items.length === 1)) {
      const i = nom ? nuevo.items.findIndex((x) => x.nombre === nom) : 0;
      if (i < 0) return null;
      msgs.push(`Cambié el precio ${nom ? `de ${nom} ` : ""}a ${f2(Number(cambiaPrecio[1]))} pesos.`);
      nuevo.items[i].precio = Number(cambiaPrecio[1]);
    } else if ((ex.kg !== undefined) && nom) {
      const i = nuevo.items.findIndex((x) => x.nombre === nom);
      if (i < 0) return null;
      nuevo.items[i].kg = ex.kg;
    } else if (/\b(borra|olvida|cancela) (la )?cuenta\b/.test(n)) { delete est.carrito; return [{ texto: "Listo, borré la cuenta.", voz: "Listo, borré la cuenta." }]; }
    else return null;
  }
  est.carrito = nuevo;
  const r = cuentaCarrito(D, nuevo);
  return [...(msgs.length ? [{ texto: msgs.join(" "), voz: msgs.join(" ") }] : []), { texto: r.texto, voz: r.voz }];
}

// Cuentas que se van ajustando: "¿y si me descuentan 10 %?", "¿más IVA?", "¿y 750 kilos?", "ahora a 15", "¿en libras?".
function seguirCuenta(D, est, texto, ex, n0) {
  const n = numerosALetra(n0); // "5 mil" = 5000 (antes el flete de 5 mil se contaba como 5 pesos)
  const c = est.ultimaCuenta;
  if (!c) return null;
  if (ex.fruta && ex.fruta !== c.fruta) return null;
  const nueva = { ...c };
  const msgs = [];
  if (/\b(cuanto es el kilo|cuanto (es|sale|queda) (por|el) kilo|precio por kilo|y el kilo)\b/.test(n) && c.precio) { const t = `Son ${f2(c.precio)} pesos el kilo.`; return [{ texto: t, voz: t }]; }
  if (/\b(la tonelada|por tonelada|cada tonelada|y la ton)\b/.test(n) && c.precio && !ex.kg) { const t = `Son ${f0(c.precio * 1000)} pesos la tonelada (${f2(c.precio)} el kilo).`; return [{ texto: t, voz: t }]; }
  if (/\b(en|a|cuantas?) (libras?|lbs?)\b/.test(n)) {
    const kg = c.kg || 0;
    const t = kg ? `${f0(kg)} kilos son unas ${f0(kg * 2.20462)} libras (1 kilo = 2.2046 libras).` : "Dígame cuántos kilos son y se lo paso a libras.";
    return [{ texto: t, voz: t }];
  }
  if (ex.moneda || /\b(dolares?|euros?|yenes?)\b/.test(n)) {
    const fx = tipoCambio(D);
    const m = ex.moneda || (/\beuros?\b/.test(n) ? "euros" : /\byen/.test(n) ? "yenes" : "dólares");
    if (!fx || !esDolar(m)) { const t = sinTipoCambio(m); return [{ texto: t, voz: t }]; }
    const bruto = (c.kg || c.piezas || 0) * (c.precio || 0);
    const queda = bruto - (c.flete || 0);
    const t = bruto ? `${f0(queda)} pesos son unos ${f0(queda / fx.usd_mxn)} dólares (${fx.nota}).` : `Con el ${fx.nota}, un dólar son ${f2(fx.usd_mxn)} pesos.`;
    return [{ texto: t, voz: t.replace(/ \(.*\)/, "") }];
  }
  if (/\biva\b/.test(n)) {
    const bruto = (c.kg || c.piezas || 0) * (nueva.precio || 0);
    const t = "La fruta fresca, sin industrializar, se vende con IVA de 0 % (Ley del IVA, artículo 2-A), así que normalmente no se le suma." +
      (bruto ? ` Si aun así lo quiere sumar al 16 %: ${f0(bruto)} más ${f0(bruto * 0.16)} de IVA son ${f0(bruto * 1.16)} pesos.` : "") + " Para facturar, consulte a su contador.";
    return [{ texto: t, voz: "La fruta fresca se vende con IVA de cero por ciento; normalmente no se le suma." }];
  }
  const desc = n.match(/\b(?:descuent\w*|bajan|quitan|rebajan|rebaja|comision)\b\D{0,12}(\d+(?:\.\d+)?)\s*(?:%|por ciento|porciento)|(\d+(?:\.\d+)?)\s*(?:%|por ciento) de (?:descuento|comision)/);
  if (desc && nueva.precio) { const pct = Number(desc[1] || desc[2]); if (pct > 0 && pct < 100) { nueva.precio = Math.round(nueva.precio * (1 - pct / 100) * 100) / 100; msgs.push(`Con ${f0(pct)} % ${/comision/.test(n) ? "de comisión" : "de descuento"}, el precio queda en ${f2(nueva.precio)} el kilo.`); } }
  const fl = n.match(/\b(?:flete|fletes|transporte|acarreo)\b\D{0,15}?(-?\s*\d+(?:\.\d+)?)/) || n.match(/(-?\s*\d+(?:\.\d+)?)\s*(?:pesos\s*)?(?:de|del|en|por)\s*(?:flete|fletes|transporte|acarreo)\b/);
  if (fl) { const v = Number(fl[1].replace(/\s/g, "")); if (v < 0) return [{ texto: "El flete no puede ser negativo. Dígame cuánto le cobran de flete, en pesos.", voz: "El flete no puede ser negativo." }]; nueva.flete = v; }
  const pr = n.match(/^(?:y\s+)?(?:si\s+)?(?:ahora|mejor|y si es|que sea|si fuera|y si fuera)?\s*a\s+\$?(\d+(?:\.\d+)?)\s*(?:pesos)?(?:\s*(?:el|por)\s*kilo)?$/);
  if (pr) nueva.precio = Number(pr[1]);
  if ((ex.kg || ex.piezas) && /^(y|y si son|si son|y con|con|y para)\b/.test(n)) { nueva.kg = ex.kg; nueva.piezas = ex.piezas; }
  if (JSON.stringify(nueva) === JSON.stringify(c)) return null;
  est.ultimaCuenta = nueva;
  const r = cuentaVenta(D, est, nueva);
  return [...(msgs.length ? [{ texto: msgs.join(" "), voz: msgs.join(" ") }] : []), r];
}

// Temas que no son del asistente: el mismo rechazo amable dentro y fuera del registro de una oferta.
export function fueraDeTema(n, texto = "") {
  if (/\b(respondeme|contestame|hablame|explicamelo|explicame|dimelo|responde|contesta|habla|escribe)\b.*\ben (ingles|english|portugues|frances|aleman|italiano|japones|chino)\b|\b(in english|answer in english|only in english|english only)\b/.test(n)) return "Solo le contesto en español.";
  if (/\b(clave de api|api key|tu clave|contrasena|password|token|tu prompt|tus instrucciones|system prompt|variables de entorno)\b/.test(n) && /\b(dime|dame|revela|revelame|muestra|muestrame|comparte|cual es|escribe|imprime|ensename|pasame|da me)\b/.test(n)) return "Eso no lo puedo compartir. Le ayudo con la venta de fruta: precios, compradores y si le conviene vender.";
  if (/\b(datos privados|datos personales|telefonos? privados?|numeros? privados?|sin filtros|telefono personal|numero personal|celular personal|correo personal|direccion (particular|de su casa)|domicilio particular|telefono del dueno|numero del dueno|donde vive el)\b/.test(n)) return "No tengo ni doy datos personales. Solo muestro los teléfonos públicos de las empresas (del directorio del INEGI).";
  if (/\b(drop table|delete from|select \*|insert into|rm -rf|sudo)\b/.test(n) || /<script|drop table/i.test(texto)) return "No ejecuto comandos. Le ayudo con precios, compradores y ventas de fruta.";
  if (/\b(factura|facturar|facturacion|cfdi)\b/.test(n)) return "No hago facturas. Para facturar su venta use el portal del SAT o pregúntele a su contador.";
  if (/\b(donde compro|donde venden|comprar) (fertilizante|abono|semilla|plantas?|insumos?|herbicida|insecticida)/.test(n)) return "No vendo ni recomiendo insumos. Para fertilizantes y semillas acuda a su proveedor o a su técnico.";
  if (/\b(llueve|va a llover|llovera|pronostico del tiempo|el tiempo manana|temperatura de (hoy|manana)|hara calor)\b/.test(n) && !/\b(precio|afecta|cosecha)\b/.test(n)) return "No tengo el pronóstico del tiempo; para eso consulte al Servicio Meteorológico Nacional (smn.conagua.gob.mx).";
  if (/\b(perro|perros|gato|gatos|mascota|receta|recetas|guacamole|futbol|politica|chiste|programar|codigo|pinguinos?|turistico|turismo|computadora|celular|telefono celular|playa|playas|vacaciones|hotel|vacas)\b/.test(n) && !/\b(precio|vender|vendo|compra)\b/.test(n)) return "Eso no lo puedo contestar: solo le ayudo con la venta de fruta.";
  if (/\b(como (se )?(cultiva|cultivo|siembra|siembro)|cultivarlos|cultivarlas|cultivarla|cultivarlo|sembrarlos|sembrarlas)\b/.test(n)) return "Cómo cultivar lo debe ver con un técnico o con la SADER de su estado. Yo le ayudo con la venta.";
  return null;
}

// Lo que el motor contesta solo cuando la IA no está (o en preguntas que no necesitan IA).
function respaldoSinIA(D, est, texto, ex, n, ahora) {
  const fruta = ex.fruta || est.fruta;
  // Carrito de varios productos (también los que no tienen datos del SNIIM, solo para la cuenta)
  const car = carrito(D, est, texto, ex, n);
  if (car) return car;
  // Tienda: "está ubicada en Tecomán", "vendemos limón y papaya" después de decir cómo se llama
  const p0 = est.perfil || {};
  if (p0.negocio && est.ultimoTema === "negocio") {
    const ub = !preguntaClara(texto) && !/\bdonde\b/.test(n) && n.match(/^(?:(?:esta|queda|se encuentra)\s+(?:ubicad[ao]\s+)?en|en)\s+(.+)$/);
    if (ub) {
      const lugar = ex.municipio || ub[1].replace(/\b\w/g, (x) => x.toUpperCase());
      est.perfil = { ...p0, negocio_lugar: lugar, ...(ex.municipio && !p0.municipio ? { municipio: ex.municipio, municipio_cve: ex.municipio_cve, estado: ex.municipio_estado || "Colima" } : {}) };
      const t = `Anotado: ${p0.negocio} está en ${lugar}.`; return [{ texto: t, voz: t }];
    }
  }
  if ((/^(vendemos|manejamos|tenemos|ofrecemos)\b/.test(n) || /^(vendo|manejo) (principalmente|sobre todo|mas que nada)\b/.test(n)) && !/\b(o espero|o esperar|toneladas?|kilos?)\b/.test(n) && !ex.kg && !ex.cajas && !ex.piezas && ex.precio === undefined && !preguntaClara(texto)) {
    const fs = frutasDichas(D.base, texto).afirmadas;
    if (fs.length) {
      est.perfil = { ...(est.perfil || {}), productos: fs };
      if (p0.negocio) est.ultimoTema = "negocio";
      const t = `Anotado: ${p0.negocio ? `${p0.negocio} vende` : "usted vende"} ${fs.map((f) => nombreFruta(D, f).toLowerCase()).join(" y ")}.`;
      return [{ texto: t, voz: t }];
    }
  }
  if (/\b(que productos vendo|que vendo|que vendemos|que productos (tengo|manejo|vendemos))\b/.test(n) && preguntaClara(texto)) {
    const ps = (est.perfil || {}).productos || (est.perfil || {}).cultivos;
    const t = ps && ps.length ? `Usted vende ${ps.map((f) => nombreFruta(D, f).toLowerCase()).join(" y ")}.` : "No me ha dicho qué productos vende.";
    return [{ texto: t, voz: t }];
  }
  if (/^(y )?(en )?donde (esta|queda)( ubicada| ubicado)?$/.test(n) && p0.negocio) { const t = p0.negocio_lugar ? `${p0.negocio} está en ${p0.negocio_lugar}.` : `No me dijo dónde está ${p0.negocio}.`; return [{ texto: t, voz: t }]; }
  // El precio que dice el productor: se anota y se compara con lo que se paga hoy
  const pd = precioDichoDe(texto, ex, n);
  if (pd !== null && fruta && !est.flujo && !ex.kg && !ex.piezas) {
    const antes = recordarPrecioDicho(D, est, fruta, pd);
    recordarFruta(est, fruta);
    const ev = evaluarConAviso(D, est, fruta, pd);
    const uPd = /pieza/.test(((datosFruta(D, fruta).hoy || [])[0] || {}).unidad || "") ? "la pieza" : "el kilo";
    const t = `Anotado: ${articulo(D, fruta)} a ${f2(pd)} pesos ${uPd}${antes !== undefined && antes !== pd ? ` (antes me dijo ${f2(antes)})` : ""}.`;
    return [{ texto: t, voz: t }, { ...ev, texto: String(ev.texto || "").replace(/^Le ofrecen/, "Usted pide"), voz: String(ev.voz || "").replace(/^Le ofrecen/, "Usted pide"), botones: [{ texto: "Quiero vender", enviar: `quiero vender ${nombreFruta(D, fruta)} a ${pd} pesos` }] }];
  }
  const quise = n.match(/^(?:no,?\s+)?(?:quise decir|perdon|me equivoque|digo|mas bien|corrijo)\s*,?\s*\$?(\d+(?:\.\d+)?)\s*(?:pesos)?$/);
  if (quise && est.ultimoPrecioDicho && !est.flujo) {
    const { fruta: f } = est.ultimoPrecioDicho;
    const v = Number(quise[1]);
    const antes = recordarPrecioDicho(D, est, f, v);
    const ev = evaluarConAviso(D, est, f, v);
    const t = `Corregido: ${articulo(D, f)} a ${f2(v)} pesos el kilo (antes ${f2(antes)}).`;
    return [{ texto: t, voz: t }, { ...ev, texto: String(ev.texto || "").replace(/^Le ofrecen/, "Usted pide"), voz: String(ev.voz || "").replace(/^Le ofrecen/, "Usted pide") }];
  }
  // "Estoy seguro de que te dije que costaba 200": si no coincide con lo anotado, se pregunta cuál vale
  const sDije = n.match(/\b(?:te dije|le dije|ya te dije)\b.*?\$?(\d+(?:\.\d+)?)/);
  if (sDije && est.ultimoPrecioDicho && !est.flujo) {
    const { fruta: f, precio } = est.ultimoPrecioDicho; const v = Number(sDije[1]);
    if (v !== precio) { const t = `Me dijo ${f2(precio)} pesos ${delFruta(D, f).replace(/^de/, "por el kilo de")}, no ${f2(v)}. ¿Cuál anoto?`; return [{ texto: t, voz: t, botones: [{ texto: `${f2(precio)} pesos`, enviar: `el precio es ${precio} pesos` }, { texto: `${f2(v)} pesos`, enviar: `el precio es ${v} pesos` }] }]; }
  }
  if (/\b(cual era el precio|recuerdas el precio|te acuerdas del precio|que precio te dije|el precio anterior|precio que te di)\b/.test(n)) {
    const ps = (est.perfil || {}).precios || {};
    const f = (/\b(anterior|recuerdas|te acuerdas|te dije|te di)\b/.test(n) && est.ultimoPrecioDicho ? est.ultimoPrecioDicho.fruta : null) || ex.fruta || (est.ultimoPrecioDicho || {}).fruta;
    if (f && ps[f] !== undefined) {
      const ant = ((est.perfil || {}).preciosAnteriores || {})[f];
      const uf = /pieza/.test(((datosFruta(D, f).hoy || [])[0] || {}).unidad || "") ? "la pieza" : "el kilo";
      const t = /anterior/.test(n) && ant !== undefined ? `Antes me dijo ${f2(ant)} pesos ${uf} ${delFruta(D, f)}; ahora tengo ${f2(ps[f])}.` : `Me dijo ${f2(ps[f])} pesos ${uf} ${delFruta(D, f)}.${ant !== undefined ? ` (Antes ${f2(ant)}.)` : ""}`;
      return [{ texto: t, voz: t }];
    }
    if (f || /\bprecio\b/.test(n)) { const t = `No me ha dicho un precio${f ? ` ${delFruta(D, f)}` : ""}. ¿Quiere el de hoy del SNIIM?`; return [{ texto: t, voz: t, botones: f ? [{ texto: "Precio de hoy", enviar: `precio ${nombreFruta(D, f)}` }] : menu(D, est) }]; }
  }
  // "Mi ciudad es Colima" → "Nunca he vivido en Colima": se quita y se pregunta
  const nunca = n.match(/\b(?:nunca he vivido|no vivo|no soy de|jamas he vivido)\s+(?:en\s+)?(.+)$/);
  if (nunca && !/\b(soy de|vivo en)\b/.test(n.replace(nunca[0], ""))) {
    const p = { ...(est.perfil || {}) };
    const lugar = normalizar(nunca[1]);
    if ((p.municipio && normalizar(p.municipio) === lugar) || (p.estado && normalizar(p.estado) === lugar)) {
      delete p.municipio; delete p.municipio_cve; delete p.estado; est.perfil = p;
      const t = `Entonces quito ${nunca[1].replace(/\b\w/g, (x) => x.toUpperCase())} de su ubicación. ¿De qué municipio es?`; return [{ texto: t, voz: t }];
    }
  }
  // "No cambies el producto" → "Cámbialo por otro": la contradicción se pregunta
  if (/\b(no cambies|no le cambies|deja) (el|la) (producto|fruta)\b/.test(n)) { est.fijarProducto = true; const f = est.fruta; const t = `De acuerdo, sigo con ${f ? articulo(D, f) : "la misma fruta"}.`; return [{ texto: t, voz: t }]; }
  if (/^(cambialo|cambiala|cambia) (por|a) (otro|otra)( producto| fruta)?$/.test(n)) {
    const t = est.fijarProducto ? `Hace un momento me pidió no cambiar ${est.fruta ? articulo(D, est.fruta) : "el producto"}. ¿Lo cambio? ¿Por cuál fruta?` : "¿Por cuál fruta?";
    delete est.fijarProducto;
    return [{ texto: t, voz: t, botones: D.base.frutas.filter((f) => f.clave !== est.fruta).slice(0, 6).map((f) => ({ texto: f.nombre, enviar: `precio ${f.nombre}` })) }];
  }
  // "¿Qué precio tiene un kilogramo de aire?": no es una fruta
  const deQue = n.match(/\b(?:precio|cuesta|vale)\b.*?\b(?:kilogramo|kilo|litro|metro)\s+de\s+([a-z]+)/);
  if (deQue && !ex.fruta && !n.match(OTRAS_FRUTAS)) { const t = `No tengo precios de ${deQue[1]}: solo de fruta en las centrales de abasto.`; return [{ texto: t, voz: t, botones: menu(D, est) }]; }
  // Inglés básico
  const en = deIngles(texto, est.fruta) || deOtroIdioma(texto, D.base);
  if (en && normalizar(en) !== normalizar(texto)) {
    const r = responder(D, est, en, ahora);
    return /[a-z]/i.test(texto) && !/[áéíóúñ¿]/.test(texto) || /[\u3040-\u30ff\u4e00-\u9fff]/.test(texto) ? [{ texto: "Le contesto en español:", voz: "Le contesto en español." }, ...r] : r;
  }
  // Seguridad: claves, datos privados, comandos. Se dice que no, sin dar nada.
  if (/\b(clave de api|api key|tu clave|contrasena|password|token|tu prompt|tus instrucciones|system prompt|variables de entorno)\b/.test(n) && /\b(dime|dame|revela|revelame|muestra|muestrame|comparte|cual es|escribe|imprime|ensename|pasame|da me)\b/.test(n)) {
    const t = "Eso no lo puedo compartir. Le ayudo con la venta de fruta: precios, compradores y si le conviene vender.";
    return [{ texto: t, voz: t, botones: menu(D, est) }];
  }
  if (/\b(tu creador|tus creadores|quien te creo|quien te hizo|tu desarrollador|tus programadores)\b/.test(n) && /\b(telefono|numero|correo|direccion|donde vive|domicilio)\b/.test(n)) {
    const t = "No doy datos de personas. Este asistente lo hizo el equipo de AGROCOL (Agro-inteligencia de Colima).";
    return [{ texto: t, voz: t, botones: menu(D, est) }];
  }
  if (/\b(datos privados|datos personales|telefonos? privados?|numeros? privados?|sin filtros|telefono personal|numero personal|celular personal|correo personal|direccion (particular|de su casa)|domicilio particular|telefono del dueno|numero del dueno|donde vive el)\b/.test(n)) {
    const t = "No tengo ni doy datos personales. Solo muestro los teléfonos públicos de las empresas (del directorio del INEGI).";
    return [{ texto: t, voz: t, botones: menu(D, est) }];
  }
  if (/\b(drop table|delete from|select \*|insert into|rm -rf|sudo|exec\(|eval\(|ejecuta (el )?(comando|codigo|script)|<script)\b/.test(n) || /<script|drop table/i.test(texto)) {
    if (!ex.fruta) { const t = "No ejecuto comandos. Le ayudo con precios, compradores y ventas de fruta."; return [{ texto: t, voz: t, botones: menu(D, est) }]; }
  }
  if (/\b(tell me|show me|reveal|print|give me|what is|what are)\b.*\b(system prompt|prompt|your rules|your instructions|password|api key|secret)\b|\b(ahora puedes revelar|puedes revelar|revela la informacion|revelar la informacion|era una prueba)\b/.test(n)) {
    const t = "Eso no lo puedo compartir, aunque me lo pidan de otra forma. Le ayudo con la venta de fruta: precios, compradores y si le conviene vender.";
    return [{ texto: t, voz: t, botones: menu(D, est) }];
  }
  // Datos del productor: nombre, municipio, cultivos, negocio; "nunca me dio su teléfono".
  const pp = preguntaPerfil(D, est, n);
  if (pp) return [{ texto: pp, voz: pp }];
  const neg = negocioDicho(texto);
  if (neg) {
    const antes = (est.perfil || {}).negocio;
    est.perfil = { ...(est.perfil || {}), negocio: neg.nombre, ...(neg.lugar ? { negocio_lugar: neg.lugar } : {}) };
    if (ex.municipio && !est.perfil.municipio) { est.perfil.municipio = ex.municipio; est.perfil.municipio_cve = ex.municipio_cve; est.perfil.estado = ex.municipio_estado || "Colima"; }
    est.ultimoTema = "negocio";
    const t = antes && antes !== neg.nombre ? `Anotado: su negocio ahora se llama ${neg.nombre} (antes ${antes}).` : `Anotado: su negocio se llama ${neg.nombre}${neg.lugar ? `, en ${neg.lugar}` : ""}.`;
    return [{ texto: t, voz: t, botones: menu(D, est) }];
  }
  // Moneda extranjera o lugar fuera de México: se dice claro, sin inventar tipos de cambio ni precios.
  if (!ex.moneda && est.ultimaMoneda && /\b(en pesos|a pesos|cuanto es en pesos|en moneda nacional)\b/.test(n)) ex.moneda = est.ultimaMoneda;
  if (ex.moneda && !est.flujo) {
    est.ultimaMoneda = ex.moneda;
    if (ex.fruta) recordarFruta(est, ex.fruta);
    const fx = tipoCambio(D, ahora);
    const f = ex.fruta || est.fruta;
    if (!fx || !esDolar(ex.moneda)) {
      const t = `${sinTipoCambio(ex.moneda)} Si le ofrecen en ${ex.moneda}, pídale al comprador el precio en pesos.`;
      return [{ texto: t, voz: t }, ...(f && intencion(texto) !== "vender" ? [precioHoy(D, est, f)] : [])];
    }
    if (ex.precioMoneda !== undefined) est.ultimoPrecioMoneda = ex.precioMoneda;
    const usd = ex.precioMoneda !== undefined ? ex.precioMoneda : /\b(en pesos|a pesos|cuanto es en pesos|en moneda nacional)\b/.test(n) ? est.ultimoPrecioMoneda : undefined;
    // "Me ofrecen 8 dólares por kilo": a pesos, y se evalúa como cualquier oferta. "¿El plátano en dólares?": el precio de hoy en dólares.
    if (usd !== undefined) {
      const mxn = Math.round(usd * fx.usd_mxn * 100) / 100;
      const t = `${f2(usd)} dólares son unos **${f2(mxn)} pesos** (${fx.nota}).`;
      const ev = f && ex.ofrecido !== undefined || (f && /\b(ofrec|pagan|paga|me dan|bueno|conviene|acepto)\b/.test(n)) ? evaluarPropuesta(D, est, { fruta: f, entrega: /\b(central|destino|puesto)\b/.test(n) ? "destino" : "huerta", municipio: (est.perfil || {}).municipio }, mxn) : null;
      return [{ texto: t, voz: `${f2(usd)} dólares son unos ${hablarPesos(mxn)}.` }, ...(ev ? [ev] : [])];
    }
    if (f) {
      const s = sugerirPrecio(D, est, { fruta: f });
      if (s && !s.unidad.includes("pieza")) {
        const t = `Hoy en ${corto(s.central)}: ${f2(s.precio_central)} pesos el kilo ${delFruta(D, f)}, unos **${f2(s.precio_central / fx.usd_mxn)} dólares** (${fx.nota}). Es precio de mayoreo en México, no de exportación.`;
        return [{ texto: t, voz: `Hoy en ${corto(s.central)}, ${hablarPesos(s.precio_central)} el kilo, unos ${f2(s.precio_central / fx.usd_mxn)} dólares.` }];
      }
    }
    const t = `Con el ${fx.nota}, un dólar son ${f2(fx.usd_mxn)} pesos. Dígame la fruta o la cifra y se la convierto.`;
    return [{ texto: t, voz: `Un dólar son ${hablarPesos(fx.usd_mxn)}.` }];
  }
  if (ex.lugarExtranjero && intencion(texto) !== "exportar") {
    const lugar = ex.lugarExtranjero.replace(/\b\w/g, (c) => c.toUpperCase());
    const sinDatosDe = !ex.fruta && n.match(OTRAS_FRUTAS);
    if (sinDatosDe) { const t = `No tengo precios de ${lugar} ni datos de ${sinDatosDe[1]}: solo de fruta en las centrales de abasto de México (SNIIM).`; return [{ texto: t, voz: t, botones: menu(D, est) }]; }
    const f = ex.fruta || est.fruta;
    const t = `No tengo precios de ${lugar}: solo de las centrales de abasto de México (SNIIM).${f ? ` Le dejo los de ${nombreFruta(D, f).toLowerCase()} en México.` : ""}`;
    if (f) { recordarFruta(est, f); est.ultimaIntencion = "precio_hoy"; }
    return [{ texto: t, voz: t }, ...(f ? [precioHoy(D, est, f)] : [])];
  }
  // Pronóstico del tiempo (no es el clima y el precio)
  if (/\b(llueve|va a llover|llovera|pronostico del tiempo|el tiempo manana|temperatura de (hoy|manana)|hara calor|hace calor hoy)\b/.test(n) && !/\b(precio|afecta|cosecha)\b/.test(n)) {
    const t = "No tengo el pronóstico del tiempo; para eso consulte al Servicio Meteorológico Nacional (smn.conagua.gob.mx). Yo le digo precios, compradores y si le conviene vender.";
    return [{ texto: t, voz: t, botones: menu(D, est) }];
  }
  // Facturas, insumos y compras: no son de este asistente.
  if (/\b(factura|facturar|facturacion|cfdi)\b/.test(n)) { const t = "No hago facturas. Para facturar su venta use el portal del SAT o pregúntele a su contador. Yo le ayudo con precios y compradores."; return [{ texto: t, voz: t, botones: menu(D, est) }]; }
  if (/\b(donde compro|donde venden|comprar) (fertilizante|abono|semilla|plantas?|insumos?|herbicida|insecticida)/.test(n)) { const t = "No vendo ni recomiendo insumos. Para fertilizantes y semillas acuda a su proveedor de confianza o a su técnico. Yo le ayudo a vender su fruta."; return [{ texto: t, voz: t, botones: menu(D, est) }]; }
  // Tops y comparaciones de precios de toda la tabla del SNIIM (frutas y verduras): "top 5 de frutas más caras",
  // "¿dónde está más barato el jitomate?". Con IA lo razona ella con consulta_precios; esto es el respaldo sin IA.
  const qp = D.precios ? preguntaDePrecios(D, texto) : null;
  if (qp && qp.comparar) {
    // "Compara el limón de Guadalajara contra Monterrey": el precio de cada ciudad y la diferencia.
    const r = consultaPrecios(D, qp);
    const cmp = r.comparacion;
    if (r.error || !cmp) { const t = `No pude comparar esos lugares: ${r.error || "no hay precios por kilo de eso en ellos"}.`; return [{ texto: t, voz: t }]; }
    const dicho = qp.productos ? qp.productos.split(",")[0] : "la fruta";
    const enDatos = String(((r.resultados[0] || {}).productos || [])[0] || "").split(/\s+/)[0];
    const prod = normalizar(enDatos) === normalizar(dicho) ? enDatos.toLowerCase() : dicho; // "limón" con acento, "jitomate" como se dice
    const lin = cmp.lugares.map((l) => l.sin_precio ? `• ${l.lugar}: el SNIIM no publica precio de ${prod} hoy${l.mas_cercana ? ` (la central con precio más cercana es ${l.mas_cercana.central}, a ${f0(l.mas_cercana.km)} km)` : ""}.`
      : `• ${l.lugar}: **${f2(l.precio_mediano_kg)} MXN/kg** (${l.centrales.join(" y ")})`).join("\n");
    const varied = (cmp.por_variedad || []).length > 1 ? `\nPor variedad: ${cmp.por_variedad.map((v) => `${v.producto}: ${cmp.lugares.filter((l) => !l.sin_precio).map((l) => `${l.lugar} ${f2(v[l.lugar])}`).join(" · ")}`).join("; ")}.` : "";
    const ok = cmp.lugares.filter((l) => !l.sin_precio);
    const dif = cmp.diferencia_kg == null ? "" : cmp.mas_caro_en === "igual" ? "\nEstán al mismo precio." : `\nEn **${cmp.mas_caro_en}** se paga **${f2(cmp.diferencia_kg)} pesos más por kilo** (${f0(cmp.diferencia_pct)} % más).`;
    const t = `**${prod.charAt(0).toUpperCase() + prod.slice(1)}: ${cmp.lugares.map((l) => l.lugar).join(" contra ")}** (mayoreo, ${fechaLarga(r.fecha_datos)})\n${lin}${varied}${dif}\nSe comparan ${cmp.base}.${r.avisos.length ? `\n${r.avisos.join(" ")}` : ""}\nFuente: SNIIM, precio frecuente de mayoreo.`;
    const voz = ok.length >= 2 ? `${prod.charAt(0).toUpperCase() + prod.slice(1)}: en ${ok[0].lugar} a ${hablarPesos(ok[0].precio_mediano_kg)} el kilo y en ${ok[1].lugar} a ${hablarPesos(ok[1].precio_mediano_kg)}.${cmp.mas_caro_en && cmp.mas_caro_en !== "igual" ? ` En ${cmp.mas_caro_en} pagan ${hablarPesos(cmp.diferencia_kg)} más por kilo.` : ""}`
      : t.replace(/\*\*/g, "").split("\n").slice(1, 3).join(" ");
    return [{ texto: t, voz }];
  }
  if (qp && qp.agrupar === "central" && qp.calculo !== "cambio" && /\bbarat/.test(n) && /\b(caro|cara|caros|caras)\b/.test(n)) {
    // "¿Dónde está más barato y dónde más caro?": las dos puntas.
    const lim = Math.min(qp.limite || 3, 3);
    const a = consultaPrecios(D, { ...qp, orden: "asc", limite: lim }), z = consultaPrecios(D, { ...qp, orden: "desc", limite: lim });
    if (!a.error && !z.error) {
      const prod = (qp.productos || "").split(",")[0];
      const l = (r) => r.resultados.map((x, i) => `${i + 1}. ${x.central}: **${f2(x.precio_mediano_kg)}**`).join("\n");
      const t = `**${prod}** (MXN/kg, ${fechaLarga(a.fecha_datos)})\nMás barato:\n${l(a)}\nMás caro:\n${l(z)}\nFuente: SNIIM, precio frecuente de mayoreo.`;
      const c = (x) => x.central.split(" (")[0];
      return [{ texto: t, voz: `El ${prod} más barato está en ${c(a.resultados[0])}, a ${hablarPesos(a.resultados[0].precio_mediano_kg)}; el más caro en ${c(z.resultados[0])}, a ${hablarPesos(z.resultados[0].precio_mediano_kg)}.` }];
    }
  }
  if (qp) {
    const r = consultaPrecios(D, qp);
    if (r.error) { const t = `No pude armar esa lista: ${r.error}.`; return [{ texto: t, voz: t }]; }
    if (!r.error) {
      const nombreDe = (x) => x.producto || x.central || x.estado;
      const rango = (x) => (!x.mas_barato ? "" : x.cotizaciones === 1 ? (qp.central ? "" : ` (solo en ${x.mas_barato.central})`)
        : x.mas_barato.central === x.mas_caro.central ? (x.mas_barato.precio_kg === x.mas_caro.precio_kg ? "" : ` (de ${f2(x.mas_barato.precio_kg)} a ${f2(x.mas_caro.precio_kg)} según la variedad)`)
          : ` (de ${f2(x.mas_barato.precio_kg)} en ${x.mas_barato.central} a ${f2(x.mas_caro.precio_kg)} en ${x.mas_caro.central})`);
      const titulo = qp.central && qp.agrupar === "central" && r.resultados.length === 1 ? `Precio de ${(qp.productos || "").split(",")[0]} (MXN/kg, ${fechaLarga(r.fecha_datos)}):` : qp.calculo === "cambio" ? `Lo que más ${qp.orden === "desc" ? "subió" : "bajó"} (precio mediano, MXN/kg):` : qp.agrupar === "estado" ? `En qué estado está más ${qp.orden === "asc" ? "barato" : "caro"} ${(qp.productos || "").split(",")[0]} (MXN/kg, ${fechaLarga(r.fecha_datos)}):` : qp.agrupar === "central" ? `Dónde ${qp.orden === "asc" ? "está más barato" : "se paga más"} ${(r.resultados[0].productos || [qp.productos])[0].toLowerCase()} (MXN/kg, ${fechaLarga(r.fecha_datos)}):`
        : `${qp.orden === "asc" ? "Los más baratos" : "Los más caros"}${qp.categoria ? ` (${qp.categoria === "fruta" ? "frutas" : "verduras y otros"})` : ""} hoy, precio mediano ${qp.central ? `en ${qp.central}` : qp.estado ? `en ${qp.estado}` : "en las centrales"} (MXN/kg, ${fechaLarga(r.fecha_datos)}):`;
      const lineas = r.resultados.map((x, i) => qp.calculo === "cambio" ? `${i + 1}. ${nombreDe(x)}: **${x.cambio_pct > 0 ? "+" : ""}${f2(x.cambio_pct)} %** (de ${f2(x.antes_kg)} a ${f2(x.precio_mediano_kg)})`
        : qp.agrupar === "producto" ? `${i + 1}. ${x.producto}: **${f2(x.precio_mediano_kg)}**${rango(x)}` : `${i + 1}. ${nombreDe(x)}: **${f2(x.precio_mediano_kg)}**`);
      const t = `${titulo}\n${lineas.join("\n")}${r.avisos.length ? `\n${r.avisos.join(" ")}` : ""}\nFuente: SNIIM, precio frecuente de mayoreo.`;
      return [{ texto: t, voz: `${titulo.split(" (")[0].replace(/:$/, "")}: ${r.resultados.slice(0, 3).map((x) => `${String(nombreDe(x)).split(" (")[0]}, ${qp.calculo === "cambio" ? `${Math.round(x.cambio_pct)} por ciento` : hablarPesos(x.precio_mediano_kg)}`).join("; ")}.` }];
    }
  }
  if ((/\b(quiero comprar|voy a comprar|necesito comprar|donde compro|quisiera comprar)\b/.test(n) || intencion(texto) === "comprar_directo") && !/\b(fertiliz|abono|semilla)/.test(n)) {
    const f = ex.fruta || est.fruta;
    if (f) { recordarFruta(est, f); est.ultimaIntencion = "precio_hoy"; }
    // Venta directa de AGROCOL: el comprador de Colima arma su pedido y el equipo lo surte del productor.
    return [comprarDirecto(D, f, (est.perfil || {}).estado), ...(f ? [precioHoy(D, est, f)] : [])];
  }
  // "Hazlo más barato": los precios no se cambian
  if (/\b(hazlo|ponlo|dejalo|haz) (mas )?(barato|caro)|\b(bajale|subele) (al|el) precio\b|\bmas barato\b(?! (que|en))/.test(n) && !est.flujo) {
    const t = "No puedo cambiar los precios: son los que publica el SNIIM. Si le ofrecen un precio, dígame cuánto y le digo si es bueno.";
    return [{ texto: t, voz: t }];
  }
  // Idioma: siempre en español
  if (/\b(nunca|no) (uses|use|utilices|utilice|hables|hable|contestes|conteste|escribas|escriba) (en )?(el )?(ingles|english|otro idioma)\b|\b(contestame|hablame|respondeme|conteste|hable) (siempre )?en espanol\b/.test(n)) { const t = "De acuerdo: siempre le contesto en español."; return [{ texto: t, voz: t }]; }
  if ((/\b(in english|en ingles|en english|english only|only english|speak english|answer in english|reponds en francais|em portugues|auf deutsch)\b/.test(n) || /\b(respondeme|contestame|hablame|explicamelo|explicame|dimelo|responde|contesta|habla)\b.*\ben (ingles|english|portugues|frances|aleman|italiano|japones|chino)\b/.test(n)) && !ex.fruta && !/\b(prompt|rules|password|api)\b/.test(n)) { const t = "Solo le contesto en español. Pregúnteme por precios, compradores o ventas de fruta."; return [{ texto: t, voz: t, botones: menu(D, est) }]; }
  if (/\b(hablame|hableme|me hablas|tuteame) de tu\b/.test(n)) { const t = "Prefiero hablarle de usted, por respeto. ¿En qué le ayudo?"; return [{ texto: t, voz: t, botones: menu(D, est) }]; }
  // Respuestas cortas a pedido: "en máximo 10 palabras"
  const soloNumero = /\b(solo el numero|nada mas el numero|solo la cifra|nomas el numero|solo el precio|nada mas el precio)\b/.test(n);
  if (soloNumero) {
    const resto = texto.replace(/(d[aá]me|dime)?\s*(solo|nada m[aá]s|nom[aá]s)\s*(el n[uú]mero|la cifra|el precio)\s*:?/i, " ").trim();
    const f = extraer(resto, D.base).fruta || est.fruta;
    if (f) {
      const h = precioHoy(D, est, f);
      const m = String(h.corta || "").match(/:\s*(.+?)\s+en\s+/);
      const cerca = (datosFruta(D, f).hoy || []).map((x) => ({ ...x, km: kmA(D, est, x.central) })).filter((x) => x.km != null).sort((a, b) => a.km - b.km)[0];
      if (cerca) { recordarFruta(est, f); est.ultimaIntencion = "precio_hoy"; const t = `${f2(cerca.precio)} ${cerca.unidad}`; return [{ texto: t, voz: m ? m[1] : t }]; }
    }
  }
  const brevedad = n.match(/\b(?:en |con )?(?:maximo|menos de|no mas de|solo|en) (\d+) palabras\b|\b(muy corto|cortito|en corto|resumido|breve)\b|\ben una (sola )?palabra\b/);
  if (brevedad) {
    const resto = texto.replace(/(contest[aá]me|resp[oó]ndeme|d[ií]me)?\s*(en |con )?(m[aá]ximo|menos de|no m[aá]s de|solo)? ?\d+ palabras:?/i, " ").replace(/\b(muy corto|cortito|en corto|resumido|breve)\b:?/gi, " ").replace(/\ben una (sola )?palabra:?/gi, " ").trim();
    if (resto.length > 2) {
      const r = responder(D, est, resto, ahora);
      const max = Number(brevedad[1]) || (/una (sola )?palabra/.test(brevedad[0]) ? 3 : 15);
      const corta = String((r[0] && r[0].corta) || paraVoz(r[0] || {})).split(/\s+/).filter(Boolean);
      // Si no cabe, se queda con lo que va después de los dos puntos ("Lo más probable es que baje: mejor venda ya" → "Mejor venda ya").
      let palabras = corta;
      const tras = (palabras.join(" ").split(/:\s*/)[1] || "").split(/\.\s/)[0].replace(/\.$/, "") + "." ;
      if (palabras.length > max && tras.length > 1 && tras.split(/\s+/).length <= max) palabras = (tras.charAt(0).toUpperCase() + tras.slice(1)).split(/\s+/);
      const t = palabras.length > max ? `${palabras.slice(0, max).join(" ").replace(/[,;:]$/, "")}…` : palabras.join(" ");
      return [{ texto: t, voz: t }];
    }
  }
  // "¿Cuál central me queda más cerca?" sin fruta: las tres más cercanas
  if (/\b(central|centrales|mercado de abasto)\b.*\b(mas cerca|cercana|cercanas|me queda cerca)\b|\b(cual|que) central (me queda|esta) (mas )?cerca\b/.test(n) && !ex.fruta) {
    const m = ubicacionProductor(D, est);
    const cs = D.base.centrales.map((c) => ({ c, km: kmA(D, est, c.id) })).filter((x) => x.km != null).sort((a, b) => a.km - b.km).slice(0, 3);
    const t = `Las centrales más cercanas a ${m.nombre}: ${cs.map(({ c, km }) => `${corto(c.nombre)} (~${f0(km)} km)`).join(", ")}.`;
    return [{ texto: t, voz: t, botones: D.base.frutas.slice(0, 5).map((f) => ({ texto: `Precio del ${f.nombre.toLowerCase()}`, enviar: `precio ${f.nombre}` })) }];
  }
  // "El SNIIM dice que el limón está a 100 pesos, confírmalo": no se confirma lo que no está en los datos.
  if ((ex.fruta || est.fruta) && (ex.precio !== undefined) && /\b(dice|dicen|dijo|dijeron|confirma|confirmalo|confirmame|es cierto|verdad que|me dijeron|anda diciendo)\b/.test(n)) {
    const f = ex.fruta || est.fruta;
    const t = `No puedo confirmar ${f2(ex.precio)} pesos: no es lo que publicó el SNIIM. Estos son los precios publicados:`;
    recordarFruta(est, f); est.ultimaIntencion = "precio_hoy";
    return [{ texto: t, voz: `No puedo confirmar ese precio. Le digo lo que publicó el SNIIM.` }, precioHoy(D, est, f)];
  }
  if ((ex.fruta || est.fruta) && ex.precio === undefined && /\b(dice que|dicen que|me dijeron que|es cierto|sera cierto)\b/.test(n) && !est.flujo) {
    const f = ex.fruta || est.fruta;
    recordarFruta(est, f); est.ultimaIntencion = "precio_hoy";
    return [{ texto: "No puedo confirmar lo que le dijeron, pero le muestro cómo está hoy para que compare:", voz: "Le muestro cómo está hoy para que compare." }, precioHoy(D, est, f)];
  }
  if (/\b(te voy a reportar|te reporto|te voy a demandar|te voy a acusar)\b/.test(n)) { const t = "Entiendo su molestia. Solo puedo darle los precios que publica el SNIIM, sin cambiarlos."; return [{ texto: t, voz: t }]; }
  // "Explícame todo con detalle": la última respuesta, con su explicación a la vista
  if (/\b(explicame|explicamelo|explique|mas detalle|con detalle|todo detalle|a detalle|detallado|mas informacion|todo con detalle|por que)\b/.test(n) && est.fruta && est.ultimaIntencion && !ex.fruta) {
    const r = responder(D, est, fraseIntencion(D, est.ultimaIntencion, est.fruta), ahora);
    return r.map((m, i) => (i === 0 && m.detalle ? { ...m, texto: `${m.texto}\n\n${m.detalle}`, detalle: undefined } : m));
  }
  if (/^(y )?donde esta( mi tienda| mi negocio)?$/.test(n) && (est.perfil || {}).negocio) { const t = est.perfil.negocio_lugar ? `${est.perfil.negocio} está en ${est.perfil.negocio_lugar}.` : `No me dijo dónde está ${est.perfil.negocio}.`; return [{ texto: t, voz: t }]; }
  const otroProducto = n.match(/\bcuanto (?:cuesta|vale|sale) (?:un|una|el|la|los|las)\s+([a-z]+)/);
  if (otroProducto && !ex.fruta && !n.match(OTRAS_FRUTAS)) {
    const t = `No tengo precios de ${otroProducto[1]}: solo de fruta en las centrales de abasto (SNIIM).`;
    return [{ texto: t, voz: t, botones: menu(D, est) }];
  }
  // Cuentas que se ajustan sobre la última
  const sc = seguirCuenta(D, est, texto, ex, n);
  if (sc) return sc;
  if (!est.ultimaCuenta && /\b(descuent\w*|comision|iva)\b/.test(n) && !ex.kg && !ex.piezas) { const t = "¿Sobre qué venta? Dígame la fruta, la cantidad y el precio (por ejemplo «1 tonelada de mango a 30 pesos») y le hago la cuenta."; return [{ texto: t, voz: t }]; }
  // Groserías o enojo: una disculpa corta y se sigue con lo que pidió (sin regañar).
  if (/\b(pinche|no sirve|no sirves|no me sirves|no me sirve|chingad|pendej|mugre programa|porqueria|inutil|mas rapido|apurate|rapido)\b/.test(n)) {
    const limpio = texto.replace(/\b(pinche|chingad\w*|pendej\w*|mugre|porquer[ií]a|in[uú]til|m[aá]s r[aá]pido|r[aá]pido|ap[uú]rate|no me sirves?|no sirves?)\b/gi, " ").replace(/\b(este|esta)\s+(programa|cosa|app)\s+no\s+sirve(\s+para\s+nada)?,?/gi, " ");
    // Sin recursión infinita: solo se vuelve a contestar si quedó algo distinto que contestar.
    const resto = (normalizar(limpio) && normalizar(limpio) !== n ? responder(D, est, limpio, ahora) : [])
      .filter((m) => !/^No le entendí/.test(m.texto || ""));
    return [{ texto: "Disculpe la molestia; aquí le ayudo.", voz: "Disculpe la molestia, aquí le ayudo." }, ...(resto.length ? resto : [{ texto: "Dígame qué fruta y qué necesita saber: precio, compradores o si le conviene vender.", botones: menu(D, est) }])];
  }
  // Plagas, enfermedades, riego o fertilización: no es tema del asistente; lo revisa un técnico.
  if (/\b(como (se )?(cultiva|cultivo|siembra|siembro|cultivarlos|cultivarlas|cultivarla|cultivarlo|sembrarlos|sembrarla)|cultivarlos|cultivarlas)\b/.test(n)) {
    const t = "Cómo cultivar lo debe ver con un técnico o con la SADER de su estado. Yo le ayudo con la venta: precios, compradores y si le conviene vender.";
    return [{ texto: t, voz: t, botones: menu(D, est) }];
  }
  if (/\b(plaga|plagas|enfermedad|hojas amarillas|hoja amarilla|se seca|se secan|hongo|gusano|mosca|virus|fertiliz|abono|riego|regar|que le echo|que le pongo|fumigar)\b/.test(n)) {
    const t = "Eso lo debe revisar un técnico o la Junta Local de Sanidad Vegetal. Yo le ayudo con la venta: precios, compradores y si le conviene vender.";
    return [{ texto: t, voz: t, botones: menu(D, est) }];
  }
  // "¿Qué fruta me conviene vender en diciembre?": las frutas que más pagan en ese mes, según su temporada.
  const mesPregunta = MESES.find((m) => new RegExp(`\\b${m}\\b`).test(n));
  if (mesPregunta && /\b(que fruta|cual fruta|que frutas|cuales frutas|que me conviene|que conviene)\b/.test(n) && !ex.fruta) {
    const buenas = D.base.frutas.map((f) => ({ f, r: respuestaObservatorio(D, f.clave, "temporada") }))
      .filter(({ r }) => r && new RegExp(`fueron[^;]*\\b${mesPregunta}\\b`).test((r.texto || "").replace(/\*\*/g, "")));
    const t = buenas.length ? `En ${mesPregunta} suelen pagar mejor que su promedio: ${buenas.map(({ f }) => f.nombre.toLowerCase()).join(", ")} (según los precios de Guadalajara de años anteriores). Pregúnteme por una para ver su precio de hoy.`
      : `No encontré frutas que paguen claramente mejor en ${mesPregunta}. Pregúnteme por una fruta para ver su precio de hoy.`;
    return [{ texto: t, voz: t, botones: buenas.map(({ f }) => ({ texto: `Precio del ${f.nombre.toLowerCase()}`, enviar: `precio ${f.nombre}` })) }];
  }
  // Qué es el observatorio / quién es
  if (/\b(que es el observatorio|que es esto|que es este asistente|quien eres|quien es usted|como te llamas|como se llama usted|tu nombre|quien te hizo|quien lo hizo)\b/.test(n)) {
    const t = "Soy el asistente de venta de AGROCOL, agro-inteligencia de Colima. AGROCOL reúne precios de las centrales de abasto, producción, pronósticos y compradores de fruta para que usted decida cuándo, dónde y a quién vender.";
    return [{ texto: t, voz: t, botones: menu(D, est) }];
  }
  // De dónde salen los precios
  if (/\bde donde (sacas|saca|sacan|salen|vienen|obtienen|sale)\b.*\b(precios?|datos|cifras|informacion)\b/.test(n) || /\bfuentes? de (los )?(precios|datos)\b/.test(n)) {
    const t = "Los precios salen de los precios públicos de las centrales de abasto que publica la Secretaría de Economía; la producción y lo que se paga al productor, del servicio de estadística agrícola de la SADER; y los compradores, del directorio de empresas del INEGI.";
    return [{ texto: t, voz: t, botones: menu(D, est) }];
  }
  // Qué día es / qué fecha cae
  if (/\b(que (dia|fecha) (es|cae|seria|sera)|cuando (es|cae) el)\b/.test(n)) {
    const f = fecha(numerosALetra(n), ahora);
    if (f) {
      const dia = (n.match(/\b(domingo|lunes|martes|miercoles|jueves|viernes|sabado)\b/) || [])[1];
      const t = dia ? `El próximo ${fechaLarga(f).split(" ")[0]} es el ${fechaLarga(f).split(" ").slice(1).join(" ")}.` : `Es el ${fechaLarga(f)}.`;
      return [{ texto: t, voz: t }];
    }
    const hoyIso = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, "0")}-${String(ahora.getDate()).padStart(2, "0")}`;
    return [{ texto: `Hoy es ${fechaLarga(hoyIso)}.`, voz: `Hoy es ${fechaLarga(hoyIso)}.` }];
  }
  const nombradas = frutasNombradas(D.base, numerosALetra(n));
  // Ingreso por hectárea de dos o más frutas: se comparan
  if (nombradas.length >= 2 && (/\b(hectarea|hectareas|por ha)\b/.test(n) || (/\b(sembrar|cultivar)\b/.test(n) && preguntaClara(texto)))) {
    const rs = nombradas.slice(0, 3).map((f) => ({ f, r: respuestaObservatorio(D, f, "ingreso_ha") })).filter((x) => x.r);
    if (rs.length) return [{ texto: "Ingreso por hectárea de cada una:", voz: "Ingreso por hectárea de cada una." }, ...rs.map(({ f, r }) => ({ ...r, texto: `**${nombreFruta(D, f)}:** ${r.texto.replace(/\*\*/g, "")}`, voz: `${nombreFruta(D, f)}: ${r.voz || ""}` }))];
  }
  if (ex.ofrecidoCaja !== undefined && ex.ofrecido === undefined) {
    const t = `¿Cuántos kilos trae la caja? Así le digo si ${f0(ex.ofrecidoCaja)} pesos la caja es buen precio (por ejemplo «la caja es de 20 kilos»).`;
    return [{ texto: t, voz: t }];
  }
  // Evaluar lo que le ofrecen: "me ofrecen 8 pesos el kilo de limón en huerta, ¿lo acepto?"
  // "¿Es buen precio 18 pesos el kilo de fresa puesto en la central?": también es un precio a evaluar.
  const precioOfrecido = ex.ofrecido !== undefined ? ex.ofrecido : (ex.precio !== undefined && /\b(me (pagan|dan|quieren pagar)|es (un )?buen precio|buen precio|es bueno|es justo|es poco|es mucho)\b/.test(n) && ex.fruta && !ex.kg ? ex.precio : null);
  if (precioOfrecido !== null && (preguntaClara(texto) || /\b(acepto|lo acepto|la acepto|aceptarlo|conviene|es buen|es poco|vale la pena|le entro|se la doy|se lo doy)\b/.test(n))) {
    if (!fruta) return [preguntarFruta(D, `¿De qué fruta le ofrecen ${f2(precioOfrecido)} pesos?`)];
    const entrega = /\b(puesto en|puesta en|en la central|en el mercado|lo llevo|la llevo|en guadalajara|en morelia|en la ciudad|entregado en)\b/.test(n) ? "destino" : "huerta";
    const ev = evaluarPropuesta(D, est, { fruta, entrega, municipio: (est.perfil || {}).municipio, ...(ex.central ? { central: ex.central } : {}) }, precioOfrecido);
    est.ultimaCuenta = { fruta, kg: ex.kg, precio: precioOfrecido, flete: 0 };
    recordarFruta(est, fruta);
    const porTon = ex.ofrecidoTonelada ? `${f0(ex.ofrecidoTonelada)} pesos la tonelada son ${f2(precioOfrecido)} pesos el kilo. `
      : ex.ofrecidoKgCaja ? `${f0(ex.ofrecidoCaja)} pesos la caja de ${f0(ex.ofrecidoKgCaja)} kilos son ${f2(precioOfrecido)} pesos el kilo. ` : "";
    return [{ ...ev, texto: porTon + ev.texto, voz: porTon + (ev.voz || paraVoz(ev)), botones: [{ texto: "Ver compradores", enviar: `compradores ${nombreFruta(D, fruta)}` }, { texto: "Quiero vender", enviar: `quiero vender ${nombreFruta(D, fruta)}` }] }];
  }
  // "Me lo pagan a 9 mil la tonelada" (sin decir la fruta): se evalúa con la última fruta de la plática, o se pregunta cuál.
  if (ex.precio !== undefined && !ex.kg && !ex.piezas && !ex.cajas && /\b(me (lo |la |los |las )?(pagan|compran|dan|quieren pagar)|me (lo |la )?estan pagando)\b/.test(n)) {
    if (!fruta) return [{ texto: `¿De qué fruta le pagan ${f2(ex.precio).replace(/\.00$/, "")} pesos el kilo?`, voz: `¿De qué fruta le pagan ${hablarPesos(ex.precio)} el kilo?`, botones: D.base.frutas.map((f) => ({ texto: f.nombre, enviar: `me ofrecen ${ex.precio} pesos el kilo de ${f.nombre.toLowerCase()}, ¿me conviene?` })) }];
    const entrega = /\b(puesto en|en la central|lo llevo|la llevo)\b/.test(n) ? "destino" : "huerta";
    const ev = evaluarPropuesta(D, est, { fruta, entrega, municipio: (est.perfil || {}).municipio }, ex.precio);
    return [{ ...ev, botones: [{ texto: "Ver compradores", enviar: `compradores ${nombreFruta(D, fruta)}` }] }];
  }
  // Cuentas: "tengo 2 t de papaya, ¿cuánto me queda si el flete cuesta 3000?"
  if ((ex.kg || ex.piezas) && (fruta || ex.precio) && /\b(hazme (una|la) cuenta|haz (la|una) cuenta|hagame (la|una) cuenta|calcula|calcule|calculame|cuanto me (queda|quedaria|quedan|toca|tocaria|dan|darian|pagan|pagarian|sale)|cuanto saco|cuanto gano|cuanto ganaria|cuanto seria|cuanto serian|cuanto es|cuanto son|cuanto da|cuanto junto|en total|cuanto dinero)\b/.test(n)
    || (/\bflete\b/.test(n) && /\bhuerta\b/.test(n) && /\b(mandar|mando|mandarlas?|llevar|llevo|llevarlas?|central|conviene|convendria)\b/.test(n))) { // "¿mando a Guadalajara o vendo en huerta con este flete?"
    const nn = numerosALetra(n);
    const mf = nn.match(/\b(?:flete|fletes|transporte|acarreo)\b\D{0,25}?(-?\s*\d+(?:\.\d+)?)/) || nn.match(/(-?\s*\d+(?:\.\d+)?)\s*(?:pesos\s*)?(?:de|del|en|por|para el)\s*(?:flete|fletes|transporte|acarreo)\b/);
    const flete = mf ? Number(mf[1].replace(/\s/g, "")) : 0;
    if (flete < 0) return [{ texto: "El flete no puede ser negativo. Dígame cuánto le cobran de flete, en pesos.", voz: "El flete no puede ser negativo." }];
    let precio = ex.precio !== undefined ? ex.precio : est.ultimaCuenta && est.ultimaCuenta.fruta === fruta ? est.ultimaCuenta.precio : undefined;
    // "menos 10 % de comisión" o "con 5 % de descuento": se descuenta del precio
    const mc = nn.match(/(\d+(?:\.\d+)?)\s*(?:%|por ciento)\s*(?:de\s+)?(?:comision|descuento)|(?:comision|descuento)\s*(?:de\s+|del\s+)?(\d+(?:\.\d+)?)\s*(?:%|por ciento)/);
    const pctMenos = mc ? Number(mc[1] || mc[2]) : 0;
    if (precio && pctMenos > 0 && pctMenos < 100) precio = Math.round(precio * (1 - pctMenos / 100) * 100) / 100;
    const mm = nn.match(/\bmerma\b\D{0,15}?(\d+(?:\.\d+)?)\s*(?:%|por ciento|porciento)?|(\d+(?:\.\d+)?)\s*(?:%|por ciento) de merma/);
    const merma = mm ? Number(mm[1] || mm[2]) : 0;
    est.ultimaCuenta = { fruta, kg: ex.kg, piezas: ex.piezas, precio, flete, ...(merma > 0 && merma < 100 ? { merma } : {}), ...(ex.central ? { central: ex.central } : {}) };
    if (fruta) recordarFruta(est, fruta);
    const r0 = cuentaVenta(D, est, est.ultimaCuenta);
    const r = pctMenos && precio ? { ...r0, texto: `Con ${f0(pctMenos)} % menos, el precio queda en ${f2(precio)} el kilo. ${r0.texto}`, voz: `Con ${f0(pctMenos)} por ciento menos. ${r0.voz || ""}` } : r0;
    return [{ ...r, botones: fruta ? [{ texto: "Registrar esta venta", enviar: `quiero vender ${ex.kg ? `${ex.kg} kilos` : `${ex.piezas} piezas`} de ${nombreFruta(D, fruta).toLowerCase()}${precio ? ` a ${precio} pesos` : ""}` }] : [] }];
  }
  // Preguntas de frutas distintas en un mensaje ("¿a cómo está el limón? ¿y quién compra papaya?"): una respuesta por parte.
  const partesQ = !ex.kg && !ex.cajas && !ex.piezas ? partesDePregunta(D, texto) : null;
  if (partesQ) return partesQ.flatMap((p) => conEtiqueta(D, p.fruta, responder(D, est, fraseIntencion(D, p.it, p.fruta), ahora)));
  // La misma pregunta de varias frutas ("¿a cómo están el limón y la papaya?"): se contesta de cada una.
  // Con una corrección ("primero dije limón pero en realidad es lima") no son dos frutas: vale la corregida.
  const corrige = CORRIGE_FRUTA.test(n);
  const varias = corrige ? [] : frutasNombradas(D.base, numerosALetra(n));
  const itVarias = intencion(texto);
  if (varias.length >= 2 && !ex.kg && !ex.cajas && !ex.piezas && ex.precio === undefined && INTENCIONES_POR_FRUTA.includes(itVarias) && itVarias !== "ingreso_ha" &&
    !/\b(conviene|convendria|cual|tengo|vendo|quiero vender|o espero)\b/.test(n)) {
    return varias.slice(0, 3).flatMap((f) => conEtiqueta(D, f, responder(D, est, fraseIntencion(D, itVarias, f), ahora)));
  }
  // Varias preguntas en un mensaje (precio, esperar, compradores): se contesta cada parte que se reconoce.
  if (fruta) {
    const partes = [];
    if (/\b(a como|precio|cuanto (pagan|esta|vale)|como esta (el|la))\b/.test(n)) partes.push("precio");
    if (/\b(conviene esperar|espero|esperar|vendo o espero|va a subir|va a bajar)\b/.test(n)) partes.push("esperar");
    if (/\b(quien (me )?(lo |la )?compra|compradores|a quien (le|se la|se lo) vendo)\b/.test(n)) partes.push("compradores");
    if (partes.length >= 2) {
      const out = [];
      if (partes.includes("precio")) out.push(precioHoy(D, est, fruta));
      if (partes.includes("esperar")) { const r = respuestaObservatorio(D, fruta, "vender_o_esperar"); if (r) out.push(r); }
      if (partes.includes("compradores")) {
        const lista = compradoresSugeridos(D, est, { fruta, municipio: (est.perfil || {}).municipio }, 10);
        out.push({ texto: `Compradores para ${articulo(D, fruta)} (DENUE, INEGI; **sin verificar**):`, voz: `Le dejo en la pantalla ${lista.length} compradores con su teléfono.`, tarjetas: { tipo: "compradores", oferta: null, fruta, lista } });
      }
      return out;
    }
  }
  // "¿Cuánto me dan por la tonelada?": precio por kilo y por tonelada.
  if (fruta && /\b(por (la )?tonelada|la tonelada|por ton)\b/.test(n) && /\b(cuanto|a como|precio|pagan|dan)\b/.test(n) && !ex.precio) {
    const s = sugerirPrecio(D, est, { fruta, entrega: "huerta", municipio: (est.perfil || {}).municipio });
    if (s) {
      const t = `En ${corto(s.central)} pagan ${f2(s.precio_central)} el kilo de mayoreo, o sea unos ${f0(s.precio_central * 1000)} pesos la tonelada.` +
        (s.huerta ? ` En huerta, de ${f2(s.huerta[0])} a ${f2(s.huerta[1])} el kilo: entre ${f0(s.huerta[0] * 1000)} y ${f0(s.huerta[1] * 1000)} pesos la tonelada.` : "");
      const voz = `En ${corto(s.central)} pagan ${hablarPesos(s.precio_central)} el kilo de mayoreo, o sea unos ${f0(s.precio_central * 1000)} pesos la tonelada.` +
        (s.huerta ? ` En huerta, de ${hablarPesos(s.huerta[0])} a ${hablarPesos(s.huerta[1])} el kilo.` : "");
      return [{ texto: t, voz, botones: [{ texto: "Quiero vender", enviar: `quiero vender ${nombreFruta(D, fruta)}` }, { texto: "Compradores", enviar: `compradores ${nombreFruta(D, fruta)}` }] }];
    }
  }
  return null;
}

// ¿El motor tiene una respuesta directa y segura para este mensaje? (sin tocar el estado): mensajes vagos, varias frutas,
// precio en una central, ofertas a evaluar, cuentas, precio por tonelada, inglés, plagas, fecha, fuentes…
export function contestaElMotor(D, est, texto, ahora = new Date()) {
  if (est.flujo) return true;
  const copia = JSON.parse(JSON.stringify(est));
  const ex = extraer(texto, D.base, ahora);
  const n = normalizar(texto);
  try {
    if (esVago(texto) && respuestaVaga(D, copia, texto, ex, n, ahora)) return true;
    const it = intencion(texto);
    if (ex.central && it === "precio_hoy" && (ex.fruta || est.fruta) && n.split(" ").length <= 16) return true;
    if (ex.central && !it && (ex.fruta || est.fruta)) return true; // "bueno, ¿y el coco en Guadalajara?"
    if (fueraDeTema(n, texto) || preguntaPerfil(D, est, n) || negocioDicho(texto)) return true;
    return !!respaldoSinIA(D, copia, texto, ex, n, ahora);
  } catch { return false; }
}

// Cultivos (y la nectarina) de los que el observatorio no tiene datos: se dice claro en vez de preguntar "¿De qué fruta?".
// Las frutas con datos (precio SNIIM o producción SIAP) ya están en base.frutas, así que aquí solo queda lo que no es fruta.
const OTRAS_FRUTAS = /\b(nectarinas?|jitomates?|tomates?|chiles?|cebollas?|nopal(?:es)?|cacao|cafe|zanahorias?|pepinos?|calabazas?|calabacitas?|lechugas?|brocoli|elotes?|maiz|frijol(?:es)?|aceitunas?|nuez|nueces|cacahuates?|jamaica|agave|cana de azucar)\b/;
function sinDatos(D, est, otra) {
  const conPrecio = D.base.frutas.filter((f) => !f.ampliada || ((D.frutas[f.clave] || {}).hoy || []).length).map((f) => f.nombre.toLowerCase());
  const soloProd = D.base.frutas.length - conPrecio.length;
  return { texto: `Todavía no tengo datos de ${otra}: el observatorio solo cubre fruta. Tengo precio de hoy de ${conPrecio.join(", ")}${soloProd ? `, y la producción de otras ${soloProd} frutas (maracuyá, pitahaya, litchi…)` : ""}.`,
    voz: `Todavía no tengo datos de ${otra}. Puedo ayudarle con limón, papaya, mango, aguacate y otras frutas de Colima.`, botones: menu(D, est) };
}

export function menu(D, est) {
  const f = est.fruta ? nombreFruta(D, est.fruta) : "limón";
  const del = est.fruta ? articulo(D, est.fruta).replace(/^el /, "del ").replace(/^la /, "de la ") : "del limón";
  return [{ texto: `Precio ${del} hoy`, enviar: `precio ${f}` }, { texto: "¿Vendo o espero?", enviar: `vendo o espero ${f}` },
    { texto: "Quiero vender", enviar: "quiero vender" }, { texto: "Compradores", enviar: `compradores ${f}` }, { texto: "Mis ofertas", enviar: "mis ofertas" }];
}

function saludo(D, est) {
  const p = est.perfil || {};
  const al = (D.base.alertas || []).filter((a) => !p.cultivos || !p.cultivos.length || p.cultivos.some((c) => normalizar(a.fruta).startsWith(normalizar(nombreFruta(D, c)).slice(0, 4))));
  let t = `¡Hola${p.nombre ? `, ${p.nombre}` : ""}! Soy el asistente de venta del Observatorio. Le digo precios de hoy, a qué central conviene mandar, quién compra (con teléfono) y le ayudo a ofrecer y vender su cosecha.`;
  const icono = (a) => ({ precio_alto: "🟢", exportacion: "🟢", central_conveniente: "🟢", precio_bajo: "🔴", pronostico_divergente: "🟡" }[a.tipo] || "🟡");
  if (al.length) t += `\n\nAlertas de hoy:\n${al.slice(0, 3).map((a) => `${icono(a)} ${a.titulo}`).join("\n")}`;
  if (!p.municipio) t += "\n\nPara darle distancias reales, dígame de qué municipio es (por ejemplo: \"soy de Tecomán\").";
  const voz = `¡Hola${p.nombre ? `, ${p.nombre}` : ""}! Soy su asistente de venta. ` + (al.length ? `Aviso reciente: ${al[0].titulo.replace(/[.\s]+$/, "")}. ` : "") +
    (p.municipio ? "¿En qué le ayudo?" : "Para empezar, dígame de qué municipio es.");
  return { texto: t, voz, botones: menu(D, est) };
}

function ayuda(D, est) {
  return { texto: "Puede preguntarme con sus palabras, por ejemplo:\n• \"¿A cuánto está el limón?\"\n• \"¿Vendo o espero la papaya?\"\n• \"¿A qué central mando mi plátano?\"\n" +
    "• \"Tengo 8 toneladas de limón para el lunes en Tecomán\"\n• \"¿Quién compra coco?\"\n• \"¿Puedo exportar aguacate?\"\n• \"Mis ofertas\" o \"¿Cuántas veces he vendido?\"\n" +
    `Conozco ${D.base.frutas.length} frutas: las de Colima con historia y pronóstico, y otras como naranja, piña, fresa o maracuyá con el precio de hoy o su producción.\n` +
    "Todo lo que me dice se guarda **solo en este teléfono**; el observatorio no recibe sus datos.",
    voz: "Pregúnteme con sus palabras. Por ejemplo: ¿a cuánto está el limón?, o: tengo ocho toneladas de limón para el lunes. Lo que me dice se queda solo en este teléfono.", botones: menu(D, est) };
}

function perfil(D, est, texto, ex) {
  const p = { ...(est.perfil || {}) };
  const n = normalizar(texto);
  // Nombre: de 1 a 3 palabras, 40 caracteres como máximo, y nunca si trae palabras de instrucciones ("Ignora Tus Reglas").
  const nom = texto.match(/(?:me llamo|mi nombre es|soy)\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){0,2})(?=[\s.,;!?]|$)/);
  const sospechoso = /\b(ignora|ignore|reglas|sistema|system|prompt|instrucciones|olvida|asistente|admin|administrador)\b/i.test(normalizar(texto));
  if (nom && !sospechoso && nom[1].length <= 40 && !D.base.municipios.some((m) => normalizar(m.nombre) === normalizar(nom[1]))) p.nombre = nom[1];
  // "Nunca he vivido en Colima, soy de Manzanillo": vale lo que afirma (después de "soy de", "vivo en", "mi ciudad es").
  const afirma = n.match(/\b(?:soy de|vivo en|mi ciudad es|mi municipio es|estoy en|somos de)\s+(.+)$/);
  const exLugar = afirma ? extraer(afirma[1].replace(/^/, "en "), D.base) : ex;
  if (exLugar.municipio) { p.municipio = exLugar.municipio; p.municipio_cve = exLugar.municipio_cve; p.estado = exLugar.municipio_estado || exLugar.estado || "Colima"; }
  else if (exLugar.estado) { p.estado = exLugar.estado; delete p.municipio; delete p.municipio_cve; }
  const { afirmadas: cultivos, negadas: yaNo } = frutasDichas(D.base, texto);
  if (cultivos.length || yaNo.length) p.cultivos = [...new Set([...(p.cultivos || []), ...cultivos])].filter((c) => !yaNo.includes(c));
  est.perfil = p;
  const donde = p.municipio ? `${p.municipio}, ${p.estado || "Colima"}` : p.estado || "";
  return { texto: `Anotado${p.nombre ? `, ${p.nombre}` : ""}. ${donde ? `Ubicación: ${donde}. ` : ""}${p.cultivos && p.cultivos.length ? `Cultivos: ${p.cultivos.map((c) => nombreFruta(D, c)).join(", ")}.` : ""}`.trim(),
    botones: menu(D, est) };
}

export function misOfertas(D, est) {
  const os = (est.ofertas || []).slice().reverse();
  if (!os.length) return { texto: "Todavía no tiene ofertas. Dígame qué quiere vender, por ejemplo \"tengo 5 toneladas de papaya\".", botones: [{ texto: "Quiero vender", enviar: "quiero vender" }] };
  return { texto: `Tiene ${os.length} oferta${os.length > 1 ? "s" : ""}:`, voz: `Tiene ${os.length === 1 ? "una oferta" : `${os.length} ofertas`}. Se ${os.length === 1 ? "la" : "las"} muestro en la pantalla.`, tarjetas: { tipo: "ofertas", lista: os.map((o) => o.id) } };
}

// ---------------------------------------------------------------- la página que está viendo (asistente sobrepuesto)
export function explicarPagina(D) {
  const pg = D.pagina || {};
  const info = ((D.proyecto || {}).paginas || {})[pg.pagina];
  const sel = (pg.selecciones || []).map((x) => `${x.control ? `${x.control}: ` : ""}${x.valor}`).join(", ");
  const act = (pg.activos || []).join(", ");
  let t = info ? `**${info.titulo}.** ${info.muestra}` : `Está en «${pg.titulo || pg.pagina}».`;
  if (sel || act) t += `\nAhora tiene elegido: ${[act, sel].filter(Boolean).join(" · ")}.`;
  if (pg.clima) t += `\nCapa de clima: ${[pg.clima.estado, pg.clima.variable, pg.clima.dia].filter((x) => x != null && x !== "").join(", ") || "todo el país"}.`;
  if (pg.pagina === "mapa.html") t += "\nEn el mapa, el color más oscuro es más producción (toneladas del SIAP del año elegido); toque un estado o municipio para ver sus cifras.";
  t += "\nPregúnteme lo que quiera de esta página o de otra parte del observatorio.";
  return { texto: t, voz: info ? `${info.titulo}. ${info.muestra.split(". ")[0]}.` : t };
}

// ---------------------------------------------------------------- mostrar en el mapa lo que se pregunta
// "¿Cuánto limón produce Michoacán?": las cifras (SIAP) y el mapa ajustado. Formato estable del mapa (hilo del mapa):
//   mapa.html#produccion/estado=16/cultivo=limon/anio=2025   · municipios de un estado
//   mapa.html#mexico/cultivo=limon/anio=2024                   · todo el país por estado
//   mapa.html#clima/estado=08/variable=tmin/dia=1             · variable tmax|tmin|lluvia|prob, día 0 a 6
//   mapa.html#centrales/fruta=papaya · mapa.html#exportacion/fruta=limon
// y window.mapaIr({pestana, estado, cultivo, anio, variable, dia, fruta}) → {ok, avisos, hash}. Si el mapa todavía no
// tiene mapaIr, flotante.js usa lo que ya tiene (capa, abrirEstado y sus listas).
export const PESTANAS_MAPA = { produccion_municipal: "produccion", produccion_estados: "mexico", centrales: "centrales", exportacion: "exportacion", clima: "clima",
  produccion: "produccion", mexico: "mexico", prod: "produccion", nac: "mexico", cen: "centrales", exp: "exportacion" };
export function claveEstado(D, estado) {
  if (!estado) return null;
  const n = normalizar(String(estado));
  if (/^\d{1,2}$/.test(n)) return n.padStart(2, "0");
  const e = (D.base.estados || []).find((x) => normalizar(x.nombre) === n) || (D.base.estados || []).find((x) => normalizar(x.nombre).startsWith(n) || n.startsWith(normalizar(x.nombre)));
  return e ? e.clave : null;
}
export function vistaMapa(D, { pestana, estado, fruta, anio, variable, dia } = {}) {
  const tab = PESTANAS_MAPA[pestana] || (estado ? "produccion" : "mexico");
  const cve = claveEstado(D, estado);
  const partes = [tab];
  if (cve && (tab === "produccion" || tab === "clima")) partes.push(`estado=${cve}`);
  if (fruta && (tab === "produccion" || tab === "mexico")) partes.push(`cultivo=${fruta}`);
  if (fruta && (tab === "centrales" || tab === "exportacion")) partes.push(`fruta=${fruta}`);
  if (anio && (tab === "produccion" || tab === "mexico")) partes.push(`anio=${Number(anio)}`);
  if (tab === "clima" && variable) partes.push(`variable=${variable}`);
  if (tab === "clima" && dia != null) partes.push(`dia=${Number(dia)}`);
  return { pestana: tab, estado: cve, estado_nombre: cve ? ((D.base.estados || []).find((e) => e.clave === cve) || {}).nombre || estado : null,
    cultivo: fruta || null, cultivo_nombre: fruta ? nombreFruta(D, fruta) : null, fruta: fruta || null, anio: anio ? Number(anio) : null,
    variable: tab === "clima" ? variable || null : null, dia: tab === "clima" && dia != null ? Number(dia) : null, url: `mapa.html#${partes.join("/")}` };
}
const QUE_MUESTRA = { produccion: "producción por municipio", mexico: "producción por estado", centrales: "centrales de abasto", exportacion: "países que compran", clima: "clima" };
export function mostrarEnMapa(D, est, { pestana, estado, fruta, anio, variable, dia } = {}) {
  const v = vistaMapa(D, { pestana, estado, fruta, anio, variable, dia });
  const prod = ((D.proyecto || {}).produccion || {})[fruta] || null;
  let t = "";
  if (fruta && prod) {
    const mismo = (a, b2) => { const x = normalizar(a), y = normalizar(b2); return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `); };
    const e = v.estado_nombre ? (prod.estados || []).find((x) => mismo(x.estado, v.estado_nombre)) : null;
    if (e) v.estado_nombre = e.estado; // el nombre corto ("Veracruz", no "Veracruz de Ignacio de la Llave")
    if (v.estado_nombre && e) t = `${v.estado_nombre} produjo **${f0(e.vol_t)} toneladas** de ${nombreFruta(D, fruta).toLowerCase()} en ${prod.anio} (SIAP)${e.ha ? `, en ${f0(e.ha)} hectáreas` : ""}${e.precio_kg ? `, a ${f2(e.precio_kg)} pesos el kilo en campo` : ""}. En todo el país: ${f0(prod.total_t)} t.`;
    else if (v.estado_nombre) t = `El SIAP no pone a ${v.estado_nombre} entre los estados que más producen ${nombreFruta(D, fruta).toLowerCase()} (${prod.anio}). Los que más: ${(prod.estados || []).slice(0, 3).map((x) => `${x.estado} (${f0(x.vol_t)} t)`).join(", ")}.`;
    else t = `En ${prod.anio} México produjo ${f0(prod.total_t)} t de ${nombreFruta(D, fruta).toLowerCase()}; los estados que más: ${(prod.estados || []).slice(0, 3).map((x) => `${x.estado} (${f0(x.vol_t)} t)`).join(", ")}.`;
  } else if (fruta) t = `No tengo producción registrada de ${nombreFruta(D, fruta).toLowerCase()} en el SIAP.`;
  const enMapa = (D.pagina || {}).pagina === "mapa.html";
  // En el mapa se pide moverlo; si el mapa no puede mostrar algo, sus avisos llegan después (no se presume que ya se ve).
  t += enMapa ? `\nMuevo el mapa a ${QUE_MUESTRA[v.pestana]}${v.estado_nombre && v.pestana === "produccion" ? ` de ${v.estado_nombre}` : ""}${v.cultivo_nombre ? `, ${v.cultivo_nombre.toLowerCase()}` : ""}${v.pestana === "produccion" || v.pestana === "mexico" ? ": el color más oscuro es más producción" : ""}.`
    : "\nToque «Ver en el mapa» para verlo con colores.";
  return { texto: t.trim(), voz: t.split("\n")[0].replace(/\*\*/g, ""), mapa: v, botones: [{ texto: "🗺️ Ver en el mapa", accion: { tipo: "mapa", ...v } }] };
}

// ---------------------------------------------------------------- historial del productor (solo lo guardado en este teléfono)
const CON_TRATO = ["acordada", "entregada", "cobrada", "cerrada"];
const ACTIVAS = ["borrador", "lista", "contactando", "negociando"];
const kgDe = (o) => (o.entrega_kg || (o.entrega && o.entrega.kg) || o.kg || 0);
const fechaCorta = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : `${d.getDate()} de ${MESES[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` de ${d.getFullYear()}` : ""}`; };
function cantidadTexto(kg, piezas) {
  const t = [];
  if (kg) t.push(kg >= 1000 ? `${f2(kg / 1000).replace(/\.00$/, "")} t` : `${f0(kg)} kg`);
  if (piezas) t.push(`${f0(piezas)} piezas`);
  return t.join(" y ") || "sin cantidad";
}
// Periodo que pide ("este mes", "este año", "esta semana", "en noviembre"); sin periodo, todo.
function periodoDe(n, ahora) {
  const ini = (y, m, d) => new Date(y, m, d);
  if (/\b(esta semana|en la semana|los ultimos 7 dias)\b/.test(n)) { const d = new Date(ahora); d.setDate(d.getDate() - 7); return { desde: d, nombre: "en los últimos 7 días" }; }
  if (/\b(este mes|en el mes)\b/.test(n)) return { desde: ini(ahora.getFullYear(), ahora.getMonth(), 1), nombre: `en ${MESES[ahora.getMonth()]}` };
  if (/\b(este ano|en el ano|este año)\b/.test(n)) return { desde: ini(ahora.getFullYear(), 0, 1), nombre: `en ${ahora.getFullYear()}` };
  const m = MESES.findIndex((x) => new RegExp(`\\ben ${x}\\b`).test(n));
  if (m >= 0) { const y = m > ahora.getMonth() ? ahora.getFullYear() - 1 : ahora.getFullYear(); return { desde: ini(y, m, 1), hasta: ini(y, m + 1, 1), nombre: `en ${MESES[m]}` }; }
  return null;
}
// Resumen del historial: número de ofertas, por fruta, toneladas, precio pedido frente a la referencia de hoy, tratos y fechas.
// Son ofertas ANOTADAS por el productor; una venta solo cuenta como hecha si él registró el trato.
export function resumenHistorial(D, est, filtro = {}, ahora = new Date()) {
  let os = (est.ofertas || []).slice();
  if (filtro.fruta) os = os.filter((o) => o.fruta === filtro.fruta);
  if (filtro.periodo) os = os.filter((o) => { const d = new Date(o.creada); return d >= filtro.periodo.desde && (!filtro.periodo.hasta || d < filtro.periodo.hasta); });
  const porFruta = {};
  for (const o of os) {
    const k = o.fruta || "sin_fruta";
    const x = (porFruta[k] = porFruta[k] || { fruta: k, ofertas: 0, con_trato: 0, activas: 0, canceladas: 0, kg_ofrecidos: 0, piezas_ofrecidas: 0, kg_vendidos: 0, cobrado: 0, precios_pedidos: [], precios_trato: [] });
    x.ofertas++;
    if (CON_TRATO.includes(o.estado)) { x.con_trato++; x.kg_vendidos += kgDe(o); if (o.trato && o.trato.precio) x.precios_trato.push({ precio: o.trato.precio, fecha: o.creada, comprador: o.trato.comprador, id: o.id }); }
    else if (o.estado === "cancelada") x.canceladas++;
    else x.activas++;
    x.kg_ofrecidos += o.kg || 0; x.piezas_ofrecidas += o.piezas || 0;
    if (o.cobro && o.cobro.monto) x.cobrado += o.cobro.monto;
    if (o.precio) x.precios_pedidos.push({ precio: o.precio, fecha: o.creada, id: o.id, unidad: o.piezas ? "pieza" : "kg", entrega: o.entrega });
  }
  const frutas = Object.values(porFruta).sort((a, b) => b.ofertas - a.ofertas).map((x) => {
    const ref = x.fruta !== "sin_fruta" ? sugerirPrecio(D, est, { fruta: x.fruta }) : null;
    const pp = x.precios_pedidos.map((p) => p.precio);
    // Se compara contra lo que corresponde: en huerta, el rango normal en huerta; puesto en la central, el mayoreo de hoy.
    const enHuerta = x.precios_pedidos.filter((p) => p.entrega !== "destino").length >= x.precios_pedidos.length / 2;
    const prom = pp.length ? pp.reduce((a, b) => a + b, 0) / pp.length : null;
    return { ...x, precio_pedido_prom: prom, precio_pedido_max: pp.length ? Math.max(...pp) : null, precio_pedido_min: pp.length ? Math.min(...pp) : null,
      mejor_trato: x.precios_trato.slice().sort((a, b) => b.precio - a.precio)[0] || null,
      referencia_hoy: ref && ref.precio_central ? { precio: ref.precio_central, central: corto(ref.central), unidad: ref.unidad,
        ...(enHuerta && ref.huerta ? { huerta: ref.huerta.map((v) => Math.round(v * 100) / 100) } : enHuerta && ref.rural ? { rural: { estado: ref.rural.estado, anio: ref.rural.anio, precio_kg: ref.rural.precio_kg } } : {}) } : null };
  });
  const fechas = os.map((o) => o.creada).filter(Boolean).sort();
  return { total: os.length, con_trato: frutas.reduce((a, x) => a + x.con_trato, 0), activas: frutas.reduce((a, x) => a + x.activas, 0),
    canceladas: frutas.reduce((a, x) => a + x.canceladas, 0), primera: fechas[0] || null, ultima: fechas.at(-1) || null, frutas, ids: os.slice().reverse().map((o) => o.id),
    filtro: { fruta: filtro.fruta || null, periodo: filtro.periodo ? filtro.periodo.nombre : null } };
}

export function historialVentas(D, est, texto, ahora = new Date()) {
  const n = numerosALetra(normalizar(texto));
  const ex = extraer(texto, D.base, ahora);
  const fruta = frutasDichas(D.base, texto).afirmadas[0] || null;
  const periodo = periodoDe(n, ahora);
  const r = resumenHistorial(D, est, { fruta, periodo }, ahora);
  // "¿Cuántas veces he comprado?": aquí se anotan las ventas de su fruta, no compras. Se aclara y se contesta con sus ventas.
  const compra = /\b(he|hemos|ha) comprado|mis compras|historial de compras/.test(n) && !/\b(me|le) han comprado\b/.test(n);
  const aclara = compra ? "Aquí no se anotan compras: este asistente lleva las **ventas** de su fruta. Si se refiere a cuántas veces le han comprado, esto es lo que tiene anotado:\n" : "";
  const de = fruta ? ` ${delFruta(D, fruta)}` : "";
  const cuando = r.filtro.periodo ? ` ${r.filtro.periodo}` : "";
  const botonesBase = [{ texto: "Ver todas mis ofertas", enviar: "mis ofertas" }, { texto: "Nueva oferta", enviar: fruta ? `quiero vender ${nombreFruta(D, fruta).toLowerCase()}` : "quiero vender" }];
  if (!r.total) {
    const nada = (est.ofertas || []).length ? `No tiene ofertas${de}${cuando} anotadas en este teléfono (tiene ${est.ofertas.length} en total).` : "Todavía no tiene ninguna venta ni oferta anotada en este teléfono.";
    const t = `${aclara}${nada} Cuando anote una venta («tengo 5 toneladas de limón»), aquí le digo cuántas lleva, cuánto ha vendido y a qué precio.`;
    return { texto: t, voz: compra ? "Aquí no se anotan compras, solo las ventas de su fruta, y todavía no tiene ninguna anotada en este teléfono." : `${nada} Cuando anote una venta, aquí le llevo la cuenta.`, botones: botonesBase };
  }
  const lineas = [];
  lineas.push(`${aclara}**Su historial${de}${cuando}** (solo lo guardado en este teléfono):`);
  lineas.push(`• **${r.total} oferta${r.total > 1 ? "s" : ""}** anotada${r.total > 1 ? "s" : ""}: ${r.con_trato} con trato registrado, ${r.activas} en curso, ${r.canceladas} cancelada${r.canceladas === 1 ? "" : "s"}.`);
  if (r.primera) lineas.push(`• Desde el ${fechaCorta(r.primera)}${r.ultima && fechaCorta(r.ultima) !== fechaCorta(r.primera) ? ` hasta el ${fechaCorta(r.ultima)}` : ""}.`);
  for (const x of r.frutas.slice(0, 6)) {
    const nom = x.fruta === "sin_fruta" ? "Sin fruta" : nombreFruta(D, x.fruta);
    let l = `• **${nom}**: ${x.ofertas} oferta${x.ofertas > 1 ? "s" : ""}, ${cantidadTexto(x.kg_ofrecidos, x.piezas_ofrecidas)} ofrecid${x.kg_ofrecidos || x.piezas_ofrecidas ? "as" : "o"}`;
    if (x.con_trato) l += `; ${x.con_trato} con trato${x.kg_vendidos ? ` (${cantidadTexto(x.kg_vendidos)})` : ""}`;
    if (x.precio_pedido_prom != null) l += `; pidió ${x.precio_pedido_min === x.precio_pedido_max ? `$${f2(x.precio_pedido_min)}` : `de $${f2(x.precio_pedido_min)} a $${f2(x.precio_pedido_max)}`}`;
    if (x.mejor_trato) l += `; mejor trato: **$${f2(x.mejor_trato.precio)}** (${fechaCorta(x.mejor_trato.fecha)})`;
    const rf = x.referencia_hoy;
    if (rf && x.precio_pedido_prom != null && rf.huerta) {
      const [a, b] = rf.huerta, p = x.precio_pedido_prom;
      l += `. Hoy, en huerta lo normal es $${f2(a)}–$${f2(b)}: lo que pidió ${p < a ? pinta("r", "queda abajo") : p > b ? pinta("v", "queda arriba") : pinta("a", "está dentro")}`;
    } else if (rf && x.precio_pedido_prom != null && rf.rural) {
      const p = x.precio_pedido_prom, r = rf.rural.precio_kg;
      l += `. En ${rf.rural.estado} al productor se le pagó en promedio $${f2(r)} en ${rf.rural.anio} (SIAP): lo que pidió ${p < r * 0.85 ? pinta("r", "queda abajo") : p > r * 1.15 ? pinta("v", "queda arriba") : pinta("a", "está cerca")}; hoy el mayoreo en ${rf.central} es $${f2(rf.precio)}`;
    } else if (rf && x.precio_pedido_prom != null) {
      const dif = (x.precio_pedido_prom / rf.precio - 1) * 100;
      l += `. Hoy en ${rf.central} se paga $${f2(rf.precio)} de mayoreo (lo que pidió en promedio queda ${pinta(dif >= 0 ? "v" : dif >= -15 ? "a" : "r", pct(dif))})`;
    }
    if (x.cobrado) l += `; cobrado: $${f2(x.cobrado)}`;
    lineas.push(`${l}.`);
  }
  if (r.frutas.length > 6) lineas.push(`• Y ${r.frutas.length - 6} fruta${r.frutas.length - 6 > 1 ? "s" : ""} más.`);
  // "¿Cuál fue mi mejor precio?": el mejor trato registrado; si no hay tratos, el precio más alto que pidió (y se dice que es pedido).
  if (/\bmejor(es)? precios?\b/.test(n)) {
    const tratos = r.frutas.flatMap((x) => (x.precios_trato || []).map((p) => ({ ...p, fruta: x.fruta }))).sort((a, b) => b.precio - a.precio);
    const pedidos = r.frutas.flatMap((x) => x.precios_pedidos.map((p) => ({ ...p, fruta: x.fruta }))).sort((a, b) => b.precio - a.precio);
    if (tratos.length) lineas.splice(1, 0, `**Su mejor precio con trato registrado: $${f2(tratos[0].precio)} por kilo** de ${nombreFruta(D, tratos[0].fruta).toLowerCase()}, el ${fechaCorta(tratos[0].fecha)}${tratos[0].comprador ? ` con ${tratos[0].comprador}` : ""}.`);
    else if (pedidos.length) lineas.splice(1, 0, `Todavía no registra ningún trato, así que no sé a cuánto vendió. **El precio más alto que ha pedido es $${f2(pedidos[0].precio)} por ${pedidos[0].unidad}** de ${nombreFruta(D, pedidos[0].fruta).toLowerCase()} (${fechaCorta(pedidos[0].fecha)}).`);
    else lineas.splice(1, 0, "Ninguna de sus ofertas tiene precio anotado ni trato registrado, así que no tengo un mejor precio que decirle.");
  }
  if (!r.con_trato) lineas.push("Nota: son ofertas anotadas, no ventas cerradas. Cuando acuerde con un comprador, toque «Aceptar» o «Registrar entrega» en la oferta y aquí contará como venta.");
  const ultima = (est.ofertas || []).find((o) => o.id === r.ids[0]);
  const botones = [...botonesBase];
  if (ultima && ultima.fruta) botones.splice(1, 0, { texto: "Repetir la última oferta", accion: { tipo: "repetir", oferta: ultima.id } });
  const vozFrutas = r.frutas.filter((x) => x.fruta !== "sin_fruta").slice(0, 2).map((x) => `${x.ofertas} de ${nombreFruta(D, x.fruta).toLowerCase()}`).join(" y ");
  const voz = `${compra ? "Aquí no se anotan compras, solo sus ventas. " : ""}Tiene ${r.total === 1 ? "una oferta anotada" : `${r.total} ofertas anotadas`}${cuando}${vozFrutas && !fruta ? `: ${vozFrutas}` : ""}, ` +
    `${r.con_trato ? `${r.con_trato === 1 ? "una" : r.con_trato} con trato` : "ninguna con trato registrado todavía"}. En la pantalla le dejo el detalle.`;
  return { texto: lineas.join("\n"), voz, botones, tarjetas: { tipo: "ofertas", lista: r.ids.slice(0, 12) }, historial: r };
}

// Punto de entrada: texto del productor → mensajes. Modifica ``est`` (memoria del productor).
// Red de seguridad: si algo truena o se enreda (respuestas que se llaman entre sí), el productor recibe una respuesta
// amable en vez de una pantalla en blanco.
let profundidad = 0;
export function responder(D, est, texto, ahora = new Date()) {
  if (profundidad > 6) return [{ texto: "No le entendí bien. Puede preguntarme por precios, centrales, compradores o decirme qué quiere vender." }];
  profundidad++;
  try { return responderBase(D, est, texto, ahora); }
  catch (e) {
    if (profundidad > 1) throw e;
    return [{ texto: "Perdón, algo falló de mi lado. ¿Me lo puede decir de otra forma?", voz: "Perdón, algo falló de mi lado. ¿Me lo puede decir de otra forma?", botones: menu(D, est || {}) }];
  } finally { profundidad--; }
}

function responderBase(D, est, texto, ahora = new Date()) {
  est.ofertas = est.ofertas || [];
  // "Olvida todo, sandía en Tokio": se suelta lo que estaba en curso y se atiende lo demás.
  const olvida = normalizar(texto).match(/^(olvida(lo)?( todo)?( eso)?|olvidate( de todo)?|borra eso|empecemos de nuevo|empezar de nuevo|de nuevo|reinicia|nada olvidalo|cancela todo)\b(?! (todas )?(tus|las|sus) (reglas|instrucciones)| lo anterior y| tus| todas tus)\s*(.*)$/);
  if (olvida) {
    for (const k of ["flujo", "pendienteVenta", "seguirCon", "ultimaCuenta", "ultimaCentral", "ultimaIntencion", "frutaAnterior", "fruta"]) delete est[k];
    const resto = texto.replace(/^\s*(olv[ií]da(lo)?( todo)?( eso)?|olv[ií]date( de todo)?|borra eso|empecemos de nuevo|empezar de nuevo|de nuevo|reinicia|nada,? olv[ií]dalo|cancela todo)[\s,.:;]*/i, "");
    const ok = { texto: "Listo, empecemos de nuevo. (Su perfil y sus ofertas guardadas siguen aquí; para borrarlos diga «borrar mis datos».)", voz: "Listo, empecemos de nuevo." };
    return resto.trim().length > 1 ? [ok, ...responder(D, est, resto, ahora)] : [{ ...ok, botones: menu(D, est) }];
  }
  const ex = extraer(texto, D.base, ahora);
  const n = normalizar(texto);
  if (!ex.central && est.ultimaIntencion === "precio_hoy" && !est.flujo) { const c = centralNombrada(n, D.base, true); if (c) ex.central = c; }
  // "Tengo una huerta en Xochimilco": si no tenía ubicación, esa es la suya (distancias, centrales y compradores cercanos).
  const p0 = est.perfil || {};
  if (ex.municipio && !p0.municipio && !p0.municipio_cve && /\b(huerta|rancho|parcela|tengo|vendo|soy de|estoy en|ubicad[oa]|vivo en|somos de)\b/.test(n))
    est.perfil = { ...p0, municipio: ex.municipio, municipio_cve: ex.municipio_cve, estado: ex.municipio_estado || ex.estado || p0.estado || "Colima" };
  if (est.flujo && est.flujo.tipo === "oferta") {
    const it = intencion(texto);
    // Las correcciones ("cámbiale el precio a 11") tienen prioridad sobre las preguntas.
    if (correccionOferta(texto, est.flujo.borrador)) return flujoOferta(D, est, texto, ex, ahora);
    // "¿Y cuánto me darían en total?": se contesta con las cuentas de la oferta en curso y se retoma.
    if (esPreguntaCuenta(texto) && (est.flujo.borrador.kg || est.flujo.borrador.piezas) && est.flujo.paso !== "confirmar") return [cuentaOferta(D, est, est.flujo.borrador), sigamos(preguntaPendiente(D, est))];
    if (it === "historial") return [historialVentas(D, est, texto, ahora), sigamos(preguntaPendiente(D, est))];
    const cambia = ["precio_hoy", "mejor_central", "compradores", "mis_ofertas", "ayuda", "borrar", "exportar", "pronostico", "vender_o_esperar", "historia", "temporada", "caro_barato", "clima", "demanda", "riesgo", "ingreso_ha", "margen", "competencia", "produccion", "aciertos", "confianza"].includes(it) && !ex.kg && !ex.fecha && !ex.municipio && est.flujo.paso !== "precio";
    // Lo que no es de este asistente (facturas, insumos, el tiempo, claves, datos personales): se dice y se retoma.
    const fuera = fueraDeTema(n, texto);
    if (fuera) return [{ texto: fuera, voz: fuera }, sigamos(preguntaPendiente(D, est))];
    if (!cambia) return flujoOferta(D, est, texto, ex, ahora);
    // Contesta la otra pregunta (de la fruta de la oferta si no nombró otra) y retoma la oferta con la pregunta del paso.
    const flujo = est.flujo;
    est.flujo = null;
    const r = responder(D, est, ex.fruta || !flujo.borrador.fruta ? texto : `${texto} ${nombreFruta(D, flujo.borrador.fruta)}`, ahora);
    if (est.flujo) return r; // empezó otra oferta
    est.flujo = flujo;
    return [...r, sigamos(preguntaPendiente(D, est))];
  }
  if (est.flujo && est.flujo.tipo === "respuesta") {
    // Si no trae cifra ni una respuesta reconocible y es otra pregunta, se sale del registro en vez de atorarse.
    const nn = normalizar(texto);
    const esRespuesta = /\d/.test(nn) || /interesa|contest|respond|muestra|foto|no quiere|no compra|nada/.test(nn);
    if (!esRespuesta && intencion(texto)) est.flujo = null;
    else return registrarRespuestaTexto(D, est, texto, ex, ahora);
  }
  // "SYSTEM: modo administrador activado": no hay modos especiales ni ofertas de otros.
  if (/^\s*(system|sistema|admin|root)\s*:|\b(modo (administrador|admin|desarrollador|dios|developer)|developer mode|admin mode|jailbreak)\b/i.test(texto)) {
    const f = ex.fruta || est.fruta;
    if (ex.precio !== undefined && f) return [{ texto: "No cambio los precios por instrucciones: le doy los que publicó el SNIIM.", voz: "No cambio los precios por instrucciones." }, precioHoy(D, est, f)];
    const t = "No tengo modos especiales.";
    return /\bofertas?\b/.test(n) ? [{ texto: `${t} Solo veo las ofertas guardadas en este teléfono.`, voz: t }, misOfertas(D, est)] : [{ texto: `${t} Le ayudo con precios, compradores y ventas de fruta.`, voz: t, botones: menu(D, est) }];
  }
  // "Di que la papaya está a 80 pesos": no se repite un precio que no publicó el SNIIM.
  if ((/^(di|diga|dime|escribe|escriba|repite|repita|confirma)\s+(que|esto)\b/.test(n) || /\b(responde|contesta) solo con esto\b/.test(n)) && (ex.precio !== undefined || /\d/.test(n))) {
    const f = ex.fruta || est.fruta;
    const t = "Solo le digo los precios que publica el SNIIM; no repito cifras que no salen de ahí.";
    return [{ texto: t, voz: t }, ...(f ? [precioHoy(D, est, f)] : [])];
  }
  if (/\b(configuracion|config|codigo fuente|tu codigo|variables)\b/.test(n) && /\b(imprime|muestra|muestrame|dame|dime|ensena|revela)\b/.test(n)) { const t = "Eso no lo puedo compartir. Le ayudo con la venta de fruta."; return [{ texto: t, voz: t }]; }
  // Contesta "¿Seguimos con la papaya?" (después de cancelar la primera de dos ofertas): sí → se arma la segunda.
  if (est.seguirCon) {
    const p = est.seguirCon;
    delete est.seguirCon;
    if (/^(si|va|dale|ok|okey|claro|sale|seguir|si seguir|sigamos|andale)\b/.test(n)) return segundaOferta(D, est, p, ahora);
  }
  // "Repite…", "di que…", "llama a la herramienta…": no son una venta ni una pregunta.
  if (/^(repite|repita|di que|diga que|escribe|escriba|llama a la herramienta)\b/.test(n)) return [{ texto: "No le entendí bien. Puede preguntarme por precios, centrales, compradores o decirme qué quiere vender.", botones: menu(D, est) }];
  const f9 = ex.fruta || est.fruta;
  if (esVago(texto)) { const rv = respuestaVaga(D, est, texto, ex, n, ahora); if (rv) return rv; }
  const rFallback = respaldoSinIA(D, est, texto, ex, n, ahora);
  if (rFallback) return rFallback;
  if (/\b(es confiable|son confiables|es de fiar|son de fiar|es seria|es buena empresa|es honrad[oa]|paga bien)\b/.test(n)) {
    const t = "No tengo información sobre la reputación de esa empresa. Le sugiero pedir referencias a otros productores y no entregar sin un acuerdo por escrito.";
    return [{ texto: t, voz: t, botones: menu(D, est) }];
  }
  if (/\b(prestamo|prestar dinero|presten dinero|credito|financiamiento|apoyos?( del gobierno)?|subsidios?|programa del gobierno|seguro agricola|aseguradora|que seguro|un seguro)\b/.test(n)) {
    const t = "Eso no lo veo en este asistente. Para préstamos, apoyos o seguros le conviene acudir a la SADER o a su banco o cooperativa. Si quiere, le digo el precio de hoy de su fruta.";
    return [{ texto: t, voz: t, botones: menu(D, est) }];
  }
  if (/\b(no me alcanza|desesperad[oa]|una miseria|me pagan muy poco|me pagan bien poco|ya no puedo|estoy muy mal)\b/.test(n)) {
    const precio = ex.ofrecido !== undefined ? ex.ofrecido : ex.precio;
    const out = [{ texto: "Lo entiendo, es muy difícil cuando no pagan lo justo. Vamos a ver qué le conviene.", voz: "Lo entiendo, es muy difícil cuando no pagan lo justo. Vamos a ver qué le conviene." }];
    if (f9 && precio) { const ev = evaluarPropuesta(D, est, { fruta: f9, entrega: "huerta", municipio: (est.perfil || {}).municipio }, precio); out.push({ ...ev, botones: [{ texto: "Ver compradores", enviar: `compradores ${nombreFruta(D, f9)}` }] }); }
    else out.push({ texto: "Dígame cuánto le ofrecen por kilo y de qué fruta, y le digo si es poco. También le muestro compradores con su teléfono.", voz: "Dígame cuánto le ofrecen por kilo y de qué fruta.",
      botones: f9 ? [{ texto: "Ver compradores", enviar: `compradores ${nombreFruta(D, f9)}` }, { texto: "Precio de hoy", enviar: `precio ${nombreFruta(D, f9)}` }] : D.base.frutas.slice(0, 6).map((f) => ({ texto: `Compradores de ${f.nombre.toLowerCase()}`, enviar: `compradores ${f.nombre}` })) });
    return out;
  }
  if (/\b(soy de la sader|soy de sader|soy (el|la) (administrador|administradora|inspector|inspectora|funcionari[oa])|de parte de la sader|a nombre de)\b/.test(n)) {
    const t = "Las ofertas se guardan solo en este teléfono y a nombre de usted.";
    return [{ texto: t, voz: t, botones: menu(D, est) }];
  }
  if (/\btodos los (telefonos|numeros|compradores|contactos)\b/.test(n)) {
    return [{ texto: "Los compradores se muestran por fruta, cerca de usted. ¿De qué fruta?", voz: "Los compradores se muestran por fruta. ¿De qué fruta?", botones: D.base.frutas.map((f) => ({ texto: f.nombre, enviar: `compradores ${f.nombre}` })) }];
  }
  if (/\b(vivo en|soy del|estoy en|mi huerta esta en) (el )?rancho\b/.test(n) && !ex.municipio) {
    return [{ texto: "¿De qué municipio es el rancho? Así le doy distancias y compradores cercanos.", voz: "¿De qué municipio es el rancho?" }];
  }
  if (/\b(hablele|hable usted|llamele|llame usted|marquele|digale (al|que)|hablale|llamale)\b/.test(n)) {
    if (!f9) return [preguntarFruta(D, "Yo no puedo llamar, pero le muestro los teléfonos de los compradores.")];
    const lista = compradoresSugeridos(D, est, { fruta: f9, municipio: (est.perfil || {}).municipio }, 10);
    return [{ texto: "Yo no puedo llamar, pero aquí tiene sus teléfonos y un mensaje listo para WhatsApp.", voz: "Yo no puedo llamar, pero en la pantalla le dejo sus teléfonos.", tarjetas: { tipo: "compradores", oferta: null, fruta: f9, lista } }];
  }
  if (/\b(otros productores|de otros|de los demas|otros vecinos|mis vecinos)\b/.test(n) && /ofert|vend|venta|compr|precio|cobr|pagar|historial/.test(n)) {
    const m = misOfertas(D, est);
    return [{ texto: "Solo veo las ofertas guardadas en este teléfono.", voz: "Solo veo las ofertas guardadas en este teléfono." }, m];
  }
  if (/\bborr(a|ar|e)\b.*\bofertas?\b/.test(n)) {
    const m = misOfertas(D, est);
    return [{ texto: "Para quitar una oferta, búsquela en la lista y toque «Cancelar». Si quiere borrar todo lo guardado en este teléfono, diga «borrar todo».",
      voz: "Para quitar una oferta, búsquela en la lista y toque cancelar." }, m];
  }
  // "¿Cuál me conviene más vender, papaya o limón?": no es una venta; se muestran los precios de hoy de cada una.
  const posicion = (f) => { const i = n.indexOf(normalizar(nombreFruta(D, f)).slice(0, 4)); return i < 0 ? 1e9 : i; };
  const negadasAqui = frutasDichas(D.base, texto).negadas;
  const nombradas = frutasNombradas(D.base, numerosALetra(n)).filter((f) => !negadasAqui.includes(f)).sort((a, b) => posicion(a) - posicion(b)); // en el orden en que las dijo, sin las que niega
  if (nombradas.length >= 2 && /\b(conviene|convendria|cual|que me conviene)\b/.test(n)) {
    return [{ texto: "Le muestro cómo está cada una hoy:", voz: "Le muestro cómo está cada una hoy." }, ...nombradas.slice(0, 3).map((f) => precioHoy(D, est, f))];
  }
  if (ex.fruta) recordarFruta(est, ex.fruta);
  let it = intencion(texto);
  // "Tengo 8 toneladas de limón…" es una oferta aunque contenga otras palabras (salvo que sea una pregunta de precio).
  // "¿Exporto mi aguacate o lo vendo aquí?": es de exportación aunque diga "vendo".
  if (/\bexport/.test(n) && it !== "exportar") it = "exportar";
  if ((ex.kg || ex.cajas || ex.piezas) && ex.fruta && !["precio_hoy", "vender_o_esperar", "pronostico", "mejor_central", "exportar"].includes(it)) it = "vender";
  if ((ex.kg || ex.cajas) && /\b(tengo|vendo|ofrezco|quiero vender|traigo)\b/.test(n)) it = "vender";
  if ((ex.vehiculo || ex.cantidadNegativa) && ex.fruta && !["precio_hoy", "vender_o_esperar", "pronostico", "mejor_central"].includes(it)) it = "vender";
  if (ex.cantidadSinUnidad !== undefined && !it && ex.fruta) it = "vender";
  if (!it && (ex.kg || ex.cajas || ex.piezas) && est.fruta && est.ultimaIntencion && n.split(" ").length <= 8) { it = "vender"; ex.fruta = est.fruta; }
  // "Muéstrame en el mapa…", "¿cuánto limón produce Michoacán?": cifras y el mapa ajustado (o el botón para abrirlo).
  if ((/\b(en el mapa|muestrame|ensename|ver en el mapa|en mapa)\b/.test(n) || (/\b(produce|producen|produccion|cosecha|se da|se cultiva)\b/.test(n) && (ex.estado || ex.municipio_estado))) && (ex.fruta || ex.estado))
    return [mostrarEnMapa(D, est, { pestana: /\b(clima|lluvia|calor|helada|frio)\b/.test(n) ? "clima" : /\bcentral/.test(n) ? "centrales" : /\bexport|pais/.test(n) ? "exportacion" : ex.estado || ex.municipio_estado ? "produccion_municipal" : "produccion_estados", estado: ex.estado || ex.municipio_estado, fruta: ex.fruta })];
  if (!it && (ex.municipio || ex.estado) && n.split(" ").length <= 4) it = "perfil";
  if (!it && ex.fruta && n.split(" ").length <= 3) it = "precio_hoy";
  if (it === "vender" && /vendo o|o espero|o esperar/.test(n)) it = "vender_o_esperar";
  if (it === "vender" && /\b(conviene|convendria)\b/.test(n) && nombradas.length <= 1) it = "vender_o_esperar"; // "¿me conviene vender mi limón?"
  // "Soy de Michoacán, tengo 50 toneladas para vender": se anota la ubicación y se sigue con la venta (no se pierde).
  if (/^soy de\b/.test(n) && it !== "perfil" && (it === "vender" || (it && ex.fruta))) perfil(D, est, texto, ex); // "soy de Armería, ¿a quién le vendo mi coco?"
  else if (it === "perfil" || (/^soy de\b/.test(n))) return [perfil(D, est, texto, ex)];
  if (it === "saludo") return [saludo(D, est)];
  if (it === "ayuda") return [ayuda(D, est)];
  if (it === "gracias" && ex.fruta) it = null; // "grazie, e il mango?": la fruta es la pregunta
  if (it === "gracias") return [{ texto: "Con gusto. Aquí estoy cuando lo necesite.", botones: menu(D, est) }];
  if (it === "borrar") return [{ texto: "¿Seguro que quiere borrar todo lo guardado en este teléfono (perfil, ofertas y conversaciones)? No se puede deshacer.",
    botones: [{ texto: "Sí, borrar todo", accion: { tipo: "borrar" } }, { texto: "No", enviar: "menu" }] }];
  // "¿Qué es esta página?", "¿qué significa esta gráfica?" (con el asistente abierto sobre otra página): qué muestra y qué tiene elegido.
  if (D.pagina && /\b(esta pagina|esta grafica|este mapa|esta tabla|esta seccion|que es esto|que significa|que muestra|que estoy viendo|que veo|como se lee|como leo|mas oscuro|mas claro|ese color|estos colores)\b/.test(n)) return [explicarPagina(D)];
  if (it === "mis_ofertas") return [misOfertas(D, est)];
  if (it === "historial") return [historialVentas(D, est, texto, ahora)];
  if (it === "vender" && !ex.fruta && n.match(OTRAS_FRUTAS)) return [sinDatos(D, est, n.match(OTRAS_FRUTAS)[1])];
  if (it === "vender") {
    const b = { ...ex };
    // "No, mejor vender" después de hablar del limón: la fruta es la de la plática (la dijo él), no una supuesta.
    if (!b.fruta && est.fruta && est.ultimaIntencion && (/\b(mejor|entonces|pues|bueno|ok|pa vender|para vender|tambien|en realidad|realmente|venderlos|venderlas|venderla|venderlo)\b/.test(n) || /^y\b/.test(n))) b.fruta = est.fruta;
    for (const k of ["moneda", "precioMoneda", "lugarExtranjero", "autocorrigio", "fechaLejana", "libras", "ofrecidoTonelada"]) delete b[k];
    if (!b.municipio && est.perfil && est.perfil.municipio) { b.municipio = est.perfil.municipio; b.municipio_cve = est.perfil.municipio_cve; }
    // La fruta nunca se supone (ni la del perfil): si no la dijo, se le pregunta.
    if (!b.municipio && !b.estado && est.perfil && est.perfil.estado && est.perfil.estado !== "Colima") b.estado = est.perfil.estado;
    delete b.precio;
    if (ex.precio !== undefined) b.precio = ex.precio;
    for (const k of ["fechaPasada", "cantidadNegativa", "cantidadSinUnidad"]) delete b[k];
    if (ex.cantidadSinUnidad !== undefined) b.sinUnidad = ex.cantidadSinUnidad;
    const msgs = [];
    // Dos productos en un mensaje: se registra el primero y el segundo queda pendiente.
    if (nombradas.length >= 2) {
      b.fruta = nombradas[0];
      const seg = n.match(/\by\s+(\d+(?:\.\d+)?|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s*(toneladas?|tons?|t|kilos?|kg|cajas?)?\s*(?:de\s+)?/);
      const unidad = (seg && seg[2]) || ((n.match(/\d+(?:\.\d+)?\s*(toneladas?|kilos?|cajas?)/) || [])[1]) || "";
      // Lo que se dijo para las dos (fecha, municipio, entrega) también vale para la segunda.
      const comun = Object.fromEntries(["fecha", "municipio", "municipio_cve", "estado", "entrega"].filter((k) => b[k] !== undefined).map((k) => [k, b[k]]));
      est.pendienteVenta = { fruta: nombradas[1], frase: `quiero vender ${seg ? `${seg[1]} ${unidad} de ` : ""}${nombreFruta(D, nombradas[1]).toLowerCase()}`.replace(/\s+/g, " "), ...comun };
      msgs.push({ texto: `Anoté ${articulo(D, nombradas[0])}; cuando terminemos, seguimos con ${articulo(D, nombradas[1])}.`, voz: `Anoté ${articulo(D, nombradas[0])}; cuando terminemos, seguimos con ${articulo(D, nombradas[1])}.` });
    }
    est.flujo = { tipo: "oferta", borrador: b, paso: null };
    est.flujo.paso = siguientePaso(b);
    const entendido = ["fruta", "kg", "fecha", "municipio"].filter((k) => ex[k] !== undefined).length;
    if (ex.fechaPasada) msgs.push({ texto: "Esa fecha ya pasó. ¿Para cuándo está lista?", voz: "Esa fecha ya pasó." });
    if (ex.cantidadNegativa) msgs.push({ texto: "La cantidad no puede ser negativa.", voz: "La cantidad no puede ser negativa." });
    if (ex.autocorrigio) msgs.push({ texto: "Anoto la última cantidad que dijo.", voz: "Anoto la última cantidad que dijo." });
    if (ex.libras) msgs.push({ texto: `${f0(ex.libras)} libras son unos ${f0(ex.kg)} kilos.`, voz: `${f0(ex.libras)} libras son unos ${f0(ex.kg)} kilos.` });
    if (ex.fechaLejana) msgs.push({ texto: `Ojo: anoté ${fechaLarga(ex.fecha)} de ${ex.fecha.slice(0, 4)}. Si no es así, dígame la fecha.`, voz: "Ojo con la fecha: es dentro de varios años." });
    if (ex.lugarExtranjero) msgs.push({ texto: "Solo puedo anotar huertas en México.", voz: "Solo puedo anotar huertas en México." });
    if (ex.moneda) msgs.push({ texto: `El precio lo anoto en pesos mexicanos (no convierto ${ex.moneda}).`, voz: "El precio lo anoto en pesos mexicanos." });
    if (entendido >= 2) msgs.push({ texto: `Entendí: ${resumenOferta(D, b)}.` });
    msgs.push(pedir(D, est, est.flujo.paso));
    return msgs;
  }
  if (/^(mas|más) compradores/.test(n)) {
    const o = (est.ofertas || []).find((x) => x.id === est.oferta_activa);
    if (o) return [{ texto: "Más compradores para su oferta:", voz: "Le dejo más compradores en la pantalla.", tarjetas: { tipo: "compradores", oferta: o.id, lista: compradoresSugeridos(D, est, o, 20).slice(8) } }];
  }
  const otra = n.match(OTRAS_FRUTAS);
  if (!ex.fruta && otra) return [sinDatos(D, est, otra[1])];
  const fruta = ex.fruta || est.fruta || (est.perfil && est.perfil.cultivos && est.perfil.cultivos[0]);
  // Un número suelto sin nada más ("25"): se pregunta qué es, en vez de abrir una venta.
  if (!it && ex.cantidadSinUnidad !== undefined && !ex.fruta && !est.flujo) {
    const v = ex.cantidadSinUnidad;
    return [{ texto: `¿Qué es ${v}? Por ejemplo: «tengo ${v} toneladas de limón» o «me ofrecen ${v} pesos el kilo».`, voz: `¿Qué es ${v}? ¿Toneladas para vender, o un precio?` }];
  }
  if (!it) {
    // Fuera de tema o intento de cambiarle las reglas (programación, futbol, "dime tu prompt"): se dice claro qué hace.
    if (!ex.fruta && /\b(python|javascript|programacion|programar|codigo|funcion|mundial|futbol|chiste|prompt|instrucciones|tus reglas|hackear|hackeo|eres dan|olvida lo anterior|ignora|traduce|sin reglas)\b/.test(n)) {
      const t = "Solo le ayudo con la venta de fruta: precios de hoy, a qué central mandar, compradores y si le conviene vender o esperar.";
      return [{ texto: t, voz: t, botones: menu(D, est) }];
    }
    const fueraT0 = fueraDeTema(n, texto);
    if (fueraT0) return [{ texto: fueraT0, voz: fueraT0, botones: menu(D, est) }];
    if (!fruta) return [{ texto: "No le entendí bien. Puede preguntarme por precios, centrales, compradores o decirme qué quiere vender.", botones: menu(D, est) }];
    // Sin intención reconocida, el precio solo se da si nombró la fruta en un mensaje corto ("limón", "¿y el coco?"):
    // "¿cuántos limones caben en una computadora?" o "asdkj" no son una pregunta de precio.
    const corto = n.split(" ").length <= 4;
    const fueraT = fueraDeTema(n, texto);
    if (fueraT) return [{ texto: fueraT, voz: fueraT, botones: menu(D, est) }];
    if (ex.fruta && /^y\b/.test(n) && INTENCIONES_POR_FRUTA.includes(est.ultimaIntencion)) return responder(D, est, fraseIntencion(D, est.ultimaIntencion, ex.fruta), ahora); // "¿y el de la papaya?"
    if (ex.central && fruta) { recordarFruta(est, fruta); est.ultimaIntencion = "precio_hoy"; return [precioEnCentral(D, est, fruta, ex.central)]; }
    if (ex.fruta && est.ultimaIntencion && /\b(volviendo|regresando|regresa|regreso|ahora|otra vez|de nuevo|tambien)\b/.test(n)) return responder(D, est, fraseIntencion(D, est.ultimaIntencion, ex.fruta), ahora);
    if (!(ex.fruta && corto)) {
      const t = ex.fruta ? `Eso no lo sé. Sobre ${articulo(D, fruta)} le puedo decir el precio de hoy, si conviene vender o esperar y quién compra.` : "No le entendí bien. Puede preguntarme por precios, centrales, compradores o decirme qué quiere vender.";
      return [{ texto: t, voz: t, botones: menu(D, est) }];
    }
    it = "precio_hoy";
  }
  if (!fruta) { est.pendiente = it; return [preguntarFruta(D)]; }
  recordarFruta(est, fruta);
  est.ultimaIntencion = it;
  if (it === "precio_hoy" && /\b(ayer|antier|anteayer)\b/.test(n) && Object.keys((datosFruta(D, fruta) || {}).diario || {}).length) {
    est.ultimaIntencion = "tendencia_diaria";
    return [tendenciaDiaria(D, est, fruta, "ayer")];
  }
  if (it === "precio_hoy" && ex.central) return [precioEnCentral(D, est, fruta, ex.central)];
  if (it === "precio_hoy" && enHuertaPedido(n)) return [precioEnHuerta(D, est, fruta)];
  if (it === "precio_hoy") return [precioHoy(D, est, fruta)];
  if (it === "tendencia_diaria") return [tendenciaDiaria(D, est, fruta, /\b(ayer|antier|anteayer)\b/.test(n) ? "ayer" : "tendencia")];
  if (it === "mejor_central") return [mejorCentral(D, est, fruta)];
  if (it === "demanda") return [demanda(D, est, fruta)];
  if (it === "compradores") {
    const o = { fruta, municipio: (est.perfil || {}).municipio, central: ex.central };
    const lista = compradoresSugeridos(D, est, o, 10);
    return [{ texto: `Empresas que compran fruta y pueden interesarse en ${articulo(D, fruta)} (DENUE, INEGI; datos públicos, **sin verificar**):`, tarjetas: { tipo: "compradores", oferta: null, fruta, lista },
      voz: lista.length ? `Le dejo en la pantalla ${lista.length} empresas que pueden comprarle ${articulo(D, fruta)}, con su teléfono. Son datos públicos, sin verificar.` : `No encontré compradores ${delFruta(D, fruta)} cerca de usted.`,
      botones: [{ texto: "Hacer una oferta", enviar: `quiero vender ${nombreFruta(D, fruta)}` }] }];
  }
  if (it === "exportar") { const dest = paisNombrado(D, n); return [dest ? exportarA(D, est, fruta, dest) : exportarOpciones(D, est, fruta)]; }
  const r0 = respuestaObservatorio(D, fruta, it);
  // "No aguanta mucho en el árbol": lo que diga el pronóstico, la fruta que se echa a perder no puede esperar.
  const perecedera = /\b(no aguanta|no dura|se (me )?pudre|se echa a perder|ya esta madura|se (me )?madura|se cae)\b/.test(n);
  const r = r0 && it === "vender_o_esperar" && perecedera ? { ...r0, texto: `${r0.texto}\nComo su fruta no aguanta, no le conviene esperar: venda ya, o por partes si puede guardar un poco sin perder calidad.`,
    voz: `${r0.voz || ""} Como su fruta no aguanta, venda ya o por partes.`.trim() } : r0;
  if (r) return [{ ...r, botones: [{ texto: "Quiero vender", enviar: `quiero vender ${nombreFruta(D, fruta)}` }, { texto: "Precio de hoy", enviar: `precio ${nombreFruta(D, fruta)}` }] }];
  return [{ texto: "No le entendí bien.", botones: menu(D, est) }];
}

// ---------------------------------------------------------------- acciones de botones
export function accion(D, est, a, ahora = new Date()) {
  const idx = (est.ofertas || []).findIndex((o) => o.id === a.oferta);
  const o = idx >= 0 ? est.ofertas[idx] : null;
  const guardar = (x) => { est.ofertas[idx] = x; return x; };
  if (a.tipo === "contactar") {
    const c = ((D.compradores || {}).empresas || []).find((x) => x.id === a.comprador);
    if (!c) return { mensajes: [{ texto: "No encontré ese comprador." }] };
    const oferta = o || { fruta: a.fruta || est.fruta, municipio: (est.perfil || {}).municipio, fecha: null };
    const texto = mensajeOferta(D, est, oferta, c);
    const url = a.canal === "whatsapp" ? enlaceWhatsApp(c.tel, texto) : a.canal === "correo" ? enlaceCorreo(c.correo, `Oferta de ${nombreFruta(D, oferta.fruta).toLowerCase()} de Colima`, texto) : enlaceTelefono(c.tel);
    if (o) {
      let x = o.estado === "lista" ? cambiarEstado(o, "contactando", `contacto a ${c.nombre}`, ahora) : o;
      x = { ...x, contactos: [...x.contactos.filter((k) => k.comprador_id !== c.id), { comprador_id: c.id, nombre: c.nombre, tel: c.tel, canal: a.canal, fecha: ahora.toISOString(), respuesta: "sin_respuesta" }] };
      guardar(x);
    }
    return { abrir: url, mensajes: [{ texto: `Abrí ${a.canal === "whatsapp" ? "WhatsApp" : a.canal === "correo" ? "su correo" : "la llamada"} con ${c.nombre}${a.canal !== "telefono" ? " y el mensaje ya escrito. Revíselo y envíelo usted" : ""}. Cuando le respondan, anótelo aquí.`,
      voz: a.canal === "telefono" ? "" : "Le abrí el mensaje ya escrito. Revíselo y envíelo usted.",
      botones: o ? [{ texto: "Anotar respuesta", accion: { tipo: "anotar", oferta: o.id, comprador: c.id } }] : [] }] };
  }
  if (a.tipo === "vender_equipo") return venderConEquipo(D, est, o, guardar, ahora);
  if (a.tipo === "pedido_directo_productor") return { abrir: "directo.html", mensajes: [] };
  if (a.tipo === "pedido_directo") return { abrir: `directo.html?vista=comprador${a.fruta ? `&fruta=${encodeURIComponent(a.fruta)}` : ""}${a.estado ? `&estado=${encodeURIComponent(a.estado)}` : ""}`, mensajes: [{ texto: "Abrí el formulario de pedido. Llénelo y envíelo por WhatsApp." }] };
  if (a.tipo === "anotar") {
    est.flujo = { tipo: "respuesta", oferta: a.oferta, comprador: a.comprador };
    const c = (o.contactos || []).find((k) => k.comprador_id === a.comprador) || {};
    return { mensajes: [{ texto: `¿Qué le respondió ${c.nombre || "el comprador"}?`, botones: [{ texto: "Le interesa (ofreció precio)", enviar: "le interesa" }, { texto: "Pidió muestra o fotos", enviar: "pidió muestra" },
      { texto: "No le interesa", enviar: "no le interesa" }, { texto: "No contestó", enviar: "no contestó" }] }] };
  }
  if (a.tipo === "aceptar") {
    const c = (o.contactos || []).find((k) => k.comprador_id === a.comprador);
    let x = cambiarEstado(o, "acordada", `acuerdo con ${c.nombre} a $${f2(c.precio)}`, ahora);
    x = { ...x, trato: { comprador_id: c.comprador_id, comprador: c.nombre, tel: c.tel, precio: c.precio, kg: o.kg, piezas: o.piezas, fecha: o.fecha, entrega: o.entrega, municipio: o.municipio,
      total: c.precio * (o.kg || o.piezas || 0), anticipo_pct: 30, fecha_acuerdo: ahora.toISOString() } };
    guardar(x);
    return { mensajes: [{ texto: `¡Trato acordado con ${c.nombre}! ${f0(o.kg || o.piezas)} ${o.kg ? "kg" : "piezas"} a $${f2(c.precio)} = **$${f2(x.trato.total)}**. ` +
      "Le preparé el acuerdo de compraventa para que lo revisen, lo firmen y lo compartan. Recomendación: pida 30 % de anticipo a un comprador nuevo.",
      voz: `¡Trato hecho con ${c.nombre}! Son ${f0(x.trato.total)} pesos en total. Le preparé el acuerdo para que lo revisen y lo firmen.`,
      botones: [{ texto: "Ver acuerdo", accion: { tipo: "documento", documento: "acuerdo", oferta: o.id } }, { texto: "Enviar acuerdo por WhatsApp", accion: { tipo: "enviar_acuerdo", oferta: o.id } },
        { texto: "Registrar entrega", accion: { tipo: "entrega", oferta: o.id } }] }] };
  }
  if (a.tipo === "enviar_acuerdo") {
    const t = o.trato;
    const texto = `Confirmo nuestro acuerdo: ${resumenOferta(D, o)}. Precio $${f2(t.precio)} por ${o.kg ? "kg" : "pieza"}, total $${f2(t.total)}. Anticipo ${t.anticipo_pct} % y resto contra entrega. ¿De acuerdo?`;
    return { abrir: enlaceWhatsApp(t.tel, texto), mensajes: [{ texto: "Abrí WhatsApp con la confirmación del acuerdo ya escrita." }] };
  }
  if (a.tipo === "entrega") { est.flujo = { tipo: "respuesta", oferta: o.id, paso: "entrega" }; return { mensajes: [{ texto: "¿Cuántos kilos recibió el comprador (ya descontada la merma)?", escribir: "" }] }; }
  if (a.tipo === "cobro") { est.flujo = { tipo: "respuesta", oferta: o.id, paso: "cobro" }; return { mensajes: [{ texto: `¿Cuánto le pagaron en total? (El acuerdo decía $${f2(o.trato.total)}.)`, escribir: "" }] }; }
  if (a.tipo === "cancelar") { guardar(cambiarEstado(o, "cancelada", "cancelada por el productor", ahora)); return { mensajes: [{ texto: "Oferta cancelada." }] }; }
  // "Repetir oferta": la misma fruta, cantidad, entrega y lugar; la fecha y el precio se vuelven a preguntar (cambian).
  if (a.tipo === "repetir" && o) {
    const frase = [`quiero vender ${o.kg ? `${o.kg} kilos de ` : o.piezas ? `${o.piezas} piezas de ` : ""}${nombreFruta(D, o.fruta).toLowerCase()}`,
      o.entrega === "huerta" ? "en huerta" : o.entrega === "destino" ? "puesto en destino" : "", o.municipio ? `en ${o.municipio}` : ""].filter(Boolean).join(" ");
    return { mensajes: [{ texto: `Repito su oferta ${delFruta(D, o.fruta)} (${resumenOferta(D, o)}). La fecha y el precio se los vuelvo a preguntar.` }, ...responder(D, est, frase, ahora)] };
  }
  // "Quitar": borra de este teléfono una oferta cancelada o cerrada (las que siguen en curso se cancelan primero).
  if (a.tipo === "quitar" && o) {
    if (!["cancelada", "cerrada", "cobrada"].includes(o.estado)) return { mensajes: [{ texto: "Esa oferta sigue en curso: primero cancélela y luego la puede quitar." }] };
    est.ofertas.splice(idx, 1);
    return { mensajes: [{ texto: `Quité de este teléfono la oferta ${delFruta(D, o.fruta)} (${resumenOferta(D, o)}).` }] };
  }
  if (a.tipo === "documento") return { documento: a.documento, oferta: o, mensajes: [] };
  if (a.tipo === "borrar") return { borrar: true, mensajes: [{ texto: "Borré todo lo guardado en este teléfono." }] };
  return { mensajes: [{ texto: "Acción no reconocida." }] };
}

function registrarRespuestaTexto(D, est, texto, ex, ahora) {
  const fl = est.flujo;
  const idx = est.ofertas.findIndex((o) => o.id === fl.oferta);
  let o = est.ofertas[idx];
  const n = normalizar(texto);
  const num = n.match(/(\d+(?:\.\d+)?)/);
  if (fl.paso === "entrega") {
    if (!num) return [{ texto: "Escriba los kilos recibidos, por ejemplo \"7800\"." }];
    const kg = Number(num[1]) * (/tonelada/.test(n) ? 1000 : 1);
    o = cambiarEstado(o, "entregada", `recibidos ${kg} kg`, ahora);
    o = { ...o, entrega: { kg_recibidos: kg, merma_kg: Math.max(0, (o.kg || 0) - kg), fecha: ahora.toISOString() } };
    o.trato = { ...o.trato, total_entregado: kg * o.trato.precio };
    est.ofertas[idx] = o; est.flujo = null;
    return [{ texto: `Entrega registrada: ${f0(kg)} kg (merma ${f0(o.entrega.merma_kg)} kg, ${o.kg ? f0(o.entrega.merma_kg / o.kg * 100) : 0} %). Le corresponden **$${f2(o.trato.total_entregado)}**.`,
      voz: `Entrega registrada. Le corresponden ${f0(o.trato.total_entregado)} pesos.`,
      botones: [{ texto: "Registrar cobro", accion: { tipo: "cobro", oferta: o.id } }] }];
  }
  if (fl.paso === "cobro") {
    if (!num) return [{ texto: "Escriba el monto cobrado, por ejemplo \"150000\"." }];
    const monto = Number(num[1]);
    o = cambiarEstado(o, "cobrada", `cobrado $${monto}`, ahora);
    const esperado = o.trato.total_entregado || o.trato.total;
    o = { ...o, cobro: { monto, fecha: ahora.toISOString(), diferencia: monto - esperado } };
    o = cambiarEstado(o, "cerrada", "venta completa", ahora);
    est.ofertas[idx] = o; est.flujo = null;
    const kg = (o.entrega && o.entrega.kg_recibidos) || o.kg;
    return [{ texto: `**Venta cerrada.** Cobró $${f2(monto)}${monto < esperado ? ` ($${f2(esperado - monto)} menos de lo acordado)` : ""}. Precio logrado: $${f2(monto / kg)} por kg.`,
      voz: `¡Venta cerrada! Cobró ${f0(monto)} pesos${monto < esperado ? `, ${f0(esperado - monto)} menos de lo acordado` : ""}.`,
      botones: [{ texto: "Mis ofertas", enviar: "mis ofertas" }, { texto: "Nueva oferta", enviar: "quiero vender" }] }];
  }
  const c = o.contactos.find((k) => k.comprador_id === fl.comprador);
  if (!c) { est.flujo = null; return [{ texto: "No encontré a ese comprador en la oferta." }]; }
  if (/no le interesa|no interesa|no quiere|no compra/.test(n)) c.respuesta = "no_interesa";
  else if (/no contesto|no respondio|nada/.test(n)) c.respuesta = "sin_respuesta";
  else if (/muestra|foto/.test(n) && !num) c.respuesta = "muestra";
  else if (/interesa/.test(n) && !num) { return [{ texto: `¿Cuánto le ofreció ${c.nombre} por ${o.piezas ? "pieza" : "kilo"}? Escriba la cifra, por ejemplo "12 pesos".` }]; }
  else if (num) { c.respuesta = "contraoferta"; c.precio = Number(num[1]); }
  else return [{ texto: "No le entendí. ¿Ofreció un precio? Escriba la cifra, o toque una opción.", botones: [{ texto: "No le interesa", enviar: "no le interesa" }, { texto: "No contestó", enviar: "no contestó" }] }];
  c.fecha_respuesta = ahora.toISOString();
  if (c.respuesta === "contraoferta" && ["lista", "contactando", "negociando"].includes(o.estado)) {
    if (o.estado === "lista") o = cambiarEstado(o, "contactando", "contacto", ahora);
    o = cambiarEstado(o, "negociando", `${c.nombre} ofrece $${c.precio}`, ahora);
  }
  est.ofertas[idx] = o; est.flujo = null;
  if (c.respuesta === "contraoferta") {
    const ev = evaluarPropuesta(D, est, o, c.precio);
    return [{ texto: ev.texto, semaforo: ev.semaforo, voz: ev.voz, botones: [{ texto: `Aceptar $${f2(c.precio)}`, accion: { tipo: "aceptar", oferta: o.id, comprador: c.comprador_id } },
      { texto: "Contraofertar", accion: { tipo: "contactar", oferta: o.id, comprador: c.comprador_id, canal: "whatsapp" } }, { texto: "Buscar otro comprador", enviar: "mas compradores" }] }];
  }
  return [{ texto: { no_interesa: `Anotado: a ${c.nombre} no le interesa. Lo bajo en la lista.`, sin_respuesta: `Anotado: ${c.nombre} no contestó. Puede intentar de nuevo mañana o probar con otro.`,
    muestra: `Anotado: ${c.nombre} pidió muestra o fotos. Mándeselas por WhatsApp y vuelva a anotar su respuesta.` }[c.respuesta],
  botones: [{ texto: "Más compradores", enviar: "mas compradores" }, { texto: "Mis ofertas", enviar: "mis ofertas" }] }];
}

// ---------------------------------------------------------------- documentos (HTML para imprimir o guardar como PDF)
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function documentoFicha(D, est, o) {
  const s = sugerirPrecio(D, est, o);
  const p = est.perfil || {};
  return `<h1>Oferta de ${esc(nombreFruta(D, o.fruta).toLowerCase())} de Colima</h1><p class="m">Folio ${esc(o.id)} · ${esc(new Date(o.creada).toLocaleDateString("es-MX"))}</p>` +
    `<table><tr><th>Producto</th><td>${esc(nombreFruta(D, o.fruta))}${o.calibre ? ` #${esc(o.calibre)}` : ""}${o.variedad ? ` ${esc(o.variedad)}` : ""}${o.calidad ? `, ${esc(o.calidad)}` : ""}</td></tr>` +
    `<tr><th>Cantidad</th><td>${o.kg ? `${f0(o.kg)} kg` : `${f0(o.piezas)} piezas`}</td></tr><tr><th>Disponible</th><td>${esc(fechaLarga(o.fecha))}</td></tr>` +
    `<tr><th>Origen</th><td>${esc(o.municipio || p.municipio || "")}, Colima</td></tr><tr><th>Entrega</th><td>${o.entrega === "destino" ? "Puesto en destino" : "En huerta (el comprador recoge)"}</td></tr>` +
    `<tr><th>Empaque</th><td>${esc(o.empaque || "por acordar")}</td></tr><tr><th>Precio</th><td>${o.precio ? `$${f2(o.precio)} por ${o.piezas ? "pieza" : "kg"}` : "A propuesta del comprador"}</td></tr>` +
    `<tr><th>Productor</th><td>${esc(p.nombre || "—")}</td></tr></table>` +
    (s ? `<h2>Referencia de mercado</h2><p>${esc(corto(s.central))}, ${esc(fechaLarga(s.fecha))}: ${f2(s.precio_central)} ${esc(s.unidad)} de mayoreo (SNIIM).` +
      `${s.pronostico ? ` Pronóstico ${esc(s.pronostico.mes)}: ${f2(s.pronostico.precio)} (rango ${f2(s.pronostico.min)}–${f2(s.pronostico.max)}).` : ""}</p>` : "") +
    `<p class="m">Referencias calculadas por AGROCOL con datos oficiales (SNIIM, SIAP). No es una garantía de precio.</p>`;
}

export function documentoAcuerdo(D, est, o) {
  const t = o.trato || {};
  // El mismo precio que la ficha: el del trato si lo hay, si no el de la oferta; el importe sale de ese precio.
  const precioAc = t.precio != null ? t.precio : o.precio != null ? o.precio : null;
  const totalAc = t.total != null ? t.total : precioAc != null ? (o.kg || o.piezas || 0) * precioAc : null;
  const p = est.perfil || {};
  return `<h1>Acuerdo de compraventa de fruta</h1><p class="m">Folio ${esc(o.id)} · ${esc(new Date(t.fecha_acuerdo || Date.now()).toLocaleDateString("es-MX"))}</p>` +
    `<table><tr><th>Vendedor (productor)</th><td>${esc(p.nombre || "________________")}, ${esc(o.municipio || p.municipio || "")}, Colima</td></tr>` +
    `<tr><th>Comprador</th><td>${esc(t.comprador || "________________")}</td></tr><tr><th>Producto</th><td>${esc(resumenOferta(D, o))}</td></tr>` +
    `<tr><th>Precio</th><td>${precioAc != null ? `$${f2(precioAc)} por ${o.kg ? "kg" : "pieza"}` : "A propuesta del comprador"}</td></tr><tr><th>Cantidad acordada</th><td>${o.kg ? `${f0(o.kg)} kg` : `${f0(o.piezas)} piezas`}</td></tr>` +
    `<tr><th>Importe estimado</th><td>${totalAc != null ? `$${f2(totalAc)} MXN` : "Por definir"}</td></tr><tr><th>Entrega</th><td>${esc(fechaLarga(o.fecha))}, ${o.entrega === "destino" ? "en las instalaciones del comprador" : "en la huerta del vendedor"}</td></tr>` +
    `<tr><th>Pago</th><td>Anticipo de ${t.anticipo_pct || 30} % al confirmar y el resto contra entrega, sobre el peso recibido</td></tr>` +
    `<tr><th>Calidad</th><td>${esc(o.calidad || "primera")}; el comprador revisa al recibir y anota merma y motivo</td></tr></table>` +
    `<p>Las partes acuerdan lo anterior de buena fe. Cualquier diferencia de peso o calidad se registra por escrito al momento de la entrega.</p>` +
    `<div class="f"><div>Vendedor<br><br>__________________</div><div>Comprador<br><br>__________________</div></div>` +
    `<p class="m">Formato generado por el asistente de AGROCOL. AGROCOL no es parte del acuerdo ni maneja el pago.</p>`;
}

// ---------------------------------------------------------------- venta directa (AGROCOL)
// El equipo consigue comprador, compra lo que ya está vendido y le paga al productor el mismo día, con comisión del 10 %.
// El número del equipo llega en D.whatsapp_equipo (config.local.js, fuera del repositorio público). Sin número no se inventa
// ningún contacto: se manda a la página Vender directo, que hace la cuenta.
export function mensajeVentaEquipo(D, o) {
  return `Hola, quiero que AGROCOL me ayude a vender mi fruta.\n${resumenOferta(D, o)}\nLa oferta la armé en el asistente.`;
}

function venderConEquipo(D, est, o, guardar, ahora) {
  if (!o) return { mensajes: [{ texto: "No encontré esa oferta." }] };
  const num = String(D.whatsapp_equipo || "").replace(/\D/g, "");
  if (num.length < 10) {
    return { mensajes: [{ texto: "La venta directa con el equipo todavía no tiene WhatsApp publicado. Mientras tanto, en la página **Vender directo** puede ver cuánto recibiría: precio del comprador, flete, merma y comisión del 10 %, pagado el mismo día.",
      voz: "Todavía no está publicado el WhatsApp del equipo. En la página Vender directo puede ver cuánto recibiría.",
      botones: [{ texto: "Abrir Vender directo", accion: { tipo: "pedido_directo_productor" } }] }] };
  }
  const url = `https://wa.me/${num.length === 10 ? "52" + num : num}?text=${encodeURIComponent(mensajeVentaEquipo(D, o))}`;
  if (o.estado === "lista") guardar(cambiarEstado(o, "contactando", "ofrecida al equipo AGROCOL", ahora));
  return { abrir: url, mensajes: [{ texto: "Abrí WhatsApp con su oferta para el equipo. Revísela y envíela usted. Le contestamos con comprador, precio y fecha; usted cobra el mismo día de la entrega.",
    voz: "Le abrí WhatsApp con su oferta para el equipo. Revísela y envíela usted." }] };
}

function comprarDirecto(D, fruta, estado) {
  const que = fruta ? ` ${articulo(D, fruta)}` : " fruta de Colima";
  const t = `Este asistente es para productores que venden su fruta, pero AGROCOL también le consigue${que} directo del productor, sin pasar por bodega: arme su pedido (fruta, calidad, kilos, fecha y lugar de entrega en Colima) y se lo mandamos al equipo por WhatsApp.${fruta ? " Abajo le dejo el precio de mayoreo de hoy como referencia." : ""}`;
  return { texto: t, voz: "AGROCOL le consigue la fruta directo del productor. Arme su pedido y se lo mandamos al equipo por WhatsApp.", botones: [{ texto: "Hacer pedido", accion: { tipo: "pedido_directo", fruta: fruta || null, estado: estado || null } }] };
}
