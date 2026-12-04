"""Puerta de publicación, tendencia diaria, regla del ingenuo y portada (con datos sintéticos)."""
from __future__ import annotations

import json
import subprocess

import pandas as pd

from scripts import verificar_generados as vg
from src.inteligencia import aciertos as ac
from src.inteligencia import portal
from src.inteligencia.tendencia import cambio_pct, tendencias


def test_generados_detecta_datos_y_paginas_pero_no_fuentes():
    rutas = ["data/publico/precios_sniim_actuales.json", "data/oro/panel_mensual.csv", "tablero/inicio.html", "tablero/alertas.xml",
             "tablero/cliente.html", "tablero/asistente/motor.js", "src/inteligencia/portal.py", "data/bronce/sniim/x.json"]
    assert vg.generados(rutas) == ["data/publico/precios_sniim_actuales.json", "data/oro/panel_mensual.csv", "tablero/inicio.html", "tablero/alertas.xml"]


def test_verificar_generados_falla_si_un_commit_toca_datos(tmp_path, monkeypatch):
    git = lambda *a: subprocess.run(["git", *a], cwd=tmp_path, check=True, capture_output=True)  # noqa: E731
    git("init", "-q", "-b", "main")
    git("config", "user.email", "t@t")
    git("config", "user.name", "t")
    (tmp_path / "src.py").write_text("x = 1\n")
    git("add", ".")
    git("commit", "-qm", "base")
    git("checkout", "-qb", "rama")
    monkeypatch.chdir(tmp_path)
    (tmp_path / "src.py").write_text("x = 2\n")
    git("commit", "-qam", "código")
    assert vg.main(["--base", "main"]) == 0
    (tmp_path / "data/publico").mkdir(parents=True)
    (tmp_path / "data/publico/a.json").write_text("{}")
    git("add", ".")
    git("commit", "-qm", "datos a mano")
    assert vg.main(["--base", "main"]) == 1
    assert vg.main(["--base", "main", "--permitir"]) == 0


def _plata(tmp_path, filas):
    d = tmp_path / "data/plata"
    d.mkdir(parents=True)
    pd.DataFrame(filas).to_csv(d / "precios_clima.csv", index=False)


def test_tendencias_serie_diaria_sin_atipicos_ni_series_viejas(tmp_path):
    fechas = pd.bdate_range("2026-11-02", "2026-11-25")
    filas = [{"fecha": f.strftime("%Y-%m-%d"), "fuente": "sniim", "cultivo": "limon", "variante": "Limón c/semilla # 5 - Primera", "mercado": 140,
              "precio_frecuente_kg": 20 + i * 0.5, "atipico": False} for i, f in enumerate(fechas)]
    filas.append({"fecha": "2026-11-24", "fuente": "sniim", "cultivo": "limon", "variante": "Limón c/semilla # 5 - Primera", "mercado": 140,
                  "precio_frecuente_kg": 999, "atipico": True})
    # Una central que dejó de publicar hace semanas no se muestra como tendencia actual.
    filas += [{"fecha": f"2026-10-{d:02d}", "fuente": "sniim", "cultivo": "limon", "variante": "Limón c/semilla # 5 - Primera", "mercado": 80,
               "precio_frecuente_kg": 15, "atipico": False} for d in range(27, 32)]
    _plata(tmp_path, filas)
    t = tendencias(tmp_path)
    assert set(t["limon"]) == {"140"}
    x = t["limon"]["140"]
    assert x["dias"] == len(fechas) and x["serie"][-1] == ["2026-11-25", round(20 + (len(fechas) - 1) * 0.5, 2)]
    assert max(p for _, p in x["serie"]) < 999
    assert x["cambio_7d_pct"] > 0


def test_cambio_pct_no_interpola():
    assert cambio_pct([["2026-11-18", 20], ["2026-11-25", 22]], 7) == 10.0
    assert cambio_pct([["2026-11-24", 20], ["2026-11-25", 22]], 7) is None


def test_contra_ingenuo_resume_cuantas_series_publican_pronostico():
    pron = pd.DataFrame([
        {"variante_id": 421, "mercado": "140", "tipo_serie": "origen_colima", "horizonte_meses": 1, "supera_ingenuo": True, "modelo_candidato": "combinacion",
         "mae_modelo_candidato_mxn_kg": 4.17, "mae_ingenuo_mxn_kg": 6.04, "mae_estacional_ingenuo_mxn_kg": 6.6, "mejora_vs_ingenuo_pct": 31.0},
        {"variante_id": 609, "mercado": "140", "tipo_serie": "origen_colima", "horizonte_meses": 1, "supera_ingenuo": False, "modelo_candidato": "holt",
         "mae_modelo_candidato_mxn_kg": 2.09, "mae_ingenuo_mxn_kg": 1.22, "mae_estacional_ingenuo_mxn_kg": 2.9, "mejora_vs_ingenuo_pct": -72.0}])
    c = ac.contra_ingenuo(pron)
    assert c["421|140|origen_colima"]["supera_ingenuo"] is True and c["609|140|origen_colima"]["supera_ingenuo"] is False
    val = pd.DataFrame([{"serie": "421|140|origen_colima", "variante": "Limón", "plaza": "GDL", "modelo": "combinacion", "mes": "2026-10",
                         "error_pct": 5.0, "dentro_rango_80": True, "direccion_correcta": True}])
    r = ac.resumen(val, pd.DataFrame(), c)
    assert r["contra_ingenuo"]["series"] == 2 and r["contra_ingenuo"]["el_modelo_gana"] == 1 and r["contra_ingenuo"]["mejora_media_pct"] == 31.0
    assert r["por_serie"]["421|140|origen_colima"]["mae_ingenuo_mxn_kg"] == 6.04


def _fruta(tmp_path, clave, **extra):
    d = tmp_path / "data/publico/asistente"
    d.mkdir(parents=True, exist_ok=True)
    F = {"clave": clave, "nombre": clave.capitalize(), "corte": "2026-10",
         "hoy": [{"central": "140", "nombre": "Jalisco: Mercado de Abasto de Guadalajara", "variante": "Papaya Maradol - Primera", "precio": 21.0, "unidad": "MXN/kg", "fecha": "2026-11-25"},
                 {"central": "261", "nombre": "Sonora: Central de Abasto de Cd. Obregón", "variante": "Papaya Maradol - Primera", "precio": 40.0, "unidad": "MXN/kg", "fecha": "2026-11-25"}],
         "senales": [], "pronostico": [], **extra}
    (d / f"fruta_{clave}.json").write_text(json.dumps(F), encoding="utf-8")
    return F


def test_portada_respeta_la_regla_del_ingenuo_y_muestra_la_fecha(tmp_path):
    F = _fruta(tmp_path, "papaya", pronostico=[{"mes": "2026-11", "horizonte": 1, "variante": "Papaya Maradol - Primera", "precio": 18.27, "min80": 12.8, "max80": 23.7,
                                                "supera_ingenuo": False}])
    t, fecha = portal.tarjeta_fruta("papaya", F)
    assert fecha == "2026-11-25"
    assert "el mejor estimado es el precio actual" in t and "18.27" not in t
    assert "$21.00" in t and "Cd. Obregón" in t
    F["pronostico"][0]["supera_ingenuo"] = True
    F["pronostico"][0]["mejora_vs_ingenuo_pct"] = 12.0
    t, _ = portal.tarjeta_fruta("papaya", F)
    assert "~$18.27" in t and "12 % menos error" in t
    # Un pronóstico para un mes que ya pasó no se presenta como vigente.
    F["pronostico"][0]["mes"] = "2026-02"
    assert "Sin pronóstico vigente" in portal.tarjeta_fruta("papaya", F)[0]


def test_portada_completa_sin_errores_y_con_documentacion_tecnica(tmp_path):
    _fruta(tmp_path, "papaya", diario={"140": {"variante": "Papaya Maradol - Primera", "dias": 3, "serie": [["2026-11-20", 20], ["2026-11-24", 20.5], ["2026-11-25", 21]],
                                               "cambio_7d_pct": 5.0, "cambio_30d_pct": None}})
    h = portal.inicio(tmp_path)
    assert 'data-fecha="2026-11-25"' in h and "Precios del miércoles 25 de noviembre" in h
    assert "▲ +5 % en la semana" in h and "<svg" in h
    assert 'id="documentacion"' in h and "index.html" in h and "laboratorio.html" in h
    nav = portal.barra("inicio.html")
    assert "laboratorio.html" not in nav and "admin.html#documentacion" in nav


def test_ingenuos_del_backtest():
    import numpy as np

    from src.tdl_e4.observatorio import BASELINES, _ajustar
    assert set(BASELINES) == {"ingenuo", "estacional_ingenuo"}
    v = np.arange(1, 25, dtype=float)  # 24 meses: 1..24
    assert _ajustar("ingenuo", v, 3).tolist() == [24.0, 24.0, 24.0]
    assert _ajustar("estacional_ingenuo", v, 3).tolist() == [13.0, 14.0, 15.0]  # mismo mes del año anterior


def test_workflows_evitan_engordar_git_y_pages_regenera_pesados():
    from pathlib import Path

    from config.settings import BASE_DIR

    captura = (Path(BASE_DIR) / ".github/workflows/captura_diaria.yml").read_text(encoding="utf-8")
    pages = (Path(BASE_DIR) / ".github/workflows/pages.yml").read_text(encoding="utf-8")
    for ruta in vg.DERIVADOS_PESADOS:
        assert f"':!{ruta}'" in captura, f"captura_diaria.yml debe excluir {ruta} del commit diario"
    assert "python main.py capas" in pages
    assert "panel_mensual_actual.csv" in pages
    assert "construir_api" in pages
