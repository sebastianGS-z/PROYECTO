// Explicación de la página actual y navegación del mapa interactivo.
import { f0, f2, normalizar } from "./texto.js";
import { nombreFruta } from "./mercado.js";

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

