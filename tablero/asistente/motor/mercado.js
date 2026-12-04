// Datos de mercado, precios diarios, centrales, exportación, compradores DENUE y formato de voz.
import {
  CATEGORIA, ESTADOS, MESES, PREGUNTA,
  centralNombrada, corto, diasHabiles, f0, f2, fechaLarga, normalizar, numerosALetra, pct,
} from "./texto.js";

// ---------------------------------------------------------------- utilidades de datos
export const datosFruta = (D, clave) => (D.frutas || {})[clave];
export const nombreFruta = (D, clave) => (D.base.frutas.find((f) => f.clave === clave) || {}).nombre || clave;
export const articulo = (D, clave) => (D.base.frutas.find((f) => f.clave === clave) || {}).articulo || clave;
// "de" + artículo sin "de el": "del limón", "de la papaya".
export const delFruta = (D, clave) => `de ${articulo(D, clave)}`.replace(/^de el /, "del ");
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
export const pinta = (c, txt) => `{{${c}|${txt}}}`;
const SEM = { verde: "🟢", amarillo: "🟡", rojo: "🔴" };
export const semaforo = (color, titulo, detalle) => ({ color, icono: SEM[color], titulo, detalle });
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
export const rangoPesos = (a, b) => `entre ${Math.round(a)} y ${Math.round(b)} pesos`;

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

export function preguntarFruta(D, motivo) {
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
export const esDolar = (m) => /^d[oó]lar/.test(String(m || ""));
export function sinTipoCambio(moneda) {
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
const PUNTOS_CAT = { mayorista: 30, empacadora: 28, procesadora: 18, frio: 10, supermercado: 14, abarrotes: 10, fruteria: 8 };
const FRUTAS_COLIMA_EMP = new Set(["limon", "coco", "papaya", "platano", "tamarindo"]);
const cacheListaComp = new WeakMap(); // puntuación estática y coordenadas precalculadas una vez por catálogo
function prepararCompradores(lista) {
  let prep = cacheListaComp.get(lista);
  if (prep) return prep;
  const RAD = Math.PI / 180;
  prep = [];
  for (let i = 0; i < lista.length; i++) {
    const x = lista[i];
    if (!x.tel && !x.correo) continue;
    const nom = normalizar(`${x.nombre} ${x.razon || ""}`);
    let baseP = PUNTOS_CAT[x.cat] || 0;
    if (/fruta|frut|citric|abarrot|agro|export|empaque|hortaliz/.test(nom)) baseP += 8;
    if (x.central) baseP += 12;
    if (/51 a|101 a|251/.test(x.personal || "")) baseP += 8; else if (/31 a|11 a/.test(x.personal || "")) baseP += 5;
    if (x.tel) baseP += 4;
    const tieneCoord = !!x.lat;
    prep.push({
      x, nom, baseP, tieneCoord,
      latR: tieneCoord ? x.lat * RAD : 0,
      cosLat: tieneCoord ? Math.cos(x.lat * RAD) : 0,
      lonR: tieneCoord ? x.lon * RAD : 0,
      colEmp: x.estado === "Colima" && x.cat === "empacadora",
    });
  }
  cacheListaComp.set(lista, prep);
  return prep;
}
function kmRad(lat1R, cos1, lon1R, lat2R, cos2, lon2R) {
  const s1 = Math.sin((lat2R - lat1R) * 0.5), s2 = Math.sin((lon2R - lon1R) * 0.5);
  return 12742 * Math.asin(Math.sqrt(s1 * s1 + cos1 * cos2 * s2 * s2));
}
export function compradoresSugeridos(D, est, oferta, n = 8) {
  const lista = (D.compradores || {}).empresas || [];
  if (!lista.length || n <= 0) return [];
  const prep = prepararCompradores(lista);
  const m = municipioDe(D, est);
  const sin = (D.base.frutas.find((f) => f.clave === oferta.fruta) || { sinonimos: [] }).sinonimos.map(normalizar).filter((s) => s.length >= 4);
  let hayPrevios = false;
  const previos = {};
  for (const o of est.ofertas || []) for (const c of o.contactos || []) { previos[c.comprador_id] = c; hayPrevios = true; }
  const destino = oferta.central ? D.base.centrales.find((c) => c.id === String(oferta.central)) : null;
  const RAD = Math.PI / 180;
  const mLatR = m ? m.lat * RAD : 0, mCos = m ? Math.cos(mLatR) : 0, mLonR = m ? m.lon * RAD : 0;
  const dLatR = destino ? destino.lat * RAD : 0, dCos = destino ? Math.cos(dLatR) : 0, dLonR = destino ? destino.lon * RAD : 0;
  const bonusColEmp = FRUTAS_COLIMA_EMP.has(oferta.fruta);
  // Mantiene solo los mejores `n` (top-k) sin clonar ni ordenar los ~9,000 registros completos.
  const top = [];
  for (let i = 0; i < prep.length; i++) {
    const it = prep[i];
    const x = it.x;
    let p = it.baseP;
    if (sin.length) {
      for (let j = 0; j < sin.length; j++) if (it.nom.includes(sin[j])) { p += 25; break; }
    }
    if (bonusColEmp && it.colEmp) p += 10;
    const prev = hayPrevios ? previos[x.id] : undefined;
    if (prev) {
      if (prev.respuesta === "no_interesa") p -= 40;
      else if (prev.respuesta === "interesado" || prev.respuesta === "contraoferta" || prev.respuesta === "muestra") p += 15;
    }
    // Poda rápida: si incluso con el máximo bono de cercanía (+45 destino / +18 local) no entra al top-n, evitar trigonometría.
    const maxGeo = destino ? 45 : 18;
    if (top.length === n && p + maxGeo <= top[n - 1].puntos) continue;
    const km = m && it.tieneCoord ? kmRad(mLatR, mCos, mLonR, it.latR, it.cosLat, it.lonR) * 1.3 : null;
    if (destino && it.tieneCoord) { const kd = kmRad(dLatR, dCos, dLonR, it.latR, it.cosLat, it.lonR); p += kd < 25 ? 45 : kd < 100 ? 15 : kd > 300 ? -15 : 0; }
    else if (km != null) p += km < 60 ? 18 : km < 250 ? 10 : km < 600 ? 4 : 0;
    if (top.length === n && p <= top[n - 1].puntos) continue;
    const entry = { ...x, puntos: p, km: km != null ? Math.round(km) : null, previo: prev || null };
    let pos = top.length;
    while (pos > 0 && top[pos - 1].puntos < p) pos--;
    top.splice(pos, 0, entry);
    if (top.length > n) top.length = n;
  }
  return top;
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
