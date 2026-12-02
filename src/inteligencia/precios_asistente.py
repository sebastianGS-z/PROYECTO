"""Tabla de precios del SNIIM para el asistente (``data/publico/asistente/precios.json``).

La IA del asistente consulta esta tabla con una herramienta general (filtrar, agrupar, ordenar, calcular), así contesta
cualquier pregunta de precios: los más caros o baratos, dónde comprar más barato, dónde pagan mejor, qué subió, comparar
centrales… Todo producto del catálogo nacional del SNIIM (frutas, verduras, chiles, granos) del último día de cada central,
más la historia diaria de la fruta (para "qué subió"). Solo lo que el SNIIM publicó; sin interpolar.
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import pandas as pd

DIAS_HISTORIA = 45


def _r(x: Any) -> float | None:
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(v) else round(v, 2)


def construir(base: Path, centrales: list[dict[str, Any]]) -> dict[str, Any]:
    act = base / "data/publico/precios_sniim_actuales.csv"
    filas: list[list[Any]] = []
    if act.is_file():
        p = pd.read_csv(act, low_memory=False)
        for r in p.itertuples():
            kg = _r(r.precio_frecuente_mxn_kg)
            filas.append([str(r.fecha), str(r.mercado_id), str(r.producto).strip(), "f" if r.categoria == "fruta" else "o", kg,
                          None if kg is not None else _r(r.precio_frecuente_presentacion), None if kg is not None else str(r.presentacion)])
    # Historia de la fruta (catálogo día por día) para comparar fechas.
    hist = base / "data/publico/sniim_catalogo_frutas_diario.csv"
    if hist.is_file():
        h = pd.read_csv(hist)
        if not h.empty:
            fin = pd.to_datetime(h["fecha"]).max()
            h = h[pd.to_datetime(h["fecha"]) > fin - pd.Timedelta(days=DIAS_HISTORIA)]
            vistos = {(f[0], f[1], f[2]) for f in filas}
            for r in h.groupby(["fecha", "mercado_id", "producto"], as_index=False)["precio_frecuente_mxn_kg"].median().itertuples():
                k = (str(r.fecha), str(r.mercado_id), str(r.producto).strip())
                if k not in vistos:
                    filas.append([k[0], k[1], k[2], "f", _r(r.precio_frecuente_mxn_kg), None, None])
    return {"esquema": "oaic-precios/1", "fuente": "SNIIM · Secretaría de Economía (precio frecuente de mayoreo)",
            "campos": ["fecha", "central", "producto", "categoria (f=fruta, o=verduras y otros)", "MXN/kg", "precio por presentación", "presentación"],
            "fechas": sorted({f[0] for f in filas}),
            "centrales": {c["id"]: {"nombre": c["nombre"].split(":")[-1].strip(), "ciudad": c.get("ciudad"), "estado": c.get("estado")} for c in centrales},
            "filas": filas}
