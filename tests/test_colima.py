"""Pruebas de la página local de Colima (AGROCOL) con datos FIXTURE mínimos."""
from __future__ import annotations

import json
import zipfile

from src.inteligencia import colima

PRECIOS = (
    "fecha,mercado_id,mercado,producto,calidad,categoria,variante,origen,presentacion,unidad_precio,precio_frecuente_mxn_kg\n"
    "2026-12-01,80,Colima,Papaya,Primera,fruta,Papaya Maradol - Primera,Colima,Kilogramo,MXN/kg,18.0\n"
    "2026-12-01,80,Colima,Plátano,Primera,fruta,Plátano Manzano - Primera,Colima,Kilogramo,MXN/kg,48.0\n"
    "2026-12-01,80,Colima,Plátano,Primera,fruta,Plátano Pera - Primera,Colima,Kilogramo,MXN/kg,16.0\n"
    "2026-12-01,80,Colima,Plátano,Sin clasificar,fruta,Plátano Valerie - Sin clasificar,Colima,Kilogramo,MXN/kg,12.0\n"
    "2026-12-01,80,Colima,Aguacate,Primera,fruta,Aguacate Hass - Primera,Jalisco,Kilogramo,MXN/kg,52.0\n"
    "2026-12-01,140,Guadalajara,Papaya,Primera,fruta,Papaya Maradol - Primera,Colima,Kilogramo,MXN/kg,20.0\n"
)
PROD = (
    "Anio,Nommunicipio,Nomcultivo,Nomunidad,superficie_cosechada_ha,volumen_produccion,valor_produccion_mxn\n"
    "2025,Tecomán,Papaya,Tonelada,10,1000,7470000\n2025,Colima,Papaya,Tonelada,5,500,3735000\n"
    "2024,Tecomán,Papaya,Tonelada,10,900,6000000\n2023,Tecomán,Papaya,Tonelada,10,800,5000000\n"
    "2025,Tecomán,Plátano,Tonelada,10,2000,10420000\n"
)


def _base(tmp_path, con_denue=True):
    (tmp_path / "data/publico").mkdir(parents=True)
    (tmp_path / "tablero").mkdir()
    (tmp_path / colima.PRECIOS).write_text(PRECIOS, encoding="utf-8")
    (tmp_path / colima.PRODUCCION).write_text(PROD, encoding="utf-8")
    return tmp_path


def _zip_denue(tmp_path):
    csv = ("CODIGO_ACT,MUNICIPIO,PER_OCU,FECHA_ALTA\n722511,Colima,0 a 5 personas,2026-11\n722513,Manzanillo,6 a 10 personas,2020-01\n"
           "721111,Manzanillo,11 a 30 personas,2019-05\n461130,Colima,0 a 5 personas,2015-07\n311999,Colima,0 a 5 personas,2014-01\n")
    ruta = tmp_path / "denue_06.zip"
    with zipfile.ZipFile(ruta, "w") as z:
        z.writestr("conjunto_de_datos/denue_inegi_06_.csv", csv.encode("latin-1"))
    return ruta


def test_precios_central_una_fila_por_producto_y_solo_origen_colima(tmp_path):
    d, fecha = colima.precios_central_colima(_base(tmp_path))
    assert fecha == "2026-12-01"
    assert sorted(d["variante"]) == ["Papaya Maradol - Primera", "Plátano Pera - Primera"]  # más barata de primera; sin Jalisco ni otra central


def test_precio_rural_ponderado_por_volumen(tmp_path):
    prod = colima.produccion(_base(tmp_path))
    assert round(colima.precio_rural(prod, "Papaya", 2025), 2) == 7.47
    assert colima.precio_rural(prod, "Mango", 2025) is None


def test_resumen_denue_solo_conteos(tmp_path):
    r = colima.resumir_denue(_zip_denue(tmp_path))
    g = r["giros"]
    assert g["restaurantes"]["total"] == 2 and g["restaurantes"]["con_6_o_mas_personas"] == 1
    assert g["hoteles"]["por_municipio"] == {"Manzanillo": 1} and g["fruterias"]["total"] == 1
    assert "TELEFONO" not in json.dumps(r) and r["establecimientos_colima"] == 5


def test_pagina_completa_y_sin_datos_personales(tmp_path):
    base = _base(tmp_path)
    colima.ejecutar(base, denue=_zip_denue(tmp_path))
    t = (base / "tablero/colima.html").read_text(encoding="utf-8")
    assert "<title>Colima · AGROCOL</title>" in t and 'href="colima.html" aria-current=page' in t
    assert "$18.00" in t and "$7.47" in t and "42 %" in t  # papaya: 7.47 / 18
    assert "$13,890.00" in t  # liquidación de ejemplo: 1,000 kg, 5 % merma, flete 1,000, cajas 500, 10 %
    assert "Total Colima" in t and "Plátano Manzano" not in t


def test_pagina_sin_denue_no_falla(tmp_path):
    t = colima.pagina(_base(tmp_path))
    assert "Falta el resumen del DENUE" in t


def test_frutas_por_estado_incluye_todas_con_produccion_y_ordena_por_volumen(tmp_path):
    d = tmp_path / "data/publico/asistente"
    d.mkdir(parents=True)
    (d / "fruta_limon.json").write_text(json.dumps({"nombre": "Limón", "rural_estados": {"Colima": {"anio": 2025, "precio_kg": 9.8, "vol_t": 300}}}), encoding="utf-8")
    (d / "fruta_papaya.json").write_text(json.dumps({"nombre": "Papaya", "rural_estados": {"Colima": {"anio": 2025, "precio_kg": 7.5, "vol_t": 200}}}), encoding="utf-8")
    (d / "fruta_kiwi.json").write_text(json.dumps({"nombre": "Kiwi", "rural_estados": {"Jalisco": {"vol_t": 5}}}), encoding="utf-8")
    r = colima.frutas_por_estado(tmp_path)
    assert [f["clave"] for f in r["Colima"]] == ["limon", "papaya"]
    assert [f["clave"] for f in r["Jalisco"]] == ["kiwi"] and list(r) == ["Colima", "Jalisco"]
