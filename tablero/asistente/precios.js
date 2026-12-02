// Consulta general de la tabla de precios del SNIIM (data/publico/asistente/precios.json) para el asistente: la IA la usa
// para razonar cualquier pregunta de precios (los más caros o baratos, dónde comprar barato, dónde pagan mejor, qué subió,
// comparar centrales, verduras…). Corre en el teléfono: cifras exactas, siempre con fecha y en MXN/kg. Lo que el SNIIM
// publica en otra unidad (pieza, docena, manojo) no se mezcla con los kilos: se cuenta y se avisa.
import { normalizar } from "./motor.js";

// Cómo se dice en el campo → cómo lo nombra el SNIIM.
const SINONIMOS = { jitomate: ["tomate saladette", "tomate bola"], jitomates: ["tomate saladette", "tomate bola"], tomatillo: ["tomate verde"],
  "chile verde": ["chile serrano", "chile jalapeno", "chile poblano"], elote: ["elote"], papas: ["papa"], cebollas: ["cebolla"],
  limones: ["limon"], platanos: ["platano"], aguacates: ["aguacate"], naranjas: ["naranja"], mangos: ["mango"], pinas: ["pina"], pina: ["pina"] };

const quitarPlural = (w) => (w.length > 4 && /[^s]es$/.test(w) ? w.slice(0, -2) : w.length > 3 && /s$/.test(w) ? w.slice(0, -1) : w);

// Grupos que se dicen en el campo. Solo para el motor SIN IA (cuando no hay internet ni saldo): con IA, ella razona qué
// frutas entran en el grupo y las pasa una por una; si pasa el nombre del grupo, la herramienta le pide que lo razone.
export const GRUPOS = {
  tropical: ["mango", "papaya", "pina", "platano", "coco", "guanabana", "mamey", "tamarindo", "guayaba", "zapote", "chicozapote", "maracuya", "carambola", "pitahaya", "lichi", "rambutan", "caimito", "chirimoya"],
  citrico: ["limon", "lima", "naranja", "mandarina", "toronja"],
  "fruto rojo": ["fresa", "zarzamora", "frambuesa", "arandano", "cereza"],
  "frutos rojos": ["fresa", "zarzamora", "frambuesa", "arandano", "cereza"],
  berries: ["fresa", "zarzamora", "frambuesa", "arandano"],
};
export function grupoDe(texto) {
  const n = normalizar(texto);
  if (/\btropical(es)?\b/.test(n)) return "tropical";
  if (/\bcitric[oa]s?\b/.test(n)) return "citrico";
  if (/\b(frutos? rojos?|frutillas)\b/.test(n)) return "frutos rojos";
  if (/\bberr(y|ies)\b/.test(n)) return "berries";
  return null;
}

const CHILE_SECO = /^chile (ancho|pasilla|mirasol|guajillo|cascabel|mulato|puya|chipotle|morita|pulla)\b|\bseco\b/;
function terminos(texto) {
  return String(texto || "").split(/[,;]| y | o /).map((t) => normalizar(t).replace(/^(las?|los?|el|frutas?)\s+/, "")).filter(Boolean)
    .flatMap((t) => SINONIMOS[t] || [quitarPlural(t)]);
}
// "papa" no es "papaya" ni "piña" es "Pera Piña": el producto empieza con el término (o es una variedad dicha sola,
// "ataulfo" → Mango Ataulfo, siempre que esa palabra no sea a su vez el nombre de otro producto).
let BASES = new Set();
const coincide = (producto, ts) => { const p = normalizar(producto); return ts.some((t) => p === t || p.startsWith(`${t} `) || (!BASES.has(t) && p.includes(` ${t}`))); };
const mediana = (xs) => { const s = xs.slice().sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);

function filasDe(D) {
  const P = D.precios;
  if (!P || !Array.isArray(P.filas)) return null;
  if (!P._obj) {
    // Fruta también la que el catálogo del SNIIM no marca como fruta (cereza, kiwi…): la que el asistente conoce como fruta.
    const frutas = new Set(((D.base || {}).frutas || []).flatMap((f) => [f.nombre, ...(f.sinonimos || [])]).map((x) => normalizar(x)).filter((x) => !x.includes(" ")));
    P._obj = P.filas.map(([fecha, central, producto, cat, kg, pres, unidad]) => ({ fecha, central, producto, cat: cat === "f" || frutas.has(normalizar(String(producto).split(/\s+/)[0])) ? "f" : "o", kg, pres, unidad }));
  }
  BASES = P._bases || (P._bases = new Set(P._obj.map((f) => normalizar(String(f.producto).split(/\s+/)[0]))));
  return P._obj;
}
function centralDe(D, id) { const c = (D.precios.centrales || {})[id] || {}; return { id, nombre: c.nombre || id, ciudad: c.ciudad || "", estado: c.estado || "" }; }
function buscaCentrales(D, texto) {
  const t = normalizar(texto || "");
  if (!t) return null;
  const ids = Object.entries(D.precios.centrales || {}).filter(([id, c]) => id === texto || [c.nombre, c.ciudad].some((x) => normalizar(x || "").includes(t))).map(([id]) => id);
  if (ids.length) return ids;
  // Un estado en vez de una ciudad ("frutas más caras en Jalisco"): todas sus centrales.
  return Object.entries(D.precios.centrales || {}).filter(([, c]) => normalizar(c.estado || "") === t).map(([id]) => id);
}
// El último día publicado de cada central y producto (o el de una fecha dada).
function ultimas(filas, fecha) {
  const m = new Map();
  for (const f of filas) {
    if (fecha && f.fecha > fecha) continue;
    const k = `${f.central}|${f.producto}`;
    const prev = m.get(k);
    if (!prev || f.fecha > prev.fecha) m.set(k, f);
  }
  return [...m.values()];
}

// La fruta se agrupa por su nombre (Fresa, Fresa Chandler → Fresa; Mango Ataulfo, Mango Manila → Mango); las verduras
// por su producto (Chile Habanero y Chile Jalapeño son distintos).
const baseProducto = (f) => (f.cat === "f" ? String(f.producto).split(/\s+/)[0] : f.producto);

export function consultaPrecios(D, args) {
  args = { ...(args || {}) };
  // La IA a veces nombra mal el campo ("producto", "fruta"): se acepta igual, para no contestar con otro producto.
  if (!args.productos) args.productos = args.producto || args.fruta || args.frutas || args.verdura || args.verduras || undefined;
  if (!args.central) args.central = args.centrales || args.ciudad || args.ciudades || undefined;
  // "productos: fruta" es la categoría, no un producto.
  const pn = normalizar(args.productos || "");
  if (/^(las? |los? )?(frutas?|fruta fresca)$/.test(pn)) { args.categoria = args.categoria || "fruta"; args.productos = undefined; }
  else if (/^(las? |los? )?(verduras?|hortalizas?|legumbres?)$/.test(pn)) { args.categoria = args.categoria || "verdura"; args.productos = undefined; }
  if (args.productos && grupoDe(args.productos)) return { error: `«${args.productos}» es un grupo, no un producto: decida usted qué frutas o verduras entran en él y páselas separadas por coma en productos` };
  const todas = filasDe(D);
  if (!todas) return { error: "no está cargada la tabla de precios" };
  const avisos = [];
  const fechas = D.precios.fechas || [];
  const ultimaFecha = fechas[fechas.length - 1];
  let fecha = args.fecha && /^\d{4}-\d{2}-\d{2}$/.test(args.fecha) ? args.fecha : null;
  if (fecha && (fecha < fechas[0] || fecha >= ultimaFecha)) { if (fecha < fechas[0]) avisos.push(`No hay precios guardados del ${fecha}: van los del último día publicado.`); fecha = null; }
  let filas = ultimas(todas, fecha);
  // Filtros
  const cat = { fruta: "f", frutas: "f", verdura: "o", verduras: "o", hortaliza: "o", otros: "o" }[normalizar(args.categoria || "")];
  // "Frutas" es fruta fresca (sin pasas) y "verduras" no incluye nueces, cacahuate ni jamaica (secos y granos).
  if (cat === "f") filas = filas.filter((f) => f.cat === "f" && !/\bpasa\b/.test(normalizar(f.producto)));
  // Los chiles secos (ancho, pasilla, guajillo…) tampoco son "verdura": se ven solo si se piden por nombre.
  else if (cat === "o") filas = filas.filter((f) => f.cat === "o" && !/^(nuez|cacahuate|jamaica|ajonjoli|frijol|garbanzo|lenteja|arroz|haba seca)/.test(normalizar(f.producto))
    && (args.productos || !CHILE_SECO.test(normalizar(f.producto))));
  const ts = args.productos ? terminos(args.productos) : [];
  if (ts.length) {
    filas = filas.filter((f) => coincide(f.producto, ts));
    if (!filas.length) return { error: `el SNIIM no tiene precio de «${args.productos}» en el último día publicado`, productos_parecidos: [...new Set(todas.map((f) => f.producto))].filter((p) => ts.some((t) => normalizar(p).includes(t.slice(0, 4)))).slice(0, 8) };
  }
  // Una o varias ciudades o centrales ("Guadalajara, Monterrey"): con dos o más se comparan.
  let lugares = null;
  if (args.central) {
    lugares = partirLugares(args.central).map((l) => ({ lugar: l, ids: buscaCentrales(D, l) || [] }));
    const faltan = lugares.filter((l) => !l.ids.length).map((l) => l.lugar);
    if (faltan.length) return { error: `no reconozco la central «${faltan.join(", ")}»`, centrales: Object.values(D.precios.centrales).map((c) => c.ciudad).filter(Boolean).slice(0, 40) };
    for (const l of lugares) {
      if (filas.some((f) => f.kg != null && l.ids.includes(String(f.central)))) continue;
      // Esa central no publica ese producto (o no está en el SNIIM): la central con precio más cercana. A 60 km o menos es
      // la misma zona (Monterrey → Mercado Estrella de San Nicolás); más lejos solo se dice cuál es.
      const cerca = masCercanaConPrecio(D, l.ids, filas);
      if (cerca && cerca.km <= 60) { l.nota = `${l.lugar}: el SNIIM no publica ese precio en ${centralDe(D, l.ids[0]).nombre}; se usa ${cerca.nombre}, en la misma zona (a ${Math.round(cerca.km)} km).`; l.ids = [cerca.id]; }
      else { l.sin_precio = true; if (cerca) l.mas_cercana = { central: `${cerca.nombre} (${cerca.ciudad})`, km: Math.round(cerca.km) }; }
    }
    for (const l of lugares) if (l.nota) avisos.push(l.nota);
    const ids = lugares.flatMap((l) => l.ids);
    filas = filas.filter((f) => ids.includes(String(f.central)));
  }
  if (args.estado) {
    const e = normalizar(args.estado);
    const exacto = filas.some((f) => normalizar(centralDe(D, f.central).estado) === e); // "México" no es "Ciudad de México"
    filas = filas.filter((f) => (exacto ? normalizar(centralDe(D, f.central).estado) === e : normalizar(centralDe(D, f.central).estado).includes(e)));
  }
  const sinKg = filas.filter((f) => f.kg == null);
  if (sinKg.length) avisos.push(`${sinKg.length} cotizaciones vienen por ${[...new Set(sinKg.map((f) => f.unidad))].slice(0, 3).join(", ")} y no se comparan con los kilos.`);
  filas = filas.filter((f) => f.kg != null);
  if (!filas.length) return { error: "no hay precios por kilo con esos filtros", avisos };
  // Un solo producto dicho ("jitomate" son dos del SNIIM: saladette y bola) se agrupa por central; varios o un grupo, por producto.
  const unoDicho = String(args.productos || "").split(/[,;]| y | o /).filter((x) => x.trim()).length === 1 && !grupoDe(args.productos) && ts.length <= 3;
  const agrupar = ["producto", "central", "estado"].includes(args.agrupar) ? args.agrupar : unoDicho ? "central" : "producto";
  const limite = Math.max(1, Math.min(20, Number(args.limite) || 5));
  const asc = /asc|barat|menor|bajo/.test(normalizar(args.orden || ""));
  // Un ranking de productos va por precio mediano: "máximo" ordenaba por la cotización más alta de una sola central (la
  // fresa de 255 en Chetumal) y la IA lo leía como el precio. El más barato y el más caro de cada uno van igual en el resultado.
  const calculo = ["cambio", "diferencia"].includes(args.calculo) || (["minimo", "maximo"].includes(args.calculo) && agrupar !== "producto") ? args.calculo : "precio";

  // Cambio entre fechas (solo donde hay historia: la fruta del catálogo día por día).
  let base = null;
  if (calculo === "cambio") {
    const dias = Number(args.dias) > 0 ? Number(args.dias) : 7;
    const ref = args.comparar_con && /^\d{4}-\d{2}-\d{2}$/.test(args.comparar_con) ? args.comparar_con
      : new Date(new Date(`${fecha || ultimaFecha}T12:00:00`).getTime() - dias * 864e5).toISOString().slice(0, 10);
    let refUsada = ref;
    base = new Map(ultimas(todas, ref).filter((f) => f.kg != null && f.fecha <= ref).map((f) => [`${f.central}|${f.producto}`, f]));
    if (!base.size && fechas.length > 1) { // aún no hay tantos días guardados: contra el día más viejo que sí hay
      refUsada = fechas[0];
      base = new Map(ultimas(todas, refUsada).filter((f) => f.kg != null && f.fecha <= refUsada).map((f) => [`${f.central}|${f.producto}`, f]));
      avisos.push(`Todavía no hay ${Number(args.dias) || 7} días guardados: se compara contra el ${refUsada}, el día más viejo con datos (solo fruta tiene historia).`);
    }
    if (!base.size) return { error: "todavía no hay días anteriores guardados para comparar (la historia diaria empezó el 25 de noviembre y solo de fruta)" };
    avisos.push(`Cambio contra el último precio publicado en o antes del ${refUsada}.`);
  }
  let refCentral = null;
  if (calculo === "diferencia") {
    const ids = buscaCentrales(D, args.central_ref || "Guadalajara") || [];
    refCentral = ids[0] || null;
    if (!refCentral) return { error: `no reconozco la central de referencia «${args.central_ref}»` };
  }
  const grupos = new Map();
  for (const f of filas) {
    const c = centralDe(D, f.central);
    const k = agrupar === "producto" ? baseProducto(f) : agrupar === "estado" ? c.estado : `${f.central}`;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push({ ...f, c });
  }
  const res = [];
  for (const [k, xs] of grupos) {
    const precios = xs.map((x) => x.kg);
    const minX = xs.reduce((a, b) => (b.kg < a.kg ? b : a)), maxX = xs.reduce((a, b) => (b.kg > a.kg ? b : a));
    const o = { [agrupar]: agrupar === "central" ? `${xs[0].c.nombre} (${xs[0].c.ciudad || xs[0].c.estado})` : k,
      precio_mediano_kg: r2(mediana(precios)), cotizaciones: xs.length, fecha: xs.map((x) => x.fecha).sort().at(-1) };
    if (agrupar !== "central") { o.mas_barato = { precio_kg: r2(minX.kg), central: `${minX.c.nombre} (${minX.c.ciudad || minX.c.estado})`, producto: minX.producto }; o.mas_caro = { precio_kg: r2(maxX.kg), central: `${maxX.c.nombre} (${maxX.c.ciudad || maxX.c.estado})`, producto: maxX.producto }; }
    else o.productos = [...new Set(xs.map((x) => x.producto))].slice(0, 3);
    if (base) {
      const pares = xs.map((x) => [x, base.get(`${x.central}|${x.producto}`)]).filter(([x, b]) => b && b.kg > 0 && b.fecha < x.fecha);
      if (!pares.length) continue;
      // Mismo par central-producto antes y ahora; el % sale de las dos medianas que se muestran.
      const ahora = mediana(pares.map(([x]) => x.kg)), antes = mediana(pares.map(([, b]) => b.kg));
      o.precio_mediano_kg = r2(ahora); o.antes_kg = r2(antes); o.cambio_pct = r2((ahora / antes - 1) * 100);
      o.desde = pares.map(([, b]) => b.fecha).sort()[0];
    }
    if (refCentral) {
      const enRef = todas.filter((f) => String(f.central) === String(refCentral) && f.kg != null && xs.some((x) => x.producto === f.producto));
      if (!enRef.length) continue;
      const pr = mediana(ultimas(enRef).map((f) => f.kg));
      o.referencia = { central: centralDe(D, refCentral).nombre, precio_kg: r2(pr) };
      o.diferencia_kg = r2(o.precio_mediano_kg - pr);
    }
    res.push(o);
  }
  const clave = calculo === "minimo" ? (o) => (o.mas_barato ? o.mas_barato.precio_kg : o.precio_mediano_kg) : calculo === "maximo" ? (o) => (o.mas_caro ? o.mas_caro.precio_kg : o.precio_mediano_kg)
    : calculo === "cambio" ? (o) => o.cambio_pct : calculo === "diferencia" ? (o) => o.diferencia_kg : (o) => o.precio_mediano_kg;
  res.sort((a, b) => (asc ? clave(a) - clave(b) : clave(b) - clave(a)));
  if (!res.length) return { error: "no hay datos para ese cálculo con esos filtros", avisos };
  return { unidad: "MXN/kg, precio frecuente de mayoreo (SNIIM)", fecha_datos: fecha || ultimaFecha, agrupado_por: agrupar, calculo, orden: asc ? "de menor a mayor" : "de mayor a menor",
    total_grupos: res.length, resultados: res.slice(0, limite), ...(lugares && lugares.length >= 2 ? { comparacion: compararLugares(D, lugares, filas) } : {}), avisos };
}

// "Guadalajara contra Monterrey", "Guadalajara, Monterrey y Morelia" → cada lugar.
export function partirLugares(texto) {
  return String(texto || "").split(/\s*(?:,|;|\by\b|\bcontra\b|\bvs\.?|\bversus\b|\bfrente a\b|\bo\b)\s*/i).map((x) => x.trim()).filter((x) => x.length > 1);
}
function kmEntre(a, b) {
  const r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lon - a.lon) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h)) * 1.3; // por carretera, como el resto del asistente
}
function masCercanaConPrecio(D, ids, filas) {
  const pos = (id) => ((D.base || {}).centrales || []).find((c) => c.id === String(id) && c.lat != null);
  const origen = ids.map(pos).find(Boolean);
  if (!origen) return null;
  const conPrecio = [...new Set(filas.filter((f) => f.kg != null).map((f) => String(f.central)))].filter((id) => !ids.includes(id));
  return conPrecio.map((id) => { const p = pos(id); return p ? { id, ...centralDe(D, id), km: kmEntre(origen, p) } : null; }).filter(Boolean).sort((a, b) => a.km - b.km)[0] || null;
}
// Precio de cada lugar y la diferencia. Se comparan las mismas variedades cuando las hay en todos los lugares (limón #5
// contra limón #5); si no, todas, y se dice.
function compararLugares(D, lugares, filas) {
  const de = (l) => filas.filter((f) => l.ids.includes(String(f.central)));
  const comunes = [...new Set(filas.map((f) => f.producto))].filter((p) => lugares.every((l) => l.sin_precio || de(l).some((f) => f.producto === p)));
  const conPrecio = lugares.filter((l) => !l.sin_precio);
  const mismas = comunes.length > 0 && conPrecio.length >= 2;
  const out = lugares.map((l) => {
    if (l.sin_precio) return { lugar: l.lugar, sin_precio: true, ...(l.mas_cercana ? { mas_cercana: l.mas_cercana } : {}) };
    const xs = de(l).filter((f) => !mismas || comunes.includes(f.producto));
    return { lugar: l.lugar, centrales: [...new Set(xs.map((f) => centralDe(D, f.central).nombre))], precio_mediano_kg: r2(mediana(xs.map((f) => f.kg))), cotizaciones: xs.length };
  });
  const r = { lugares: out, base: mismas ? "las mismas variedades en los dos lugares" : "todas las variedades de cada lugar (no se cotizan las mismas)" };
  const ok = out.filter((o) => o.precio_mediano_kg != null);
  if (ok.length >= 2) {
    const [a, b] = ok;
    r.diferencia_kg = r2(Math.abs(a.precio_mediano_kg - b.precio_mediano_kg));
    r.mas_caro_en = a.precio_mediano_kg === b.precio_mediano_kg ? "igual" : a.precio_mediano_kg > b.precio_mediano_kg ? a.lugar : b.lugar;
    r.diferencia_pct = r2((Math.max(a.precio_mediano_kg, b.precio_mediano_kg) / Math.min(a.precio_mediano_kg, b.precio_mediano_kg) - 1) * 100);
  }
  if (mismas) r.por_variedad = comunes.slice(0, 6).map((p) => ({ producto: p, ...Object.fromEntries(conPrecio.map((l) => [l.lugar, r2(mediana(de(l).filter((f) => f.producto === p).map((f) => f.kg)))])) }));
  return r;
}

// Ciudades con central nombradas en la pregunta, en el orden en que se dicen y sin repetir ("el limón de Guadalajara
// contra Monterrey" → Guadalajara, Monterrey).
const ALIAS_LUGAR = { gdl: "Guadalajara", monterrey: "Monterrey", mty: "Monterrey", cdmx: "Iztapalapa", df: "Iztapalapa", "ciudad de mexico": "Iztapalapa" };
export function lugaresEn(D, texto) {
  if (!D.precios || !D.precios.centrales) return [];
  const n = ` ${normalizar(texto)} `;
  const nombres = new Map(Object.entries(ALIAS_LUGAR));
  for (const c of Object.values(D.precios.centrales)) {
    const x = String(c.ciudad || "").split(",")[0].trim();
    if (x.length >= 4) nombres.set(normalizar(x), x);
    // "Culiacán Rosales", "Toluca de Lerdo": también se dice solo la primera palabra.
    const p = x.split(/\s+/)[0];
    if (p !== x && p.length >= 5 && !/^(ciudad|san|santa|villa|heroica|general|puerto|nuevo|nueva)$/i.test(normalizar(p)) && !nombres.has(normalizar(p))) nombres.set(normalizar(p), p);
  }
  const hallados = [];
  for (const [k, v] of [...nombres].sort((a, b) => b[0].length - a[0].length)) {
    const m = n.match(new RegExp(`\\b${k}\\b`));
    if (m && !hallados.some((h) => m.index >= h.i && m.index < h.i + h.k.length)) hallados.push({ k, i: m.index, v });
  }
  const out = [];
  for (const h of hallados.sort((a, b) => a.i - b.i)) {
    const ids = (buscaCentrales(D, h.v) || []).sort().join();
    if (ids && !out.some((o) => o.ids === ids)) out.push({ lugar: h.v === "Iztapalapa" ? "Ciudad de México" : h.v, ids });
  }
  return out.map((o) => o.lugar);
}

// Para el motor (sin IA): "top 5 de frutas más caras", "¿dónde está más barato el jitomate?", "¿dónde pagan mejor el
// limón?", "top 3 de chiles más caros", "¿qué está más caro, el mango o la papaya?", "frutas más caras en Jalisco",
// "¿qué fruta subió más esta semana?". Lee la pregunta con el vocabulario de la propia tabla (productos, centrales, estados).
const BASES_GENERICAS = new Set(["fruta", "frutas", "verdura", "verduras", "producto", "productos", "precio", "precios", "central", "centrales", "estado", "mercado", "kilo", "mas", "top"]);
export function preguntaDePrecios(D, texto) {
  const filas = filasDe(D);
  if (!filas) return null;
  const n = normalizar(texto);
  const top = n.match(/\btop\s*(\d{1,2})\b|\b(?:los?|las?|dame|dime)\s*(\d{1,2})\b|\b(?:solo|nomas)\s*(\d{1,2})\b|\b(tres|cinco|diez)\b/);
  const numero = top ? Number(top[1] || top[2] || top[3] || { tres: 3, cinco: 5, diez: 10 }[top[4]]) : null;
  const barato = /\b(barat|mas bajo|menor precio|economic|menos)/.test(n), caro = /\b(caro|caros|cara|caras|mas alto|mayor precio|pagan mejor|paga mejor|pagan mas|paga mas|se paga mejor)\b/.test(n);
  const sube = /\b(subio|subieron|subido|aumento|se encarecio)\b/.test(n), baja = /\b(bajaron|bajado|se abarato|se abarataron)\b/.test(n) || (/\bbajo\b/.test(n) && /\b(que|cual|cuales|semana|dias|ayer|mes|mas)\b/.test(n) && !/\bbajo (de|el|la|los|las)\b/.test(n));
  const preguntaPrecio = /\b(a como|a cuanto|precio|cuanto (cuesta|vale|esta)|cuesta)\b/.test(n);
  const lugares = lugaresEn(D, texto);
  const comparar = lugares.length >= 2 && /\b(compar\w*|contra|vs|versus|frente a|diferencia|entre|o en|que en|mejor en|mas en)\b/.test(n);
  const grupo = grupoDe(texto);
  if (!(numero || caro || barato || sube || baja || preguntaPrecio || comparar || /\btop\b|\branking\b/.test(n))) return null;
  // Productos nombrados: por la primera palabra de cada producto de la tabla y los nombres de campo (jitomate).
  const bases = new Set(filas.map((f) => normalizar(String(f.producto).split(/\s+/)[0])));
  const palabras = n.split(" ");
  const nombrados = [];
  for (const w of palabras) {
    if (BASES_GENERICAS.has(w) || w.length < 3) continue;
    if (SINONIMOS[w]) { nombrados.push(w); continue; }
    const c = [w, w.slice(0, -1), w.slice(0, -2)].find((x) => x.length >= 3 && bases.has(x)); // chiles → chile, limones → limon
    if (c) nombrados.push(c);
  }
  // Variedad dicha ("chile habanero", "tomate verde"): la palabra que sigue a la base, si ese producto existe.
  if (grupo) nombrados.push(...GRUPOS[grupo].filter((g) => bases.has(g)));
  const productos = [...new Set(nombrados)].map((b) => { const i = palabras.findIndex((w) => w === b || w.startsWith(b)); const sig = palabras[i + 1];
    // palabra completa: "mango o papaya" no es "Mango Oro"
    return sig && sig.length >= 3 && filas.some((f) => { const p = normalizar(f.producto); return p === `${b} ${sig}` || p.startsWith(`${b} ${sig} `); }) ? `${b} ${sig}` : b; });
  const plural = productos.length === 1 && !SINONIMOS[productos[0]] && palabras.some((w) => w !== productos[0] && w.startsWith(productos[0]) && /s$/.test(w)); // "chiles": varios productos
  // "de México" o "en México" es el país; el estado se dice "Estado de México" o "Edomex".
  const estado = ((D.base || {}).estados || []).map((e) => e.nombre).find((e) => (normalizar(e) === "mexico" ? /\b(estado de mexico|edomex|edo mex)\b/.test(n) : new RegExp(`\\b${normalizar(e)}\\b`).test(n)));
  const central = !estado ? Object.values(D.precios.centrales || {}).map((c) => c.ciudad).filter((c) => c && c.length > 3).find((c) => new RegExp(`\\ben ${normalizar(c).split(",")[0]}\\b`).test(n)) : null;
  const categoria = /\bverdura|hortaliza/.test(n) ? "verdura" : /\bfruta/.test(n) ? "fruta" : undefined;
  const porLugar = /\b(donde|en que (central|estado|mercado|lugar)|lugares|centrales|a donde)\b/.test(n);
  const agrupar = productos.length === 1 && !plural && (porLugar || !/\b(cual|cuales|que)\b/.test(n)) ? (/\ben que estado\b|\bestados?\b/.test(n) && !estado ? "estado" : "central") : "producto";
  // Solo el precio de una fruta del asistente ("¿a cómo está el limón?") lo contesta su respuesta de siempre, no esta tabla.
  const frutasAsistente = new Set(((D.base || {}).frutas || []).flatMap((f) => (f.sinonimos || []).map((x) => normalizar(x))));
  if (preguntaPrecio && !comparar && !(numero || caro || barato || sube || baja) && (!productos.length || productos.every((p) => frutasAsistente.has(p)))) return null;
  if (comparar) return { categoria, productos: productos.length ? productos.join(", ") : undefined, agrupar: "central", central: lugares.join(", "), calculo: "precio", orden: barato && !caro ? "asc" : "desc", limite: 10, comparar: true };
  return { categoria: grupo ? "fruta" : categoria, productos: productos.length ? productos.join(", ") : undefined, agrupar, estado, central: central || undefined,
    calculo: sube || baja ? "cambio" : "precio", dias: /\bmes\b/.test(n) ? 30 : 7,
    orden: sube ? "desc" : baja ? "asc" : barato && !caro ? "asc" : "desc", limite: numero || (productos.length >= 2 && !grupo ? productos.length : 5) };
}
