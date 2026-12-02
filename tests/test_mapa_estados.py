"""Mapa por estado de México: islas aparte (no se pintan como productoras) y producción estatal del SIAP."""
from __future__ import annotations

import json
import shutil

import pandas as pd
import pytest
from shapely.geometry import MultiPolygon, Point, box, shape

from config.settings import BASE_DIR
from src.inteligencia import mapa

HAY_MARCO = any((BASE_DIR / "data/bronce/inegi_marco").rglob("*__marco-estatal-*.geojson"))
HAY_SIAP = any((BASE_DIR / "data/bronce/siap").rglob("siap__cierre-agricola-municipal-*.csv"))


def test_separar_islas_deja_la_tierra_firme_y_aparta_lo_chico():
    tierra, islas = mapa.separar_islas(MultiPolygon([box(0, 0, 10, 10), box(20, 0, 21, 1), box(30, 0, 30.5, 0.5)]))
    assert tierra.equals(box(0, 0, 10, 10))
    assert islas.area == pytest.approx(1.25)
    solo, nada = mapa.separar_islas(box(0, 0, 1, 1))
    assert nada is None and solo.equals(box(0, 0, 1, 1))
    # Dos partes parecidas son tierra firme las dos (no se descarta media entidad).
    ambas, nada = mapa.separar_islas(MultiPolygon([box(0, 0, 10, 10), box(20, 0, 28, 10)]))
    assert nada is None and ambas.area == pytest.approx(180)


def test_colima_sin_revillagigedo():
    """El INEGI asigna Socorro y Clarión a Tecomán (el mayor productor de limón): no deben pintarse con su producción."""
    mun = mapa.municipios(BASE_DIR)
    lon_min = min(shape(f["geometry"]).bounds[0] for f in mun["features"])
    assert len(mun["features"]) == 10 and lon_min > -105.0


@pytest.mark.skipif(not HAY_MARCO, reason="sin el Marco Geoestadístico estatal en bronce")
def test_estados_con_islas_aparte():
    edo = mapa.estados(BASE_DIR)
    tierra = {f["properties"]["cvegeo"]: f for f in edo["features"] if not f["properties"]["isla"]}
    islas = {f["properties"]["cvegeo"]: f for f in edo["features"] if f["properties"]["isla"]}
    assert len(tierra) == 32
    # Revillagigedo (06), Islas Marías (18), Guadalupe y Ángel de la Guarda (02), Tiburón (26), Cozumel (23).
    assert {"06", "18", "02", "26", "23"} <= set(islas)
    assert shape(tierra["06"]["geometry"]).bounds[0] > -105.0
    assert shape(islas["06"]["geometry"]).bounds[0] < -114.0
    assert shape(islas["23"]["geometry"]).contains(Point(-86.95, 20.42))  # Cozumel
    assert not shape(tierra["23"]["geometry"]).contains(Point(-86.95, 20.42))
    assert tierra["30"]["properties"]["nombre"] == "Veracruz" and tierra["16"]["properties"]["nombre"] == "Michoacán"


@pytest.mark.skipif(not HAY_MARCO, reason="sin el Marco Geoestadístico estatal en bronce")
def test_circulos_municipales_caen_en_tierra_firme():
    """Los círculos por municipio (centro DENUE) no deben quedar sobre una isla ni en el mar."""
    tierra = {f["properties"]["cvegeo"]: shape(f["geometry"]).buffer(0.05)  # ~5 km de tolerancia por la simplificación
              for f in mapa.estados(BASE_DIR)["features"] if not f["properties"]["isla"]}
    nac = json.loads((BASE_DIR / "data/publico/geo/produccion_nacional.json").read_text(encoding="utf-8"))
    fuera = [(m["cve"], m["municipio"]) for F in nac["frutas"].values() for m in F["municipios"]
             if m["lat"] is not None and not tierra[m["cve"][:2]].contains(Point(m["lon"], m["lat"]))]
    assert fuera == []


@pytest.mark.skipif(not HAY_SIAP, reason="sin los cierres del SIAP en bronce")
def test_produccion_estatal_cuadra_con_las_otras_fuentes():
    pe = mapa.produccion_estatal(BASE_DIR)
    assert pe["anios"][0] == "2016" and len(pe["anios"]) >= 10
    assert "Limón" in pe["cultivos"] and "Maíz grano" in pe["cultivos"]
    # Colima por año = suma de sus municipios en la tabla oro de Colima.
    oro = pd.read_csv(BASE_DIR / "data/oro/produccion_municipal_siap_colima.csv")
    oro = oro[oro["Nomunidad"].eq("Tonelada") & oro["Nomcultivo"].eq("Limón")].groupby("Anio")["volumen_produccion"].sum()
    for anio, t in oro.items():
        assert pe["datos"]["Limón"][str(int(anio))]["06"]["volumen_t"] == pytest.approx(t, abs=1)
    # Último año = lo que publica el asistente por estado.
    nac = json.loads((BASE_DIR / "data/publico/geo/produccion_nacional.json").read_text(encoding="utf-8"))
    ultimo = str(nac["anio"])
    mich = next(e for e in nac["frutas"]["limon"]["estados"] if e["estado"] == "Michoacán")
    assert pe["datos"]["Limón"][ultimo]["16"]["volumen_t"] == pytest.approx(mich["vol_t"], abs=1)
    assert sum(x["volumen_t"] for x in pe["datos"]["Limón"][ultimo].values()) == pytest.approx(nac["frutas"]["limon"]["total_t"], rel=1e-6)


def test_produccion_estatal_lee_columnas_viejas_y_cifras_con_comas(tmp_path):
    d = tmp_path / "data/bronce/siap/2016/01"
    d.mkdir(parents=True)
    (d / "siap__cierre-agricola-municipal-2016__x.csv").write_text(
        "Anio,Idestado,Nomestado,Idmunicipio,Nommunicipio,Nomunidad,Nomcultivo Sin Um,Cosechada,Volumenproduccion,Valorproduccion\n"
        '2016,6,Colima,9,Tecomán,Tonelada,Limón ,10,"1,000","5,000,000"\n'
        "2016,6,Colima,1,Armería,Tonelada,Limón,5,500,2500000\n"
        "2016,6,Colima,1,Armería,Tonelada,Maíz grano,0,0,0\n", encoding="latin-1")
    pe = mapa.produccion_estatal(tmp_path)
    x = pe["datos"]["Limón"]["2016"]["06"]
    assert x["volumen_t"] == 1500 and x["precio_rural_mxn_kg"] == 5.0 and x["cosechada_ha"] == 15
    assert "Maíz grano" not in pe["datos"]  # sin volumen no se pinta


@pytest.mark.skipif(not (HAY_MARCO and HAY_SIAP), reason="sin marco estatal o SIAP en bronce")
def test_ejecutar_publica_estados_y_la_pagina_los_usa(tmp_path):
    for rel in ("data/publico/produccion_municipal_colima.geojson", "data/oro/produccion_municipal_siap_colima.csv",
                "data/publico/mapa_mercados_sniim.geojson", "data/publico/plazas_colima.csv"):
        (tmp_path / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(BASE_DIR / rel, tmp_path / rel)
    for carpeta in ("data/bronce/inegi_marco", "data/bronce/siap"):
        shutil.copytree(BASE_DIR / carpeta, tmp_path / carpeta)
    (tmp_path / "tablero").mkdir()
    r = mapa.ejecutar(tmp_path)
    assert r["estados"] == 32 and r["cultivos_estatales"] >= 10
    geo = tmp_path / "data/publico/geo"
    edo = json.loads((geo / "estados_mexico.json").read_text(encoding="utf-8"))
    assert sum(f["properties"]["isla"] for f in edo["features"]) >= 5
    assert (geo / "estados_mexico.json").stat().st_size < 400_000 and (geo / "produccion_estatal.json").stat().st_size < 1_500_000
    pagina = (tmp_path / "tablero/mapa.html").read_text(encoding="utf-8")
    assert "estados_mexico.json" in pagina and "isla (no productora)" in pagina and '"limon": "Limón"' in pagina
    # API estable para el asistente: hash y función global.
    assert "window.mapaIr=mapaIr" in pagina and "#produccion/estado=16/cultivo=limon/anio=2025" in pagina and "clima.js" in pagina


def test_ejecutar_sin_marco_no_borra_lo_publicado(tmp_path):
    for rel in ("data/publico/produccion_municipal_colima.geojson", "data/oro/produccion_municipal_siap_colima.csv",
                "data/publico/mapa_mercados_sniim.geojson", "data/publico/plazas_colima.csv"):
        (tmp_path / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(BASE_DIR / rel, tmp_path / rel)
    (tmp_path / "tablero").mkdir()
    geo = tmp_path / "data/publico/geo"
    geo.mkdir(parents=True)
    (geo / "estados_mexico.json").write_text('{"previo":true}', encoding="utf-8")
    r = mapa.ejecutar(tmp_path)
    assert r["estados"] == 0 and json.loads((geo / "estados_mexico.json").read_text()) == {"previo": True}


# ---------------- Municipios de cualquier estado ----------------
def _fc_municipios(ent: str, n: int = 2) -> bytes:
    feats = [{"type": "Feature", "properties": {"cvegeo": f"{ent}{i:03d}", "cve_ent": ent, "cve_mun": f"{i:03d}", "nomgeo": f"Muni {i}"},
              "geometry": {"type": "Polygon", "coordinates": [[[-100 + i, 20], [-99.5 + i, 20], [-99.5 + i, 20.5], [-100 + i, 20.5], [-100 + i, 20]]]}}
             for i in range(1, n + 1)]
    return json.dumps({"type": "FeatureCollection", "features": feats}).encode()


def test_captura_municipios_guarda_valida_y_no_repite(settings, monkeypatch):
    from scripts import capturar_municipios_mexico as cm
    from src.tdl_e2.geoespacial import INEGIMarcoExtractor
    from tests.conftest import FakeResponse, FakeSession
    monkeypatch.setattr("time.sleep", lambda *_: None)
    otro = json.loads(_fc_municipios("14"))
    otro["features"][0]["properties"]["cve_ent"] = "15"  # el servicio devolvió un municipio ajeno: se rechaza
    sesion = FakeSession({"/mgem/06": [FakeResponse(200, _fc_municipios("06"), url="https://gaia.inegi.org.mx/wscatgeo/v2/geo/mgem/06")],
                          "/mgem/14": [FakeResponse(200, json.dumps(otro).encode(), url="https://gaia.inegi.org.mx/wscatgeo/v2/geo/mgem/14")]})
    ext = INEGIMarcoExtractor(settings, session=sesion)
    r = cm.capturar(["06", "14"], settings, ext)
    assert r["capturados"] == [{"cve_ent": "06", "municipios": 2}]
    assert r["fallidos"][0]["cve_ent"] == "14" and "otro estado" in r["fallidos"][0]["error"]
    ult = cm.ultimos_municipales(settings.bronze_dir)
    assert set(ult) == {"06"} and "marco-municipal-06" in ult["06"].name
    # Sin --estados solo pide lo que falta (aquí todo salvo 06), y un archivo alterado no cuenta como capturado.
    r2 = cm.capturar([], settings, INEGIMarcoExtractor(settings, session=FakeSession({})))
    assert r2["ya_estaban"] == ["06"] and len(r2["fallidos"]) == 31 and not r2["capturados"]
    ult["06"].chmod(0o644)
    ult["06"].write_bytes(b"{}")
    assert cm.ultimos_municipales(settings.bronze_dir) == {}


@pytest.mark.skipif(not (HAY_MARCO and HAY_SIAP), reason="sin marco o SIAP en bronce")
def test_municipios_de_cada_estado_cuadran_con_el_total_estatal():
    from scripts.capturar_municipios_mexico import ultimos_municipales
    if len(ultimos_municipales(BASE_DIR / "data/bronce")) < 32:
        pytest.skip("faltan municipios en Bronce: python main.py municipios-captura")
    s = mapa.siap_nacional(BASE_DIR)
    por_edo, pe = mapa.produccion_por_estado(s), mapa.produccion_estatal(BASE_DIR, s)
    assert len(por_edo) == 32
    for ent in ("06", "16", "20", "31"):
        mun = sum(v[0] for v in por_edo[ent]["datos"]["Limón"]["2025"].values())
        assert mun == pytest.approx(pe["datos"]["Limón"]["2025"][ent]["volumen_t"], abs=1)
    # Colima: igual que la vista de Colima que ya existía (tabla oro).
    prod = mapa.produccion(BASE_DIR)
    for m, x in prod["datos"]["Limón"]["2025"].items():
        assert por_edo["06"]["datos"]["Limón"]["2025"][m][0] == pytest.approx(x["volumen_t"], abs=0.1)
    geo = mapa.municipios_por_estado(BASE_DIR)
    claves = {f["properties"]["cvegeo"] for g in geo.values() for f in g["features"]}
    con_produccion = set(s.loc[s["Volumenproduccion"] > 0, "cve"])
    assert con_produccion <= claves  # todo municipio con cosecha tiene polígono
    tierra_06 = [f for f in geo["06"]["features"] if not f["properties"]["isla"]]
    islas_06 = [f for f in geo["06"]["features"] if f["properties"]["isla"]]
    assert len(tierra_06) == 10 and min(shape(f["geometry"]).bounds[0] for f in tierra_06) > -105
    assert {f["properties"]["nomgeo"] for f in islas_06} >= {"Tecomán", "Manzanillo"}
    assert max(len(json.dumps(g)) for g in geo.values()) < 1_000_000
