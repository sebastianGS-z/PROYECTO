"""Mapa interactivo del observatorio (Leaflet): producción en Colima y en cada estado de México, centrales y exportación.

    python main.py mapa

Escribe archivos geográficos ligeros en ``data/publico/geo/`` y la página ``tablero/mapa.html``:

* **Producción por estado** (coropleta por municipio de cualquier estado; Colima viene incluido en la página y los
  demás se descargan de ``geo/estados/<clave>.json``): cultivo y año seleccionables (SIAP 2016 en adelante), volumen,
  superficie cosechada, rendimiento y precio medio rural en semáforo; ranking de municipios. Los polígonos salen de
  ``python main.py municipios-captura`` (INEGI); sin ellos en Bronce se conserva lo ya publicado.
* **Producción en México** (coropleta por estado): cuánto produce cada estado por cultivo y año (SIAP 2016 en adelante,
  límites del Marco Geoestadístico del INEGI), con su lugar en el país y el precio al productor en semáforo; opcionalmente,
  círculos por municipio para las frutas del catálogo. Las islas se dibujan aparte en gris: no son zonas productoras.
* **Clima** (``tablero/clima.js``): pronóstico de 7 días de Open-Meteo consultado desde el navegador, por estado o por
  municipio de un estado, con avisos de helada, calor extremo y lluvia fuerte.
* **Centrales de abasto**: cada central con cotizaciones, ruta en línea recta desde Tecomán y color según cuánto
  pagó por el producto de Colima frente a la plaza de referencia en meses pareados (con su nivel de confianza).

Mapa base: CARTO (datos © OpenStreetMap). La biblioteca Leaflet se carga desde unpkg con versión fija.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

import geopandas as gpd
import pandas as pd

from config.settings import BASE_DIR
from src.inteligencia.catalogo import FRUTAS, fruta_de
from src.inteligencia.comercial import TECOMAN, _haversine
from src.inteligencia.paises_es import nombre as nombre_pais
from src.inteligencia.paises_es import portal

CULTIVOS_MAPA = 14  # cultivos con más volumen que se ofrecen en el selector
PRIORITARIOS = ["Limón", "Papaya", "Plátano", "Mango", "Coco fruta", "Sandía", "Tamarindo", "Guayaba", "Aguacate", "Guanábana"]


def separar_islas(geom: Any, proporcion: float = 0.2) -> tuple[Any, Any]:
    """Separa la parte continental de las islas: una isla es una parte que no es la mayor y mide menos de
    ``proporcion`` de ella (Revillagigedo en Manzanillo, Islas Marías, Guadalupe, Cedros, Tiburón…). El SIAP reporta la
    producción por municipio y se cosecha en tierra firme: las islas no se pintan como zonas productoras."""
    from shapely.geometry import MultiPolygon, Polygon
    from shapely.ops import unary_union
    partes = list(geom.geoms) if isinstance(geom, MultiPolygon) else [geom] if isinstance(geom, Polygon) else []
    if len(partes) <= 1:
        return geom, None
    mayor = max(p.area for p in partes)
    tierra = [p for p in partes if p.area >= mayor * proporcion]
    islas = [p for p in partes if p.area < mayor * proporcion]
    return unary_union(tierra), (unary_union(islas) if islas else None)


def municipios(base: Path) -> dict[str, Any]:
    src = base / "data/publico/produccion_municipal_colima.geojson"
    gdf = gpd.read_file(src)[["cvegeo", "nomgeo", "geometry"]].drop_duplicates("cvegeo")
    # El INEGI asigna las Islas Revillagigedo a Tecomán (Socorro, Clarión) y Manzanillo (San Benedicto, Roca Partida): no
    # producen, así que se quitan para no pintarlas con la producción del municipio (Tecomán es el mayor productor de limón).
    gdf["geometry"] = gdf.geometry.apply(lambda g: separar_islas(g)[0])
    gdf["geometry"] = gdf.geometry.simplify(0.0008, preserve_topology=True)
    return json.loads(gdf.to_json(drop_id=True))


NOMBRES_ESTADOS = {  # clave INEGI → nombre corto, para el selector de estado
    "01": "Aguascalientes", "02": "Baja California", "03": "Baja California Sur", "04": "Campeche", "05": "Coahuila",
    "06": "Colima", "07": "Chiapas", "08": "Chihuahua", "09": "Ciudad de México", "10": "Durango", "11": "Guanajuato",
    "12": "Guerrero", "13": "Hidalgo", "14": "Jalisco", "15": "Estado de México", "16": "Michoacán", "17": "Morelos",
    "18": "Nayarit", "19": "Nuevo León", "20": "Oaxaca", "21": "Puebla", "22": "Querétaro", "23": "Quintana Roo",
    "24": "San Luis Potosí", "25": "Sinaloa", "26": "Sonora", "27": "Tabasco", "28": "Tamaulipas", "29": "Tlaxcala",
    "30": "Veracruz", "31": "Yucatán", "32": "Zacatecas"}
NOMBRE_CORTO = {"Coahuila de Zaragoza": "Coahuila", "Michoacán de Ocampo": "Michoacán", "Veracruz de Ignacio de la Llave": "Veracruz",
                "México": "Estado de México"}


def estados(base: Path) -> dict[str, Any]:
    """Polígonos de los 32 estados (INEGI, Marco Geoestadístico) simplificados para la web, con las islas aparte."""
    ultimos: dict[str, Path] = {}
    for f in sorted((base / "data/bronce/inegi_marco").rglob("*__marco-estatal-*.geojson")):
        cve = f.name.split("__marco-estatal-")[1][:2]
        ultimos[cve] = f  # el más reciente gana (orden por nombre = por fecha)
    if not ultimos:
        return {"type": "FeatureCollection", "features": []}
    filas = []
    for cve, f in sorted(ultimos.items()):
        g = gpd.read_file(f)
        geom = g.geometry.union_all() if hasattr(g.geometry, "union_all") else g.geometry.unary_union
        tierra, islas = separar_islas(geom)
        nomgeo = str(g.iloc[0]["nomgeo"])
        fila = {"cvegeo": cve, "nomgeo": nomgeo, "nombre": NOMBRE_CORTO.get(nomgeo, nomgeo)}
        filas.append({**fila, "isla": False, "geometry": tierra})
        if islas is not None:
            filas.append({**fila, "isla": True, "geometry": islas})
    gdf = gpd.GeoDataFrame(filas, geometry="geometry", crs="EPSG:4326")
    gdf["geometry"] = gdf.geometry.simplify(0.012, preserve_topology=True)
    out = json.loads(gdf.to_json(drop_id=True))
    for ft in out["features"]:  # 4 decimales (~10 m) bastan para un mapa de estados
        ft["geometry"] = json.loads(json.dumps(ft["geometry"]), parse_float=lambda x: round(float(x), 4))
    return out


def siap_nacional(base: Path) -> pd.DataFrame:
    """Todos los cierres agrícolas municipales del SIAP en Bronce (2016 en adelante), solo cultivos medidos en toneladas."""
    por_anio: dict[int, Path] = {}
    for r in sorted((base / "data/bronce/siap").rglob("siap__cierre-agricola-municipal-*.csv")):
        m = re.search(r"municipal-(\d{4})", r.name)
        if m:
            por_anio[int(m.group(1))] = r  # el más reciente de cada año
    columnas = ["Anio", "Idestado", "Idmunicipio", "Nommunicipio", "Nomunidad", "Nomcultivo", "Cosechada", "Volumenproduccion", "Valorproduccion"]
    tablas = []
    for anio, r in sorted(por_anio.items()):
        t = pd.read_csv(r, encoding="latin-1", low_memory=False)
        t = t.rename(columns={"Nomcultivo Sin Um": "Nomcultivo"})  # 2016-2020 traen otro nombre de columna
        t["Nomcultivo"] = t["Nomcultivo"].astype(str).str.strip()
        t = t[columnas].copy()
        for c in ("Cosechada", "Volumenproduccion", "Valorproduccion"):  # algunos años traen cifras con comas
            t[c] = pd.to_numeric(t[c].astype(str).str.replace(",", "", regex=False).str.strip(), errors="coerce").fillna(0)
        t["Anio"] = pd.to_numeric(t["Anio"], errors="coerce").fillna(anio).astype(int)
        tablas.append(t[t["Nomunidad"].astype(str).str.strip().eq("Tonelada")])
    if not tablas:
        return pd.DataFrame(columns=columnas + ["ent", "cve"])
    s = pd.concat(tablas, ignore_index=True)
    s["ent"] = s["Idestado"].astype(int).astype(str).str.zfill(2)
    s["cve"] = s["ent"] + s["Idmunicipio"].astype(int).astype(str).str.zfill(3)
    return s


def _elegir_cultivos(s: pd.DataFrame, otros_max: int) -> list[str]:
    """Las frutas del catálogo presentes y, después, los demás cultivos con más volumen (sin pastos ni forrajes)."""
    frutas = [v["siap"] for v in FRUTAS.values() if v.get("siap")]
    vol = s.groupby("Nomcultivo")["Volumenproduccion"].sum()
    vol = vol[vol > 0].sort_values(ascending=False)
    otros = [c for c in vol.index if c not in frutas and "Pastos" not in c and "forrajer" not in c.lower()][:otros_max]
    return [c for c in frutas if c in vol.index] + otros


def _cifras(vol: float, ha: float, valor: float) -> dict[str, Any]:
    return {"volumen_t": round(float(vol), 1), "cosechada_ha": round(float(ha), 1),
            "rendimiento_t_ha": round(float(vol / ha), 2) if ha else None,
            "precio_rural_mxn_kg": round(float(valor / vol / 1000), 2), "valor_mxn": round(float(valor), 0)}


def produccion_estatal(base: Path, s: pd.DataFrame | None = None) -> dict[str, Any]:
    """Producción de cada estado por cultivo y año (SIAP, cierre agrícola municipal de todo el país, 2016 en adelante)."""
    s = siap_nacional(base) if s is None else s
    if s.empty:
        return {"cultivos": [], "anios": [], "datos": {}}
    elegidos = _elegir_cultivos(s, 14)
    g = s[s["Nomcultivo"].isin(elegidos)].groupby(["Nomcultivo", "Anio", "ent"], as_index=False)[["Volumenproduccion", "Cosechada", "Valorproduccion"]].sum()
    datos: dict[str, dict[str, dict[str, Any]]] = {}
    for r in g[g["Volumenproduccion"] > 0].itertuples(index=False):
        datos.setdefault(r.Nomcultivo, {}).setdefault(str(int(r.Anio)), {})[r.ent] = _cifras(r.Volumenproduccion, r.Cosechada, r.Valorproduccion)
    anios = sorted({a for c in datos.values() for a in c})
    return {"cultivos": [c for c in elegidos if c in datos], "anios": anios, "datos": datos,
            "fuente": "SIAP · Cierre de la producción agrícola municipal (todo el país), sumado por estado"}


def municipios_por_estado(base: Path) -> dict[str, dict[str, Any]]:
    """Municipios de cada estado (INEGI, último Marco Geoestadístico en Bronce), simplificados y con las islas aparte."""
    from scripts.capturar_municipios_mexico import ultimos_municipales
    out: dict[str, dict[str, Any]] = {}
    for ent, ruta in sorted(ultimos_municipales(base / "data/bronce").items()):
        g = gpd.read_file(ruta)[["cvegeo", "nomgeo", "geometry"]].drop_duplicates("cvegeo")
        filas = []
        for r in g.itertuples(index=False):
            tierra, islas = separar_islas(r.geometry)
            filas.append({"cvegeo": r.cvegeo, "nomgeo": r.nomgeo, "isla": False, "geometry": tierra})
            if islas is not None:
                filas.append({"cvegeo": r.cvegeo, "nomgeo": r.nomgeo, "isla": True, "geometry": islas})
        gdf = gpd.GeoDataFrame(filas, geometry="geometry", crs="EPSG:4326")
        # ~150 m: suficiente a la escala de un estado y deja cada archivo en pocos cientos de KB.
        gdf["geometry"] = gdf.geometry.simplify(0.0015, preserve_topology=True)
        gdf = gdf[~gdf.geometry.is_empty]
        fc = json.loads(gdf.to_json(drop_id=True))
        for ft in fc["features"]:
            ft["geometry"] = json.loads(json.dumps(ft["geometry"]), parse_float=lambda x: round(float(x), 4))
        out[ent] = fc
    return out


def produccion_por_estado(s: pd.DataFrame) -> dict[str, dict[str, Any]]:
    """Producción de cada municipio por cultivo y año, agrupada por estado (la misma forma que la vista de Colima)."""
    out: dict[str, dict[str, Any]] = {}
    if s.empty:
        return out
    for ent, se in s.groupby("ent"):
        elegidos = _elegir_cultivos(se, 8)
        g = se[se["Nomcultivo"].isin(elegidos)].groupby(["Nomcultivo", "Anio", "cve"], as_index=False)[["Volumenproduccion", "Cosechada", "Valorproduccion"]].sum()
        datos: dict[str, dict[str, dict[str, Any]]] = {}
        for r in g[g["Volumenproduccion"] > 0].itertuples(index=False):
            x = _cifras(r.Volumenproduccion, r.Cosechada, r.Valorproduccion)
            # Lista compacta [toneladas, hectáreas, MXN/kg, valor]: el rendimiento se calcula en la página.
            datos.setdefault(r.Nomcultivo, {}).setdefault(str(int(r.Anio)), {})[r.cve] = [x["volumen_t"], x["cosechada_ha"], x["precio_rural_mxn_kg"], x["valor_mxn"]]
        out[str(ent)] = {"cultivos": [c for c in elegidos if c in datos], "anios": sorted({a for c in datos.values() for a in c}),
                         "datos": datos, "fuente": "SIAP · Cierre de la producción agrícola municipal"}
    return out


def produccion(base: Path) -> dict[str, Any]:
    s = pd.read_csv(base / "data/oro/produccion_municipal_siap_colima.csv")
    s = s[s["Nomunidad"].eq("Tonelada")]
    vol = s.groupby("Nomcultivo")["volumen_produccion"].sum().sort_values(ascending=False)
    elegidos = [c for c in PRIORITARIOS if c in vol.index] + [c for c in vol.index if c not in PRIORITARIOS and "Pastos" not in c][:max(0, CULTIVOS_MAPA - 6)]
    elegidos = list(dict.fromkeys(elegidos))[:CULTIVOS_MAPA + 4]
    datos: dict[str, dict[str, dict[str, Any]]] = {}
    for (cultivo, anio), g in s[s["Nomcultivo"].isin(elegidos)].groupby(["Nomcultivo", "Anio"]):
        datos.setdefault(cultivo, {})[str(int(anio))] = {
            str(r["municipio_cvegeo"]).zfill(5): {"volumen_t": round(float(r["volumen_produccion"]), 1),
                                                  "cosechada_ha": round(float(r["superficie_cosechada_ha"]), 1),
                                                  "rendimiento_t_ha": round(float(r["volumen_produccion"] / r["superficie_cosechada_ha"]), 2) if r["superficie_cosechada_ha"] else None,
                                                  "precio_rural_mxn_kg": round(float(r["precio_medio_rural_mxn_unidad"]) / 1000, 2) if pd.notna(r["precio_medio_rural_mxn_unidad"]) else None,
                                                  "valor_mxn": round(float(r["valor_produccion_mxn"]), 0)}
            for _, r in g.iterrows()}
    anios = sorted({a for c in datos.values() for a in c})
    return {"cultivos": elegidos, "anios": anios, "datos": datos, "fuente": "SIAP · Cierre de la producción agrícola municipal",
            "fuente_bronce": sorted(s["archivo_bronce"].unique().tolist())}


def exportacion(base: Path) -> dict[str, Any]:
    """Por fruta: importaciones desde México por país (último año) y oportunidades, para el mapa mundial."""
    res_p, des_p = base / "data/publico/exportacion_resumen.json", base / "data/publico/exportacion_destinos.csv"
    if not res_p.is_file() or not des_p.is_file():
        return {}
    res = json.loads(res_p.read_text(encoding="utf-8"))["frutas"]
    des = pd.read_csv(des_p)
    out = {}
    for fruta, r in res.items():
        if not r.get("disponible"):
            out[fruta] = {"nombre": r["nombre"], "disponible": False, "nota": r.get("nota", "")}
            continue
        a = des[des["codigo_hs"].astype(str).str.zfill(6).eq(str(r["hs"])) & des["anio"].eq(r["anio"])]
        paises = {}
        for _, x in a.iterrows():
            paises[str(int(x["iso_numerico"])).zfill(3)] = {
                "pais": nombre_pais(x["iso_numerico"], x["pais"]), "portal": portal(x["iso_numerico"]), "desde_mexico_usd": round(float(x["valor_usd"])) if pd.notna(x["valor_usd"]) else 0,
                "toneladas": round(float(x["kg"]) / 1000) if pd.notna(x["kg"]) else 0,
                "mxn_kg": round(float(x["mxn_kg_desde_mexico"]), 2) if pd.notna(x["mxn_kg_desde_mexico"]) else None,
                "mundo_usd": round(float(x["mundo_usd"])) if pd.notna(x["mundo_usd"]) else None,
                "participacion_mexico_pct": round(float(x["participacion_mexico_pct"]), 1) if pd.notna(x["participacion_mexico_pct"]) else None}
        out[fruta] = {"nombre": r["nombre"], "disponible": True, "anio": r["anio"], "hs": r["hs"], "hs_nota": r.get("hs_nota", ""),
                      "prima_exportacion_pct": r.get("prima_exportacion_pct"), "valor_unitario_exportacion_mxn_kg": r.get("valor_unitario_exportacion_mxn_kg"),
                      "precio_mayorista_nacional_mxn_kg": r.get("precio_mayorista_nacional_mxn_kg"), "destinos": r["destinos"],
                      "oportunidades": r["oportunidades"], "paises": paises, "requisitos": r.get("requisitos", {})}
    return out


def centrales(base: Path) -> dict[str, Any]:
    g = json.loads((base / "data/publico/mapa_mercados_sniim.geojson").read_text(encoding="utf-8"))
    puntos = [f for f in g["features"] if f["geometry"]["type"] == "Point"]
    plazas = pd.read_csv(base / "data/publico/plazas_colima.csv") if (base / "data/publico/plazas_colima.csv").is_file() else pd.DataFrame()
    comparaciones: dict[str, list[dict[str, Any]]] = {}
    if not plazas.empty:
        for _, r in plazas.iterrows():
            comparaciones.setdefault(str(int(r["mercado"])), []).append({
                "cultivo": r["cultivo"], "producto": FRUTAS.get(fruta_de(r["cultivo"]), {}).get("nombre", r["cultivo"]), "variante": r["variante"],
                "referencia": r.get("plaza_referencia"), "diferencia_mxn_kg": r["diferencia_media_mxn_kg"], "meses": int(r["meses_pareados"]),
                "pct_mayor": r["pct_meses_plaza_mayor"], "flete_equilibrio_mxn_kg": r["flete_equilibrio_mxn_kg"],
                "confianza": r.get("confianza", "baja"), "confianza_pct": int(r["confianza_pct"]) if "confianza_pct" in r and pd.notna(r["confianza_pct"]) else None,
                "precio_plaza": r["precio_plaza_mxn_kg"], "precio_referencia": r.get("precio_referencia_mxn_kg"),
                "desde": r.get("desde"), "hasta": r.get("hasta")})
    feats = []
    for f in puntos:
        p = f["properties"]
        lon, lat = f["geometry"]["coordinates"]
        feats.append({"type": "Feature", "geometry": f["geometry"], "properties": {
            "mercado_id": str(p["mercado_id"]), "mercado": p["mercado"], "ciudad": p["ciudad"], "estado": p["estado"],
            "cotizaciones_ultimo_dia": p.get("num_cotizaciones", 0), "fecha_corte": p.get("fecha_corte"),
            "km_desde_tecoman": round(_haversine(TECOMAN[0], TECOMAN[1], lat, lon)), "comparaciones": comparaciones.get(str(p["mercado_id"]), [])}})
    feats += centrales_adicionales(base)
    return {"type": "FeatureCollection", "properties": {"origen": {"nombre": "Tecomán, Colima", "lat": TECOMAN[0], "lon": TECOMAN[1]},
                                                       "nota": "Ubicación aproximada: centro de la ciudad, no el inmueble del mercado. Distancia en línea recta."},
            "features": feats}


def centrales_adicionales(base: Path) -> list[dict[str, Any]]:
    """Centrales activas que el SNIIM no cotiza (``config/centrales_adicionales.json``): ubicación y evidencia, sin precio."""
    p = base / "config/centrales_adicionales.json"
    if not p.is_file():
        return []
    out = []
    for c in json.loads(p.read_text(encoding="utf-8"))["centrales"]:
        out.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [c["lon"], c["lat"]]}, "properties": {
            "mercado_id": c["id"], "mercado": c["mercado"], "ciudad": c["ciudad"], "estado": c["estado"], "sniim": False,
            "cotizaciones_ultimo_dia": 0, "fecha_corte": None, "negocios_denue": c["negocios_denue"], "fuentes": c.get("fuentes", []),
            "km_desde_tecoman": round(_haversine(TECOMAN[0], TECOMAN[1], c["lat"], c["lon"])), "comparaciones": []}})
    return out


HTML = r"""<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mapa del observatorio · AGROCOL</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
<style>
:root{--ink:#17231f;--muted:#5f6d67;--line:#dde5df;--paper:#f4f7f3;--surface:#fff;--forest:#143d31;--lime:#d9ed8c}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--ink:#e7eee9;--muted:#a3b2aa;--line:#2c3a33;--paper:#0f1713;--surface:#16211b;--forest:#0b2a20}}
*{box-sizing:border-box}html,body{margin:0;height:100%}body{background:var(--paper);color:var(--ink);font:14px/1.45 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;display:flex;flex-direction:column}
header{background:var(--forest);color:#fff;padding:12px 16px;display:flex;align-items:center;gap:16px;flex-wrap:wrap}header h1{font-size:19px;margin:0}header a{color:var(--lime);font-weight:600;text-decoration:none}
.tabs{display:flex;flex-wrap:wrap;gap:6px;margin-left:auto}.tabs button{font:inherit;font-weight:700;border:1px solid #ffffff55;background:transparent;color:#fff;border-radius:999px;padding:6px 14px;cursor:pointer}.tabs button[aria-pressed=true]{background:var(--lime);color:var(--forest);border-color:var(--lime)}
.layout{flex:1;display:grid;grid-template-columns:340px 1fr;min-height:0}aside{background:var(--surface);border-right:1px solid var(--line);padding:14px 16px;overflow:auto}
#map{min-height:420px}label{display:block;font-weight:700;font-size:12px;color:var(--muted);margin:10px 0 4px;text-transform:uppercase;letter-spacing:.05em}
select,input[type=range]{width:100%;font:inherit;padding:7px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink)}
.kpi{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0}.kpi div{border:1px solid var(--line);border-radius:10px;padding:8px 10px}.kpi b{display:block;font-size:18px}.kpi span{color:var(--muted);font-size:12px}
table{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:8px}td,th{padding:5px 4px;border-bottom:1px solid var(--line);text-align:left}th{color:var(--muted)}
.legend{background:var(--surface);color:var(--ink);padding:8px 10px;border-radius:8px;box-shadow:0 1px 6px #0003;font-size:12px;line-height:1.5}.legend i{display:inline-block;width:14px;height:12px;margin-right:6px;vertical-align:-2px;border-radius:2px}
.muted{color:var(--muted);font-size:12px}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]) .base{filter:invert(1) hue-rotate(180deg) brightness(.85) contrast(.9)}}
.leaflet-popup-content{font:13px/1.45 Inter,system-ui,sans-serif}.leaflet-popup-content h4{margin:0 0 4px;font-size:14px}
.explica{background:#fff7e8;border:1px solid #ecd6a6;border-left:5px solid #c08a32;border-radius:10px;padding:9px 11px;margin:10px 0;color:#4d3b10;font-size:13px}
.mas{font:inherit;font-weight:700;border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:8px;padding:5px 10px;cursor:pointer;margin-top:6px}
.pill{display:inline-block;border-radius:999px;padding:1px 8px;font-size:11px;font-weight:700}.alta{background:#dcefd3;color:#1f5a2c}.media{background:#f6ecd3;color:#7a5a12}.baja{background:#f4dcd5;color:#8a2f1d}
@media(max-width:820px){.layout{grid-template-columns:1fr;grid-template-rows:auto 60vh}aside{border-right:0;border-bottom:1px solid var(--line);max-height:none}#map{grid-row:2}.tabs{margin-left:0}}
</style></head><body>
<header><a href="inicio.html">← Inicio</a><h1>Mapa del observatorio</h1>
<div class="tabs" role="group" aria-label="Capa"><button id="t-prod" aria-pressed="true">Producción por estado</button><button id="t-nac" aria-pressed="false">Producción en México</button><button id="t-cen" aria-pressed="false">Centrales de abasto</button><button id="t-exp" aria-pressed="false">Exportación</button><button id="t-cli" aria-pressed="false">Clima</button></div></header>
<div class="layout"><aside id="panel"></aside><div id="map" role="region" aria-label="Mapa interactivo"></div></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<script src="https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js"></script>
<script src="clima.js"></script>
<script>
const MUN=__MUN__, PROD=__PROD__, CEN=__CEN__, EXP=__EXP__, SIN_COMP=__SINCOMP__, NOMBRES=__NOMBRES__, SIAP_FRUTA=__SIAPFRUTA__, ESTADOS=__ESTADOS__;
const oscuro=matchMedia('(prefers-color-scheme: dark)').matches;
const map=L.map('map',{zoomControl:true,scrollWheelZoom:true,zoomSnap:0.25});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,className:'base',
 attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · SIAP · SNIIM · INEGI'}).addTo(map);
// Colima continental. Las Islas Revillagigedo (Socorro y Clarión los asigna el INEGI a Tecomán; San Benedicto y Roca
// Partida, a Manzanillo) ya vienen quitadas de los polígonos: no producen y no deben pintarse como zonas productoras.
const COLIMA=L.latLngBounds([18.62,-104.72],[19.55,-103.45]);
// Si la página carga con el mapa aún sin tamaño (pestaña oculta, panel que se abre), Leaflet encuadra a zoom 0: al
// tomar tamaño se vuelve a encuadrar lo último pedido, salvo que el usuario ya se haya movido.
let encuadreActual=null;
function encuadre(b,pad=10){encuadreActual=[b,pad];map.fitBounds(b,{padding:[pad,pad]});}
map.on('resize',()=>{if(encuadreActual&&map.getZoom()<map.getBoundsZoom(encuadreActual[0])-2)map.fitBounds(encuadreActual[0],{padding:[encuadreActual[1],encuadreActual[1]]})});
map.on('dragstart',()=>{encuadreActual=null});
const fmt=(v,d=0)=>v==null||isNaN(v)?'—':Number(v).toLocaleString('es-MX',{maximumFractionDigits:d,minimumFractionDigits:d});
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const panel=document.getElementById('panel');let capaProd=null,capaCen=null,leyenda=null;
const escala=['#f1f7e8','#cfe6b4','#a3d07f','#6fb350','#3f8f33','#1d6b24','#0b4a17'];
function colorPor(v,max){if(!v)return oscuro?'#24302a':'#eef1ee';const i=Math.min(escala.length-1,Math.floor(Math.sqrt(v/max)*(escala.length-0.001)));return escala[i];}
// Cada vista termina con setLeyenda: ahí se deja el hash al día (lo leen el asistente y los enlaces).
function setLeyenda(html){if(typeof fijarHash==='function')fijarHash();if(leyenda)leyenda.remove();leyenda=L.control({position:'bottomleft'});leyenda.onAdd=()=>{const d=L.DomUtil.create('div','legend');d.innerHTML=html;return d};leyenda.addTo(map);}
// ---------------- Producción por estado: municipios de cualquier estado (Colima viene incluido; los demás se descargan) ----------------
// Las islas de un municipio (p. ej. Socorro y Clarión, que el INEGI asigna a Tecomán) se dibujan aparte en gris: no producen.
const GRIS_ISLA=oscuro?'#8d9893':'#b9c2bd';
const colorPrecio=(p,ref)=>p==null||!ref?'#8a9690':p>ref*1.05?'#1d8a3e':p<ref*0.95?'#c2412d':'#d99a0b';
const MUNEDO={'06':{geo:MUN,prod:PROD}};
let edoSel='06',cultivo='Limón',anio=null,verTodos=false;
const activa=k=>document.getElementById('t-'+k).getAttribute('aria-pressed')==='true';
function abrirEstado(cve){edoSel=cve;verTodos=false;capa('prod');}
async function cargarEstado(cve){
 if(MUNEDO[cve])return MUNEDO[cve];
 const r=await fetch(`../data/publico/geo/estados/${cve}.json`);if(!r.ok)throw new Error(r.status);const j=await r.json();
 // Las cifras vienen como [toneladas, hectáreas, MXN/kg, valor] para que el archivo pese menos.
 for(const c of Object.values(j.datos))for(const a of Object.values(c))for(const [m,v] of Object.entries(a))
  a[m]={volumen_t:v[0],cosechada_ha:v[1],rendimiento_t_ha:v[1]?Math.round(v[0]/v[1]*100)/100:null,precio_rural_mxn_kg:v[2],valor_mxn:v[3]};
 return MUNEDO[cve]={geo:j.geo,prod:{cultivos:j.cultivos,anios:j.anios,datos:j.datos,fuente:j.fuente}};
}
async function vistaProd(encuadrar){
 const cve=edoSel,nomEdo=ESTADOS[cve]||cve;let E;
 if(!MUNEDO[cve]){panel.innerHTML=`<p class="muted">Cargando los municipios de ${esc(nomEdo)}…</p>`;
  try{E=await cargarEstado(cve);}catch(e){panel.innerHTML=`<p>No se pudo cargar ${esc(nomEdo)}. Revisa la conexión e inténtalo de nuevo.</p>`;return;}
  if(!activa('prod')||cve!==edoSel)return;}
 E=MUNEDO[cve];const P=E.prod;
 if(!P.datos[cultivo])cultivo=P.cultivos.includes('Limón')?'Limón':P.cultivos[0];
 const anios=Object.keys(P.datos[cultivo]||{}).sort();if(!anios.includes(anio))anio=anios.at(-1);
 const d=(P.datos[cultivo]||{})[anio]||{};const vals=Object.values(d).map(x=>x.volumen_t||0);const max=Math.max(1,...vals);const total=vals.reduce((a,b)=>a+b,0);
 const rank=Object.entries(d).sort((a,b)=>(b[1].volumen_t||0)-(a[1].volumen_t||0));
 const nombres=Object.fromEntries(E.geo.features.map(f=>[f.properties.cvegeo,f.properties.nomgeo]));
 const precioProm=(()=>{let v=0,w=0;for(const x of Object.values(d)){if(x.precio_rural_mxn_kg&&x.volumen_t){v+=x.precio_rural_mxn_kg*x.volumen_t;w+=x.volumen_t}}return w?v/w:null})();
 const serie=anios.map(a=>[a,Object.values(P.datos[cultivo][a]).reduce((s,x)=>s+(x.volumen_t||0),0)]);
 const maxS=Math.max(1,...serie.map(x=>x[1]));
 const spark=`<svg viewBox="0 0 300 70" width="100%" role="img" aria-label="Producción por año">${serie.map(([a,t],i)=>{const h=t/maxS*52,x=8+i*(284/Math.max(1,serie.length)),w=284/Math.max(1,serie.length)-4;return `<rect x="${x}" y="${60-h}" width="${w}" height="${h}" rx="2" fill="${a===anio?'#1d6b24':'#a3d07f'}"><title>${a}: ${fmt(t)} t</title></rect>`}).join('')}<text x="8" y="69" font-size="8" fill="currentColor">${anios[0]||''}</text><text x="292" y="69" font-size="8" text-anchor="end" fill="currentColor">${anios.at(-1)||''}</text></svg>`;
 const LIM=25,filas=verTodos?rank:rank.slice(0,LIM);
 const sinProd=E.geo.features.filter(f=>!f.properties.isla).length-rank.length;
 panel.innerHTML=`<label for="s-edo">Estado</label><select id="s-edo">${Object.entries(ESTADOS).sort().map(([k,v])=>`<option value="${k}" ${k===cve?'selected':''}>${esc(v)}</option>`).join('')}</select>
 <label for="s-cul">Cultivo</label><select id="s-cul">${P.cultivos.filter(c=>P.datos[c]).map(c=>`<option ${c===cultivo?'selected':''}>${esc(c)}</option>`).join('')}</select>
 <label for="s-anio">Año: <b>${anio}</b></label><input id="s-anio" type="range" min="0" max="${Math.max(0,anios.length-1)}" value="${anios.indexOf(anio)}" aria-valuetext="${anio}">
 <div class="kpi"><div><span>Producción en ${esc(nomEdo)}</span><b>${fmt(total)} t</b></div><div><span>Precio medio rural</span><b>${fmt(precioProm,2)} MXN/kg</b></div></div>
 <div class="muted">Producción estatal por año (toneladas)</div>${spark}
 <table><thead><tr><th>Municipio</th><th>Toneladas</th><th>%</th><th>MXN/kg</th></tr></thead><tbody>${filas.map(([c,x])=>`<tr><td>${esc(nombres[c]||c)}</td><td>${fmt(x.volumen_t)}</td><td>${fmt(x.volumen_t/total*100,1)}</td><td><b style="color:${colorPrecio(x.precio_rural_mxn_kg,precioProm)}">${fmt(x.precio_rural_mxn_kg,2)}</b></td></tr>`).join('')}</tbody></table>
 ${rank.length>LIM?`<p><button type="button" id="b-todos" class="mas">${verTodos?'Ver solo los primeros '+LIM:'Ver los '+rank.length+' municipios'}</button></p>`:''}
 <p class="muted">Precio en <b style="color:#1d8a3e">verde</b>: al productor le pagan más que el promedio del estado; <b style="color:#c2412d">rojo</b>: menos.${sinProd>0?` ${fmt(sinProd)} municipios no reportan ${esc(cultivo.toLowerCase())} en ${anio}.`:''}</p>
 <p class="muted">Fuente: ${esc(P.fuente)}; límites municipales: INEGI, Marco Geoestadístico. Producción cosechada en el año; no es inventario disponible ni ubicación de parcelas. Las islas (como las Revillagigedo, que el INEGI asigna a Tecomán y Manzanillo) se dibujan en gris: no tienen producción agrícola.</p>`;
 document.getElementById('s-edo').onchange=e=>{edoSel=e.target.value;verTodos=false;vistaProd(true)};
 document.getElementById('s-cul').onchange=e=>{cultivo=e.target.value;vistaProd()};
 document.getElementById('s-anio').oninput=e=>{anio=anios[+e.target.value];vistaProd()};
 const bt=document.getElementById('b-todos');if(bt)bt.onclick=()=>{verTodos=!verTodos;vistaProd()};
 if(capaProd)capaProd.remove();
 const estilo=f=>f.properties.isla?{color:GRIS_ISLA,weight:1.2,dashArray:'3 3',fillOpacity:.75,fillColor:GRIS_ISLA}
  :{color:oscuro?'#9fb7a9':'#3d5a4c',weight:rank.length>150?.6:1.2,fillOpacity:d[f.properties.cvegeo]?.85:.12,fillColor:colorPor((d[f.properties.cvegeo]||{}).volumen_t,max)};
 capaProd=L.geoJSON(E.geo,{style:estilo,
  onEachFeature:(f,l)=>{const p=f.properties;
   if(p.isla){l.bindTooltip(`<b>Islas de ${esc(p.nomgeo)}</b><br>no se marcan como productoras`,{sticky:true});
    l.bindPopup(`<h4>Islas del municipio de ${esc(p.nomgeo)}</h4>Se dibujan en gris porque no son zonas de cultivo: el SIAP reporta la producción del municipio completo y esa cosecha está en tierra firme.`);return;}
   const x=d[p.cvegeo];const i=rank.findIndex(([c])=>c===p.cvegeo);
   l.bindTooltip(`<b>${esc(p.nomgeo)}</b><br>${x?fmt(x.volumen_t)+' t · lugar '+(i+1)+' de '+rank.length:'sin producción reportada'}`,{sticky:true});
   l.bindPopup(`<h4>${esc(p.nomgeo)} · ${esc(cultivo)} ${anio}</h4>${x?`Producción: <b>${fmt(x.volumen_t)} t</b> (${fmt(x.volumen_t/total*100,1)} % del estado)<br>Superficie cosechada: ${fmt(x.cosechada_ha)} ha<br>Rendimiento: ${fmt(x.rendimiento_t_ha,1)} t/ha<br>Precio medio rural: <b style="color:${colorPrecio(x.precio_rural_mxn_kg,precioProm)}">${fmt(x.precio_rural_mxn_kg,2)} MXN/kg</b> (promedio del estado ${fmt(precioProm,2)})<br>Valor: $${fmt(x.valor_mxn)}`:'SIAP no reporta este cultivo en el municipio'}`);
   l.on('mouseover',()=>l.setStyle({weight:3}));l.on('mouseout',()=>l.setStyle(estilo(f)));}}).addTo(map);
 if(encuadrar){if(cve==='06')encuadre(COLIMA);else{const b=L.latLngBounds([]);capaProd.eachLayer(l=>{if(!l.feature.properties.isla)b.extend(l.getBounds())});if(b.isValid())encuadre(b);}}
 setLeyenda(`<b>${esc(cultivo)} ${anio}</b> · toneladas por municipio<br>menos ${escala.map(c=>`<i style="background:${c};margin-right:1px"></i>`).join('')} más<br><i style="background:transparent;border:1px solid #8a9690"></i>sin producción reportada<br><i style="background:${GRIS_ISLA};border:1px dashed #5f6d67"></i>isla (no productora)<br><span class="muted">máximo ${fmt(max)} t</span>`);
}
// ---------------- Producción en todo México: cuánto produce cada estado (SIAP; se descarga al abrir la pestaña) ----------------
// Coropleta por estado con cultivo y año; las islas (Revillagigedo, Marías, Guadalupe, Tiburón, Cozumel…) se dibujan aparte en
// gris: el SIAP reporta por municipio y la cosecha está en tierra firme, así que no se pintan como zonas productoras.
let EDO=null,PE=null,NAC=null,capaNac=null,culNac='Limón',anioNac=null,verMun=false;
const activaNac=()=>document.getElementById('t-nac').getAttribute('aria-pressed')==='true';
const FRUTA_DE=Object.fromEntries(Object.entries(SIAP_FRUTA).map(([k,v])=>[v,k]));
async function vistaNac(){
 if(!EDO||!PE){panel.innerHTML='<p class="muted">Cargando la producción de todo el país…</p>';
  try{[EDO,PE]=await Promise.all(['estados_mexico.json','produccion_estatal.json'].map(n=>fetch('../data/publico/geo/'+n).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()})));}
  catch(e){panel.innerHTML='<p>No se pudo cargar la producción nacional.</p>';return;}
  if(!activaNac())return;
  if(!PE.cultivos.includes(culNac))culNac=PE.cultivos[0];}
 const anios=Object.keys(PE.datos[culNac]||{}).sort();if(!anios.includes(anioNac))anioNac=anios.at(-1);
 const d=(PE.datos[culNac]||{})[anioNac]||{};const filas=Object.entries(d).sort((a,b)=>b[1].volumen_t-a[1].volumen_t);
 const total=filas.reduce((s,[,x])=>s+x.volumen_t,0),max=Math.max(1,...filas.map(([,x])=>x.volumen_t));
 const ref=total?filas.reduce((s,[,x])=>s+(x.precio_rural_mxn_kg||0)*x.volumen_t,0)/total:null;
 const nombre=c=>(EDO.features.find(f=>f.properties.cvegeo===c&&!f.properties.isla)||{properties:{nombre:c}}).properties.nombre;
 const lugarCol=filas.findIndex(([c])=>c==='06');
 const serie=anios.map(a=>[a,Object.values(PE.datos[culNac][a]).reduce((s,x)=>s+x.volumen_t,0)]);const maxS=Math.max(1,...serie.map(x=>x[1]));
 const spark=`<svg viewBox="0 0 300 70" width="100%" role="img" aria-label="Producción nacional por año">${serie.map(([a,t],i)=>{const h=t/maxS*52,x=8+i*(284/serie.length),w=284/serie.length-4;return `<rect x="${x}" y="${60-h}" width="${w}" height="${h}" rx="2" fill="${a===anioNac?'#1d6b24':'#a3d07f'}"><title>${a}: ${fmt(t)} t</title></rect>`}).join('')}<text x="8" y="69" font-size="9" fill="currentColor">${anios[0]}</text><text x="292" y="69" font-size="9" text-anchor="end" fill="currentColor">${anios.at(-1)}</text></svg>`;
 const fruta=FRUTA_DE[culNac];const conMun=fruta&&NAC!==false;
 if(capaNac)capaNac.remove();const grupo=capaNac=L.layerGroup().addTo(map);
 L.geoJSON(EDO,{style:f=>f.properties.isla?{color:GRIS_ISLA,weight:1.2,dashArray:'3 3',fillOpacity:.75,fillColor:GRIS_ISLA}
   :{color:oscuro?'#9fb7a9':'#3d5a4c',weight:f.properties.cvegeo==='06'?2.4:1,fillOpacity:d[f.properties.cvegeo]?.85:.12,fillColor:colorPor((d[f.properties.cvegeo]||{}).volumen_t,max)},
  onEachFeature:(f,l)=>{const p=f.properties;
   if(p.isla){l.bindTooltip(`<b>Islas de ${esc(p.nombre)}</b><br>no se marcan como productoras`,{sticky:true});
    l.bindPopup(`<h4>Islas de ${esc(p.nombre)}</h4>Se dibujan en gris porque no son zonas de cultivo: el SIAP reporta la producción por municipio y esa cosecha está en tierra firme. Los municipios que son solo islas (Cozumel e Isla Mujeres, Quintana Roo) no reportan producción agrícola.`);return;}
   const x=d[p.cvegeo];const i=filas.findIndex(([c])=>c===p.cvegeo);const c=x?colorPrecio(x.precio_rural_mxn_kg,ref):null;
   l.bindTooltip(`<b>${esc(p.nombre)}</b><br>${x?fmt(x.volumen_t)+' t · lugar '+(i+1)+' de '+filas.length:'sin producción reportada'}`,{sticky:true});
   l.bindPopup(`<h4>${esc(p.nombre)} · ${esc(culNac)} ${anioNac}</h4>${x?`Producción: <b>${fmt(x.volumen_t)} t</b> (${fmt(x.volumen_t/total*100,1)} % del país, lugar ${i+1} de ${filas.length})<br>Superficie cosechada: ${fmt(x.cosechada_ha)} ha<br>Rendimiento: ${fmt(x.rendimiento_t_ha,1)} t/ha<br>Precio al productor: <b style="color:${c}">${fmt(x.precio_rural_mxn_kg,2)} MXN/kg</b> (promedio nacional ${fmt(ref,2)})<br>Valor: $${fmt(x.valor_mxn)}`:'El SIAP no reporta este cultivo en este estado ese año.'}<br><button type="button" class="mas" onclick="abrirEstado('${p.cvegeo}')">Ver sus municipios →</button>`);
   l.on('mouseover',()=>l.setStyle({weight:3}));l.on('mouseout',()=>l.setStyle({weight:p.cvegeo==='06'?2.4:1}));}}).addTo(grupo);
 if(verMun&&conMun&&anioNac===PE.anios.at(-1)){
  if(!NAC){try{NAC=await fetch('../data/publico/geo/produccion_nacional.json').then(r=>r.json());}catch(e){NAC=false;}if(grupo!==capaNac)return;}
  const F=NAC&&NAC.anio==anioNac?NAC.frutas[fruta]:null;
  if(F){const vol=F.municipios.reduce((a,m)=>a+m.vol_t,0),mx=Math.max(1,...F.municipios.map(m=>m.vol_t));
   for(const m of F.municipios.filter(x=>x.lat!=null).slice().reverse()){const c=colorPrecio(m.precio_kg,ref);
    L.circleMarker([m.lat,m.lon],{radius:2+Math.sqrt(m.vol_t/mx)*16,color:'#fff',weight:1,fillColor:c,fillOpacity:.85})
     .bindTooltip(`<b>${esc(m.municipio)}, ${esc(m.estado)}</b><br>${fmt(m.vol_t)} t`,{sticky:true})
     .bindPopup(`<h4>${esc(m.municipio)}, ${esc(m.estado)}</h4>${esc(culNac)} ${NAC.anio}<br>Producción: <b>${fmt(m.vol_t)} t</b> (${fmt(m.vol_t/vol*100,1)} % del país)<br>Precio al productor: <b style="color:${c}">${fmt(m.precio_kg,2)} MXN/kg</b> (promedio nacional ${fmt(ref,2)})${m.rend_t_ha?`<br>Rendimiento: ${fmt(m.rend_t_ha,1)} t/ha`:''}`).addTo(grupo);}}}
 const fila=([c,x],i)=>`<tr${c==='06'?' style="font-weight:700"':''}><td>${i+1}. ${esc(nombre(c))}</td><td>${fmt(x.volumen_t)}</td><td>${fmt(x.volumen_t/total*100,1)}</td><td><b style="color:${colorPrecio(x.precio_rural_mxn_kg,ref)}">${fmt(x.precio_rural_mxn_kg,2)}</b></td></tr>`;
 const munDisp=conMun&&anioNac===PE.anios.at(-1);  // los círculos municipales son del último cierre
 panel.innerHTML=`<label for="s-nac">Cultivo</label><select id="s-nac">${PE.cultivos.map(c=>`<option ${c===culNac?'selected':''}>${esc(c)}</option>`).join('')}</select>
 <label for="s-anio-nac">Año: <b>${anioNac}</b></label><input id="s-anio-nac" type="range" min="0" max="${anios.length-1}" value="${anios.indexOf(anioNac)}" aria-valuetext="${anioNac}">
 <div class="kpi"><div><span>Producción en México</span><b>${fmt(total)} t</b></div><div><span>Precio promedio al productor</span><b>${fmt(ref,2)} MXN/kg</b></div></div>
 ${lugarCol>=0?`<p style="margin:6px 0">Colima: <b>lugar ${lugarCol+1} de ${filas.length}</b> con ${fmt(filas[lugarCol][1].volumen_t)} t (${fmt(filas[lugarCol][1].volumen_t/total*100,1)} % del país).</p>`:`<p style="margin:6px 0">Colima no reporta ${esc(culNac.toLowerCase())} en ${anioNac}.</p>`}
 <div class="muted">Producción nacional por año (toneladas)</div>${spark}
 ${fruta?`<label style="text-transform:none;letter-spacing:0;font-size:13px;color:var(--ink)"><input type="checkbox" id="c-mun" ${verMun?'checked':''} ${munDisp?'':'disabled'}> Ver también cada municipio${munDisp?'':' (solo el año más reciente)'}</label>`:''}
 <p style="margin:6px 0">Más verde = el estado produce más. En la tabla, el precio en <b style="color:#1d8a3e">verde</b> = al productor le pagan <b>más</b> que el promedio del país; <b style="color:#c2412d">rojo</b> = le pagan <b>menos</b>; <b style="color:#d99a0b">amarillo</b> = parecido.</p>
 <table><thead><tr><th>Estado</th><th>Toneladas</th><th>%</th><th>MXN/kg</th></tr></thead><tbody>${filas.map(fila).join('')}</tbody></table>
 <p class="muted">Fuente: ${esc(PE.fuente)}; límites estatales: INEGI, Marco Geoestadístico. Producción cosechada en el año, no inventario disponible. Las islas se dibujan en gris y no cuentan como zonas productoras.${verMun&&munDisp?' Cada círculo se ubica en el centro de los negocios del municipio (DENUE, INEGI), no en las parcelas.':''}</p>`;
 document.getElementById('s-nac').onchange=e=>{culNac=e.target.value;vistaNac()};
 document.getElementById('s-anio-nac').oninput=e=>{anioNac=anios[+e.target.value];vistaNac()};
 const cm=document.getElementById('c-mun');if(cm)cm.onchange=e=>{verMun=e.target.checked;vistaNac()};
 setLeyenda(`<b>${esc(culNac)} ${anioNac}</b> · toneladas por estado<br>menos ${escala.map(c=>`<i style="background:${c};margin-right:1px"></i>`).join('')} más<br><i style="background:transparent;border:1px solid #8a9690"></i>sin producción reportada<br><i style="background:${GRIS_ISLA};border:1px dashed #5f6d67"></i>isla (no productora)<br><span class="muted">máximo ${fmt(max)} t</span>`);
}
// ---------------- Centrales ----------------
const productosCen=[...new Set(CEN.features.flatMap(f=>f.properties.comparaciones.map(c=>c.producto)))].sort();let prodCen=productosCen.includes('Papaya')?'Papaya':productosCen[0];
function colorDif(c){if(!c)return '#8a9690';if(c.confianza==='baja')return '#c9b98a';return c.diferencia_mxn_kg>0?'#1d7a3a':'#b34a37';}
function vistaCen(){
 if(capaCen)capaCen.remove();capaCen=L.layerGroup().addTo(map);
 const o=CEN.properties.origen;L.circleMarker([o.lat,o.lon],{radius:9,color:'#fff',weight:2,fillColor:'#c08a32',fillOpacity:1}).bindTooltip('<b>Tecomán, Colima</b><br>origen de referencia').addTo(capaCen);
 const filas=[],otras=[];
 for(const f of CEN.features){const p=f.properties,[lon,lat]=f.geometry.coordinates;
  const comps=p.comparaciones.filter(c=>c.producto===prodCen);const mejor=comps.sort((a,b)=>({alta:0,media:1,baja:2}[a.confianza]-({alta:0,media:1,baja:2}[b.confianza])))[0];
  const col=colorDif(mejor);const r=mejor?7+Math.min(10,Math.abs(mejor.diferencia_mxn_kg)):4;
  if(mejor)L.polyline([[o.lat,o.lon],[lat,lon]],{color:col,weight:mejor.confianza==='baja'?1:2.5,opacity:.6,dashArray:mejor.confianza==='baja'?'4 6':null}).addTo(capaCen);
  if(p.sniim===false){otras.push(p);L.circleMarker([lat,lon],{radius:5,color:'#2563eb',weight:2,fillColor:'#fff',fillOpacity:1}).bindTooltip(esc(p.ciudad)+' · sin precio SNIIM')
   .bindPopup(`<h4>${esc(p.mercado)}</h4>${fmt(p.km_desde_tecoman)} km en línea recta desde Tecomán<br><b>El SNIIM no publica precios de esta central.</b> Está activa: el DENUE (INEGI, nov 2026) registra ${fmt(p.negocios_denue)} negocios de compra-venta de fruta dentro de ella.${(p.fuentes||[]).length?`<br>${p.fuentes.map((u,i)=>`<a href="${esc(u)}" target="_blank" rel="noopener">nota ${i+1}</a>`).join(' · ')}`:''}`).addTo(capaCen);continue;}
  const html=`<h4>${esc(p.mercado)}</h4>${fmt(p.km_desde_tecoman)} km en línea recta desde Tecomán · ${fmt(p.cotizaciones_ultimo_dia)} cotizaciones el ${esc(p.fecha_corte)}<br>${comps.length?comps.map(c=>`<hr style="border:0;border-top:1px solid #ddd"><b>${esc(c.variante)}</b> de origen Colima, ${esc(c.desde)} a ${esc(c.hasta)}<br>Precio promedio aquí: <b>${fmt(c.precio_plaza,2)} MXN/kg</b><br>En ${esc(c.referencia)} (referencia), mismos meses: <b>${fmt(c.precio_referencia,2)} MXN/kg</b><br>Diferencia: <b>${c.diferencia_mxn_kg>0?'+':''}${fmt(c.diferencia_mxn_kg,2)} MXN/kg</b> en ${c.meses} meses (aquí pagó más en ${fmt(c.pct_mayor)} % de ellos)<br>Flete extra máximo para que convenga: ${fmt(c.flete_equilibrio_mxn_kg,2)} MXN/kg<br><span class="pill ${esc(c.confianza)}">confianza ${c.confianza_pct??'—'} % (${esc(c.confianza)})</span>`).join(''):'<br>Sin comparación pareada para este producto.'}`;
  L.circleMarker([lat,lon],{radius:r,color:'#fff',weight:1.5,fillColor:col,fillOpacity:mejor?.95:.55}).bindTooltip(esc(p.ciudad)).bindPopup(html).addTo(capaCen);
  if(mejor)filas.push({n:(p.mercado.split(':')[1]||p.mercado).trim(),d:mejor.diferencia_mxn_kg,c:mejor.confianza,pc:mejor.confianza_pct,pp:mejor.precio_plaza,pr:mejor.precio_referencia,k:p.km_desde_tecoman,ref:mejor.referencia,meses:mejor.meses});}
 filas.sort((a,b)=>b.d-a.d);
 const ref=filas[0]?.ref||'la plaza de referencia';
 panel.innerHTML=`<label for="s-pc">Fruta de origen Colima</label><select id="s-pc">${productosCen.map(p=>`<option ${p===prodCen?'selected':''}>${esc(p)}</option>`).join('')}</select>
 <div class="explica"><b>¿Contra qué se compara?</b> Contra <b>${esc(ref)}</b>. Para cada central se toman solo los meses en que ella y ${esc(ref)} cotizaron la misma variedad de ${esc(prodCen.toLowerCase())} de origen Colima (SNIIM), y se resta: <b>precio en la central − precio en ${esc(ref)}</b>. Verde: esa central pagó más; rojo: pagó menos. El porcentaje es la confianza de esa diferencia (prueba estadística y número de meses).</div>
 <table><thead><tr><th>Central</th><th>Ahí</th><th>${esc(ref.split(' · ')[0])}</th><th>Diferencia</th><th>Confianza</th></tr></thead><tbody>${filas.map(x=>`<tr><td>${esc(x.n)}<br><span class="muted">${fmt(x.k)} km · ${x.meses} meses</span></td><td>${fmt(x.pp,2)}</td><td>${fmt(x.pr,2)}</td><td style="color:${x.c==='baja'?'inherit':x.d>0?'#1d7a3a':'#b34a37'};font-weight:700">${x.d>0?'+':''}${fmt(x.d,2)}</td><td><span class="pill ${esc(x.c)}">${x.pc??'—'} %</span></td></tr>`).join('')||'<tr><td colspan="5">Sin comparaciones</td></tr>'}</tbody></table><p class="muted">Precios en MXN/kg, promedio de los meses comparados.</p>
 ${SIN_COMP.length?`<p class="muted"><b>Frutas sin comparación de centrales:</b> ${SIN_COMP.map(esc).join(', ')}. No hay al menos 3 meses en que dos centrales coticen la misma fruta de origen Colima.</p>`:''}
 ${otras.length?`<div class="muted" style="margin-top:10px"><b>Otras ${otras.length} centrales activas sin precio SNIIM</b> (<span style="color:#2563eb">○ borde azul</span> en el mapa). Sirven para buscar compradores, no para comparar precios:</div><table><tbody>${otras.sort((a,b)=>a.km_desde_tecoman-b.km_desde_tecoman).map(p=>`<tr><td>${esc((p.mercado.split(':')[1]||p.mercado).trim())}<br><span class="muted">${esc(p.estado)} · ${fmt(p.km_desde_tecoman)} km</span></td><td>${fmt(p.negocios_denue)} negocios de fruta (DENUE)</td></tr>`).join('')}</tbody></table>`:''}
 <p class="muted">Una central conviene si su "flete extra máximo" (en la ventana emergente) es mayor que lo que de verdad cuesta enviar ahí frente a la plaza de referencia. ${esc(CEN.properties.nota)}</p>`;
 document.getElementById('s-pc').onchange=e=>{prodCen=e.target.value;vistaCen()};
 setLeyenda(`<b>${esc(prodCen)}</b>: precio en la central − precio en ${esc(ref.split(' · ')[0])}<br><i style="background:#1d7a3a"></i>paga más (comprobado)<br><i style="background:#b34a37"></i>paga menos (comprobado)<br><i style="background:#c9b98a"></i>no distinguible del azar<br><i style="background:#8a9690"></i>sin comparación<br><i style="background:#fff;border:2px solid #2563eb;border-radius:50%"></i>activa, sin precio SNIIM<br><i style="background:#c08a32;border-radius:50%"></i>Tecomán`);
}
// ---------------- Exportación ----------------
const frutasExp=Object.entries(EXP).filter(([k,v])=>v.disponible).map(([k,v])=>k);let frutaExp=frutasExp.includes('limon')?'limon':frutasExp[0];let mundo=null,capaExp=null;
async function vistaExp(){
 if(!mundo){panel.innerHTML='<p class="muted">Cargando mapa mundial…</p>';try{const t=await fetch('https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json').then(r=>r.json());mundo=topojson.feature(t,t.objects.countries);
   // Polígonos que cruzan el meridiano 180 (Rusia, Fiyi) dibujan bandas en Leaflet: se desplazan sus longitudes
   // negativas y se omite la Antártida.
   const corregir=c=>typeof c[0]==='number'?(c[0]<-150?[c[0]+360,c[1]]:c):c.map(corregir);
   mundo.features=mundo.features.filter(f=>String(f.id)!=='010').map(f=>['643','242'].includes(String(f.id))?{...f,geometry:{...f.geometry,coordinates:corregir(f.geometry.coordinates)}}:f);}catch(e){panel.innerHTML='<p>No se pudo cargar el mapa mundial (sin conexión a internet).</p>';return;}}
 const e=EXP[frutaExp]||{};const paises=e.paises||{};const opp=new Set((e.oportunidades||[]).map(o=>String(o.iso).padStart(3,'0')));
 const vals=Object.values(paises).map(x=>x.desde_mexico_usd||0);const max=Math.max(1,...vals);
 if(capaExp)capaExp.remove();
 capaExp=L.geoJSON(mundo,{style:f=>{const id=String(f.id).padStart(3,'0'),x=paises[id];const v=x?.desde_mexico_usd||0;
   return {color:opp.has(id)?'#2563eb':(oscuro?'#4b5a52':'#9aa8a0'),weight:opp.has(id)?2.2:.6,dashArray:opp.has(id)?'4 3':null,fillOpacity:v?.85:(opp.has(id)?.25:.1),fillColor:v?colorPor(v,max):(opp.has(id)?'#93c5fd':'#cbd5d0')}},
  onEachFeature:(f,l)=>{const id=String(f.id).padStart(3,'0'),x=paises[id];const nombre=x?.pais||f.properties.name;
   l.bindTooltip(`<b>${esc(nombre)}</b>${x?.desde_mexico_usd?'<br>USD '+fmt(x.desde_mexico_usd/1e6,1)+' millones desde México':''}`,{sticky:true});
   if(x)l.bindPopup(`<h4>${esc(nombre)} · ${esc(e.nombre)} ${e.anio}</h4>Compró a México: <b>USD ${fmt(x.desde_mexico_usd/1e6,2)} millones</b> (${fmt(x.toneladas)} t)<br>Valor por kilo: <b>${fmt(x.mxn_kg,2)} MXN/kg</b><br>Importó del mundo: USD ${fmt((x.mundo_usd||0)/1e6,1)} millones<br>Participación de México: <b>${fmt(x.participacion_mexico_pct,1)} %</b>${opp.has(id)?'<br><b style="color:#2563eb">Oportunidad: mercado grande donde México vende poco</b>':''}`);}}).addTo(map);
 const fila=x=>`<tr><td>${esc(x.pais_es||x.pais)}</td><td>${fmt(x.valor_usd/1e6,1)}</td><td>${fmt(x.mxn_kg,2)}</td><td>${x.crecimiento_pct==null?'—':(x.crecimiento_pct>0?'+':'')+fmt(x.crecimiento_pct)+' %'}</td></tr>`;
 panel.innerHTML=`<label for="s-ef">Fruta</label><select id="s-ef">${frutasExp.map(k=>`<option value="${k}" ${k===frutaExp?'selected':''}>${esc(EXP[k].nombre)}</option>`).join('')}</select>
 <div class="explica"><b>¿Qué se ve?</b> Países que reportaron comprar ${esc((e.nombre||'').toLowerCase())} a México en ${e.anio} (UN Comtrade, código HS ${esc(e.hs)}). Más verde = compraron más. <span style="color:#2563eb;font-weight:700">Borde azul</span> = oportunidad: importan mucho del mundo y menos del 10 % viene de México.</div>
 <div class="kpi"><div><span>Valor de exportación</span><b>${fmt(e.valor_unitario_exportacion_mxn_kg,2)} MXN/kg</b></div><div><span>Mercado nacional</span><b>${fmt(e.precio_mayorista_nacional_mxn_kg,2)} MXN/kg</b></div></div>
 ${e.prima_exportacion_pct!=null?`<p>La exportación pagó <b>${e.prima_exportacion_pct>0?'+':''}${fmt(e.prima_exportacion_pct)} %</b> frente a las centrales nacionales.</p>`:''}
 <div class="muted">Principales compradores (USD millones, MXN/kg, crecimiento)</div><table><tbody>${(e.destinos||[]).map(fila).join('')}</tbody></table>
 ${(e.oportunidades||[]).length?`<div class="muted" style="margin-top:8px">Oportunidades (importan del mundo, USD millones · % de México)</div><table><tbody>${e.oportunidades.map(o=>`<tr><td>${esc(o.pais_es||o.pais)}</td><td>${fmt(o.importa_del_mundo_usd/1e6,0)}</td><td>${fmt(o.participacion_mexico_pct,1)} %</td></tr>`).join('')}</tbody></table>`:''}
 ${(()=>{const comp=Object.entries(paises).filter(([k,x])=>x.desde_mexico_usd>0).sort((a,b)=>b[1].desde_mexico_usd-a[1].desde_mexico_usd);const R=e.requisitos||{};const P=R.portales||{};
   return comp.length?`<label for="s-pais">¿Le interesa un país? (${comp.length} compraron a México en ${e.anio})</label><select id="s-pais"><option value="">Elija un país…</option>${comp.map(([k,x])=>`<option value="${k}">${esc(x.pais)}</option>`).join('')}</select><div id="pais-info"></div>`:''})()}
 <p class="muted">${esc(e.hs_nota||'')} Valores aduanales (no precio al productor). Exportar requiere certificación fitosanitaria, empaque, logística en frío y un comprador confirmado. Frutas sin datos: ${Object.entries(EXP).filter(([k,v])=>!v.disponible).map(([k,v])=>esc(v.nombre)).join(', ')||'ninguna'}.</p>`;
 document.getElementById('s-ef').onchange=ev=>{frutaExp=ev.target.value;vistaExp()};
 const sp=document.getElementById('s-pais');if(sp)sp.onchange=ev=>{const k=ev.target.value,x=paises[k],R=e.requisitos||{},P=R.portales||{};const info=document.getElementById('pais-info');if(!x){info.innerHTML='';return;}
  const links=[...(x.portal&&P[x.portal]?[P[x.portal]]:[]),...(R.mexico?[R.mexico]:[])].map(l=>`<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.nombre)}</a>`).join('<br>');
  info.innerHTML=`<div class="explica"><b>${esc(x.pais)}</b> compró a México <b>${fmt(x.toneladas)} t</b> de ${esc((e.nombre||'').toLowerCase())} en ${e.anio} (USD ${fmt(x.desde_mexico_usd/1e6,2)} millones), a unos <b>${fmt(x.mxn_kg,2)} MXN/kg</b> en aduana. México es el ${fmt(x.participacion_mexico_pct,1)} % de lo que importa.${opp.has(k)?'<br><b style="color:#2563eb">Oportunidad: mercado grande donde México vende poco.</b>':''}<br>Es una opción, no una venta segura. Requisitos:<br>${links}</div>`;
  capaExp.eachLayer(l=>{if(String(l.feature.id).padStart(3,'0')===k){map.fitBounds(l.getBounds(),{maxZoom:4});l.openPopup();}});};
 setLeyenda(`<b>${esc(e.nombre||'')} ${e.anio||''}</b> · compras a México<br>${escala.map((c,i)=>`<i style="background:${c}"></i>${i===0?'menos':i===escala.length-1?'más':''}`).join('<br>')}<br><i style="background:#93c5fd;border:2px dashed #2563eb"></i>oportunidad`);
}
function capa(c){for(const k of ['prod','nac','cen','exp','cli'])document.getElementById('t-'+k).setAttribute('aria-pressed',c===k);
 for(const l of [capaProd,capaCen,capaExp,capaNac])if(l)l.remove();capaProd=capaCen=capaExp=capaNac=null;if(typeof quitarClima==='function')quitarClima();map.invalidateSize();
 if(c==='prod'){vistaProd(true);}
 else if(c==='nac'){encuadre(L.latLngBounds([14.5,-117.5],[32.8,-86.5]),4);vistaNac();}
 else if(c==='cen'){vistaCen();encuadre(L.latLngBounds([16.5,-112],[30.5,-90]),4);}
 else if(c==='cli'){if(typeof vistaClima==='function')vistaClima(true);else panel.innerHTML='<p>No se pudo cargar la vista del clima.</p>';}
 else{encuadreActual=null;vistaExp();map.setView([25,-30],2);}
 if(c!=='prod'&&c!=='cli')fijarHash();}
document.getElementById('t-prod').onclick=()=>capa('prod');document.getElementById('t-nac').onclick=()=>capa('nac');document.getElementById('t-cen').onclick=()=>capa('cen');document.getElementById('t-exp').onclick=()=>capa('exp');document.getElementById('t-cli').onclick=()=>capa('cli');
// ---------------- Abrir el mapa en una vista desde fuera (asistente, enlaces) ----------------
// Hash estable:  #produccion/estado=16/cultivo=limon/anio=2025   #mexico/cultivo=maiz-grano/anio=2024
//                #clima/estado=08/variable=tmin/dia=1             #centrales/fruta=papaya   #exportacion/fruta=limon
// También desde JavaScript: await mapaIr({pestana:'produccion', estado:'Michoacán', cultivo:'limón', anio:2025}).
// Estado: clave INEGI ("16") o nombre; cultivo: nombre del SIAP o clave del catálogo, con o sin acentos. Lo que no
// existe no se inventa: se deja lo que había y se explica en «avisos».
const norm=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim();
const slug=s=>norm(s).replace(/ /g,'-');
const PESTANAS={produccion:'prod',prod:'prod',estado:'prod',municipios:'prod',mexico:'nac',nac:'nac',nacional:'nac',pais:'nac',clima:'cli',cli:'cli',
 centrales:'cen',cen:'cen',exportacion:'exp',exp:'exp'};
const NOMBRE_PESTANA={prod:'produccion',nac:'mexico',cen:'centrales',exp:'exportacion',cli:'clima'};
const ALIAS_ESTADO={cdmx:'09',df:'09','distrito federal':'09',edomex:'15',mexico:'15','estado de mexico':'15','coahuila de zaragoza':'05',
 'michoacan de ocampo':'16','veracruz de ignacio de la llave':'30',bc:'02',bcs:'03',qroo:'23',slp:'24'};
function claveEstado(e){if(e==null||e==='')return null;const s=String(e).trim();
 if(/^\d{1,2}$/.test(s)){const k=s.padStart(2,'0');return ESTADOS[k]?k:null;}
 const n=norm(s);for(const [k,v] of Object.entries(ESTADOS))if(norm(v)===n)return k;return ALIAS_ESTADO[n]||null;}
function elegirDe(lista,pedido,nombreDe=x=>x){if(pedido==null||pedido==='')return null;const n=norm(pedido),porClave=norm(SIAP_FRUTA[n.replace(/ /g,'')]||'');
 return lista.find(x=>norm(nombreDe(x))===n)||lista.find(x=>porClave&&norm(nombreDe(x))===porClave)||lista.find(x=>norm(nombreDe(x)).startsWith(n+' '))||null;}
function fijarHash(){const t=['prod','nac','cen','exp','cli'].find(k=>activa(k));let h=NOMBRE_PESTANA[t];
 if(t==='prod')h+=`/estado=${edoSel}/cultivo=${slug(cultivo)}`+(anio?`/anio=${anio}`:'');
 else if(t==='nac')h+=`/cultivo=${slug(culNac)}`+(anioNac?`/anio=${anioNac}`:'');
 else if(t==='cen')h+=`/fruta=${slug(prodCen)}`;
 else if(t==='exp')h+=`/fruta=${frutaExp}`;
 else if(t==='cli'&&typeof climaVar!=='undefined')h+=(climaEdo?`/estado=${climaEdo}`:'')+`/variable=${climaVar}/dia=${climaDia}`;
 try{history.replaceState(null,'','#'+h)}catch(e){}}
function leerHash(h){h=decodeURIComponent(String(h||'').replace(/^#/,''));const o={};if(!h)return o;const [p,...resto]=h.split('/');o.pestana=p;
 for(const x of resto){const i=x.indexOf('=');if(i>0)o[x.slice(0,i)]=x.slice(i+1);else if(/^\d{2}$/.test(x))o.estado=x;}return o;}
async function mapaIr(o={}){
 const t=PESTANAS[norm(o.pestana||o.capa||'produccion').replace(/ /g,'')];const avisos=[];
 if(!t)return {ok:false,avisos:[`No conozco la pestaña "${o.pestana}".`]};
 const ed=claveEstado(o.estado);if(o.estado!=null&&o.estado!==''&&!ed)avisos.push(`No reconocí el estado "${o.estado}".`);
 try{
  if(t==='prod'){if(ed){edoSel=ed;verTodos=false;}const E=await cargarEstado(edoSel);
   if(o.cultivo){const c=elegirDe(E.prod.cultivos,o.cultivo);if(c)cultivo=c;else avisos.push(`El mapa de ${ESTADOS[edoSel]} no trae "${o.cultivo}" (solo sus cultivos principales y las frutas del catálogo).`);}
   if(!E.prod.datos[cultivo])cultivo=E.prod.cultivos.includes('Limón')?'Limón':E.prod.cultivos[0];
   if(o.anio!=null&&o.anio!==''){const a=String(o.anio);if((E.prod.datos[cultivo]||{})[a])anio=a;else{anio=null;avisos.push(`No hay ${cultivo.toLowerCase()} de ${ESTADOS[edoSel]} en ${a}; se muestra el año más reciente.`);}}}
  else if(t==='nac'){if(!EDO||!PE)[EDO,PE]=await Promise.all(['estados_mexico.json','produccion_estatal.json'].map(n=>fetch('../data/publico/geo/'+n).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()})));
   if(o.cultivo){const c=elegirDe(PE.cultivos,o.cultivo);if(c)culNac=c;else avisos.push(`El mapa nacional no trae "${o.cultivo}".`);}
   if(o.anio!=null&&o.anio!==''){const a=String(o.anio);if((PE.datos[culNac]||{})[a])anioNac=a;else{anioNac=null;avisos.push(`No hay datos de ${a}; se muestra el año más reciente.`);}}}
  else if(t==='cli'){if(typeof vistaClima!=='function')return {ok:false,avisos:['No se pudo cargar la vista del clima.']};
   climaEdo=ed||'';if(o.variable&&VARS_CLIMA[o.variable])climaVar=o.variable;else if(o.variable)avisos.push(`Variable de clima desconocida: "${o.variable}" (tmax, tmin, lluvia o prob).`);
   if(o.dia!=null&&o.dia!=='')climaDia=Math.max(0,Math.min(6,parseInt(o.dia,10)||0));}
  else if(t==='cen'){const f=o.fruta||o.cultivo;if(f){const c=elegirDe(productosCen,f);if(c)prodCen=c;else avisos.push(`No hay comparación de centrales para "${f}".`);}}
  else if(t==='exp'){const f=o.fruta||o.cultivo;if(f){const c=elegirDe(frutasExp,f,k=>EXP[k].nombre)||(frutasExp.includes(norm(f).replace(/ /g,''))?norm(f).replace(/ /g,''):null);
   if(c)frutaExp=c;else avisos.push(`No hay datos de exportación de "${f}".`);}}
 }catch(e){avisos.push('No se pudieron cargar los datos de esa vista.');}
 capa(t);
 return {ok:true,pestana:NOMBRE_PESTANA[t],estado:t==='prod'?edoSel:t==='cli'?(climaEdo||null):null,
  cultivo:t==='prod'?cultivo:t==='nac'?culNac:t==='cen'?prodCen:t==='exp'?frutaExp:null,anio:t==='prod'?anio:t==='nac'?anioNac:null,avisos,hash:location.hash};}
// Qué muestra el mapa ahora (para el asistente).
function mapaVista(){return leerHash(location.hash);}
window.mapaIr=mapaIr;window.mapaVista=mapaVista;
addEventListener('hashchange',()=>{mapaIr(leerHash(location.hash))});
mapaIr(leerHash(location.hash));
</script></body></html>
"""


def ejecutar(base: Path = BASE_DIR) -> dict[str, Any]:
    geo = base / "data/publico/geo"
    geo.mkdir(parents=True, exist_ok=True)
    mun, prod, cen, exp = municipios(base), produccion(base), centrales(base), exportacion(base)
    siap = siap_nacional(base)
    edo, pe = estados(base), produccion_estatal(base, siap)
    geo_mun, prod_mun = municipios_por_estado(base), produccion_por_estado(siap)
    con_comp = {c["producto"] for f in cen["features"] for c in f["properties"]["comparaciones"]}
    sin_comp = [v["nombre"] for v in FRUTAS.values() if v["nombre"] not in con_comp]
    salidas = [("municipios_colima.geojson", mun), ("produccion_municipal.json", prod), ("centrales.geojson", cen)]
    if edo["features"] and pe["datos"]:  # sin el marco estatal o el SIAP nacional se conserva lo ya publicado
        salidas += [("estados_mexico.json", edo), ("produccion_estatal.json", pe)]
    # Un archivo por estado con sus municipios y su producción; la página lo descarga al elegir el estado.
    por_estado = {e: {"estado": e, "nombre": NOMBRES_ESTADOS.get(e, e), "geo": geo_mun[e], **prod_mun[e]}
                  for e in sorted(set(geo_mun) & set(prod_mun))}
    if por_estado:
        (geo / "estados").mkdir(exist_ok=True)
        for e, obj in por_estado.items():
            salidas.append((f"estados/{e}.json", obj))
    for nombre, obj in salidas:
        (geo / nombre).write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    pagina = (HTML.replace("__MUN__", json.dumps(mun, ensure_ascii=False, separators=(",", ":")))
              .replace("__PROD__", json.dumps(prod, ensure_ascii=False, separators=(",", ":")))
              .replace("__CEN__", json.dumps(cen, ensure_ascii=False, separators=(",", ":")))
              .replace("__EXP__", json.dumps(exp, ensure_ascii=False, separators=(",", ":")))
              .replace("__SINCOMP__", json.dumps(sin_comp, ensure_ascii=False))
              .replace("__NOMBRES__", json.dumps({k: v["nombre"] for k, v in FRUTAS.items()}, ensure_ascii=False))
              .replace("__ESTADOS__", json.dumps(NOMBRES_ESTADOS, ensure_ascii=False))
              .replace("__SIAPFRUTA__", json.dumps({k: v["siap"] for k, v in FRUTAS.items() if v.get("siap")}, ensure_ascii=False)))
    (base / "tablero/mapa.html").write_text(pagina, encoding="utf-8")
    return {"municipios": len(mun["features"]), "cultivos": len(prod["cultivos"]), "anios": prod["anios"],
            "centrales": len(cen["features"]), "estados": sum(1 for f in edo["features"] if not f["properties"]["isla"]),
            "cultivos_estatales": len(pe["cultivos"]), "estados_con_municipios": len(por_estado), "kb_pagina": round(len(pagina.encode()) / 1024)}


def main(argv: list[str] | None = None) -> int:
    argparse.ArgumentParser(description=__doc__).parse_args(argv)
    print(json.dumps(ejecutar(), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
