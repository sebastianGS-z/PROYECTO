// Pestaña "Clima" del mapa del observatorio (se carga desde mapa.html; usa map, panel, setLeyenda, esc, fmt, ESTADOS,
// EDO y cargarEstado del script principal).
//
// Pronóstico diario de 7 días de Open-Meteo (https://open-meteo.com, datos CC BY 4.0), consultado en el momento desde el
// navegador para que siempre esté al día. Se pide para el punto central de cada estado (vista de todo México) o de cada
// municipio (vista de un estado). Es un pronóstico de modelos meteorológicos para ese punto, no la lectura de una estación.
'use strict';
let capaCli = null, climaEdo = '', climaVar = 'tmax', climaDia = 0;
const CLIMA_CACHE = {};           // clave → {t: hora de consulta, datos: [...]}
const CLIMA_VIGENCIA_MS = 30 * 60 * 1000;
const OPEN_METEO = 'https://api.open-meteo.com/v1/forecast';
const VARS_CLIMA = {
  tmax: {n: 'Temperatura máxima', u: '°C', d: 0},
  tmin: {n: 'Temperatura mínima', u: '°C', d: 0},
  lluvia: {n: 'Lluvia del día', u: 'mm', d: 1},
  prob: {n: 'Probabilidad de lluvia', u: '%', d: 0},
};
// Umbrales para el semáforo de quien trabaja en el campo.
const ALERTAS_CLIMA = [
  {k: 'helada', n: 'Riesgo de helada', prueba: x => x.tmin != null && x.tmin <= 3, txt: x => `mínima de ${fmt(x.tmin, 0)} °C`},
  {k: 'calor', n: 'Calor extremo', prueba: x => x.tmax != null && x.tmax >= 38, txt: x => `máxima de ${fmt(x.tmax, 0)} °C`},
  {k: 'lluvia', n: 'Lluvia fuerte', prueba: x => x.lluvia != null && x.lluvia >= 50, txt: x => `${fmt(x.lluvia, 0)} mm`},
];
const ESCALA_TEMP = ['#313695', '#4575b4', '#74add1', '#abd9e9', '#e0f3f8', '#fee090', '#fdae61', '#f46d43', '#d73027', '#a50026'];
const ESCALA_AGUA = ['#f7fbff', '#deebf7', '#c6dbef', '#9ecae1', '#6baed6', '#3182bd', '#08519c'];
const CORTES_LLUVIA = [0.1, 1, 5, 10, 25, 50];
const CORTES_PROB = [10, 25, 40, 55, 70, 85];

function colorClima(v, variable) {
  if (v == null || isNaN(v)) return '#8a9690';
  if (variable === 'tmax' || variable === 'tmin') {  // 0 °C a 40 °C en 10 tonos
    return ESCALA_TEMP[Math.max(0, Math.min(ESCALA_TEMP.length - 1, Math.floor(v / 4)))];
  }
  const cortes = variable === 'lluvia' ? CORTES_LLUVIA : CORTES_PROB;
  let i = 0; while (i < cortes.length && v >= cortes[i]) i++;
  return ESCALA_AGUA[i];
}

// Clima del código WMO que entrega Open-Meteo, en palabras y con un ícono.
function cieloWMO(c) {
  if (c == null) return ['', '—'];
  if (c === 0) return ['☀️', 'despejado'];
  if (c <= 2) return ['🌤️', 'poco nublado'];
  if (c === 3) return ['☁️', 'nublado'];
  if (c <= 48) return ['🌫️', 'niebla'];
  if (c <= 57) return ['🌦️', 'llovizna'];
  if (c <= 67) return ['🌧️', 'lluvia'];
  if (c <= 77) return ['🌨️', 'nieve o aguanieve'];
  if (c <= 82) return ['🌧️', 'chubascos'];
  if (c <= 86) return ['🌨️', 'chubascos de nieve'];
  return ['⛈️', 'tormenta'];
}

// Centro de área del anillo exterior de la parte más grande (suficiente para pedir el pronóstico de un estado o municipio).
function centroClima(geom) {
  const polis = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
  let mejor = null, areaMejor = -1;
  for (const p of polis) {
    const r = p[0]; let a = 0, cx = 0, cy = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
      a += f; cx += (r[j][0] + r[i][0]) * f; cy += (r[j][1] + r[i][1]) * f;
    }
    if (Math.abs(a) > areaMejor && a !== 0) { areaMejor = Math.abs(a); mejor = [cy / (3 * a), cx / (3 * a)]; }
  }
  return mejor;  // [lat, lon]
}

// Open-Meteo limita las consultas por minuto según el número de puntos: en estados con muchos municipios (Oaxaca tiene
// 570) los vecinos se agrupan en una rejilla y comparten el pronóstico del centro de su celda.
const MAX_PUNTOS = 100;
function agrupar(puntos) {
  if (puntos.length <= MAX_PUNTOS) return {celdas: puntos, de: Object.fromEntries(puntos.map(p => [p.id, p.id])), km: 0};
  for (let paso = 0.1; ; paso *= 1.2) {
    const celdas = {}, de = {};
    for (const p of puntos) {
      const k = `${Math.floor(p.lat / paso)}:${Math.floor(p.lon / paso)}`;
      (celdas[k] ||= []).push(p); de[p.id] = k;
    }
    if (Object.keys(celdas).length <= MAX_PUNTOS) {
      return {de, km: Math.round(paso * 105), celdas: Object.entries(celdas).map(([k, ps]) => ({id: k,
        lat: ps.reduce((s, p) => s + p.lat, 0) / ps.length, lon: ps.reduce((s, p) => s + p.lon, 0) / ps.length}))};
    }
  }
}

async function pedirPronostico(clave, todos) {
  const c = CLIMA_CACHE[clave];
  if (c && Date.now() - c.t < CLIMA_VIGENCIA_MS) return c;
  const grupos = agrupar(todos), puntos = grupos.celdas;
  const datos = [];
  for (let i = 0; i < puntos.length; i += 100) {  // Open-Meteo acepta varios puntos por consulta
    const lote = puntos.slice(i, i + 100);
    const q = new URLSearchParams({
      latitude: lote.map(p => p.lat.toFixed(3)).join(','), longitude: lote.map(p => p.lon.toFixed(3)).join(','),
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,weather_code',
      timezone: 'America/Mexico_City', forecast_days: '7'});
    const r = await fetch(`${OPEN_METEO}?${q}`);
    if (r.status === 429) throw new Error('el servicio del clima recibió demasiadas consultas; espera un minuto');
    if (!r.ok) throw new Error(`Open-Meteo respondió ${r.status}`);
    let j = await r.json(); if (!Array.isArray(j)) j = [j];
    if (j.length !== lote.length) throw new Error('Open-Meteo devolvió otro número de puntos');
    j.forEach((x, k) => {
      const d = x.daily || {};
      datos.push({id: lote[k].id, fechas: d.time || [], dias: (d.time || []).map((_, n) => ({
        tmax: d.temperature_2m_max?.[n], tmin: d.temperature_2m_min?.[n], lluvia: d.precipitation_sum?.[n],
        prob: d.precipitation_probability_max?.[n], wmo: d.weather_code?.[n]}))});
    });
  }
  const porCelda = Object.fromEntries(datos.map(d => [d.id, d]));
  return CLIMA_CACHE[clave] = {t: Date.now(), km: grupos.km,
    datos: todos.map(p => ({...porCelda[grupos.de[p.id]], id: p.id}))};
}

const nombreDia = (iso, i) => {
  if (!iso) return '';
  if (i === 0) return 'Hoy';
  if (i === 1) return 'Mañana';
  const f = new Date(iso + 'T12:00:00');
  return f.toLocaleDateString('es-MX', {weekday: 'long', day: 'numeric', month: 'short'});
};

function quitarClima() { if (capaCli) { capaCli.remove(); capaCli = null; } }

async function vistaClima(encuadrar) {
  const cve = climaEdo, nom = cve ? (ESTADOS[cve] || cve) : 'todo México';
  panel.innerHTML = `<p class="muted">Consultando el pronóstico de ${esc(nom)}…</p>`;
  let geo, P;
  try {
    if (cve) geo = (await cargarEstado(cve)).geo;
    else {
      if (!EDO) EDO = await fetch('../data/publico/geo/estados_mexico.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
      geo = EDO;
    }
    const areas = geo.features.filter(f => !f.properties.isla);
    const puntos = areas.map(f => { const c = centroClima(f.geometry); return c && {id: f.properties.cvegeo, lat: c[0], lon: c[1]}; }).filter(Boolean);
    P = await pedirPronostico(cve || 'MX', puntos);
  } catch (e) {
    if (!activa('cli')) return;
    panel.innerHTML = `<p>No se pudo consultar el pronóstico: ${esc(e.message)}. Revisa la conexión a internet e inténtalo de nuevo.</p><p><button type="button" class="mas" id="b-reint">Reintentar</button></p>`;
    document.getElementById('b-reint').onclick = () => vistaClima(encuadrar);
    return;
  }
  if (!activa('cli') || cve !== climaEdo) return;
  const nombres = Object.fromEntries(geo.features.map(f => [f.properties.cvegeo, cve ? f.properties.nomgeo : (f.properties.nombre || f.properties.nomgeo)]));
  const fechas = P.datos[0]?.fechas || [];
  if (climaDia >= fechas.length) climaDia = 0;
  const hoy = Object.fromEntries(P.datos.map(x => [x.id, x.dias[climaDia] || {}]));
  const V = VARS_CLIMA[climaVar];
  const filas = Object.entries(hoy).filter(([, x]) => x[climaVar] != null)
    .sort((a, b) => climaVar === 'tmin' ? a[1][climaVar] - b[1][climaVar] : b[1][climaVar] - a[1][climaVar]);
  const alertas = ALERTAS_CLIMA.map(A => ({...A, donde: Object.entries(hoy).filter(([, x]) => A.prueba(x))}));
  const nAlertas = alertas.reduce((s, a) => s + a.donde.length, 0);
  const hora = new Date(P.t).toLocaleTimeString('es-MX', {hour: '2-digit', minute: '2-digit'});
  const unidad = cve ? 'municipios' : 'estados';

  quitarClima();
  capaCli = L.geoJSON(geo, {
    style: f => f.properties.isla ? {color: GRIS_ISLA, weight: 1, dashArray: '3 3', fillOpacity: .4, fillColor: GRIS_ISLA}
      : {color: oscuro ? '#9fb7a9' : '#3d5a4c', weight: cve ? (geo.features.length > 150 ? .5 : 1) : 1, fillOpacity: .8,
         fillColor: colorClima((hoy[f.properties.cvegeo] || {})[climaVar], climaVar)},
    onEachFeature: (f, l) => {
      const p = f.properties, nombre = nombres[p.cvegeo];
      if (p.isla) { l.bindTooltip(`Islas de ${esc(nombre)}`, {sticky: true}); return; }
      const x = hoy[p.cvegeo] || {}, [ico, txt] = cieloWMO(x.wmo);
      l.bindTooltip(`<b>${esc(nombre)}</b><br>${ico} ${txt} · ${fmt(x.tmin, 0)}–${fmt(x.tmax, 0)} °C · lluvia ${fmt(x.lluvia, 1)} mm`, {sticky: true});
      const serie = (P.datos.find(d => d.id === p.cvegeo) || {dias: []}).dias;
      l.bindPopup(`<h4>${esc(nombre)}${cve ? ', ' + esc(ESTADOS[cve]) : ''}</h4><table><thead><tr><th>Día</th><th></th><th>Mín–máx</th><th>Lluvia</th></tr></thead><tbody>${serie.map((d, i) => {
        const [ic] = cieloWMO(d.wmo); const al = ALERTAS_CLIMA.filter(A => A.prueba(d));
        return `<tr${i === climaDia ? ' style="font-weight:700"' : ''}><td>${esc(nombreDia(fechas[i], i))}</td><td>${ic}</td><td>${fmt(d.tmin, 0)}–${fmt(d.tmax, 0)} °C</td><td>${fmt(d.lluvia, 1)} mm · ${fmt(d.prob, 0)} %${al.length ? `<br><b style="color:#c2412d">${al.map(a => esc(a.n)).join(', ')}</b>` : ''}</td></tr>`;
      }).join('')}</tbody></table>${cve ? '' : `<button type="button" class="mas" onclick="climaEdo='${p.cvegeo}';vistaClima(true)">Ver sus municipios →</button>`}`);
      l.on('mouseover', () => l.setStyle({weight: 3})); l.on('mouseout', () => capaCli && capaCli.resetStyle(l));
    }}).addTo(map);
  if (encuadrar) {
    const b = L.latLngBounds([]); capaCli.eachLayer(l => { if (!l.feature.properties.isla) b.extend(l.getBounds()); });
    if (b.isValid()) encuadre(cve ? b : L.latLngBounds([14.5, -117.5], [32.8, -86.5]), cve ? 10 : 4);
  }

  const semaforo = nAlertas
    ? `<div class="explica" style="border-left-color:#c2412d"><b style="color:#c2412d">● ${nAlertas} ${nAlertas === 1 ? 'aviso' : 'avisos'} para ${esc(nombreDia(fechas[climaDia], climaDia).toLowerCase())}</b>${alertas.filter(a => a.donde.length).map(a =>
        `<br><b>${esc(a.n)}</b> en ${a.donde.slice(0, 8).map(([id, x]) => `${esc(nombres[id])} (${a.txt(x)})`).join(', ')}${a.donde.length > 8 ? ` y ${a.donde.length - 8} más` : ''}`).join('')}</div>`
    : `<p style="margin:8px 0"><b style="color:#1d8a3e">● Sin avisos</b> de helada, calor extremo ni lluvia fuerte para ${esc(nombreDia(fechas[climaDia], climaDia).toLowerCase())} en ${esc(nom)}.${cve ? '' : ' Se mide en el punto central de cada estado: elige un estado para revisar cada municipio, porque en las sierras puede helar aunque el centro del estado no.'}</p>`;
  const LIM = 25;
  panel.innerHTML = `<label for="s-cli-edo">Dónde</label><select id="s-cli-edo"><option value="">Todo México (por estado)</option>${Object.entries(ESTADOS).sort().map(([k, v]) => `<option value="${k}" ${k === cve ? 'selected' : ''}>${esc(v)} (por municipio)</option>`).join('')}</select>
  <label for="s-cli-var">Qué ver</label><select id="s-cli-var">${Object.entries(VARS_CLIMA).map(([k, v]) => `<option value="${k}" ${k === climaVar ? 'selected' : ''}>${esc(v.n)}</option>`).join('')}</select>
  <label for="s-cli-dia">Día: <b>${esc(nombreDia(fechas[climaDia], climaDia))}</b></label><input id="s-cli-dia" type="range" min="0" max="${Math.max(0, fechas.length - 1)}" value="${climaDia}" aria-valuetext="${esc(nombreDia(fechas[climaDia], climaDia))}">
  ${semaforo}
  <div class="muted">${esc(V.n)} por ${unidad} (${V.u})</div>
  <table><thead><tr><th>${cve ? 'Municipio' : 'Estado'}</th><th></th><th>Mín–máx °C</th><th>Lluvia</th></tr></thead><tbody>${filas.slice(0, LIM).map(([id, x]) => {
    const [ic, tx] = cieloWMO(x.wmo);
    return `<tr><td>${esc(nombres[id] || id)}</td><td title="${esc(tx)}">${ic}</td><td>${fmt(x.tmin, 0)}–${fmt(x.tmax, 0)}</td><td>${fmt(x.lluvia, 1)} mm<br><span class="muted">${fmt(x.prob, 0)} %</span></td></tr>`;
  }).join('')}</tbody></table>
  ${filas.length > LIM ? `<p class="muted">Se muestran ${LIM} de ${filas.length} ${unidad}; toca el mapa para ver cualquiera.</p>` : ''}
  <p class="muted">Avisos: helada si la mínima es de 3 °C o menos; calor extremo con 38 °C o más; lluvia fuerte con 50 mm o más en el día.</p>
  <p class="muted">Pronóstico de <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (datos CC BY 4.0, modelos meteorológicos), consultado hoy a las ${esc(hora)} para el punto central de cada ${cve ? 'municipio' : 'estado'}${P.km ? ` (aquí los municipios vecinos, a menos de unos ${P.km} km, comparten pronóstico)` : ''}; no es la medición de una estación y puede cambiar. Para avisos oficiales consulta al <a href="https://smn.conagua.gob.mx/" target="_blank" rel="noopener">Servicio Meteorológico Nacional</a>.</p>`;
  document.getElementById('s-cli-edo').onchange = e => { climaEdo = e.target.value; vistaClima(true); };
  document.getElementById('s-cli-var').onchange = e => { climaVar = e.target.value; vistaClima(); };
  document.getElementById('s-cli-dia').oninput = e => { climaDia = +e.target.value; vistaClima(); };
  const leyendaTemp = `${ESCALA_TEMP.map((c, i) => `<i style="background:${c};margin-right:1px" title="${i * 4}–${i * 4 + 4} °C"></i>`).join('')}<br><span class="muted">0 °C … 40 °C</span>`;
  const cortes = climaVar === 'lluvia' ? CORTES_LLUVIA : CORTES_PROB;
  const leyendaAgua = ESCALA_AGUA.map((c, i) => `<i style="background:${c};border:1px solid #9ecae1"></i>${i === 0 ? `menos de ${cortes[0]}` : `${cortes[i - 1]}${i < cortes.length ? '–' + cortes[i] : ' o más'}`} ${V.u}`).join('<br>');
  setLeyenda(`<b>${esc(V.n)}</b> · ${esc(nombreDia(fechas[climaDia], climaDia).toLowerCase())}<br>${climaVar.startsWith('t') ? leyendaTemp : leyendaAgua}`);
}
