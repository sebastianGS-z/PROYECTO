// Asistente en todas las páginas: un botón flotante abre el asistente sobrepuesto (panel lateral en escritorio, hoja de
// pantalla completa en el teléfono). Es la misma página del asistente (asistente.html?incrustado=1) dentro de un marco:
// la plática, las ofertas y el historial viven en el teléfono (IndexedDB), así que siguen ahí al cambiar de página.
// La página le dice al asistente dónde está la persona y qué está viendo (window.oaicContexto), sin tocar su lógica.
// Se inyecta en cada página del tablero (src/inteligencia/portal.py); no necesita nada más de la página.

const ABIERTO = "oaicAsistenteAbierto"; // sessionStorage: si estaba abierto, se vuelve a abrir en la siguiente página

// ---------------------------------------------------------------- contexto de la página
const limpio = (t, n = 80) => String(t || "").replace(/\s+/g, " ").trim().slice(0, n);
function etiquetaDe(el) {
  if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) return limpio(l.textContent, 40); }
  const l = el.closest("label");
  if (l) return limpio(l.textContent.replace(el.textContent || "", ""), 40);
  return limpio(el.getAttribute("aria-label") || el.getAttribute("title") || el.name || el.id, 40);
}
// Lo que la persona tiene elegido en la página: listas desplegables, pestañas o botones activos, el título y lo que dice
// el panel principal. Genérico: funciona igual en el mapa (fruta, estado, año, pestaña) que en cualquier otra vista.
export function leerContexto(doc = document, loc = location) {
  const pagina = (loc.pathname.split("/").pop() || "index.html").replace(/\?.*$/, "");
  const selecciones = [...doc.querySelectorAll("select")].filter((s) => s.offsetParent !== null || !s.closest("[hidden]"))
    .map((s) => ({ control: etiquetaDe(s), valor: limpio((s.selectedOptions[0] || {}).textContent, 60) })).filter((x) => x.valor).slice(0, 8);
  const activos = [...doc.querySelectorAll('[aria-pressed="true"],[aria-selected="true"],[aria-current="page"],.tab.on,.tabs .on')]
    .filter((e) => !e.closest("nav.oaic-nav") && !e.closest("#oaic-flotante")).map((e) => limpio(e.textContent, 50)).filter(Boolean);
  const panel = doc.querySelector("#panel, [role=tabpanel]:not([hidden]), main");
  return {
    pagina, titulo: limpio(doc.title, 80), encabezado: limpio((doc.querySelector("h1") || {}).textContent, 100),
    selecciones, activos: [...new Set(activos)].slice(0, 6),
    // Lo primero del panel o de la sección principal: lo que está leyendo (sin pasar de 600 caracteres).
    visible: limpio(panel ? panel.innerText || panel.textContent : "", 600),
    seccion: loc.hash ? loc.hash.slice(1).slice(0, 40) : null,
  };
}

// ---------------------------------------------------------------- mover el mapa (solo en mapa.html)
// Con window.mapaIr({pestana, estado, cultivo, anio}) si el mapa la expone; si no, con lo que ya tiene el mapa: capa(),
// abrirEstado(clave) y sus listas de cultivo y año (eventos de cambio). Nada de esto cambia la lógica del mapa.
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const sinAcento = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export async function moverMapa(win, v) {
  if (!v) return { ok: false, avisos: ["sin vista"] };
  const doc = win.document;
  try {
    // API estable del mapa: {ok, avisos, hash}.
    if (typeof win.mapaIr === "function") {
      const r = await win.mapaIr({ pestana: v.pestana, estado: v.estado, cultivo: v.cultivo, anio: v.anio, variable: v.variable, dia: v.dia, fruta: v.fruta });
      return { ok: !!(r && r.ok), avisos: (r && r.avisos) || [] };
    }
    // Mapa anterior (sin mapaIr): sus funciones y listas.
    const viejo = { produccion: "prod", mexico: "nac", centrales: "cen", exportacion: "exp", clima: "clima" }[v.pestana] || v.pestana;
    if (viejo === "prod" && v.estado && typeof win.abrirEstado === "function") win.abrirEstado(v.estado);
    else if (typeof win.capa === "function") win.capa(viejo);
    else return { ok: false, avisos: ["Este mapa no se puede mover desde el asistente."] };
    for (let i = 0; i < 20 && !doc.getElementById("s-cul"); i++) await espera(150); // el panel se pinta después
    const avisos = [];
    const nombre = v.cultivo_nombre || v.cultivo;
    const sel = doc.getElementById(viejo === "exp" ? "s-ef" : viejo === "cen" ? "s-pc" : "s-cul");
    if (sel && nombre) {
      const op = [...sel.options].find((o) => sinAcento(o.textContent).startsWith(sinAcento(nombre)) || sinAcento(o.value) === sinAcento(v.cultivo));
      if (op && sel.value !== op.value) { sel.value = op.value; sel.dispatchEvent(new win.Event("change", { bubbles: true })); await espera(300); }
      else if (!op) avisos.push(`El mapa no tiene ${nombre} en esta vista; se queda lo que estaba.`);
    }
    const rango = doc.getElementById("s-anio");
    if (rango && v.anio) {
      let hallado = false;
      for (let i = Number(rango.min); i <= Number(rango.max); i++) {
        const r = doc.getElementById("s-anio");
        if (!r) break;
        r.value = String(i); r.dispatchEvent(new win.Event("input", { bubbles: true })); r.dispatchEvent(new win.Event("change", { bubbles: true }));
        await espera(60);
        const rr = doc.getElementById("s-anio");
        if (rr && String(rr.getAttribute("aria-valuetext")) === String(v.anio)) { hallado = true; break; }
      }
      if (!hallado) avisos.push(`El mapa no tiene el año ${v.anio}.`);
    }
    return { ok: true, avisos };
  } catch (e) { return { ok: false, avisos: [`No pude mover el mapa (${String(e && e.message || e).slice(0, 80)}).`] }; }
}

// ---------------------------------------------------------------- botón y panel
const CSS_FLOTANTE = `
#oaic-fab{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:2147483000;border:0;border-radius:999px;padding:12px 16px;
  background:#143d31;color:#fff;font:700 15px system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.25);cursor:pointer;display:flex;gap:8px;align-items:center}
#oaic-fab:hover{background:#1d5543}#oaic-fab[hidden]{display:none}
#oaic-flotante{position:fixed;z-index:2147483001;top:0;right:0;bottom:0;width:min(440px,100vw);background:#f4f7f3;box-shadow:-8px 0 24px rgba(0,0,0,.18);
  display:flex;flex-direction:column;transform:translateX(105%);transition:transform .2s ease}
#oaic-flotante.on{transform:none}
#oaic-flotante .barra{display:flex;align-items:center;gap:8px;background:#0f2e25;color:#fff;padding:6px 8px 6px 14px;font:600 13px system-ui,sans-serif}
#oaic-flotante .barra span{flex:1}
#oaic-flotante .barra button{background:transparent;border:1px solid #6c8f80;color:#fff;border-radius:8px;padding:5px 10px;font:inherit;cursor:pointer}
#oaic-flotante iframe{flex:1;border:0;width:100%;background:#f4f7f3}
@media (max-width:767px){#oaic-flotante{width:100vw;top:0}}
@media (prefers-reduced-motion:reduce){#oaic-flotante{transition:none}}
@media print{#oaic-fab,#oaic-flotante{display:none!important}}`;

export function montar(win = window) {
  const doc = win.document;
  if (doc.getElementById("oaic-fab")) return;
  win.oaicContexto = () => {
    const c = leerContexto(doc, win.location);
    // Capa de clima del mapa (tablero/clima.js, del hilo del mapa): estado, variable y día elegidos, si está activa.
    // Puede ser propiedad de window (var) o variable global con let/const (no es propiedad de window): se leen las dos.
    const LEER = { climaEdo: () => (typeof climaEdo === "undefined" ? undefined : climaEdo), // eslint-disable-line no-undef
      climaVar: () => (typeof climaVar === "undefined" ? undefined : climaVar), // eslint-disable-line no-undef
      climaDia: () => (typeof climaDia === "undefined" ? undefined : climaDia) }; // eslint-disable-line no-undef
    const g = (k) => { try { const v = win[k]; return v !== undefined ? v : LEER[k](); } catch { return undefined; } };
    if (g("climaEdo") !== undefined || g("climaVar") !== undefined || g("climaDia") !== undefined) {
      c.clima = { estado: g("climaEdo") ?? null, variable: g("climaVar") ?? null, dia: g("climaDia") ?? null };
    }
    return c;
  };
  const estilo = doc.createElement("style");
  estilo.textContent = CSS_FLOTANTE;
  doc.head.appendChild(estilo);
  const fab = doc.createElement("button");
  fab.id = "oaic-fab";
  fab.type = "button";
  fab.setAttribute("aria-haspopup", "dialog");
  fab.innerHTML = '<span aria-hidden="true">💬</span> Asistente';
  fab.title = "Pregúntele al asistente sobre esta página o sobre cualquier parte del observatorio";
  doc.body.appendChild(fab);
  let panel = null;
  const guardar = (v) => { try { win.sessionStorage.setItem(ABIERTO, v ? "1" : "0"); } catch { /* sin almacenamiento */ } };
  function crear() {
    panel = doc.createElement("aside");
    panel.id = "oaic-flotante";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Asistente de venta");
    panel.innerHTML = '<div class="barra"><span>Asistente · ve lo que usted está viendo</span><button type="button" data-cerrar>Cerrar ✕</button></div>' +
      '<iframe title="Asistente de venta" src="asistente.html?incrustado=1" allow="microphone; autoplay"></iframe>';
    doc.body.appendChild(panel);
    panel.querySelector("[data-cerrar]").onclick = cerrar;
  }
  function abrir() {
    if (!panel) crear();
    win.requestAnimationFrame(() => panel.classList.add("on"));
    fab.hidden = true;
    guardar(true);
    const f = panel.querySelector("iframe");
    try { f.contentWindow && f.contentWindow.postMessage({ oaic: "abierto" }, win.location.origin); } catch { /* aún cargando */ }
  }
  function cerrar() {
    if (panel) panel.classList.remove("on");
    fab.hidden = false;
    guardar(false);
    fab.focus();
  }
  fab.onclick = abrir;
  // Los enlaces viejos "Preguntar al asistente" (asistente.html?q=…) abren el panel aquí mismo, sin cambiar de página.
  doc.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest('a[href^="asistente.html"]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const q = new URL(a.getAttribute("href"), win.location.href).searchParams.get("q");
    const f = panel && panel.querySelector("iframe");
    if (q && f && f.dataset.listo) f.contentWindow.postMessage({ oaic: "preguntar", q }, win.location.origin);
    else if (q) { try { win.sessionStorage.setItem("oaicPregunta", q.slice(0, 500)); } catch { /* sin almacenamiento */ } }
    abrir();
  });
  doc.addEventListener("keydown", (e) => { if (e.key === "Escape" && panel && panel.classList.contains("on")) cerrar(); });
  // El asistente (dentro del marco) pide cerrarse o abrir otra página del observatorio.
  win.addEventListener("message", (e) => {
    if (e.origin !== win.location.origin || !e.data || typeof e.data !== "object") return;
    if (e.data.oaic === "cerrar") cerrar();
    if (e.data.oaic === "mapa" && e.data.vista) {
      // El resultado vuelve al asistente: si el mapa no pudo mostrar algo, lo dice (no se presume que ya se ve).
      moverMapa(win, e.data.vista).then((r) => { try { e.source.postMessage({ oaic: "mapa_resultado", ...r }, win.location.origin); } catch { /* el marco ya no está */ } });
    }
    if (e.data.oaic === "listo" && panel) panel.querySelector("iframe").dataset.listo = "1";
    if (e.data.oaic === "ir" && /^[a-z]+\.html(#[\w-]*)?$/.test(String(e.data.pagina || ""))) win.location.href = e.data.pagina;
  });
  let abierto = false;
  try { abierto = win.sessionStorage.getItem(ABIERTO) === "1"; } catch { /* sin almacenamiento */ }
  if (abierto || /^#asistente\b/.test(win.location.hash)) abrir();
  // Llegó desde "Ver en el mapa" en otra página: aplica la fruta y el año (la pestaña y el estado ya vienen en el #).
  let pendiente = null;
  try { pendiente = JSON.parse(win.sessionStorage.getItem("oaicMapaPendiente") || "null"); win.sessionStorage.removeItem("oaicMapaPendiente"); } catch { /* sin almacenamiento */ }
  if (pendiente && /mapa\.html$/.test(win.location.pathname)) win.setTimeout(() => moverMapa(win, pendiente).then((r) => { win.oaicMapaUltimo = r; }), 600);
  win.oaicAsistente = { abrir, cerrar };
}

if (typeof window !== "undefined" && typeof document !== "undefined" && !(window.location && /[?&]incrustado=1/.test(window.location.search))) {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => montar(window));
  else montar(window);
}
