"""Pruebas de las frutas que el asistente reconoce además de las 10 del catálogo (datos FIXTURE y publicados)."""
from __future__ import annotations

import json

import pandas as pd

from config.settings import BASE_DIR
from src.inteligencia import frutas_ampliadas as amp
from src.inteligencia.catalogo import FRUTAS

ACTUALES = pd.DataFrame([
    {"fecha": "2026-11-25", "mercado_id": "140", "mercado": "Jalisco: Mercado de Abasto de Guadalajara", "producto": "Uva Globo", "variante": "Uva Globo - Primera",
     "origen": "Sonora", "presentacion": "Caja de 8 kg.", "precio_frecuente_mxn_kg": 50.0},
    {"fecha": "2026-11-25", "mercado_id": "140", "mercado": "Jalisco: Mercado de Abasto de Guadalajara", "producto": "Uva pasa", "variante": "Uva pasa - Primera",
     "origen": "Sonora", "presentacion": "Kilogramo", "precio_frecuente_mxn_kg": 80.0},
    {"fecha": "2026-11-25", "mercado_id": "100", "mercado": "DF: Central de Abasto de Iztapalapa DF", "producto": "Granada China", "variante": "Granada China - Primera",
     "origen": "Puebla", "presentacion": "Kilogramo", "precio_frecuente_mxn_kg": 60.0},
    {"fecha": "2026-11-25", "mercado_id": "100", "mercado": "DF: Central de Abasto de Iztapalapa DF", "producto": "Granada Roja", "variante": "Granada Roja - Primera",
     "origen": "Hidalgo", "presentacion": "Kilogramo", "precio_frecuente_mxn_kg": 35.0},
])
SIAP = pd.DataFrame([
    {"Anio": 2024, "ent": "06", "cve": "06009", "Nomcultivo": "Maracuyá", "Volumenproduccion": 100.0, "Valorproduccion": 1_000_000.0, "Cosechada": 10.0},
    {"Anio": 2025, "ent": "06", "cve": "06009", "Nomcultivo": "Maracuyá", "Volumenproduccion": 120.0, "Valorproduccion": 1_440_000.0, "Cosechada": 10.0},
    {"Anio": 2025, "ent": "12", "cve": "12001", "Nomcultivo": "Maracuyá", "Volumenproduccion": 300.0, "Valorproduccion": 3_000_000.0, "Cosechada": 30.0},
    {"Anio": 2025, "ent": "12", "cve": "12001", "Nomcultivo": "Nanche", "Volumenproduccion": 0.0, "Valorproduccion": 0.0, "Cosechada": 0.0},
])
EDOS = {"06": "Colima", "12": "Guerrero"}
MUNS = {"06009": "Tecomán", "12001": "Acapulco de Juárez"}


def test_no_choca_con_el_catalogo_y_sinonimos_unicos():
    assert not set(amp.AMPLIADAS) & set(FRUTAS)
    vistos: dict[str, str] = {}
    for k, d in amp.AMPLIADAS.items():
        for s in d["sinonimos"]:
            n = amp._sa(s)
            assert vistos.setdefault(n, k) == k, f"'{s}' es de {vistos[n]} y de {k}"


def test_precio_hoy_solo_fruta_fresca():
    uva = amp.precios_hoy(ACTUALES, "uva")
    assert [h["variante"] for h in uva] == ["Uva Globo - Primera"]  # la uva pasa no es uva fresca
    gra = amp.precios_hoy(ACTUALES, "granada")
    assert [h["variante"] for h in gra] == ["Granada Roja - Primera"]  # la granada china es otra fruta
    assert amp.precios_hoy(ACTUALES, "maracuya") == []


def test_produccion_y_respuestas_honestas():
    p = amp.produccion(SIAP, "maracuya", EDOS, MUNS)
    assert p["anio"] == 2025 and p["total_t"] == 420.0
    assert p["estados"][0]["estado"] == "Guerrero" and p["colima"][0]["municipio"] == "Tecomán"
    assert [x["anio"] for x in p["serie"]] == [2024, 2025]
    f = amp.fruta_json("maracuya", ACTUALES, SIAP, EDOS, MUNS, "2026-11", {})
    assert f["cobertura"] == {"precio_hoy": False, "historia_precio": False, "pronostico": False, "produccion": True, "exportacion": False}
    assert len(f["respuestas"]) == 17
    assert "No hay pronóstico" in f["respuestas"][0]["respuesta"]
    assert "Tecomán: 120 t" in f["respuestas"][13]["respuesta"]
    assert f["rural_estados"]["Colima"]["precio_kg"] == 12.0


def test_solo_frutas_con_datos():
    ks = amp.con_datos(ACTUALES, SIAP)
    assert "uva" in ks and "maracuya" in ks and "granada" in ks
    assert "nanche" not in ks  # volumen 0: no hay dato real
    assert "cereza" not in ks


def test_publicado_tiene_las_56_frutas():
    base = json.loads((BASE_DIR / "data/publico/asistente/base.json").read_text(encoding="utf-8"))
    claves = [f["clave"] for f in base["frutas"]]
    assert len(claves) == len(set(claves)) >= 50
    assert claves[:10] == list(FRUTAS)
    for k in claves:
        f = json.loads((BASE_DIR / f"data/publico/asistente/fruta_{k}.json").read_text(encoding="utf-8"))
        assert f["hoy"] or f.get("produccion"), k  # ninguna fruta vacía
    limon = next(f for f in base["frutas"] if f["clave"] == "limon")
    assert "lima" not in limon["sinonimos"]  # la lima es otra fruta


def test_diario_de_frutas_nuevas_con_cinco_dias_o_mas():
    dias = pd.date_range("2026-11-16", periods=8, freq="D").strftime("%Y-%m-%d")
    hist = pd.DataFrame([{"fecha": d, "mercado_id": "140", "mercado": "Gdl", "producto": "Uva Globo", "variante": "Uva Globo - Primera", "origen": "Sonora",
                          "presentacion": "Kilogramo", "precio_frecuente_mxn_kg": 40.0 + i} for i, d in enumerate(dias)])
    s = amp.diario(hist, "uva")
    assert s["140"]["dias"] == 8 and s["140"]["serie"][-1] == ["2026-11-23", 47.0] and s["140"]["cambio_7d_pct"] == 17.5
    assert amp.diario(hist.head(4), "uva") == {}  # menos de 5 días: no hay tendencia
    f = amp.fruta_json("uva", ACTUALES, SIAP, EDOS, MUNS, "2026-11", {}, historia=hist)
    assert f["cobertura"]["historia_precio"] is True
    assert "va subiendo" in f["respuestas"][1]["respuesta"]
