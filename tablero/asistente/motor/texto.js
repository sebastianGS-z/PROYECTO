// Texto, normalización, extracción de datos, fechas, frescura e intenciones del motor OAIC Vende.
// Módulo puro sin dependencias internas.

export const ESTADOS = ["borrador", "lista", "contactando", "negociando", "acordada", "entregada", "cobrada", "cerrada", "cancelada"];
export const TRANSICIONES = {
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
export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
export const CATEGORIA = {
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
// Sinónimos ya normalizados e indexados (WeakMap por catálogo: O(1) para coincidencias exactas/fonéticas y cubetas por letra para faltas).
const cacheSinonimos = new WeakMap();
export function sinonimosNorm(base) {
  if (!cacheSinonimos.has(base)) cacheSinonimos.set(base, base.frutas.flatMap((f) => f.sinonimos.map((s) => { const k = normalizar(s); return { f: f.clave, k, fk: fon(k), n: k.split(" ").length, tol: tolera(f, s) }; })));
  return cacheSinonimos.get(base);
}
const cacheIndiceSin = new WeakMap();
function indiceSinonimos(base) {
  if (!cacheIndiceSin.has(base)) {
    const lista = sinonimosNorm(base);
    const porExacto = new Map(), porFon = new Map(), fuzzyPorLetra = new Map();
    let maxN = 1;
    lista.forEach((e, idx) => {
      const item = { ...e, idx };
      if (e.n > maxN) maxN = e.n;
      if (!porExacto.has(e.k)) porExacto.set(e.k, item);
      if (!porFon.has(e.fk)) porFon.set(e.fk, item);
      if (e.tol && e.n === 1 && e.k.length >= 5) {
        const l = e.k[0];
        if (!fuzzyPorLetra.has(l)) fuzzyPorLetra.set(l, []);
        fuzzyPorLetra.get(l).push(item);
      }
    });
    cacheIndiceSin.set(base, { maxN, porExacto, porFon, fuzzyPorLetra });
  }
  return cacheIndiceSin.get(base);
}
const cacheExtraer = new WeakMap();
function indiceExtraer(base) {
  if (!cacheExtraer.has(base)) {
    const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const estados = (base.estados || []).map((e) => {
      const en = normalizar(e.nombre);
      const q = escRe(en);
      return { nombre: e.nombre, en, reFinal: new RegExp(`(?:^|(\\S+) )${q}$`), reComa: en === "mexico" ? null : new RegExp(`,\\s*${q}\\b`), reDe: en === "mexico" ? null : new RegExp(`\\b(de|en|desde|del estado de) ${q}\\b`) };
    });
    const colima = [], otros = [], municipiosNorm = new Set(), porEstado = new Map();
    for (const m of base.municipios || []) {
      municipiosNorm.add(normalizar(m.nombre));
      if (!m.estado || m.estado === "Colima") colima.push(m);
      else {
        if (!porEstado.has(m.estado)) porEstado.set(m.estado, []);
        porEstado.get(m.estado).push(m);
        if (m.clave.length >= 4) otros.push({ m, re: new RegExp(`\\b(de|en|desde|por) ${escRe(m.clave)}\\b`) });
      }
    }
    const centrales = (base.centrales || []).map((c) => {
      const ciudad = normalizar(c.ciudad);
      return { id: c.id, ciudad, elegible: ciudad.length >= 5 && !municipiosNorm.has(ciudad) };
    });
    const sinonimosExactos = new Set(sinonimosNorm(base).map((e) => e.k));
    cacheExtraer.set(base, { estados, colima, otros, porEstado, centrales, sinonimosExactos });
  }
  return cacheExtraer.get(base);
}
// Igual que nombraFruta, con el sinónimo ya normalizado.
export function nombraNorm(textoNorm, e, exactas) {
  if ((` ${textoNorm} `).includes(` ${e.k} `) || (` ${fon(textoNorm)} `).includes(` ${e.fk} `)) return true;
  if (!e.tol || e.n > 1 || e.k.length < 5) return false;
  return textoNorm.split(" ").some((p) => p.length >= 4 && p[0] === e.k[0] && !PALABRAS_COMUNES.has(p) && !(exactas && exactas.has(p)) && lev(p, e.k) <= (e.k.length >= 8 ? 2 : 1));
}

export const f2 = (x) => (x == null || Number.isNaN(x) ? "—" : Number(x).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const f0 = (x) => (x == null || Number.isNaN(x) ? "—" : Math.round(Number(x)).toLocaleString("es-MX"));
export const pct = (x) => `${x > 0 ? "+" : ""}${Math.round(x)} %`;
export const corto = (n) => String(n || "").split(" · ")[0].split(":").slice(-1)[0].trim();

// ---------------------------------------------------------------- números
export const UNIDADES = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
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

export function numero(s) { return Number(String(s).replace(/,/g, "")); }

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
export const CORRIGE_FRUTA = /\b(en realidad|mas bien|quise decir|me equivoque|no era|realmente es|primero dije|corrijo)\b/;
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
  const idx = indiceExtraer(base);
  const textoSinAcentos = String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/\b(cdmx|ciudad de mexico|df)\b/.test(n)) r.estado = "Ciudad de México";
  else for (const e of idx.estados) {
    // Solo como lugar ("de Michoacán", "en Sinaloa", "…, Jalisco"): "plátano Tabasco" o "plátano Chiapas" son variedades, no estados.
    const alFinal = n.match(e.reFinal);
    const variedad = alFinal && alFinal[1] && idx.sinonimosExactos.has(alFinal[1]);
    const conComa = e.reComa && e.reComa.test(textoSinAcentos); // "en Tlajomulco, Jalisco, lista…"
    if (e.en === "mexico" ? /\b(estado de mexico|edomex|edo mex)\b/.test(n) : e.reDe.test(n) || (alFinal && !variedad) || conComa) { r.estado = e.nombre; break; }
  }
  // municipio: los de Colima toleran faltas; los del resto del país, nombre exacto después de "de", "en" o "desde"
  for (const m of idx.colima) if (contiene(n, m.clave) && !(r.estado && r.estado !== "Colima")) { r.municipio = m.nombre; r.municipio_cve = m.cve; r.municipio_estado = "Colima"; break; }
  if (!r.municipio && r.estado && r.estado !== "Colima") {
    // "en Tlajomulco, Jalisco": el municipio por el principio de su nombre, dentro del estado que dijo
    const w = n.match(/\b(?:en|de|desde)\s+([a-z]{5,})\b/g) || [];
    const listaEst = idx.porEstado.get(r.estado) || [];
    for (const frase of w) {
      const pal = frase.split(/\s+/)[1];
      const ms = listaEst.filter((m) => m.clave.startsWith(pal));
      if (ms.length === 1) { r.municipio = ms[0].nombre; r.municipio_cve = ms[0].cve; r.municipio_estado = ms[0].estado; break; }
    }
  }
  if (!r.municipio && /\b(de|en|desde|por)\s/.test(n)) {
    const cands = [];
    for (const { m, re } of idx.otros) {
      if (n.includes(m.clave) && re.test(n) && (m.clave !== "la huerta" || /\b(la huerta,? jalisco|soy de la huerta|municipio de la huerta)\b/.test(n))) cands.push(m);
    }
    if (cands.length) {
      const enEstado = cands.filter((m) => r.estado && m.estado === r.estado);
      const m = (enEstado.length ? enEstado : cands).sort((a, b) => b.clave.length - a.clave.length || (b.n || 0) - (a.n || 0))[0];
      r.municipio = m.nombre; r.municipio_cve = m.cve; r.municipio_estado = m.estado;
    }
  }
  // central de destino
  for (const c of idx.centrales) {
    if (c.elegible && contiene(n, c.ciudad)) { r.central = c.id; break; }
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

export function iso(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }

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
export const INTENCIONES = [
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
export const PREGUNTA = { pronostico: 0, vender_o_esperar: 1, aciertos: 2, caro_barato: 3, temporada: 4, mejor_central: 5, margen: 7, historia: 8,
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
  const ex = palabrasDeFruta(base);
  const idxSin = indiceSinonimos(base);
  for (let i = 0; i < pal.length; i++) {
    // En cada palabra gana el nombre más largo que empieza ahí ("zapote mamey" antes que "zapote"), y sus palabras ya no cuentan.
    let mejor = null;
    const tope = Math.min(idxSin.maxN, pal.length - i);
    for (let k = tope; k >= 1; k--) {
      const seg = k === 1 ? pal[i] : pal.slice(i, i + k).join(" ");
      if (!seg) continue;
      let cand = idxSin.porExacto.get(seg) || null;
      const mf = idxSin.porFon.get(fon(seg)) || null;
      if (mf && (!cand || mf.idx < cand.idx)) cand = mf;
      if (k === 1 && seg.length >= 4 && !PALABRAS_COMUNES.has(seg) && !ex.has(seg)) {
        for (const e of idxSin.fuzzyPorLetra.get(seg[0]) || []) {
          if (cand && e.idx >= cand.idx) break;
          if (lev(seg, e.k) <= (e.k.length >= 8 ? 2 : 1)) { cand = e; break; }
        }
      }
      if (cand) { mejor = { f: cand.f, k }; break; }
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

