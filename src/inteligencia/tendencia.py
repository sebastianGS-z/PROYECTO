"""Tendencia diaria de precios (últimos 30 días) por fruta y central, con lo que ya hay en Plata.

    from src.inteligencia.tendencia import tendencias

Solo usa días que el SNIIM publicó (no rellena huecos ni fines de semana). Hoy hay serie diaria para las frutas que
se capturan a diario (limón, papaya y plátano en varias centrales); las demás solo tienen el corte mensual y el
último día del catálogo nacional, y así se declara.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

import pandas as pd

from src.inteligencia.catalogo import FRUTAS

DIAS = 30


def _plata(base: Path) -> pd.DataFrame:
    ruta = base / "data/plata/precios_clima.csv"
    if not ruta.is_file():
        return pd.DataFrame()
    d = pd.read_csv(ruta, low_memory=False, usecols=lambda c: c in {"fecha", "fuente", "cultivo", "variante", "variante_id", "mercado", "precio_frecuente_kg", "atipico"})
    d = d[d["fuente"].eq("sniim") & d["precio_frecuente_kg"].notna()].copy()
    if "atipico" in d:
        d = d[~d["atipico"].astype(str).str.lower().eq("true")]
    d["fecha"] = pd.to_datetime(d["fecha"], errors="coerce")
    d["mercado"] = pd.to_numeric(d["mercado"], errors="coerce").astype("Int64").astype(str)
    return d.dropna(subset=["fecha"])


def cambio_pct(serie: list[list[Any]], dias: int) -> float | None:
    """Cambio % entre el último precio y el último publicado hace al menos ``dias`` días (no se interpola)."""
    if len(serie) < 2:
        return None
    ultimo_f, ultimo_p = pd.Timestamp(serie[-1][0]), float(serie[-1][1])
    previos = [(pd.Timestamp(f), float(p)) for f, p in serie[:-1] if (ultimo_f - pd.Timestamp(f)).days >= dias]
    if not previos or previos[-1][1] <= 0:
        return None
    return round((ultimo_p - previos[-1][1]) / previos[-1][1] * 100, 1)


def tendencias(base: Path, dias: int = DIAS) -> dict[str, dict[str, Any]]:
    """{fruta: {mercado_id: {"variante", "serie": [[fecha, precio_kg], …], "cambio_7d_pct", "cambio_30d_pct"}}}."""
    d = _plata(base)
    if d.empty:
        return {}
    fin = d["fecha"].max()
    d = d[d["fecha"] > fin - pd.Timedelta(days=dias)]
    salida: dict[str, dict[str, Any]] = {}
    for fruta, info in FRUTAS.items():
        g = d[d["cultivo"].isin(info["claves"])]
        if g.empty:
            continue
        por_central: dict[str, Any] = {}
        for mercado, gm in g.groupby("mercado"):
            # La variedad con más días publicados en la ventana (la que el comprador ve con más frecuencia).
            var = gm.groupby("variante")["fecha"].nunique().sort_values(ascending=False)
            v = var.index[0]
            serie = (gm[gm["variante"].eq(v)].groupby("fecha")["precio_frecuente_kg"].median().sort_index())
            if len(serie) < 5 or (fin - serie.index[-1]).days > 7:  # pocos días o serie que ya no se actualiza
                continue
            puntos = [[f.strftime("%Y-%m-%d"), round(float(p), 2)] for f, p in serie.items()]
            por_central[str(mercado)] = {"variante": str(v), "dias": len(puntos), "serie": puntos,
                                         "cambio_7d_pct": cambio_pct(puntos, 7), "cambio_30d_pct": cambio_pct(puntos, 21)}
        if por_central:
            salida[fruta] = por_central
    return salida
