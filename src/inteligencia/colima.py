"""Página «Colima» de AGROCOL: la parte local del proyecto en una sola pantalla.

    python main.py colima                       # genera tablero/colima.html
    python main.py colima --denue RUTA.zip      # además rehace el resumen de compradores locales (DENUE)

Junta, solo para el estado de Colima:

* Precio de hoy en la central de Colima (SNIIM, mercado 80) de la fruta con origen Colima, frente al precio rural que
  recibió el productor de Colima en el último año cerrado (SIAP). La diferencia es lo que se queda en el camino.
* Producción 2025 por cultivo y municipio (SIAP), con la evolución de la papaya, el cultivo del piloto.
* Compradores locales posibles por municipio: restaurantes, hoteles, fruterías, supermercados y mayoristas (DENUE).
  Solo conteos: la página no muestra nombres ni teléfonos.
* Un ejemplo de liquidación de venta directa con el precio de hoy (``src/economia/liquidacion.py``).

Solo lee archivos ya generados; no inventa cifras. Lo estimado se marca como estimado.
"""
from __future__ import annotations

import argparse
import html
import io
import json
import sys
import zipfile
from pathlib import Path
from typing import Any
from urllib.parse import quote

import pandas as pd

from config.settings import BASE_DIR
from src.economia.liquidacion import liquidar, precio_minimo_comprador
from src.inteligencia.portal import SITIO, _pagina, _sparkline, fecha_larga

MERCADO_COLIMA = 80
RESUMEN_DENUE = "config/mercado_local_colima.json"  # resumen fijo del DENUE: la captura diaria no lo rehace
PRODUCCION = "data/publico/produccion_municipal_siap_colima.csv"
PRECIOS = "data/publico/precios_sniim_actuales.csv"

# Variante SNIIM (prefijo) → cultivo SIAP. Solo productos que Colima produce y que la central de Colima cotiza con origen Colima.
SNIIM_A_SIAP = {"Limón": "Limón", "Papaya": "Papaya", "Plátano": "Plátano", "Sandía": "Sandía", "Tamarindo": "Tamarindo",
                "Jícama": "Jícama", "Pepino": "Pepino", "Jamaica": "Jamaica", "Mango": "Mango", "Guayaba": "Guayaba",
                "Guanábana": "Guanábana", "Aguacate": "Aguacate", "Melón": "Melón", "Piña": "Piña"}

# Giros del DENUE (código SCIAN) que pueden comprarle fruta a un productor de Colima sin pasar por la central.
GIROS = {
    "restaurantes": ("Restaurantes, fondas y cafeterías", ("7225",)),
    "hoteles": ("Hoteles y alojamiento", ("7211",)),
    "fruterias": ("Fruterías y verdulerías", ("461130",)),
    "supermercados": ("Supermercados", ("462111",)),
    "mayoristas": ("Mayoristas de frutas y verduras", ("431130",)),
}
PILOTO = "Papaya"  # fruta con la que arranca el piloto en campo; el software acepta todas

CSS_LOCAL = """
.kpis{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));margin-top:14px}
.kpis .card .big{font-size:26px}.kpis .card p{margin:2px 0 0}
.hero .kpis .card{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.2);color:#fff}.hero .kpis .muted{color:#cfe0d6}
.barra{height:10px;border-radius:6px;background:var(--ok);min-width:2px}.celda-barra{display:flex;align-items:center;gap:8px;min-width:160px}
.celda-barra span{min-width:62px;text-align:right;font-variant-numeric:tabular-nums}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}.brecha{color:var(--red);font-weight:700}
.pasos{counter-reset:p;display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
.pasos .card{position:relative;padding-top:38px}.pasos .card:before{counter-increment:p;content:counter(p);position:absolute;top:12px;left:16px;
 width:22px;height:22px;border-radius:50%;background:var(--forest);color:#fff;display:grid;place-items:center;font-size:12px;font-weight:800}
.recibo{font-variant-numeric:tabular-nums}.recibo .row b{font-weight:800}.nota{font-size:12.5px;color:var(--muted);margin-top:8px}
.etq{display:inline-block;font-size:11px;font-weight:700;border-radius:6px;padding:1px 6px;background:#f6ecd3;color:#7a5a12;margin-left:6px;vertical-align:middle}
"""


# --------------------------------------------------------------------------------------------------
# Datos
# --------------------------------------------------------------------------------------------------

def resumir_denue(zip_path: Path) -> dict[str, Any]:
    """Cuenta establecimientos de Colima por giro y municipio a partir de la descarga masiva del DENUE (INEGI)."""
    with zipfile.ZipFile(zip_path) as z:
        nombre = next(n for n in z.namelist() if n.endswith(".csv") and "conjunto_de_datos" in n)
        df = pd.read_csv(io.BytesIO(z.read(nombre)), encoding="latin-1", dtype=str,
                         usecols=["CODIGO_ACT", "MUNICIPIO", "PER_OCU", "FECHA_ALTA"])
    df["MUNICIPIO"] = df["MUNICIPIO"].str.strip()
    chicos = {"0 a 5 personas"}
    giros: dict[str, Any] = {}
    for clave, (nombre_giro, prefijos) in GIROS.items():
        s = df[df["CODIGO_ACT"].str.startswith(prefijos)]
        giros[clave] = {"nombre": nombre_giro, "scian": list(prefijos), "total": int(len(s)),
                        "con_6_o_mas_personas": int((~s["PER_OCU"].isin(chicos)).sum()),
                        "por_municipio": {k: int(v) for k, v in s["MUNICIPIO"].value_counts().items()}}
    return {"fuente": "DENUE, INEGI (descarga masiva oficial, Colima)", "archivo": zip_path.name,
            "corte": str(df["FECHA_ALTA"].dropna().max()), "establecimientos_colima": int(len(df)), "giros": giros,
            "nota": "Conteo de establecimientos registrados, no de clientes confirmados. Sin nombres ni teléfonos."}


def precios_central_colima(base: Path) -> tuple[pd.DataFrame, str | None]:
    """Precio frecuente de hoy en la central de Colima, solo productos con origen Colima y precio por kg."""
    p = base / PRECIOS
    if not p.is_file():
        return pd.DataFrame(), None
    d = pd.read_csv(p, low_memory=False)
    d = d[(d["mercado_id"] == MERCADO_COLIMA) & (d["origen"] == "Colima")]
    if d.empty:
        return d, None
    fecha = str(d["fecha"].max())
    d = d[(d["fecha"] == fecha) & d["precio_frecuente_mxn_kg"].notna()].copy()
    d["producto_base"] = d["variante"].str.split(" ").str[0]
    d["cultivo_siap"] = d["producto_base"].map(SNIIM_A_SIAP)
    d = d[d["cultivo_siap"].notna()]
    # Una fila por producto: la variante más barata de primera (la misma regla que la página Vender directo), para no
    # comparar una variedad cara (p. ej. plátano manzano) contra el precio rural promedio de todo el plátano.
    d = d.assign(_primera=~d["variante"].str.contains("Primera")).sort_values(["_primera", "precio_frecuente_mxn_kg"])
    return d.drop_duplicates("producto_base").drop(columns="_primera"), fecha


def produccion(base: Path) -> pd.DataFrame:
    p = base / PRODUCCION
    return pd.read_csv(p, low_memory=False) if p.is_file() else pd.DataFrame()


def precio_rural(prod: pd.DataFrame, cultivo: str, anio: int) -> float | None:
    s = prod[(prod["Anio"] == anio) & (prod["Nomcultivo"] == cultivo) & (prod["Nomunidad"] == "Tonelada")]
    vol = s["volumen_produccion"].sum()
    return float(s["valor_produccion_mxn"].sum() / vol / 1000) if vol > 0 else None


# --------------------------------------------------------------------------------------------------
# Secciones
# --------------------------------------------------------------------------------------------------

def _mxn(v: float, nd: int = 2) -> str:
    return f"${v:,.{nd}f}"


def _millones(v: float) -> str:
    return f"${v / 1e6:,.0f} millones"


def seccion_precios(precios: pd.DataFrame, fecha: str | None, prod: pd.DataFrame, anio: int) -> tuple[str, dict[str, Any]]:
    if precios.empty:
        return '<p class="muted">Hoy no hay precios publicados de la central de Colima.</p>', {}
    filas, papaya = [], {}
    for _, r in precios.sort_values(["cultivo_siap", "precio_frecuente_mxn_kg"]).iterrows():
        rural = precio_rural(prod, r["cultivo_siap"], anio)
        hoy = float(r["precio_frecuente_mxn_kg"])
        if rural:
            pct = rural / hoy * 100
            brecha = f'<td class="num">{_mxn(rural)}</td><td class="num"><b>{pct:.0f} %</b></td><td class="num brecha">{_mxn(hoy - rural)}</td>'
        else:
            brecha = '<td class="num">—</td><td class="num">—</td><td class="num">—</td>'
        filas.append(f'<tr><td>{html.escape(r["variante"])}</td><td class="num"><b>{_mxn(hoy)}</b></td>{brecha}</tr>')
        if r["cultivo_siap"] == PILOTO and rural and (not papaya or hoy < papaya["hoy"]):
            papaya = {"variante": r["variante"], "hoy": hoy, "rural": rural}
    tabla = ('<div class="wrap"><table><thead><tr><th>Producto de Colima</th><th class="num">Central de Colima hoy</th>'
             f'<th class="num">Productor (SIAP {anio})</th><th class="num">Le llega al productor</th><th class="num">Se queda en el camino</th></tr></thead>'
             f'<tbody>{"".join(filas)}</tbody></table></div>'
             f'<p class="nota">Precio frecuente de mayoreo por kg en los Centros de distribución de Colima, {fecha_larga(fecha)} (SNIIM, Secretaría de Economía; '
             f'es un precio de referencia que reportan comerciantes, no una cotización). Precio del productor: precio medio rural de Colima en {anio}, '
             'ponderado por volumen (SIAP). Comparar un precio de hoy con un promedio anual es una referencia, no un cálculo exacto de margen: '
             'en el camino también hay cosecha, empaque, flete y merma.</p>')
    return tabla, papaya


def seccion_produccion(prod: pd.DataFrame, anio: int) -> str:
    y = prod[(prod["Anio"] == anio) & (prod["Nomunidad"] == "Tonelada")]
    frutas = ["Limón", "Plátano", "Papaya", "Mango", "Sandía", "Tamarindo", "Coco fruta", "Aguacate", "Guanábana", "Guayaba"]
    g = (y[y["Nomcultivo"].isin(frutas)].groupby("Nomcultivo")
         .agg(t=("volumen_produccion", "sum"), valor=("valor_produccion_mxn", "sum"), ha=("superficie_cosechada_ha", "sum"))
         .sort_values("valor", ascending=False))
    tope = g["valor"].max() or 1
    filas = []
    for cultivo, r in g.iterrows():
        mun = y[y["Nomcultivo"] == cultivo].groupby("Nommunicipio")["volumen_produccion"].sum().sort_values(ascending=False)
        principal = mun.index[0] if len(mun) else "—"
        parte = mun.iloc[0] / r["t"] * 100 if len(mun) and r["t"] else 0
        piloto = '<span class="etq">piloto</span>' if cultivo == PILOTO else ""
        filas.append(f'<tr><td><b>{html.escape(cultivo)}</b>{piloto}</td><td class="num">{r["t"]:,.0f}</td>'
                     f'<td><div class="celda-barra"><div class="barra" style="width:{r["valor"] / tope * 140:.0f}px"></div><span>{_millones(r["valor"])}</span></div></td>'
                     f'<td class="num">{r["valor"] / r["t"] / 1000:,.2f}</td><td>{html.escape(principal)} ({parte:.0f} %)</td></tr>')
    pa = prod[(prod["Nomcultivo"] == PILOTO) & (prod["Nomunidad"] == "Tonelada")].groupby("Anio").agg(
        t=("volumen_produccion", "sum"), v=("valor_produccion_mxn", "sum"))
    serie = ""
    if len(pa) >= 3:
        serie = (f'<div class="card" style="margin-top:12px"><h3>Papaya de Colima, {pa.index.min()}–{pa.index.max()}</h3>'
                 f'<div style="display:flex;gap:24px;flex-wrap:wrap;align-items:center"><div><span class="muted">Toneladas por año</span><br>'
                 f'<span style="color:var(--ok)">{_sparkline([float(x) for x in pa["t"]], 220, 44)}</span><br>'
                 f'<span class="muted">{pa["t"].iloc[0]:,.0f} t → <b>{pa["t"].iloc[-1]:,.0f} t</b> (+{(pa["t"].iloc[-1] / pa["t"].iloc[0] - 1) * 100:.0f} %)</span></div>'
                 f'<div><span class="muted">Precio rural (MXN/kg)</span><br><span style="color:var(--gold)">{_sparkline([float(v / t / 1000) for v, t in zip(pa["v"], pa["t"], strict=True)], 220, 44)}</span><br>'
                 f'<span class="muted">{pa["v"].iloc[0] / pa["t"].iloc[0] / 1000:.2f} → <b>{pa["v"].iloc[-1] / pa["t"].iloc[-1] / 1000:.2f}</b> MXN/kg</span></div></div>'
                 '<p class="nota">La producción creció y el precio que recibe el productor apenas se movió: más fruta, mismo trato.</p></div>')
    return ('<div class="wrap"><table><thead><tr><th>Fruta</th><th class="num">Toneladas</th><th>Valor de la cosecha</th>'
            '<th class="num">Precio rural MXN/kg</th><th>Municipio que más produce</th></tr></thead>'
            f'<tbody>{"".join(filas)}</tbody></table></div>'
            f'<p class="nota">SIAP, Cierre de la Producción Agrícola municipal {anio}, estado de Colima. Es producción anual cosechada, no inventario disponible hoy.</p>{serie}')


def seccion_compradores(den: dict[str, Any]) -> str:
    if not den:
        return '<p class="muted">Falta el resumen del DENUE (python main.py colima --denue ...).</p>'
    giros = den["giros"]
    municipios = sorted({m for g in giros.values() for m in g["por_municipio"]},
                        key=lambda m: -sum(g["por_municipio"].get(m, 0) for g in giros.values()))
    cab = "".join(f'<th class="num">{html.escape(g["nombre"])}</th>' for g in giros.values())
    filas = "".join(f'<tr><td>{html.escape(m)}</td>' + "".join(f'<td class="num">{g["por_municipio"].get(m, 0):,}</td>' for g in giros.values()) + "</tr>"
                    for m in municipios)
    total = "<tr><td><b>Total Colima</b></td>" + "".join(f'<td class="num"><b>{g["total"]:,}</b></td>' for g in giros.values()) + "</tr>"
    tarjetas = "".join(
        f'<div class="card"><span class="muted">{html.escape(g["nombre"])}</span><div class="big">{g["total"]:,}</div>'
        f'<p class="muted">{g["con_6_o_mas_personas"]:,} con 6 o más empleados</p></div>' for g in giros.values())
    return (f'<div class="kpis">{tarjetas}</div><h3 style="margin-top:18px">Por municipio</h3>'
            f'<div class="wrap"><table><thead><tr><th>Municipio</th>{cab}</tr></thead><tbody>{filas}{total}</tbody></table></div>'
            f'<p class="nota">{html.escape(den["fuente"])}, corte {html.escape(den.get("corte", "—"))}. {html.escape(den["nota"])} '
            'Giros SCIAN: 7225 restaurantes, 7211 hoteles, 461130 fruterías, 462111 supermercados, 431130 mayoristas.</p>')


def seccion_ejemplo(papaya: dict[str, Any]) -> str:
    if not papaya:
        return ""
    kg, flete, merma, otros = 1000, 1000, 5, 500
    liq = liquidar(papaya["hoy"], kg, flete=flete, merma=merma, otros_costos=otros, precio_rural_kg=papaya["rural"])
    minimo = precio_minimo_comprador(papaya["rural"] * 1.15, kg, flete=flete, merma=merma, otros_costos=otros)
    filas = [("Entregados", f"{liq.kg_entregados:,.0f} kg"), (f"Merma o rechazo ({liq.merma_pct:.0f} %)", f"{liq.kg_vendibles:,.0f} kg vendibles"),
             (f"Venta al comprador ({_mxn(liq.precio_comprador_kg)}/kg)", _mxn(liq.venta)), (f"Comisión AGROCOL ({liq.comision_pct:.0f} %)", "−" + _mxn(liq.comision)),
             ("Flete dentro de Colima", "−" + _mxn(liq.flete)), ("Cajas y cuadrilla", "−" + _mxn(liq.otros_costos))]
    recibo = "".join(f'<div class="row"><span>{a}</span><span>{b}</span></div>' for a, b in filas)
    return (f'<div class="grid"><div class="card recibo"><h3>Comprobante de ejemplo · {html.escape(papaya["variante"])}</h3>{recibo}'
            f'<div class="row"><b>Pago al productor, el mismo día</b><b>{_mxn(liq.pago_productor)}</b></div></div>'
            f'<div class="card"><h3>Lo que cambia para el productor</h3><div class="big">{_mxn(liq.pago_productor_kg)}<span class="muted"> /kg</span></div>'
            f'<p>contra <b>{_mxn(papaya["rural"])}/kg</b> que recibió en promedio el productor de papaya de Colima (SIAP): '
            f'<b>{liq.mejora_vs_rural_pct:+.0f} %</b>.</p><p>AGROCOL gana <b>{_mxn(liq.comision)}</b> por tonelada, a la vista en el comprobante.</p>'
            f'<p class="muted">Para que el productor reciba el rural + 15 %, el comprador tiene que pagar al menos <b>{_mxn(minimo)}/kg</b>; '
            'si no, el pedido no se acepta.</p><a class="cta" href="directo.html">Hacer mi propio cálculo</a></div></div>'
            '<p class="nota">Ejemplo con el precio de hoy de la central de Colima. Kilos, flete, merma y cajas son supuestos de un viaje típico dentro del estado '
            '(estimados, a validar en el piloto). Fórmula: src/economia/liquidacion.py.</p>')


def enlace_compartir(precios: pd.DataFrame, fecha: str | None) -> str:
    """Enlace de WhatsApp (sin número: la persona elige a quién) con los precios de hoy de la central de Colima."""
    lineas = [f"Precio de hoy en la central de Colima ({fecha_larga(fecha)}, SNIIM):"]
    lineas += [f"• {r['variante'].split(' - ')[0]}: ${float(r['precio_frecuente_mxn_kg']):,.2f}/kg" for _, r in precios.iterrows()]
    lineas.append(f"Lo que recibe el productor y venta directa: {SITIO}colima.html")
    return "https://wa.me/?text=" + quote("\n".join(lineas))


def pagina(base: Path = BASE_DIR) -> str:
    prod = produccion(base)
    anio = int(prod["Anio"].max()) if not prod.empty else 0
    den = json.loads((base / RESUMEN_DENUE).read_text(encoding="utf-8")) if (base / RESUMEN_DENUE).is_file() else {}
    precios, fecha = precios_central_colima(base)
    tabla_precios, papaya = seccion_precios(precios, fecha, prod, anio)

    y = prod[(prod["Anio"] == anio) & (prod["Nomunidad"] == "Tonelada")] if anio else prod
    valor_total = float(y["valor_produccion_mxn"].sum()) if anio else 0.0
    compradores = sum(den.get("giros", {}).get(k, {}).get("total", 0) for k in ("restaurantes", "hoteles", "fruterias", "supermercados"))
    kpi_papaya = (f'<div class="card"><span class="muted">De cada $100 que paga la central por papaya, al productor le llegan</span>'
                  f'<div class="big">${papaya["rural"] / papaya["hoy"] * 100:.0f}</div></div>') if papaya else ""
    hero = ('<section class="hero"><div class="in"><p class="kicker">AGROCOL · Colima</p>'
            '<h1>Fruta de Colima, vendida en Colima, con el precio a la vista</h1>'
            '<p class="lead">Colima cosecha fruta de sobra, pero el productor recibe una fracción de lo que se paga en la central. '
            'AGROCOL junta los datos oficiales del estado y conecta al productor con restaurantes, hoteles y fruterías de aquí, '
            'con pago el mismo día.</p>'
            f'<div class="kpis"><div class="card"><span class="muted">Valor de la cosecha agrícola {anio}</span><div class="big">{_millones(valor_total)}</div></div>'
            f'{kpi_papaya}'
            f'<div class="card"><span class="muted">Negocios de Colima que compran fruta</span><div class="big">{compradores:,}</div></div></div>'
            '<div class="acciones"><a class="cta grande" href="directo.html">Vender directo</a>'
            '<a class="cta grande claro" href="directo.html#comprador">Quiero comprar fruta</a>'
            f'<a class="cta grande claro" href="{html.escape(enlace_compartir(precios, fecha))}" target="_blank" rel="noopener">Compartir por WhatsApp</a></div></div></section>')
    pasos = ('<div class="pasos">'
             '<div class="card"><h3>El comprador pide</h3><p class="muted">Un restaurante, hotel o frutería de Colima manda su pedido por WhatsApp: fruta, kilos y día.</p></div>'
             '<div class="card"><h3>Buscamos al productor</h3><p class="muted">Le ofrecemos el pedido a un productor de Colima con el precio, el flete y la comisión escritos antes de cortar.</p></div>'
             '<div class="card"><h3>Entregamos y cobramos</h3><p class="muted">Recogemos en la huerta y entregamos el mismo día. El comprador paga al recibir.</p></div>'
             '<div class="card"><h3>Pagamos ese día</h3><p class="muted">El productor recibe su pago y un comprobante con cada peso. Sin bodega, sin inventario y sin fiar.</p></div></div>')
    cuerpo = (f'<h2 class="sec">Precio de hoy en la central de Colima</h2><p class="muted">Lo que paga el mayoreo en Colima contra lo que recibe quien la cosecha.</p>{tabla_precios}'
              f'<h2 class="sec">Cómo vende AGROCOL</h2>{pasos}'
              f'<h2 class="sec">Ejemplo con el precio de hoy</h2>{seccion_ejemplo(papaya)}'
              f'<h2 class="sec">Lo que produce Colima</h2>{seccion_produccion(prod, anio) if anio else ""}'
              f'<h2 class="sec">Quién puede comprar en Colima</h2><p class="muted">Negocios registrados en el estado que usan fruta todos los días. Son el mercado del piloto.</p>{seccion_compradores(den)}'
              '<h2 class="sec">Por qué empezamos con papaya</h2><div class="grid">'
              '<div class="card"><h3>Se produce todo el año</h3><p class="muted">Tecomán, Ixtlahuacán, Colima y Manzanillo cosechan papaya; hay oferta cerca de los compradores.</p></div>'
              '<div class="card"><h3>La compran los negocios locales</h3><p class="muted">Restaurantes, hoteles y juguerías la usan a diario y en cantidades chicas, justo lo que no atiende el mayoreo.</p></div>'
              '<div class="card"><h3>Todas las frutas de Colima</h3><p class="muted">La calculadora y los pedidos aceptan todas las frutas que produce Colima, limón incluido. '
              'La papaya es solo por dónde empieza el piloto en campo.</p></div></div>')
    return _pagina("Colima · AGROCOL", "", "colima.html", f"<style>{CSS_LOCAL}</style>" + hero + f"<main>{cuerpo}</main>", sin_header=True)


FRUTAS_ESTADOS = "data/publico/asistente/frutas_estados.json"


def frutas_por_estado(base: Path) -> dict[str, list[dict[str, Any]]]:
    """Por estado, las frutas con producción (SIAP) que el asistente conoce, de la que más se produce a la que menos.

    Alimenta la venta directa en todo México (tablero/directo.html). Todas las frutas entran al software, también el
    limón; dónde opera el equipo en campo es otra decisión."""
    out: dict[str, list[dict[str, Any]]] = {}
    for f in sorted((base / "data/publico/asistente").glob("fruta_*.json")):
        d = json.loads(f.read_text(encoding="utf-8"))
        for estado, r in (d.get("rural_estados") or {}).items():
            if r and r.get("vol_t"):
                out.setdefault(estado, []).append({"clave": f.stem.removeprefix("fruta_"), "nombre": d.get("nombre") or f.stem,
                                                   "vol_t": r["vol_t"], "precio_rural_kg": r.get("precio_kg"), "anio": r.get("anio")})
    return {e: sorted(v, key=lambda x: -x["vol_t"]) for e, v in sorted(out.items())}


def ejecutar(base: Path = BASE_DIR, denue: Path | None = None) -> dict[str, str]:
    (base / FRUTAS_ESTADOS).parent.mkdir(parents=True, exist_ok=True)
    (base / FRUTAS_ESTADOS).write_text(json.dumps({"fuente": "SIAP, producción agrícola por estado (último año cerrado)",
                                                   "estados": frutas_por_estado(base)}, ensure_ascii=False, separators=(",", ":")),
                                       encoding="utf-8")
    if denue:
        (base / RESUMEN_DENUE).parent.mkdir(parents=True, exist_ok=True)
        (base / RESUMEN_DENUE).write_text(json.dumps(resumir_denue(denue), ensure_ascii=False, indent=1), encoding="utf-8")
    (base / "tablero/colima.html").write_text(pagina(base), encoding="utf-8")
    return {"colima": "tablero/colima.html", "compradores_locales": RESUMEN_DENUE, "frutas": FRUTAS_ESTADOS}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--denue", type=Path, help="ZIP de la descarga masiva del DENUE de Colima")
    a = ap.parse_args(argv)
    print(json.dumps(ejecutar(denue=a.denue), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
