"""Datos del asistente de venta "OAIC Vende" (chat privado en tablero/asistente.html).

    python main.py asistente

Escribe JSON compactos en ``data/publico/asistente/``:

* ``base.json``: frutas y sinónimos, municipios de Colima, centrales con coordenadas, distancias aproximadas
  municipio → central, alertas y fecha de corte;
* ``fruta_<clave>.json``: precio de hoy por central, señal frente a su historia, pronóstico con rango y
  confianza, las 17 respuestas del productor, comparación de centrales, temporada y exportación;
* ``compradores.json`` (índice) y ``compradores_<estado>.json``: directorio de **empresas** compradoras de fruta del
  DENUE (INEGI) en todo el país, solo con datos que el propio DENUE publica, sin personas físicas pequeñas sin razón
  social, y marcadas "sin verificar";
* ``data/publico/geo/municipios_mexico.json``: ubicación de cada municipio del país (centro de sus establecimientos);
* ``data/publico/geo/produccion_nacional.json``: producción de cada fruta por municipio y estado (SIAP).

El asistente funciona sin servidor ni modelo de IA: todo número que muestra sale de estos archivos.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
import unicodedata
import zipfile
from pathlib import Path
from typing import Any

import pandas as pd

from config.settings import BASE_DIR
from src.inteligencia import frutas_ampliadas as amp
from src.inteligencia.catalogo import FRUTAS, fruta_de
from src.inteligencia.paises_es import NOMBRES as PAISES_ES
from src.inteligencia.paises_es import SINONIMOS as SINONIMOS_PAIS
from src.inteligencia.tendencia import tendencias

SALIDA = "data/publico/asistente"
FACTOR_CARRETERA = 1.3  # distancia en línea recta × 1.3 ≈ por carretera (aproximación declarada)

# Actividades SCIAN que compran fruta fresca. Para mayoreo de abarrotes y supermercados solo
# establecimientos grandes (51+ personas), que son los que compran por volumen.
CATEGORIAS = {
    "431130": ("mayorista", "Mayorista de frutas y verduras"),
    "115113": ("empacadora", "Empacadora / beneficio de productos agrícolas"),
    "311411": ("procesadora", "Congeladora de frutas y verduras"),
    "311421": ("procesadora", "Deshidratadora de frutas y verduras"),
    "311422": ("procesadora", "Conservas de frutas y verduras"),
    "493120": ("frio", "Almacén con refrigeración"),
    "431110": ("abarrotes", "Mayorista de abarrotes (grande)"),
    "462111": ("supermercado", "Supermercado / tienda de autoservicio (grande)"),
    "461130": ("fruteria", "Frutería con 6 o más empleados"),
}
GRANDES = ("51 a 100", "101 a 250", "251 y más")
SINONIMOS = {
    "limon": ["limon", "limón", "limones", "limon mexicano", "limon colima", "limon con semilla"],
    "papaya": ["papaya", "papayas", "maradol"],
    "platano": ["platano", "plátano", "platanos", "banana", "banano", "guineo", "macho", "dominico"],
    "mango": ["mango", "mangos", "ataulfo", "manila", "tommy", "haden"],
    "coco": ["coco", "cocos", "coco de agua"],
    "tamarindo": ["tamarindo", "tamarindos"],
    "guayaba": ["guayaba", "guayabas"],
    "aguacate": ["aguacate", "aguacates", "hass", "palta"],
    "sandia": ["sandia", "sandía", "sandias", "patilla"],
    "guanabana": ["guanabana", "guanábana", "guanabanas"],
}


def _leer(base: Path, rel: str) -> pd.DataFrame:
    p = base / rel
    return pd.read_csv(p) if p.is_file() else pd.DataFrame()


def _json(base: Path, rel: str) -> dict[str, Any]:
    p = base / rel
    return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else {}


def _km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = math.radians
    a = math.sin(r(lat2 - lat1) / 2) ** 2 + math.cos(r(lat1)) * math.cos(r(lat2)) * math.sin(r(lon2 - lon1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(a))


def _centroide(geom: dict[str, Any]) -> tuple[float, float]:
    """Centro del polígono continental más grande (las islas Revillagigedo desplazarían el promedio cientos de km)."""
    poligonos = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
    anillos = [pol[0] for pol in poligonos if pol and pol[0]]
    continentales = [a for a in anillos if sum(p[0] for p in a) / len(a) > -105.5] or anillos
    pts = max(continentales, key=len)
    return (sum(p[1] for p in pts) / len(pts), sum(p[0] for p in pts) / len(pts))


def _sin_acentos(t: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", t) if not unicodedata.combining(c)).casefold()


def _f(x: Any, d: int = 2) -> float | None:
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(v) else round(v, d)


def _txt(x: Any) -> str | None:
    return None if x is None or (isinstance(x, float) and math.isnan(x)) or not str(x).strip() else str(x).strip()


def _estado(t: Any) -> str:
    e = str(t).strip().title().replace(" De ", " de ")
    return {"Michoacán de Ocampo": "Michoacán"}.get(e, e)


def _telefono(t: Any) -> str | None:
    dig = re.sub(r"\D", "", str(t or ""))
    if dig.startswith("52") and len(dig) == 12:
        dig = dig[2:]
    return dig if len(dig) == 10 else None


def base_json(base: Path) -> dict[str, Any]:
    cen = _json(base, "data/publico/geo/centrales.geojson").get("features", [])
    mun = _json(base, "data/publico/geo/municipios_colima.geojson").get("features", [])
    centrales = [{"id": str(f["properties"]["mercado_id"]), "nombre": f["properties"]["mercado"], "ciudad": f["properties"]["ciudad"],
                  "estado": f["properties"]["estado"], "lat": round(f["geometry"]["coordinates"][1], 4),
                  "lon": round(f["geometry"]["coordinates"][0], 4),
                  **({"sniim": False, "negocios_denue": f["properties"].get("negocios_denue")} if f["properties"].get("sniim") is False else {})} for f in cen]
    municipios = []
    for f in mun:
        lat, lon = _centroide(f["geometry"])
        municipios.append({"nombre": f["properties"]["nomgeo"], "clave": _sin_acentos(f["properties"]["nomgeo"]), "lat": round(lat, 4), "lon": round(lon, 4),
                           "km": {c["id"]: round(_km(lat, lon, c["lat"], c["lon"]) * FACTOR_CARRETERA) for c in centrales}})
    alertas = _json(base, "data/publico/alertas.json")
    return {"esquema": "oaic-asistente/1", "corte": _json(base, "data/publico/preguntas_productor.json").get("corte"),
            "generado_utc": pd.Timestamp.now(tz="UTC").isoformat(timespec="seconds"),
            "frutas": [{"clave": k, "nombre": v["nombre"], "articulo": v["articulo"], "sinonimos": SINONIMOS.get(k, [k])} for k, v in FRUTAS.items()],
            "municipios": municipios, "centrales": centrales,
            # Nombres de países (y cómo los dice un productor) para entender "¿puedo mandar limón a Japón?"
            "paises": {**{re.sub(r"\s*\(.*\)", "", _sin_acentos(v)): {"iso": k, "nombre": v} for k, v in PAISES_ES.items()},
                       **{k: {"iso": v, "nombre": PAISES_ES.get(v, k)} for k, v in SINONIMOS_PAIS.items()}},
            "nota_distancias": f"Distancia en línea recta × {FACTOR_CARRETERA}: aproximación a la distancia por carretera.",
            "alertas": alertas.get("alertas", [])}


def _precios_hoy(base: Path, clave: str) -> list[dict[str, Any]]:
    p = _leer(base, "data/publico/precios_sniim_actuales.csv")
    if p.empty:
        return []
    nombre = _sin_acentos(FRUTAS[clave]["sniim"])
    p = p[p["producto"].map(lambda x: _sin_acentos(str(x)).startswith(nombre))]
    col = "precio_frecuente_presentacion" if clave == "coco" else "precio_frecuente_mxn_kg"
    p = p[p[col].notna()]
    filas = []
    for (mid, mer, var), g in p.groupby(["mercado_id", "mercado", "variante"]):
        filas.append({"central": str(mid), "nombre": mer, "variante": var, "precio": _f(g[col].median()),
                      "unidad": "MXN/pieza" if clave == "coco" else "MXN/kg", "fecha": str(g["fecha"].max()),
                      "origenes": sorted({str(o) for o in g["origen"].dropna()})[:4]})
    return sorted(filas, key=lambda x: -(x["precio"] or 0))


def fruta_json(base: Path, clave: str, cal: pd.DataFrame, sen: pd.DataFrame, pron: pd.DataFrame, plazas: pd.DataFrame,
               preg: dict[str, Any], export: dict[str, Any], aciertos: dict[str, Any], demanda: dict[str, Any],
               margen: pd.DataFrame | None = None, tendencia: dict[str, Any] | None = None) -> dict[str, Any]:
    es = lambda df: df[df["cultivo"].map(fruta_de).eq(clave)] if df is not None and not df.empty and "cultivo" in df else pd.DataFrame()  # noqa: E731
    s = es(sen)
    p = es(pron)
    pl = es(plazas)
    c = es(cal)
    if not c.empty:  # temporada de la central de referencia (Guadalajara) si existe; si no, la de más historia
        ref = c[c["mercado"].astype(str).eq("140")]
        c = ref if not ref.empty else c[c["mercado"].eq(c.groupby("mercado")["anios_observados"].sum().idxmax())]
    serie_ac = {}
    for k, v in aciertos.get("por_serie", {}).items():
        serie_ac[k] = v
    pronos = []
    for _, r in (p.sort_values("horizonte_meses") if not p.empty else p).iterrows():
        k = f"{int(float(r['variante_id']))}|{r['mercado']}|{r.get('tipo_serie', 'origen_colima')}"
        pronos.append({"mes": str(r["fecha_pronostico"]), "horizonte": int(r["horizonte_meses"]), "variante": r["variante"], "central": r["nombre_mercado"],
                       "tipo": r.get("tipo_serie"), "precio": _f(r["precio_frecuente_mxn_kg"]), "min80": _f(r["li80_mxn_kg"]), "max80": _f(r["ls80_mxn_kg"]),
                       "error_pct": _f(r.get("mape_backtest_pct"), 1), "modelo": r.get("modelo_elegido"),
                       "aciertos_rango_pct": (serie_ac.get(k) or {}).get("aciertos_rango_80_pct"),
                       "aciertos_direccion_pct": (serie_ac.get(k) or {}).get("aciertos_direccion_pct"),
                       # Regla de publicación: si el modelo no le ganó a repetir el precio del mes anterior, el precio es el actual.
                       "supera_ingenuo": (None if "supera_ingenuo" not in r or pd.isna(r["supera_ingenuo"])
                                          else str(r["supera_ingenuo"]).strip().lower() in {"true", "1"}),
                       "mejora_vs_ingenuo_pct": _f(r.get("mejora_vs_ingenuo_pct"), 1)})
    return {
        "clave": clave, "nombre": FRUTAS[clave]["nombre"], "corte": preg.get("corte"),
        "hoy": _precios_hoy(base, clave),
        # Últimos 30 días publicados por central (solo frutas con captura diaria): para "¿cómo estaba ayer?" y "¿va subiendo?".
        "diario": (tendencia or {}).get(clave, {}),
        "senales": [{"variante": r["variante"], "central": r["nombre_mercado"], "base": r.get("base"), "mes": r["ultimo_mes"], "precio": _f(r["ultimo_precio_mxn_kg"]),
                     "percentil": _f(r["percentil_historico"], 0), "meses": int(r["meses_historia"]), "lectura": r["lectura"]} for _, r in s.iterrows()],
        "pronostico": pronos,
        "centrales": [{"central": r["nombre_mercado"], "id": str(r["mercado"]), "variante": r["variante"], "referencia": r["plaza_referencia"],
                       "precio": _f(r["precio_plaza_mxn_kg"]), "precio_ref": _f(r["precio_referencia_mxn_kg"]), "diferencia": _f(r["diferencia_media_mxn_kg"]),
                       "meses": int(r["meses_pareados"]), "flete_equilibrio": _f(r["flete_equilibrio_mxn_kg"]), "confianza": r["confianza"],
                       "confianza_pct": int(r["confianza_pct"]), "hasta": r["hasta"]} for _, r in pl.iterrows()],
        "temporada": [{"mes": int(r["mes"]), "indice": _f(r["indice_estacional"], 3), "confianza": r.get("confianza_patron"),
                       "confianza_pct": _f(r.get("confianza_pct"), 0), "central": r["nombre_mercado"]}
                      for _, r in c.groupby("mes", as_index=False).first().iterrows()] if not c.empty else [],
        "respuestas": preg.get("respuestas", {}).get(clave, []),
        "exportacion": export.get("frutas", {}).get(clave, {}),
        "demanda": demanda,
        # Lo que llega al productor (SIAP, precio medio rural) frente al mayoreo: base del precio sugerido "en huerta".
        "margen": [{"anio": int(r["anio"]), "central": r["nombre_mercado"], "productor": _f(r["precio_productor_mxn_kg"]),
                    "mayorista": _f(r["precio_mayorista_mxn_kg"]), "participacion_pct": _f(r["participacion_productor_pct"], 1)}
                   for _, r in es(margen).iterrows()] if margen is not None and not margen.empty else [],
    }


def _ubicacion_municipios(partes: list[pd.DataFrame]) -> list[dict[str, Any]]:
    """Centro de cada municipio = mediana de la ubicación de sus establecimientos (DENUE). Con varias partes por estado,
    las medianas parciales se combinan ponderando por número de establecimientos (aproximación declarada)."""
    if not partes:
        return []
    t = pd.concat(partes, ignore_index=True)
    t["_w"] = t["n"]
    out = []
    for cve, g in t.groupby("cve"):
        w = g["_w"].sum()
        out.append({"cve": cve, "nombre": g["nombre"].iloc[0], "estado": g["estado"].iloc[0], "lat": round(float((g["lat"] * g["_w"]).sum() / w), 4),
                    "lon": round(float((g["lon"] * g["_w"]).sum() / w), 4), "n": int(w)})
    return sorted(out, key=lambda m: m["cve"])


def leer_denue(base: Path) -> dict[str, Any]:
    """Del DENUE (todos los estados descargados): directorio de compradores de fruta, conteo por estado y categoría
    (señal de demanda) y ubicación de cada municipio del país."""
    from scripts.capturar_denue import meta_de, zips

    lista: list[dict[str, Any]] = []
    conteo: dict[str, dict[str, int]] = {}
    partes: list[pd.DataFrame] = []
    fecha = None
    columnas = ["CLEE", "NOM_ESTAB", "RAZ_SOCIAL", "CODIGO_ACT", "PER_OCU", "TIPOCENCOM", "NOM_CENCOM", "CVE_ENT", "ENTIDAD", "CVE_MUN", "MUNICIPIO",
                "TELEFONO", "CORREOELEC", "WWW", "LATITUD", "LONGITUD"]
    for ruta in (r for _clave, rutas in sorted(zips(base / "data/bronce").items()) for r in rutas):
        z = zipfile.ZipFile(ruta)
        fecha = (meta_de(ruta).get("fecha_captura") or "")[:10] or fecha
        for n in (x for x in z.namelist() if x.startswith("conjunto_de_datos") and x.endswith(".csv")):
            todo = pd.read_csv(z.open(n), encoding="latin-1", dtype=str, low_memory=False, usecols=lambda c: c.upper() in columnas)
            todo.columns = [c.upper() for c in todo.columns]
            ubic = todo.assign(lat=pd.to_numeric(todo["LATITUD"], errors="coerce"), lon=pd.to_numeric(todo["LONGITUD"], errors="coerce")).dropna(subset=["lat", "lon"])
            ubic = ubic.assign(cve=ubic["CVE_ENT"].str.zfill(2) + ubic["CVE_MUN"].str.zfill(3))
            partes.append(ubic.groupby("cve").agg(nombre=("MUNICIPIO", "first"), estado=("ENTIDAD", "first"), lat=("lat", "median"), lon=("lon", "median"),
                                                  n=("lat", "size")).reset_index().assign(nombre=lambda d: d["nombre"].str.strip().str.title().str.replace(" De ", " de ")
                                                  .str.replace(" Del ", " del ").str.replace(" La ", " la "), estado=lambda d: d["estado"].map(_estado)))
            df = todo[todo["CODIGO_ACT"].isin(CATEGORIAS)]
            grande = df["PER_OCU"].fillna("").str.startswith(GRANDES)
            no_micro = ~df["PER_OCU"].fillna("0 a 5").str.startswith("0 a 5")
            df = df[~df["CODIGO_ACT"].isin(["431110", "462111"]) | grande]
            df = df[~df["CODIGO_ACT"].eq("461130") | no_micro.loc[df.index]]
            # Privacidad: un establecimiento muy pequeño sin razón social puede ser una persona física.
            df = df[df["RAZ_SOCIAL"].notna() | no_micro.loc[df.index]]
            for _, r in df.iterrows():
                cat, desc = CATEGORIAS[r["CODIGO_ACT"]]
                estado = _estado(r["ENTIDAD"])
                conteo.setdefault(estado, {}).setdefault(cat, 0)
                conteo[estado][cat] += 1
                tel, correo, www = _telefono(r.get("TELEFONO")), (_txt(r.get("CORREOELEC")) or "").lower() or None, (_txt(r.get("WWW")) or "").lower() or None
                if not (tel or correo or www):
                    continue
                lista.append({"id": r["CLEE"], "nombre": str(r["NOM_ESTAB"]).strip().title(), "razon": _txt(r["RAZ_SOCIAL"]),
                              "cat": cat, "actividad": desc, "personal": r["PER_OCU"], "estado": estado, "cve_ent": str(r["CVE_ENT"]).zfill(2),
                              "municipio": str(r["MUNICIPIO"]).strip().title(), "central": (_txt(r.get("TIPOCENCOM")) or "").upper() == "CENTRAL DE ABASTO",
                              "lugar": (_txt(r.get("NOM_CENCOM")) or "").title() or None,
                              "tel": tel, "correo": correo, "www": www, "lat": _f(r["LATITUD"], 4), "lon": _f(r["LONGITUD"], 4)})
    return {"empresas": lista, "por_estado": conteo, "municipios": _ubicacion_municipios(partes), "fecha_descarga": fecha}


def estados_de(municipios: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Centro de cada estado (promedio de sus municipios ponderado por establecimientos)."""
    df = pd.DataFrame(municipios)
    if df.empty:
        return []
    df["clave"] = df["cve"].str[:2]
    return [{"clave": k, "nombre": g["estado"].iloc[0], "lat": round(float((g["lat"] * g["n"]).sum() / g["n"].sum()), 3),
             "lon": round(float((g["lon"] * g["n"]).sum() / g["n"].sum()), 3)} for k, g in df.groupby("clave")]


def _siap_ultimo(base: Path) -> pd.DataFrame:
    rutas = sorted((base / "data/bronce/siap").rglob("siap__cierre-agricola-municipal-*.csv")) if (base / "data/bronce/siap").is_dir() else []
    if not rutas:
        return pd.DataFrame()
    anio = max(int(re.search(r"municipal-(\d{4})", p.name).group(1)) for p in rutas)
    ultima = sorted(p for p in rutas if f"municipal-{anio}" in p.name)[-1]
    return pd.read_csv(ultima, encoding="latin-1", low_memory=False)


def produccion_nacional(siap: pd.DataFrame, municipios: list[dict[str, Any]]) -> dict[str, Any]:
    """Producción de cada fruta por municipio y por estado en todo México (SIAP, último cierre anual)."""
    if siap.empty:
        return {"anio": None, "frutas": {}}
    ubic = {m["cve"]: m for m in municipios}
    nombres = {v["siap"]: k for k, v in FRUTAS.items()}
    s = siap[siap["Nomcultivo"].isin(nombres) & siap["Nomunidad"].eq("Tonelada")].copy()
    s["cve"] = s["Idestado"].astype(int).astype(str).str.zfill(2) + s["Idmunicipio"].astype(int).astype(str).str.zfill(3)
    frutas = {}
    for cultivo, g in s.groupby("Nomcultivo"):
        m = g.groupby(["cve", "Nomestado", "Nommunicipio"], as_index=False)[["Volumenproduccion", "Valorproduccion", "Cosechada"]].sum()
        m = m[m["Volumenproduccion"] > 0].sort_values("Volumenproduccion", ascending=False)
        e = g.groupby("Nomestado", as_index=False)[["Volumenproduccion", "Valorproduccion", "Cosechada"]].sum().sort_values("Volumenproduccion", ascending=False)
        frutas[nombres[cultivo]] = {
            "cultivo_siap": cultivo, "total_t": round(float(m["Volumenproduccion"].sum()), 1),
            "estados": [{"estado": _estado(r["Nomestado"]), "vol_t": round(float(r["Volumenproduccion"]), 1), "ha": round(float(r["Cosechada"]), 1),
                         "precio_kg": round(float(r["Valorproduccion"] / r["Volumenproduccion"] / 1000), 2)} for _, r in e.iterrows() if r["Volumenproduccion"] > 0],
            "municipios": [{"cve": r["cve"], "municipio": str(r["Nommunicipio"]).strip(), "estado": _estado(r["Nomestado"]),
                            "lat": (ubic.get(r["cve"]) or {}).get("lat"), "lon": (ubic.get(r["cve"]) or {}).get("lon"),
                            "vol_t": round(float(r["Volumenproduccion"]), 1), "precio_kg": round(float(r["Valorproduccion"] / r["Volumenproduccion"] / 1000), 2),
                            "rend_t_ha": round(float(r["Volumenproduccion"] / r["Cosechada"]), 1) if r["Cosechada"] > 0 else None} for _, r in m.iterrows()],
        }
    return {"anio": int(s["Anio"].max()) if not s.empty else None, "fuente": "SIAP · cierre agrícola municipal (precio medio rural = valor / volumen)",
            "frutas": frutas}


def tipo_cambio_reciente(base: Path) -> dict[str, Any] | None:
    """Último tipo de cambio USD→MXN capturado en Bronce (referencia diaria del Banco Central Europeo, vía Frankfurter),
    con su fecha y su fuente. Sin captura, None: el asistente no convierte con un tipo inventado."""
    mejor: tuple[str, float, str] | None = None
    for meta in (base / "data/bronce/tipo_cambio").rglob("*.meta.json") if (base / "data/bronce/tipo_cambio").is_dir() else []:
        md = json.loads(meta.read_text(encoding="utf-8")).get("metadatos_captura", {})
        if md.get("estado_captura") != "ok":
            continue
        datos = json.loads(meta.with_name(meta.name.removesuffix(".meta.json")).read_text(encoding="utf-8"))
        for fecha, v in (datos.get("rates") or {}).items():
            if "MXN" in v and (mejor is None or fecha > mejor[0]):
                mejor = (fecha, float(v["MXN"]), str(md.get("fuente_url", "")))
    if not mejor:
        return None
    return {"fecha": mejor[0], "usd_mxn": round(mejor[1], 4), "fuente": "Banco Central Europeo (tipo de referencia diario), vía Frankfurter",
            "url": mejor[2].split("?")[0]}


def ejecutar(base: Path = BASE_DIR) -> dict[str, Any]:
    out = base / SALIDA
    out.mkdir(parents=True, exist_ok=True)
    geo = base / "data/publico/geo"
    geo.mkdir(parents=True, exist_ok=True)
    escribir = lambda ruta, obj: ruta.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")  # noqa: E731
    d = leer_denue(base)
    previo = _json(base, f"{SALIDA}/compradores.json")
    fuente = "DENUE, INEGI (descarga masiva oficial). Datos públicos declarados por cada establecimiento; sin verificar por el observatorio."
    if d["empresas"]:
        por_edo: dict[str, list[dict[str, Any]]] = {}
        for x in d["empresas"]:
            por_edo.setdefault(x["cve_ent"], []).append(x)
        archivos = {}
        for clave, lista in sorted(por_edo.items()):
            escribir(out / f"compradores_{clave}.json", {"fuente": fuente, "fecha_descarga": d["fecha_descarga"], "empresas": lista})
            archivos[clave] = {"archivo": f"compradores_{clave}.json", "estado": lista[0]["estado"], "empresas": len(lista),
                               "con_telefono": sum(1 for x in lista if x["tel"])}
        indice = {"fuente": fuente, "fecha_descarga": d["fecha_descarga"], "por_estado": d["por_estado"], "categorias": {k: v[1] for k, v in CATEGORIAS.items()},
                  "archivos": archivos}
        escribir(geo / "municipios_mexico.json", {"fuente": "DENUE, INEGI: centro de los establecimientos de cada municipio", "fecha_descarga": d["fecha_descarga"],
                                                   "municipios": d["municipios"], "estados": estados_de(d["municipios"])})
    else:
        # Los ZIP del DENUE no se versionan (pesan cientos de MB): sin ellos (p. ej. en GitHub Actions) se conserva
        # lo ya publicado en vez de borrarlo.
        indice = previo
    nacional = _json(base, "data/publico/geo/municipios_mexico.json")
    b = base_json(base)
    if nacional.get("municipios"):
        b["municipios"] = [{"cve": m["cve"], "nombre": m["nombre"], "clave": _sin_acentos(m["nombre"]), "estado": m["estado"], "lat": m["lat"], "lon": m["lon"], "n": m["n"]}
                           for m in nacional["municipios"]]
        b["estados"] = nacional.get("estados", [])
    prod = produccion_nacional(_siap_ultimo(base), nacional.get("municipios", []))
    if prod["frutas"]:
        escribir(geo / "produccion_nacional.json", prod)
    preg = _json(base, "data/publico/preguntas_productor.json")
    export = _json(base, "data/publico/exportacion_resumen.json")
    aciertos = _json(base, "data/publico/aciertos_resumen.json")
    cal, sen = _leer(base, "data/publico/calendario_venta.csv"), _leer(base, "data/publico/senales_mercado.csv")
    pron, plazas = _leer(base, "data/publico/pronosticos_colima.csv"), _leer(base, "data/publico/plazas_colima.csv")
    margen = _leer(base, "data/publico/margen_productor.csv")
    tend = tendencias(base)
    archivos = (indice or {}).get("archivos", {})
    total = sum(a["empresas"] for a in archivos.values())
    b["directorio"] = {"empresas": total, "fecha_descarga": (indice or {}).get("fecha_descarga"), "fuente": fuente}
    b["tipo_cambio"] = tipo_cambio_reciente(base)
    escribir(out / "base.json", b)
    for k in FRUTAS:
        fj = fruta_json(base, k, cal, sen, pron, plazas, preg, export, aciertos, (indice or {}).get("por_estado", {}), margen, tend)
        pf = prod["frutas"].get(k) or {}
        fj["rural_estados"] = {e["estado"]: {"anio": prod["anio"], "precio_kg": e["precio_kg"], "vol_t": e["vol_t"]} for e in pf.get("estados", [])}
        escribir(out / f"fruta_{k}.json", fj)
    # Las demás frutas con datos reales (precio del día en el catálogo SNIIM o producción SIAP): ver frutas_ampliadas.
    actuales = _leer(base, "data/publico/precios_sniim_actuales.csv")
    historia = _leer(base, "data/publico/sniim_catalogo_frutas_diario.csv")
    siap_todo = amp.siap_nacional(base)
    edos, muns = amp.nombres_siap(base)
    confianza = (preg.get("respuestas", {}).get("limon") or [{}] * 17)[16]
    ampliadas = amp.con_datos(actuales, siap_todo)
    for k in ampliadas:
        escribir(out / f"fruta_{k}.json", amp.fruta_json(k, actuales, siap_todo, edos, muns, preg.get("corte"), (indice or {}).get("por_estado", {}), confianza, historia))
    b["frutas"] += [{"clave": k, "nombre": amp.AMPLIADAS[k]["nombre"], "articulo": amp.AMPLIADAS[k]["articulo"], "sinonimos": amp.AMPLIADAS[k]["sinonimos"],
                     "ingles": amp.AMPLIADAS[k]["ingles"], "ampliada": True} for k in ampliadas]
    escribir(out / "base.json", b)
    # Resumen de todo el observatorio para el asistente sobrepuesto en cada página.
    from src.inteligencia.proyecto_asistente import construir
    escribir(out / "proyecto.json", construir(base, b))
    # Tabla de precios del SNIIM (frutas y verduras de todas las centrales) para la consulta general de la IA.
    from src.inteligencia.precios_asistente import construir as construir_precios
    escribir(out / "precios.json", construir_precios(base, b.get("centrales", [])))
    if indice:
        escribir(out / "compradores.json", indice)
    return {"frutas": len(FRUTAS), "frutas_ampliadas": ampliadas, "centrales": len(b["centrales"]), "municipios": len(b["municipios"]), "estados_directorio": len(archivos),
            "compradores": total, "con_telefono": sum(a.get("con_telefono", 0) for a in archivos.values()),
            "produccion_anio": prod["anio"], "kb": {p.name: round(p.stat().st_size / 1024) for p in sorted(out.glob("*.json"))}}


def main(argv: list[str] | None = None) -> int:
    argparse.ArgumentParser(description=__doc__).parse_args(argv)
    print(json.dumps(ejecutar(), ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
