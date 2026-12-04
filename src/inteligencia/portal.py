"""Portal del observatorio: página de inicio para clientes y panel de administración.

    python main.py portal

* ``tablero/inicio.html`` — lo que le importa al cliente en una pantalla: por producto, último precio,
  pronóstico con rango y confianza, señal del mes y accesos a cada vista.
* ``tablero/admin.html`` — lo que le importa a quien opera el observatorio: estado y frescura de cada fuente,
  disponibilidad, alertas, contabilidad de la puerta de calidad, ISO/IEC 25012, salud de los pronósticos,
  evidencia de plazas e inventario de Bronce.

Solo lee archivos ya generados; no calcula cifras nuevas.
"""
from __future__ import annotations

import argparse
import html
import json
import math
import sys
from pathlib import Path
from typing import Any

import pandas as pd

from config.settings import BASE_DIR

REPO = "https://github.com/sebastianGS-z/PROYECTO"
from src.inteligencia.catalogo import FRUTAS  # noqa: E402

PRODUCTOS = {k: v["nombre"] for k, v in FRUTAS.items()}
# Menú público: solo lo que usan productores y compradores. Lo técnico (evidencia de las entregas E1–E4 y operación)
# queda en "Documentación técnica", al pie de cada página y en la sección de la portada.
# El asistente ya no va en el menú: está sobrepuesto en todas las páginas (botón "Asistente", tablero/asistente/flotante.js).
NAV = [("inicio.html", "Inicio"), ("colima.html", "Colima"), ("directo.html", "Vender directo"), ("cliente.html", "Comparar centrales"), ("mapa.html", "Mapa"),
       ("preguntas.html", "Preguntas del productor"), ("inteligencia.html", "Reporte")]
TECNICA = [("index.html", "Panel técnico de pronósticos", "Serie completa, modelos, errores fuera de muestra (E4)"),
           ("laboratorio.html", "Laboratorio estadístico", "Series, experimento y análisis multivariado (E1–E3)"),
           ("admin.html", "Operación y calidad", "Frescura de cada fuente, capturas, puerta de calidad, ISO/IEC 25012"),
           ("../data/publico/api/v1/index.json", "API de datos (JSON)", "Datos abiertos con licencia"),
           ("alertas.xml", "Alertas (RSS)", "Para lectores de RSS o RSS a correo")]
NAV_TECNICA = "admin.html#documentacion"

CSS = """
:root{--ink:#17231f;--muted:#5f6d67;--line:#dde5df;--paper:#f4f7f3;--surface:#fff;--forest:#143d31;--lime:#d9ed8c;--gold:#c08a32;--red:#a85242;--ok:#2e7d4f}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--ink:#e7eee9;--muted:#a3b2aa;--line:#2c3a33;--paper:#0f1713;--surface:#16211b;--forest:#0b2a20}}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:inherit}header{background:var(--forest);color:#fff;padding:16px}header .in,main,nav .in{max-width:1180px;margin:0 auto}
h1{margin:4px 0 2px;font-size:clamp(21px,3.4vw,30px)}header p{margin:0;color:#cfe0d6}
nav{background:var(--surface);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:3}nav .in{display:flex;gap:4px;overflow-x:auto;padding:6px 16px}
nav a{white-space:nowrap;text-decoration:none;padding:7px 11px;border-radius:8px;font-size:13px;font-weight:600;color:var(--muted)}nav a.on,nav a:hover{background:var(--paper);color:var(--ink)}
main{padding:18px 16px 48px}h2{font-size:17px;margin:26px 0 10px}.grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}
.card{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:14px 16px}.card h3{margin:0 0 6px;font-size:16px}
.big{font-size:28px;font-weight:750;letter-spacing:-.02em}.muted{color:var(--muted);font-size:13px}.row{display:flex;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px dashed var(--line)}
.row:last-child{border:0}.pill{display:inline-block;border-radius:999px;padding:2px 9px;font-size:12px;font-weight:700}
.alta,.ok{background:#dcefd3;color:#1f5a2c}.media,.warn{background:#f6ecd3;color:#7a5a12}.baja,.bad{background:#f4dcd5;color:#8a2f1d}.na{background:#eceeed;color:#555}
table{width:100%;border-collapse:collapse;background:var(--surface);font-size:13px}th,td{padding:7px 9px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}
th{color:var(--muted);font-weight:650}.wrap{overflow-x:auto;border:1px solid var(--line);border-radius:12px}.kpi{font-size:24px;font-weight:750}
.alerta{background:#fff7e8;border:1px solid #ecd6a6;border-left:5px solid var(--gold);border-radius:10px;padding:10px 12px;margin:6px 0;color:#5b4511}
.cta{display:inline-block;margin-top:8px;background:var(--forest);color:#fff;text-decoration:none;border-radius:9px;padding:8px 12px;font-weight:700;font-size:13px}
.dias{display:flex;gap:3px;flex-wrap:wrap}.dia{width:22px;height:22px;border-radius:5px;display:grid;place-items:center;font-size:10px;color:#fff}
.dia.ok{background:var(--ok)}.dia.bad{background:var(--red)}
.decision{margin-top:10px;padding:8px 10px;background:var(--paper);border-radius:10px}.decision p{margin:4px 0 0;font-size:13.5px}
.grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))}
.hero{background:linear-gradient(160deg,#143d31 0%,#1f5a45 70%,#2e7d4f 100%);color:#fff;padding:34px 16px 30px}.hero .in{max-width:1180px;margin:0 auto}
.hero h1{font-size:clamp(28px,5.6vw,46px);line-height:1.08;margin:6px 0 10px;letter-spacing:-.02em}.kicker{margin:0;color:var(--lime);font-weight:700;font-size:13px;letter-spacing:.04em;text-transform:uppercase}
.lead{max-width:640px;font-size:clamp(15px,2.2vw,18px);color:#dcebe2;margin:0 0 16px}
.fresco{display:inline-flex;flex-direction:column;gap:2px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.25);border-radius:12px;padding:8px 12px;max-width:100%}
.fresco b:before{content:"";display:inline-block;width:9px;height:9px;border-radius:50%;background:#7bd88f;margin-right:7px;vertical-align:middle}.fresco small{color:#cfe0d6}
.fresco.viejo{background:#fff3d6;color:#5b3d00;border-color:#e6c27a}.fresco.viejo b:before{background:#d08a00}.fresco.viejo small{color:#6b4c10}
.acciones{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}.cta.grande{font-size:16px;padding:12px 18px;border-radius:12px;background:var(--lime);color:#143d31}
.cta.grande.claro{background:transparent;color:#fff;border:1.5px solid rgba(255,255,255,.6)}.cta.suave{background:var(--paper);color:var(--ink);border:1px solid var(--line)}
h2.sec{font-size:20px;margin:28px 0 4px}.frutas{margin-top:12px}
.fruta{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:14px 16px;display:flex;flex-direction:column;gap:6px}.fruta h3{margin:0;font-size:17px}
.precio{display:flex;align-items:baseline;gap:4px}.precio .big{font-size:34px}.precio .u{color:var(--muted);font-weight:600}
.tend{display:flex;align-items:center;gap:10px;font-weight:650;font-size:14px}.tend small{display:block;font-weight:400;color:var(--muted);font-size:12px}
.t-sube{color:var(--ok)}.t-baja{color:var(--red)}.t-igual{color:#8a6414}.mejor{font-size:13.5px;border-top:1px dashed var(--line);padding-top:6px}.mejor small{display:block;color:var(--muted)}.mejor span{color:var(--muted)}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]) .t-igual{color:#e2b85a}:root:not([data-theme="light"]) .t-baja{color:#f08f7a}:root:not([data-theme="light"]) .t-sube{color:#7bd88f}}
.spark{flex:none}.pron{font-size:13.5px;background:var(--paper);border-radius:10px;padding:7px 9px}.fruta .cta{margin-top:auto;align-self:flex-start}
.confia{margin-top:24px;border-left:5px solid var(--ok)}.confia h2{margin:0 0 6px}
a.card.ir{text-decoration:none;display:block;transition:transform .12s}a.card.ir:hover{transform:translateY(-2px);border-color:var(--ok)}
.alertas{margin:0 0 6px;padding-left:18px}.alertas li{margin:4px 0}
.tecnica{margin-top:28px;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px 14px}.tecnica summary{cursor:pointer;font-weight:700}
.pie{border-top:1px solid var(--line);color:var(--muted);font-size:12.5px;padding:16px}.pie .in{max-width:1180px;margin:0 auto}
@media (max-width:540px){.hero{padding:24px 16px}.precio .big{font-size:30px}.cta.grande{flex:1 1 100%;text-align:center}}
"""


def _f(x: Any, nd: int = 2) -> str:
    try:
        v = float(x)
    except (TypeError, ValueError):
        return "—"
    return "—" if math.isnan(v) else f"{v:,.{nd}f}"


def _csv(base: Path, rel: str) -> pd.DataFrame:
    p = base / rel
    return pd.read_csv(p, low_memory=False) if p.is_file() else pd.DataFrame()


def _js(base: Path, rel: str) -> dict[str, Any]:
    p = base / rel
    return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else {}


def _pagina(titulo: str, subtitulo: str, actual: str, cuerpo: str, sin_header: bool = False) -> str:
    """Página del portal. ``sin_header``: el cuerpo trae su propia portada y su ``<main>``."""
    pie = (f'<footer class="pie"><div class="in"><a href="{NAV_TECNICA}">Documentación técnica</a> · <a href="{REPO}">Código</a> · '
           'Datos oficiales: SNIIM, SIAP, INEGI, NOAA, UN Comtrade · No es asesoría financiera</div></footer>')
    cabeza = "" if sin_header else f'<header><div class="in"><h1>{html.escape(titulo)}</h1><p>{html.escape(subtitulo)}</p></div></header>'
    contenido = cuerpo if sin_header else f"<main>{cuerpo}</main>"
    return (f'<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<meta name="description" content="Precio de mayoreo de hoy de las frutas de Colima en las centrales de abasto, tendencia, pronóstico y compradores.">'
            f'<title>{html.escape(titulo)}</title><style>{CSS}</style></head><body>'
            f'{barra(actual)}{cabeza}{contenido}{pie}</body></html>')


def _resumen(texto: str, maximo: int = 230) -> str:
    """Primera(s) oración(es) de una respuesta, con negritas Markdown convertidas a HTML."""
    plano = texto if len(texto) <= maximo else texto[: texto.rfind(". ", 0, maximo) + 1 or maximo]
    partes = html.escape(plano).split("**")
    return "".join(f"<b>{p}</b>" if i % 2 else p for i, p in enumerate(partes))


def _pill(nivel: str, pct: int | None = None) -> str:
    clase = {"alta": "alta", "media": "media", "baja": "baja"}.get(nivel, "na")
    texto = f"Confianza {pct} %" if pct is not None else ("Sin datos suficientes" if nivel == "no aplica" else f"Confianza {nivel}")
    return f'<span class="pill {clase}">{html.escape(texto)}</span>'


# --------------------------------------------------------------------------------------------------
# Inicio (cliente)
# --------------------------------------------------------------------------------------------------

DIAS_SEMANA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
MESES_NOMBRE = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]


def fecha_larga(iso: str | None) -> str:
    if not iso:
        return "—"
    t = pd.Timestamp(iso)
    return f"{DIAS_SEMANA[t.weekday()]} {t.day} de {MESES_NOMBRE[t.month - 1]}"


def _mes_largo(periodo: str) -> str:
    try:
        p = pd.Period(periodo, freq="M")
    except (ValueError, TypeError):
        return str(periodo)
    return f"{MESES_NOMBRE[p.month - 1]} {p.year}"


def _ciudad(nombre: str) -> str:
    """'Jalisco: Mercado de Abasto de Guadalajara' → 'Mercado de Abasto de Guadalajara'."""
    return str(nombre).split(":")[-1].split(" · ")[0].strip()


def _sparkline(valores: list[float], ancho: int = 132, alto: int = 34) -> str:
    if len(valores) < 2:
        return ""
    lo, hi = min(valores), max(valores)
    rango = (hi - lo) or 1.0
    paso = ancho / (len(valores) - 1)
    pts = " ".join(f"{i * paso:.1f},{alto - 3 - (v - lo) / rango * (alto - 6):.1f}" for i, v in enumerate(valores))
    ux, uy = pts.split(" ")[-1].split(",")
    return (f'<svg class="spark" viewBox="0 0 {ancho} {alto}" width="{ancho}" height="{alto}" role="img" aria-label="Precio de los últimos días">'
            f'<polyline points="{pts}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'
            f'<circle cx="{ux}" cy="{uy}" r="3" fill="currentColor"/></svg>')


def _familia(F: dict[str, Any]) -> list[dict[str, Any]]:
    """Cotizaciones de hoy de la variedad principal (la del pronóstico o la señal), como hace el asistente."""
    hoy = F.get("hoy") or []
    principal = ((F.get("pronostico") or [{}])[0].get("variante") or ((F.get("senales") or [{}])[0]).get("variante"))
    if principal:
        fam = principal.split(" - ")[0]
        fam = fam.rsplit(" #", 1)[0].strip()
        misma = [h for h in hoy if str(h.get("variante", "")).startswith(fam)]
        if misma:
            return misma
    return hoy


def tarjeta_fruta(clave: str, F: dict[str, Any]) -> tuple[str, str | None]:
    """Tarjeta de la portada para una fruta y la fecha de su último precio. Solo usa lo publicado en data/publico."""
    nombre = F.get("nombre") or PRODUCTOS.get(clave, clave)
    hoy = _familia(F)
    if not hoy:
        return (f'<article class="fruta"><h3>{html.escape(nombre)}</h3><p class="muted">El SNIIM no publicó cotizaciones de esta fruta en el último corte.</p>'
                f'<a class="cta suave" href="asistente.html?q={html.escape(nombre.lower())}">Preguntar al asistente</a></article>', None)
    unidad = hoy[0].get("unidad", "MXN/kg")
    u = "pieza" if "pieza" in unidad else "kg"
    fecha = max(h.get("fecha") or "" for h in hoy) or None
    gdl = next((h for h in hoy if str(h.get("central")) == "140"), None)
    precios = sorted(float(h["precio"]) for h in hoy if h.get("precio") is not None)
    if gdl:
        ref_precio, ref_txt = float(gdl["precio"]), "en Guadalajara"
    else:
        ref_precio, ref_txt = precios[len(precios) // 2], f"mediana de {len(precios)} centrales"
    var = html.escape(str((gdl or hoy[0]).get("variante", "")).replace(" - Primera", ""))
    filas = [f'<div class="precio"><span class="big">${_f(ref_precio)}</span><span class="u">/{u}</span></div>'
             f'<div class="muted">{html.escape(ref_txt)} · {var}</div>']
    if u == "kg" and len(hoy) > 1:
        mejor = max(hoy, key=lambda h: h.get("precio") or 0)
        filas.append(f'<div class="mejor"><small>Donde mejor pagan</small><b>${_f(mejor["precio"])}</b> <span>{html.escape(_ciudad(mejor["nombre"]))}</span></div>')
    # Tendencia de los últimos días (solo frutas con captura diaria); si no, la señal del último mes frente a su historia.
    diario = F.get("diario") or {}
    serie_id = "140" if "140" in diario else (max(diario, key=lambda k: len(diario[k]["serie"])) if diario else None)
    if serie_id:
        x = diario[serie_id]
        c = x.get("cambio_7d_pct") if x.get("cambio_7d_pct") is not None else x.get("cambio_30d_pct")
        clase, txt = ("t-sube", f"▲ {c:+.0f} % en la semana") if c is not None and c >= 3 else ("t-baja", f"▼ {c:+.0f} % en la semana") if c is not None and c <= -3 else ("t-igual", "● estable en la semana" if c is not None else "● sin cambio medible")
        filas.append(f'<div class="tend {clase}">{_sparkline([p for _, p in x["serie"]])}<span>{html.escape(txt)}<small>{x["dias"]} días publicados en 30</small></span></div>')
    else:
        s = next((s for s in F.get("senales") or [] if "Guadalajara" in str(s.get("central"))), (F.get("senales") or [None])[0])
        if s and s.get("percentil") is not None:
            p = float(s["percentil"])
            clase, txt = ("t-sube", "Precio alto para la época") if p >= 60 else ("t-baja", "Precio bajo para la época") if p <= 40 else ("t-igual", "Precio normal para la época")
            comp = f"más bajo que en {100 - p:.0f}" if p <= 40 else f"más alto que en {p:.0f}"
            filas.append(f'<div class="tend {clase}"><span>● {txt}<small>{html.escape(_mes_largo(s["mes"]))}: {comp} de cada 100 meses</small></span></div>')
    # Pronóstico honesto: solo si el modelo le ganó a repetir el precio del mes anterior.
    pr = next((p for p in F.get("pronostico") or [] if p.get("horizonte") == 1), None)
    vigente = pr is not None and (not F.get("corte") or str(pr.get("mes")) > str(F["corte"]))
    if pr and not vigente:
        filas.append(f'<div class="pron muted">Sin pronóstico vigente: el último mes con precio continuo fue antes de {html.escape(_mes_largo(pr["mes"]))} (fruta de temporada).</div>')
    elif pr and pr.get("supera_ingenuo") is not False:
        mejora = f" · {pr['mejora_vs_ingenuo_pct']:.0f} % menos error que repetir el precio" if pr.get("mejora_vs_ingenuo_pct") else ""
        filas.append(f'<div class="pron"><b>{html.escape(_mes_largo(pr["mes"]).capitalize())}: ~${_f(pr["precio"])}</b> '
                     f'<span class="muted">(probable entre {_f(pr["min80"])} y {_f(pr["max80"])}){html.escape(mejora)}</span></div>')
    elif pr:
        filas.append('<div class="pron"><b>Próximo mes: el mejor estimado es el precio actual</b> '
                     '<span class="muted">(el modelo no le ganó a repetir el precio del mes anterior)</span></div>')
    else:
        filas.append('<div class="pron muted">Sin pronóstico: no hay 36 meses seguidos de precio (fruta de temporada o por pieza).</div>')
    q = html.escape(f"precio {nombre.lower()}")
    return (f'<article class="fruta" id="{clave}"><h3>{html.escape(nombre)}</h3>{"".join(filas)}'
            f'<a class="cta suave" href="asistente.html?q={q}">Preguntar por {html.escape(nombre.lower())} →</a></article>', fecha)


FRESCURA_JS = """<script>(function(){var e=document.getElementById('fresco');if(!e)return;var f=e.getAttribute('data-fecha');if(!f)return;
var p=f.split('-'),d=new Date(+p[0],p[1]-1,+p[2]),h=new Date(),n=0;h=new Date(h.getFullYear(),h.getMonth(),h.getDate());
while(d<h){d.setDate(d.getDate()+1);var w=d.getDay();if(w&&w<6)n++;}
if(n>2){e.className+=' viejo';e.querySelector('b').textContent='Precios con '+n+' días hábiles de atraso';
e.querySelector('small').textContent='La captura diaria o el SNIIM se retrasaron. Úselos con cuidado.';}})();</script>"""


def inicio(base: Path = BASE_DIR) -> str:
    frutas = {c: _js(base, f"data/publico/asistente/fruta_{c}.json") for c in PRODUCTOS}
    tarjetas, fechas = [], []
    for c, F in frutas.items():
        if not F:
            continue
        t, f = tarjeta_fruta(c, F)
        tarjetas.append((f is not None, t))
        if f:
            fechas.append(f)
    tarjetas.sort(key=lambda x: not x[0])  # primero las que tienen precio
    fecha = max(fechas) if fechas else None
    ac = _js(base, "data/publico/aciertos_resumen.json")
    ci = ac.get("contra_ingenuo") or {}
    alertas = _js(base, "data/publico/alertas.json").get("alertas", [])
    lista_alertas = "".join(f'<li><b>{html.escape(a["titulo"])}</b> <span class="muted">{html.escape(a["texto"][:150])}</span></li>' for a in alertas[:4])
    fresco = (f'<div id="fresco" class="fresco" data-fecha="{fecha or ""}"><b>Precios del {fecha_larga(fecha)}</b>'
              f'<small>Último día publicado por el SNIIM (Secretaría de Economía). Se actualiza solo cada día hábil.</small></div>')
    hero = ('<section class="hero"><div class="in"><p class="kicker">AGROCOL · Agro-inteligencia de Colima</p>'
            '<h1>¿A cuánto se paga hoy su fruta?</h1>'
            '<p class="lead">Precio de hoy en la central de Colima y en las del país, hacia dónde va y a quién venderle. '
            'Y si quiere, le conseguimos comprador en Colima y le pagamos el mismo día.</p>'
            f'{fresco}<div class="acciones"><a class="cta grande" href="directo.html">Vender directo</a>'
            '<a class="cta grande claro" href="asistente.html">🎤 Preguntar al asistente</a>'
            '<a class="cta grande claro" href="directo.html#comprador">Soy comprador</a></div></div></section>')
    local = _colima_hoy(base)
    confianza = ""
    if ci.get("series"):
        mejora = f", con {ci['mejora_media_pct']:.0f} % menos error en promedio" if ci.get("mejora_media_pct") is not None else ""
        confianza = (f'<section class="card confia"><h2>Pronósticos que sí le ganan a lo obvio</h2>'
                     f'<p>Antes de publicar un pronóstico lo comparamos con la regla más simple: <b>«el mes que entra se pagará igual que este»</b>. '
                     f'En <b>{ci["el_modelo_gana"]} de {ci["series"]}</b> series el modelo acertó mejor en 12 meses de prueba{mejora}. '
                     'En las demás le decimos la verdad: <b>el mejor estimado es el precio actual</b>.</p>'
                     '<a class="cta suave" href="index.html">Ver cómo se calcula</a></section>')
    tecnica = "".join(f'<li><a href="{h}">{html.escape(t)}</a> <span class="muted">— {html.escape(d)}</span></li>' for h, t, d in TECNICA)
    cuerpo = (f'{local}<h2 class="sec">Precio de hoy por fruta en el país</h2><p class="muted">Precio frecuente de mayoreo, en pesos. ▲▼ cómo ha ido en los días publicados.</p>'
              f'<div class="grid frutas">{"".join(t for _, t in tarjetas)}</div>'
              f'{confianza}'
              '<h2 class="sec">¿Qué quiere hacer?</h2><div class="grid">'
              '<a class="card ir" href="asistente.html?q=quiero%20vender"><h3>Vender mi cosecha</h3><p class="muted">El asistente le dice a qué central mandar, le arma la oferta y le da compradores con teléfono.</p></a>'
              '<a class="card ir" href="directo.html"><h3>Vender directo, en todo México</h3><p class="muted">Le conseguimos comprador y le pagamos el mismo día, con el precio, el flete y la comisión a la vista.</p></a>'
              '<a class="card ir" href="cliente.html"><h3>Comprar o comparar centrales</h3><p class="muted">Precios por central, costo de flete y margen para su ruta.</p></a>'
              '<a class="card ir" href="mapa.html"><h3>Ver dónde se produce</h3><p class="muted">Mapa de producción y de las centrales que pagan más.</p></a>'
              '<a class="card ir" href="preguntas.html"><h3>Preguntas del productor</h3><p class="muted">¿Me ofrecen buen precio? ¿Vendo o espero? Respuestas con sus datos.</p></a></div>'
              f'<h2 class="sec">Alertas de hoy</h2><div class="card"><ul class="alertas">{lista_alertas or "<li>Sin alertas.</li>"}</ul>'
              '<a class="cta suave" href="inteligencia.html">Reporte del mes (imprimible)</a> <a class="cta suave" href="alertas.xml">Recibir alertas (RSS)</a></div>'
              f'<details class="tecnica" id="documentacion"><summary>Documentación técnica</summary><ul>{tecnica}</ul>'
              '<p class="muted">Evidencia de las entregas E1–E4, operación y datos abiertos. Fuentes: SNIIM, SIAP, NOAA, INEGI, UN Comtrade. No es asesoría financiera.</p></details>')
    return _pagina("AGROCOL · Precio de la fruta de Colima hoy", "", "inicio.html", hero + f"<main>{cuerpo}</main>" + FRESCURA_JS, sin_header=True)


def _colima_hoy(base: Path) -> str:
    """Franja local de la portada: precio de hoy en la central de Colima frente a lo que recibe el productor (SIAP)."""
    from src.inteligencia import colima  # import tardío: colima usa utilidades de este módulo

    precios, fecha = colima.precios_central_colima(base)
    prod = colima.produccion(base)
    if precios.empty or prod.empty:
        return ""
    anio = int(prod["Anio"].max())
    tarjetas = []
    for producto in ("Papaya", "Limón", "Plátano", "Sandía"):
        r = precios[precios["producto_base"] == producto]
        if r.empty:
            continue
        r = r.iloc[0]
        hoy, rural = float(r["precio_frecuente_mxn_kg"]), colima.precio_rural(prod, r["cultivo_siap"], anio)
        llega = f'<p class="muted">Al productor le llegan <b>${rural:,.2f}</b> (SIAP {anio}): {rural / hoy * 100:.0f} %</p>' if rural else ""
        tarjetas.append(f'<div class="fruta"><h3>{html.escape(producto)}</h3><div class="precio"><span class="big">${hoy:,.2f}</span><span class="u">/kg</span></div>'
                        f'<span class="muted">{html.escape(r["variante"])}</span>{llega}</div>')
    compartir = colima.enlace_compartir(precios, fecha)
    return (f'<h2 class="sec">En Colima hoy</h2><p class="muted">Central de Colima, {fecha_larga(fecha)} (SNIIM). Fruta de origen Colima.</p>'
            f'<div class="grid frutas local">{"".join(tarjetas)}</div>'
            '<style>@media (max-width:540px){.local{grid-template-columns:1fr 1fr}.local .fruta{padding:12px}.local .precio .big{font-size:24px}.local .muted{font-size:12px}}</style>'
            '<div class="acciones" style="margin-top:12px"><a class="cta" href="colima.html">Ver todo Colima: producción y compradores</a>'
            '<a class="cta suave" href="directo.html">Calcular cuánto recibiría</a>'
            f'<a class="cta suave" href="{html.escape(compartir)}" target="_blank" rel="noopener">Compartir precios de hoy por WhatsApp</a></div>')


# --------------------------------------------------------------------------------------------------
# Administración
# --------------------------------------------------------------------------------------------------

def _aciertos(base: Path) -> pd.DataFrame:
    a = _js(base, "data/publico/aciertos_resumen.json").get("por_serie", {})
    return pd.DataFrame([{"serie": v["variante"], "plaza": v["plaza"], "modelo": v["modelo"], "meses": v["meses_evaluados"],
                          "acierto rango 80 %": f"{v['aciertos_rango_80_pct']:.0f} %", "acierto dirección": f"{v['aciertos_direccion_pct']:.0f} %" if v.get("aciertos_direccion_pct") is not None else "—",
                          "error medio": f"{v['error_medio_abs_pct']:.1f} %"} for v in a.values()])


def cobertura_frutas(base: Path, anios: int = 10) -> pd.DataFrame:
    """Meses con precio por fruta en los últimos ``anios`` años (todas las centrales y solo origen Colima)."""
    g = _csv(base, "data/oro/panel_mensual.csv")
    if g.empty:
        return pd.DataFrame()
    g["mes"] = pd.to_datetime(g["fecha_mes"]).dt.to_period("M")
    fin = g["mes"].max()
    ini = fin - (12 * anios - 1)
    ventana = 12 * anios
    filas = []
    for v in FRUTAS.values():
        x = g[g["cultivo"].isin(v["claves"]) & g["mes"].ge(ini)]
        col = x[x["origen"].eq("Colima")]
        gdl = x[x["mercado"].astype(str).eq("140")]
        filas.append({"fruta": v["nombre"], "meses con precio (cualquier central)": int(x["mes"].nunique()),
                      "meses en Guadalajara": int(gdl["mes"].nunique()), "meses con origen Colima": int(col["mes"].nunique()),
                      "desde": str(x["mes"].min()) if len(x) else "—", "hasta": str(x["mes"].max()) if len(x) else "—",
                      "cobertura 10 años": f"{x['mes'].nunique() / ventana * 100:.0f} %",
                      "centrales": int(x["mercado"].nunique())})
    out = pd.DataFrame(filas)
    out.to_csv(base / "data/publico/cobertura_frutas.csv", index=False)
    return out


def inventario_bronce(base: Path) -> pd.DataFrame:
    filas = []
    raiz = base / "data/bronce"
    if not raiz.is_dir():
        return pd.DataFrame()
    for fuente in sorted(p for p in raiz.iterdir() if p.is_dir()):
        archivos = [p for p in fuente.rglob("*") if p.is_file() and not p.name.endswith(".meta.json") and "manifests" not in p.parts]
        if not archivos:
            continue
        mb = sum(p.stat().st_size for p in archivos) / 1e6
        ultimo = max(archivos, key=lambda p: p.name.rsplit("__", 1)[-1])
        filas.append({"fuente": fuente.name, "archivos": len(archivos), "MB": round(mb, 1), "última captura": ultimo.name.rsplit("__", 1)[-1].split(".")[0]})
    return pd.DataFrame(filas)


def _tabla(df: pd.DataFrame, cols: list[str] | None = None, nd: int = 2) -> str:
    if df.empty:
        return '<p class="muted">Sin datos.</p>'
    cols = cols or list(df.columns)
    head = "".join(f"<th>{html.escape(str(c))}</th>" for c in cols)
    def celda(v: Any) -> str:
        if isinstance(v, bool):
            return html.escape(str(v))
        if isinstance(v, int) or (hasattr(v, "dtype") and str(getattr(v, "dtype", "")).startswith("int")):
            return f"{int(v):,}"
        return _f(v, nd) if isinstance(v, float) else html.escape(str(v))
    body = "".join("<tr>" + "".join(f"<td>{celda(r[c])}</td>" for c in cols) + "</tr>" for _, r in df.iterrows())
    return f'<div class="wrap"><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>'


def admin(base: Path = BASE_DIR) -> str:
    fiab = _js(base, "calidad/reportes/fiabilidad.json")
    iso = _js(base, "calidad/reportes/iso25012.json")
    cal = _js(base, "data/plata/reporte_calidad.json")
    pron = _csv(base, "data/publico/pronosticos_colima.csv")
    plazas = _csv(base, "data/publico/plazas_colima.csv")
    cuarentena = _csv(base, "data/cuarentena/registros_invalidos.csv")
    v = fiab.get("periodos", {}).get("ventana_sello_14_dias", {})
    alertas = list(fiab.get("frescura", {}).get("alertas", []))
    if v and (v.get("disponibilidad") or 0) < 0.95:
        alertas.append(f"Disponibilidad de 14 días {_f(v['disponibilidad'] * 100, 1)} % por debajo del objetivo de 95 %.")
    if cal.get("registros_cuarentena"):
        alertas.append(f"{cal['registros_cuarentena']} registros en cuarentena: revisar motivos.")
    alertas_html = "".join(f'<div class="alerta">⚠ {html.escape(a)}</div>' for a in alertas) or '<div class="card"><span class="pill ok">Sin alertas</span></div>'

    kpis = [("Disponibilidad 14 días", f'{_f((v.get("disponibilidad") or 0) * 100, 0)} %', "objetivo ≥ 95 %"),
            ("Fallas en 14 días", str(v.get("n_fallas", "—")), f'MTTR {_f(v.get("mttr_h"), 0)} h'),
            ("Retraso del cron (mediana)", f'{_f(fiab.get("puntualidad_schedule", {}).get("retraso_h_mediana"), 1)} h', "GitHub Actions"),
            ("Completitud Oro (ISO 25012)", f'{_f((iso.get("medidas", {}).get("completitud", {}).get("valor") or 0) * 100, 0)} %', "objetivo ≥ 95 %"),
            ("Registros en Plata", f'{cal.get("registros_plata_validos", 0):,}', f'de {cal.get("registros_bronce_parseados", 0):,} parseados'),
            ("Filas en Oro", f'{cal.get("filas_oro", 0):,}', "panel mensual con linaje")]
    kpi_html = "".join(f'<div class="card"><div class="muted">{html.escape(t)}</div><div class="kpi">{html.escape(val)}</div><div class="muted">{html.escape(n)}</div></div>' for t, val, n in kpis)

    fuentes = pd.DataFrame([{"fuente": k, "ejecuciones": x["ejecuciones"], "éxito técnico": f'{x["tasa_exito_tecnico"] * 100:.0f} %',
                             "con datos nuevos": f'{x["tasa_con_datos_nuevos"] * 100:.0f} %', "último dato nuevo": x.get("ultimo_dia_con_datos_nuevos") or "nunca",
                             "duración mediana (s)": x["duracion_s_mediana"]} for k, x in fiab.get("por_fuente", {}).items()])
    dias = fiab.get("detalle_diario", [])[-30:]
    cal_dias = "".join(f'<span class="dia {"ok" if d.get("operativo") else "bad"}" title="{html.escape(d["dia"])}: {html.escape(json.dumps(d.get("estados", {}), ensure_ascii=False))}">{d["dia"][-2:]}</span>' for d in dias)

    contab = pd.DataFrame([{"etapa": "Bronce parseado", "registros": cal.get("registros_bronce_parseados", 0)},
                           {"etapa": "Rechazados por reglas (cuarentena)", "registros": cal.get("registros_rechazados_por_reglas", cal.get("registros_cuarentena", 0))},
                           {"etapa": "Versiones duplicadas descartadas", "registros": cal.get("registros_duplicados_descartados", "—")},
                           {"etapa": "Válidos en Plata", "registros": cal.get("registros_plata_validos", 0)},
                           {"etapa": "Filas en Oro", "registros": cal.get("filas_oro", 0)}])
    medidas = pd.DataFrame([{"característica": k, "valor": f'{(m.get("valor") or 0) * 100:.1f} %' if isinstance(m.get("valor"), (int, float)) else "—",
                             "definición": m.get("definicion", "")} for k, m in iso.get("medidas", {}).items()])
    salud = pd.DataFrame()
    if not pron.empty:
        salud = pron[pron["horizonte_meses"].eq(1)][["variante", "nombre_mercado", "tipo_serie", "modelo_elegido", "meses_entrenamiento", "mape_backtest_pct", "cobertura_80_holdout", "fecha_ultimo_dato"]].copy()
        salud["cobertura_80_holdout"] = (salud["cobertura_80_holdout"] * 100).round(0).astype(str) + " %"
        salud.columns = ["serie", "plaza", "tipo", "modelo", "meses", "error % holdout", "acierto rango 80 %", "último dato"]
    pl = pd.DataFrame()
    if not plazas.empty and "confianza" in plazas:
        pl = plazas.groupby(["cultivo", "confianza"]).size().unstack(fill_value=0).reset_index()
    inv = inventario_bronce(base)
    motivos = cuarentena["motivo"].str.slice(0, 80).value_counts().head(8).rename_axis("motivo").reset_index(name="registros") if not cuarentena.empty and "motivo" in cuarentena else pd.DataFrame()
    doc = "".join(f'<div class="row"><span><a href="{h}">{html.escape(t)}</a></span><span class="muted">{html.escape(d)}</span></div>' for h, t, d in TECNICA)
    cuerpo = (f'<h2 id="documentacion">Documentación técnica</h2><div class="card">{doc}</div><h2>Alertas</h2>{alertas_html}<h2>Indicadores de operación</h2><div class="grid">{kpi_html}</div>'
              f'<h2>Captura diaria · últimos {len(dias)} días</h2><div class="card"><div class="dias">{cal_dias}</div>'
              '<p class="muted">Verde = día operativo (al menos una ejecución y ninguna fuente fallida); rojo = sin ejecución o con falla. Pase el cursor para ver el estado por fuente.</p></div>'
              f'<h2>Estado por fuente</h2>{_tabla(fuentes)}'
              f'<h2>Puerta de calidad · contabilidad Bronce → Oro</h2>{_tabla(contab)}'
              f'<h2>Motivos de cuarentena</h2>{_tabla(motivos)}'
              f'<h2>Calidad de datos · ISO/IEC 25012</h2>{_tabla(medidas)}'
              f'<h2>Salud de los pronósticos</h2>{_tabla(salud)}'
              f'<h2>Comparación de plazas · resultados por nivel de confianza</h2>{_tabla(pl)}'
              f'<h2>Historial de aciertos del pronóstico</h2>{_tabla(_aciertos(base))}'
              '<p class="muted">Pronóstico a un mes fuera de muestra del modelo elegido frente al precio real. El registro permanente de pronósticos emitidos está en data/publico/historial_pronosticos.csv.</p>'
              f'<h2>Cobertura de historia por fruta (últimos 10 años)</h2>{_tabla(cobertura_frutas(base))}'
              '<p class="muted">Un mes sin precio significa que el SNIIM no publicó esa fruta en las centrales capturadas ese mes; no se rellena.</p>'
              f'<h2>Inventario de Bronce</h2>{_tabla(inv, nd=1)}'
              f'<h2>Enlaces de operación</h2><div class="card"><div class="row"><span>Ejecuciones de GitHub Actions</span><a href="{REPO}/actions">Abrir</a></div>'
              f'<div class="row"><span>Lanzar captura manual (demo en vivo)</span><a href="{REPO}/actions/workflows/captura_diaria.yml">Run workflow</a></div>'
              f'<div class="row"><span>Integración continua (puerta 2)</span><a href="{REPO}/actions/workflows/validacion.yml">Ver</a></div>'
              f'<div class="row"><span>Hallazgos de auditoría</span><a href="{REPO}/blob/main/docs/calidad/auditoria/cierre_hallazgos.md">Ver</a></div>'
              f'<div class="row"><span>Solicitud del Sello TDL</span><a href="{REPO}/blob/main/docs/calidad/sello_tdl.md">Ver</a></div></div>')
    return _pagina("Documentación técnica y operación", f"Operación, calidad y salud de los datos · métricas al {fiab.get('generado_utc', '—')[:16]} UTC", "admin.html", cuerpo)


def barra(actual: str) -> str:
    """Barra de navegación del portal, igual en todas las páginas (se inyecta en las que no genera este módulo)."""
    estilo = "text-decoration:none;font:600 13px system-ui,sans-serif;padding:6px 10px;border-radius:8px;white-space:nowrap;min-height:40px;display:inline-flex;align-items:center"
    enlaces = "".join(f'<a href="{h}"{" aria-current=page" if h == actual else ""} style="color:{"#d9ed8c" if h == actual else "#e7eee9"};{estilo}">{n}</a>' for h, n in NAV)
    tecnica = f'<a href="{NAV_TECNICA}" style="color:#9fb7a9;{estilo};margin-left:auto;font-weight:500">Documentación técnica</a>'
    marca = ('<a href="inicio.html" aria-label="AGROCOL, inicio" style="text-decoration:none;display:flex;align-items:center;gap:7px;margin-right:8px;white-space:nowrap">'
             '<span aria-hidden="true" style="display:grid;place-items:center;width:24px;height:24px;border-radius:7px;background:#d9ed8c;color:#143d31;font:800 12px system-ui,sans-serif">AG</span>'
             '<span style="color:#fff;font:800 14px system-ui,sans-serif;letter-spacing:.06em">AGROCOL</span></a>')
    return f'<nav class="oaic-nav" aria-label="Secciones" style="background:#143d31;padding:8px 16px;display:flex;align-items:center;gap:6px;overflow-x:auto">{marca}{enlaces}{tecnica}</nav>'


def inyectar_barra(ruta: Path) -> bool:
    """Pone (o reemplaza) la barra del portal justo después de ``<body>``. Idempotente."""
    if not ruta.is_file():
        return False
    t = ruta.read_text(encoding="utf-8")
    if 'class="oaic-nav"' in t:
        i = t.index('<nav class="oaic-nav"')
        t = t[:i] + t[t.index("</nav>", i) + len("</nav>"):]
    i = t.find("<body")
    if i < 0:
        return False
    j = t.index(">", i) + 1
    ruta.write_text(t[:j] + barra(ruta.name) + t[j:], encoding="utf-8")
    return True


SITIO = "https://sebastiangs-z.github.io/PROYECTO/tablero/"
DESCRIPCION = "Precio de hoy de la fruta de Colima, lo que recibe el productor y venta directa con pago el mismo día. Datos oficiales SNIIM, SIAP e INEGI."


def cabeza(ruta: Path, contenido: str | None = None) -> str:
    """Ícono, manifiesto (se instala en el celular) y vista previa para WhatsApp y redes, igual en todas las páginas."""
    t = ruta.read_text(encoding="utf-8") if contenido is None else contenido
    i, j = t.find("<title>"), t.find("</title>")
    titulo = html.unescape(t[i + 7:j]) if 0 <= i < j else "AGROCOL"
    return ('<!--agrocol-cabeza--><link rel="icon" href="marca/icono.svg" type="image/svg+xml">'
            '<link rel="apple-touch-icon" href="marca/apple-touch-icon.png"><link rel="manifest" href="manifest.webmanifest">'
            '<meta name="theme-color" content="#143d31"><meta property="og:type" content="website"><meta property="og:locale" content="es_MX">'
            f'<meta property="og:site_name" content="AGROCOL"><meta property="og:title" content="{html.escape(titulo)}">'
            f'<meta property="og:description" content="{DESCRIPCION}"><meta property="og:url" content="{SITIO}{ruta.name}">'
            f'<meta property="og:image" content="{SITIO}marca/og.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
            '<meta name="twitter:card" content="summary_large_image">'
            # Sin conexión: guarda lo último que se vio (tablero/sw.js). Si el navegador no lo permite, no pasa nada.
            "<script>if('serviceWorker' in navigator&&location.protocol==='https:')addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}))</script>"
            '<!--/agrocol-cabeza-->')


def inyectar_cabeza(ruta: Path) -> bool:
    """Pone (o reemplaza) el bloque de ícono y vista previa antes de </head>; agrega descripción si falta. Idempotente."""
    if not ruta.is_file():
        return False
    t = ruta.read_text(encoding="utf-8")
    if "<!--agrocol-cabeza-->" in t:
        i = t.index("<!--agrocol-cabeza-->")
        t = t[:i] + t[t.index("<!--/agrocol-cabeza-->", i) + len("<!--/agrocol-cabeza-->"):]
    k = t.find("</head>")
    if k < 0:
        return False
    extra = "" if 'name="description"' in t else f'<meta name="description" content="{DESCRIPCION}">'
    bloque = cabeza(ruta, contenido=t[:k] + extra)
    ruta.write_text(t[:k] + extra + bloque + t[k:], encoding="utf-8")
    return True


FLOTANTE = '<script type="module" src="asistente/flotante.js"></script>'
# Páginas que reciben la barra del portal (index.html trae su propio menú).
VISTAS_CON_BARRA = ("directo.html", "cliente.html", "laboratorio.html", "preguntas.html", "inteligencia.html", "asistente.html", "mapa.html")
# Páginas con el asistente sobrepuesto (todas las del tablero menos la propia del asistente, que se carga dentro del marco).
CON_ASISTENTE = ("inicio.html", "colima.html", "admin.html", "directo.html", "cliente.html", "laboratorio.html", "preguntas.html", "inteligencia.html", "index.html", "mapa.html")


def inyectar_flotante(ruta: Path) -> bool:
    """Agrega (una sola vez) el botón del asistente antes de </body>. No toca nada más de la página."""
    if not ruta.is_file():
        return False
    t = ruta.read_text(encoding="utf-8")
    if FLOTANTE in t:
        return False
    i = t.rfind("</body>")
    if i < 0:
        return False
    ruta.write_text(t[:i] + FLOTANTE + "\n" + t[i:], encoding="utf-8")
    return True


def sincronizar_vistas(base: Path = BASE_DIR) -> dict[str, int]:
    """Sincroniza barra de navegación, metadatos Open Graph/PWA y asistente flotante en las vistas del tablero."""
    barras = sum(inyectar_barra(base / "tablero" / v) for v in VISTAS_CON_BARRA)
    cabezas = sum(inyectar_cabeza(v) for v in sorted((base / "tablero").glob("*.html")))
    flotantes = sum(inyectar_flotante(base / "tablero" / v) for v in CON_ASISTENTE)
    return {"barras": barras, "cabezas": cabezas, "flotantes": flotantes}


def ejecutar(base: Path = BASE_DIR) -> dict[str, str]:
    (base / "tablero/inicio.html").write_text(inicio(base), encoding="utf-8")
    (base / "tablero/admin.html").write_text(admin(base), encoding="utf-8")
    sincronizar_vistas(base)
    return {"inicio": "tablero/inicio.html", "admin": "tablero/admin.html"}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--solo-navegacion", action="store_true", help="sincroniza barra, cabeza PWA y botón flotante sin regenerar inicio/admin")
    a = ap.parse_args(argv)
    res = sincronizar_vistas() if a.solo_navegacion else ejecutar()
    print(json.dumps(res, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
