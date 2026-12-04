"""Pruebas de la liquidación al productor (venta directa). Cifras de ejemplo, no operaciones reales."""
from __future__ import annotations

import pytest

from src.economia import COMISION_PREDETERMINADA, liquidar, precio_minimo_comprador, precio_objetivo_productor


def test_ejemplo_del_informe():
    # 1,000 kg a 20 MXN/kg, flete 1,500 MXN, merma 5 %, comisión 10 %.
    r = liquidar(20, 1000, flete=1500, merma=5, precio_rural_kg=12)
    assert r.kg_vendibles == pytest.approx(950)
    assert r.venta == pytest.approx(19000)
    assert r.comision == pytest.approx(1900)
    assert r.pago_productor == pytest.approx(19000 - 1900 - 1500)
    assert r.pago_productor_kg == pytest.approx(15.6)
    assert r.mejora_vs_rural_pct == pytest.approx(30)
    assert r.conviene is True
    assert "Conviene" in r.lectura()


def test_comision_predeterminada_es_diez_por_ciento():
    assert COMISION_PREDETERMINADA == 0.10
    assert liquidar(10, 100).comision == pytest.approx(100)


def test_acepta_fraccion_o_porcentaje():
    a = liquidar(20, 500, merma=0.05, comision=0.08)
    b = liquidar(20, 500, merma=5, comision=8)
    assert a == b


def test_merma_cero_y_sin_referencia():
    r = liquidar(15, 200, flete=0, merma=0)
    assert r.kg_vendibles == 200 and r.pago_productor == pytest.approx(200 * 15 * 0.9)
    assert r.mejora_vs_rural_pct is None and r.conviene is None
    assert "No hay precio rural" in r.lectura()


def test_flete_mayor_que_la_venta_no_conviene():
    r = liquidar(5, 100, flete=2000)
    assert r.pago_productor < 0
    assert r.conviene is False
    assert r.lectura().startswith("No conviene")


def test_mejora_insuficiente_y_negativa():
    poca = liquidar(14, 1000, precio_rural_kg=12)  # 12.6 MXN/kg → +5 %
    assert 0 < poca.mejora_vs_rural_pct < 15 and poca.conviene is False
    assert "negociar" in poca.lectura()
    menos = liquidar(10, 1000, precio_rural_kg=12)  # 9 MXN/kg → −25 %
    assert menos.mejora_vs_rural_pct < 0 and menos.conviene is False
    assert "menos" in menos.lectura()


@pytest.mark.parametrize("kwargs", [
    {"precio_comprador_kg": 0, "kg_entregados": 10},
    {"precio_comprador_kg": -1, "kg_entregados": 10},
    {"precio_comprador_kg": 10, "kg_entregados": 0},
    {"precio_comprador_kg": "x", "kg_entregados": 10},
    {"precio_comprador_kg": float("nan"), "kg_entregados": 10},
    {"precio_comprador_kg": 10, "kg_entregados": 10, "flete": -1},
    {"precio_comprador_kg": 10, "kg_entregados": 10, "merma": 100},
    {"precio_comprador_kg": 10, "kg_entregados": 10, "comision": 1},
    {"precio_comprador_kg": 10, "kg_entregados": 10, "precio_rural_kg": 0},
    {"precio_comprador_kg": None, "kg_entregados": 10},
])
def test_rechaza_datos_invalidos(kwargs):
    with pytest.raises(ValueError):
        liquidar(**kwargs)


@pytest.mark.parametrize("kg,flete,merma,comision,otros", [(1000, 1500, 5, 10, 0), (300, 800, 0, 12, 250), (2500, 4000, 8, 8, 600)])
def test_precio_minimo_es_inverso_de_liquidar(kg, flete, merma, comision, otros):
    objetivo = 13.8
    p = precio_minimo_comprador(objetivo, kg, flete=flete, merma=merma, comision=comision, otros_costos=otros)
    r = liquidar(p, kg, flete=flete, merma=merma, comision=comision, otros_costos=otros)
    assert r.pago_productor_kg == pytest.approx(objetivo, abs=1e-3)


def test_precio_objetivo_productor():
    assert precio_objetivo_productor(10) == pytest.approx(11.5)
    assert precio_objetivo_productor(10, mejora=20) == pytest.approx(12)
    with pytest.raises(ValueError):
        precio_objetivo_productor(0)


def test_comprobante_y_dict():
    r = liquidar(20, 1000, flete=1500, merma=5, otros_costos=300, precio_rural_kg=12)
    texto = r.comprobante("Papaya maradol", "2026-12-20")
    assert texto.splitlines()[0] == "Liquidación · Papaya maradol · 2026-12-20"
    assert "Comisión del proyecto (10 %)" in texto and "Otros costos" in texto and "SIAP" in texto
    sin_otros = liquidar(20, 1000).comprobante("Plátano", "2026-12-20")
    assert "Otros costos" not in sin_otros and "SIAP" not in sin_otros
    d = r.to_dict()
    assert d["pago_productor"] == r.pago_productor and d["conviene"] == r.conviene and d["lectura"] == r.lectura()


def test_paridad_exacta_entre_python_y_js():
    import json
    import shutil
    import subprocess
    from pathlib import Path

    from config.settings import BASE_DIR

    node = shutil.which("node")
    if not node:
        pytest.skip("node no disponible en este entorno")
    casos = [
        {"precio": 20, "kg": 1000, "flete": 1500, "merma": 0.05, "comision": 0.10, "otros": 0, "rural": 12},
        {"precio": 15.5, "kg": 2500, "flete": 3200, "merma": 0.03, "comision": 0.08, "otros": 450, "rural": 11.2},
        {"precio": 5, "kg": 100, "flete": 2000, "merma": 0.0, "comision": 0.10, "otros": 0, "rural": 8},
        {"precio": 18, "kg": 400, "flete": 0, "merma": 0.0, "comision": 0.10, "otros": 0, "rural": None},
    ]
    js_path = (Path(BASE_DIR) / "tablero/asistente/liquidacion.js").resolve().as_uri()
    script = (
        f'import {{ liquidar, precioMinimoComprador }} from "{js_path}";'
        f'const casos = {json.dumps(casos)};'
        'console.log(JSON.stringify(casos.map((c) => ({'
        '  liq: liquidar(c.precio, c.kg, { flete: c.flete, merma: c.merma, comision: c.comision, otros: c.otros, rural: c.rural }),'
        '  min: precioMinimoComprador(13.8, c.kg, { flete: c.flete, merma: c.merma, comision: c.comision, otros: c.otros })'
        '}))));'
    )
    out = subprocess.run([node, "--input-type=module", "-e", script], check=True, capture_output=True, text=True).stdout
    resultados_js = json.loads(out)
    for c, js in zip(casos, resultados_js, strict=True):
        py = liquidar(c["precio"], c["kg"], flete=c["flete"], merma=c["merma"], comision=c["comision"], otros_costos=c["otros"], precio_rural_kg=c["rural"])
        assert js["liq"]["vendibles"] == pytest.approx(py.kg_vendibles, abs=1e-2)
        assert js["liq"]["venta"] == pytest.approx(py.venta, abs=1e-2)
        assert js["liq"]["comision"] == pytest.approx(py.comision, abs=1e-2)
        assert js["liq"]["pago"] == pytest.approx(py.pago_productor, abs=1e-2)
        assert js["liq"]["pagoKg"] == pytest.approx(py.pago_productor_kg, abs=1e-3)
        assert js["liq"]["conviene"] is py.conviene
        py_min = precio_minimo_comprador(13.8, c["kg"], flete=c["flete"], merma=c["merma"], comision=c["comision"], otros_costos=c["otros"])
        assert js["min"] == pytest.approx(py_min, abs=1e-3)
