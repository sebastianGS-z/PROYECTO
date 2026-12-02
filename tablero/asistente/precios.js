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

function terminos(texto) {
  return String(texto || "").split(/[,;]| y | o /).map((t) => normalizar(t)).filter(Boolean)
    .flatMap((t) => SINONIMOS[t] || [quitarPlural(t)]);
}
const coincide = (producto, ts) => { const p = normalizar(producto); return ts.some((t) => p === t || p.startsWith(`${t} `) || p.startsWith(t) || p.includes(` ${t}`)); };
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
  return P._obj;
}
function centralDe(D, id) { const c = (D.precios.centrales || {})[id] || {}; return { id, nombre: c.nombre || id, ciudad: c.ciudad || "", estado: c.estado || "" }; }
function buscaCentrales(D, texto) {
  const t = normalizar(texto || "");
  if (!t) return null;
  return Object.entries(D.precios.centrales || {}).filter(([id, c]) => id === texto || [c.nombre, c.ciudad].some((x) => normalizar(x || "").includes(t))).map(([id]) => id);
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
  args = args || {};
  const todas = filasDe(D);
  if (!todas) return { error: "no está cargada la tabla de precios" };
  const avisos = [];
  const fechas = D.precios.fechas || [];
  const ultimaFecha = fechas[fechas.length - 1];
  let fecha = args.fecha && /^\d{4}-\d{2}-\d{2}$/.test(args.fecha) ? args.fecha : null;
  let filas = ultimas(todas, fecha);
  // Filtros
  const cat = { fruta: "f", frutas: "f", verdura: "o", verduras: "o", hortaliza: "o", otros: "o" }[normalizar(args.categoria || "")];
  // "Frutas" es fruta fresca (sin pasas) y "verduras" no incluye nueces, cacahuate ni jamaica (secos y granos).
  if (cat === "f") filas = filas.filter((f) => f.cat === "f" && !/\bpasa\b/.test(normalizar(f.producto)));
  else if (cat === "o") filas = filas.filter((f) => f.cat === "o" && !/^(nuez|cacahuate|jamaica|ajonjoli|frijol|garbanzo|lenteja|arroz|haba seca)/.test(normalizar(f.producto)));
  const ts = args.productos ? terminos(args.productos) : [];
  if (ts.length) {
    filas = filas.filter((f) => coincide(f.producto, ts));
    if (!filas.length) return { error: `el SNIIM no tiene precio de «${args.productos}» en el último día publicado`, productos_parecidos: [...new Set(todas.map((f) => f.producto))].filter((p) => ts.some((t) => normalizar(p).includes(t.slice(0, 4)))).slice(0, 8) };
  }
  if (args.central) {
    const ids = buscaCentrales(D, args.central);
    if (!ids || !ids.length) return { error: `no reconozco la central «${args.central}»`, centrales: Object.values(D.precios.centrales).map((c) => c.ciudad).filter(Boolean).slice(0, 40) };
    filas = filas.filter((f) => ids.includes(String(f.central)));
  }
  if (args.estado) {
    const e = normalizar(args.estado);
    filas = filas.filter((f) => normalizar(centralDe(D, f.central).estado).includes(e));
  }
  const sinKg = filas.filter((f) => f.kg == null);
  if (sinKg.length) avisos.push(`${sinKg.length} cotizaciones vienen por ${[...new Set(sinKg.map((f) => f.unidad))].slice(0, 3).join(", ")} y no se comparan con los kilos.`);
  filas = filas.filter((f) => f.kg != null);
  if (!filas.length) return { error: "no hay precios por kilo con esos filtros", avisos };
  const agrupar = ["producto", "central", "estado"].includes(args.agrupar) ? args.agrupar : ts.length === 1 && !args.agrupar ? "central" : "producto";
  const limite = Math.max(1, Math.min(20, Number(args.limite) || 5));
  const asc = /asc|barat|menor|bajo/.test(normalizar(args.orden || ""));
  const calculo = ["precio", "minimo", "maximo", "cambio", "diferencia"].includes(args.calculo) ? args.calculo : "precio";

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
    total_grupos: res.length, resultados: res.slice(0, limite), avisos };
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
  if (!(numero || caro || barato || sube || baja || preguntaPrecio || /\btop\b|\branking\b/.test(n))) return null;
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
  const productos = [...new Set(nombrados)].map((b) => { const i = palabras.findIndex((w) => w === b || w.startsWith(b)); const sig = palabras[i + 1];
    return sig && filas.some((f) => normalizar(f.producto).startsWith(`${b} ${sig}`)) ? `${b} ${sig}` : b; });
  const plural = productos.length === 1 && !SINONIMOS[productos[0]] && palabras.some((w) => w !== productos[0] && w.startsWith(productos[0]) && /s$/.test(w)); // "chiles": varios productos
  const estado = ((D.base || {}).estados || []).map((e) => e.nombre).find((e) => new RegExp(`\\b${normalizar(e)}\\b`).test(n));
  const central = !estado ? Object.values(D.precios.centrales || {}).map((c) => c.ciudad).filter((c) => c && c.length > 3).find((c) => new RegExp(`\\ben ${normalizar(c).split(",")[0]}\\b`).test(n)) : null;
  const categoria = /\bverdura|hortaliza/.test(n) ? "verdura" : /\bfruta/.test(n) ? "fruta" : undefined;
  const porLugar = /\b(donde|en que (central|estado|mercado|lugar)|lugares|centrales|a donde)\b/.test(n);
  const agrupar = productos.length === 1 && !plural && (porLugar || !/\b(cual|cuales|que)\b/.test(n)) ? (/\ben que estado\b|\bestados?\b/.test(n) && !estado ? "estado" : "central") : "producto";
  // Solo el precio de una fruta del asistente ("¿a cómo está el limón?") lo contesta su respuesta de siempre, no esta tabla.
  const frutasAsistente = new Set(((D.base || {}).frutas || []).flatMap((f) => (f.sinonimos || []).map((x) => normalizar(x))));
  if (preguntaPrecio && !(numero || caro || barato || sube || baja) && (!productos.length || productos.every((p) => frutasAsistente.has(p)))) return null;
  return { categoria, productos: productos.length ? productos.join(", ") : undefined, agrupar, estado, central: central || undefined,
    calculo: sube || baja ? "cambio" : "precio", dias: /\bmes\b/.test(n) ? 30 : 7,
    orden: sube ? "desc" : baja ? "asc" : barato && !caro ? "asc" : "desc", limite: numero || (productos.length >= 2 ? productos.length : 5) };
}
