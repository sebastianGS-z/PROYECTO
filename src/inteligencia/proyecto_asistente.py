"""Resumen de todo el observatorio para el asistente (``data/publico/asistente/proyecto.json``).

El asistente vive sobrepuesto en todas las páginas: con este resumen puede contestar sobre la página que la persona está
viendo y sobre cualquier otra sección (producción por estado y municipio, pronósticos y aciertos, hallazgos del reporte,
frescura de cada fuente, clima, alertas). Todo sale de archivos que el pipeline ya publica; nada se calcula de más.
"""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import pandas as pd

from src.inteligencia import frutas_ampliadas as amp
from src.inteligencia.catalogo import FRUTAS

# Qué muestra cada página y qué se le puede preguntar (para "¿qué es esta gráfica?" y para mandar a la persona a la sección).
PAGINAS: dict[str, dict[str, Any]] = {
    "inicio.html": {"titulo": "Inicio", "para": "productores y compradores",
                    "muestra": "Portada: alertas del día, precios de hoy de las frutas de Colima, accesos a cada sección y al asistente."},
    "cliente.html": {"titulo": "Para compradores", "para": "compradores",
                     "muestra": "Consulta de mercado: precios mayoristas de hoy por central y producto con origen Colima, referencias mensuales y comparación entre plazas."},
    "mapa.html": {"titulo": "Mapa", "para": "todos",
                  "muestra": "Mapa de México con pestañas: producción por municipio (elija fruta y estado; el color más oscuro es más producción), "
                             "producción por estado en todo el país, centrales de abasto y sus precios, y países que compran cada fruta a México. "
                             "El año y la fruta se eligen en las listas del panel."},
    "preguntas.html": {"titulo": "Preguntas del productor", "para": "productores",
                       "muestra": "Las 17 preguntas del productor contestadas para cada fruta: próximo mes, vender o esperar, caro o barato, temporada, "
                                  "mejor central, margen, ingreso por hectárea, riesgo, competencia, producción, exportación, clima y confianza, con su nivel de confianza."},
    "inteligencia.html": {"titulo": "Reporte de inteligencia", "para": "productores, compradores y gobierno",
                          "muestra": "Hallazgos del mes: margen del productor, plazas que pagan más que Guadalajara, calendario de venta y señales de precio caro o barato."},
    "index.html": {"titulo": "Panel técnico de pronósticos", "para": "técnicos",
                   "muestra": "Series de precios mensuales, pronósticos con rango de 80 %, modelos elegidos y su error fuera de muestra (E4)."},
    "laboratorio.html": {"titulo": "Laboratorio estadístico", "para": "técnicos",
                         "muestra": "Series, experimento del extractor y análisis multivariado de las entregas E1 a E3."},
    "admin.html": {"titulo": "Operación y calidad", "para": "técnicos",
                   "muestra": "Frescura de cada fuente, capturas diarias, puerta de calidad e indicadores ISO/IEC 25012; documentación técnica."},
}


def _json(base: Path, rel: str) -> dict[str, Any]:
    p = base / rel
    return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else {}


def _r(x: Any, d: int = 2) -> float | None:
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(v) else round(v, d)


def produccion(base: Path) -> dict[str, Any]:
    """Por fruta: año, total nacional, los estados que más producen y los municipios de Colima (SIAP)."""
    nac = _json(base, "data/publico/geo/produccion_nacional.json").get("frutas", {})
    anio_nac = _json(base, "data/publico/geo/produccion_nacional.json").get("anio")
    out: dict[str, Any] = {}
    for k in FRUTAS:
        f = nac.get(k)
        if not f:
            continue
        out[k] = {"anio": anio_nac, "total_t": f.get("total_t"),
                  "estados": [{k2: e.get(k2) for k2 in ("estado", "vol_t", "ha", "precio_kg")} for e in f.get("estados", [])[:8]],
                  "colima": [{"municipio": m["municipio"], "vol_t": m["vol_t"], "precio_kg": m.get("precio_kg"), "rend_t_ha": m.get("rend_t_ha")}
                             for m in f.get("municipios", []) if m.get("estado") == "Colima"]}
    for k in amp.AMPLIADAS:
        p = _json(base, f"data/publico/asistente/fruta_{k}.json").get("produccion") or {}
        if p:
            out[k] = {"anio": p.get("anio"), "total_t": p.get("total_t"), "estados": p.get("estados", [])[:8], "colima": p.get("colima", [])}
    return out


def aciertos(base: Path) -> dict[str, Any]:
    a = _json(base, "data/publico/aciertos_resumen.json")
    series = []
    for v in (a.get("por_serie") or {}).values():
        series.append({k: v.get(k) for k in ("variante", "plaza", "modelo", "meses_evaluados", "error_medio_abs_pct", "aciertos_rango_80_pct", "aciertos_direccion_pct", "desde", "hasta") if k in v})
    return {"metodo": a.get("metodo"), "advertencia": a.get("advertencia"), "series": series[:40]}


def clima(base: Path) -> dict[str, Any]:
    p = base / "data/plata/clima_modelado.csv"
    if not p.is_file():
        return {}
    c = pd.read_csv(p, usecols=lambda x: x in {"fecha", "localidad", "tmax_c", "tmin_c", "tavg_c", "prcp_mm"})
    c["fecha"] = pd.to_datetime(c["fecha"], errors="coerce")
    c = c.dropna(subset=["fecha"]).sort_values("fecha")
    if c.empty:
        return {}
    fin = c["fecha"].max()
    u = c[c["fecha"] > fin - pd.Timedelta(days=30)]
    return {"fuente": "NOAA NCEI (resúmenes diarios); estación de Manzanillo", "localidad": str(c["localidad"].iloc[-1]), "ultimo_dato": fin.strftime("%Y-%m-%d"),
            "ultimos_30_dias": {"tmax_promedio_c": _r(u["tmax_c"].mean(), 1), "tmin_promedio_c": _r(u["tmin_c"].mean(), 1),
                                "lluvia_total_mm": _r(u["prcp_mm"].sum(min_count=1), 1), "dias_con_dato_de_lluvia": int(u["prcp_mm"].notna().sum())},
            "nota": "El observatorio solo tiene clima de una estación (Manzanillo), con unas dos semanas de rezago; no hay pronóstico del tiempo."}


def frescura(base: Path, b: dict[str, Any]) -> dict[str, Any]:
    fiab = _json(base, "calidad/reportes/fiabilidad.json")
    periodo = (fiab.get("periodos") or {}).get("desde_primera_ejecucion_en_actions") or {}
    hoy = sorted({h["fecha"] for k in FRUTAS for h in _json(base, f"data/publico/asistente/fruta_{k}.json").get("hoy", [])})
    return {"precios_sniim": hoy[-1] if hoy else None, "produccion_siap": _json(base, "data/publico/reporte_produccion_siap.json").get("anio"),
            "comercio_comtrade": _json(base, "data/publico/reporte_comercio_mundial.json").get("anio"),
            "directorio_denue": (b.get("directorio") or {}).get("fecha_descarga"), "tipo_cambio": (b.get("tipo_cambio") or {}).get("fecha"),
            "clima_noaa": clima(base).get("ultimo_dato"),
            "captura_diaria": {"disponibilidad": _r(periodo.get("disponibilidad"), 3), "desde": periodo.get("desde"), "hasta": periodo.get("hasta"),
                               "fallas": periodo.get("n_fallas")}}


def construir(base: Path, b: dict[str, Any]) -> dict[str, Any]:
    intel = _json(base, "data/publico/inteligencia.json")
    return {"esquema": "oaic-proyecto/1", "paginas": PAGINAS,
            "hallazgos": intel.get("hallazgos", [])[:12] if isinstance(intel.get("hallazgos"), list) else intel.get("hallazgos"),
            "ultimo_mes_cerrado": intel.get("ultimo_mes_cerrado"), "plaza_referencia": intel.get("plaza_referencia"),
            "produccion": produccion(base), "aciertos": aciertos(base), "clima": clima(base), "frescura": frescura(base, b),
            "centrales": [{"id": c["id"], "nombre": c["nombre"], "ciudad": c["ciudad"], "estado": c["estado"], "sniim": c.get("sniim", True)} for c in b.get("centrales", [])]}
