"""Ícono, manifiesto y vista previa (Open Graph) de AGROCOL en las páginas del tablero."""
from __future__ import annotations

import json
from pathlib import Path

from config.settings import BASE_DIR
from src.inteligencia import portal


def test_cabeza_se_inyecta_una_vez_con_titulo_propio(tmp_path):
    p = tmp_path / "mapa.html"
    p.write_text("<!doctype html><html><head><title>Mapa &amp; precios · AGROCOL</title></head><body></body></html>", encoding="utf-8")
    assert portal.inyectar_cabeza(p) and portal.inyectar_cabeza(p)
    t = p.read_text(encoding="utf-8")
    assert t.count("<!--agrocol-cabeza-->") == 1 and t.count('name="description"') == 1
    assert 'og:title" content="Mapa &amp; precios · AGROCOL"' in t
    assert 'og:url" content="https://sebastiangs-z.github.io/PROYECTO/tablero/mapa.html"' in t and "marca/og.jpg" in t


def test_respeta_la_descripcion_existente(tmp_path):
    p = tmp_path / "x.html"
    p.write_text('<html><head><meta name="description" content="propia"><title>X</title></head><body></body></html>', encoding="utf-8")
    portal.inyectar_cabeza(p)
    t = p.read_text(encoding="utf-8")
    assert t.count('name="description"') == 1 and 'content="propia"' in t


def test_archivos_de_marca_y_manifiesto_existen():
    tablero = Path(BASE_DIR) / "tablero"
    m = json.loads((tablero / "manifest.webmanifest").read_text(encoding="utf-8"))
    assert m["short_name"] == "AGROCOL" and m["start_url"] == "inicio.html"
    for icono in m["icons"]:
        assert (tablero / icono["src"]).is_file()
    assert (tablero / "marca/og.jpg").is_file() and (tablero / "marca/apple-touch-icon.png").is_file()


def test_sin_conexion_guarda_archivos_que_existen():
    import re

    tablero = Path(BASE_DIR) / "tablero"
    sw = (tablero / "sw.js").read_text(encoding="utf-8")
    fijos = re.findall(r'"((?:\.\./data/publico/asistente/|asistente/|marca/)?[\w./-]+\.(?:html|js|json|svg|png|webmanifest))"', sw.split("];")[0])
    assert "inicio.html" in fijos and "colima.html" in fijos
    from src.inteligencia.colima import FRUTAS_ESTADOS

    generados = {"../" + FRUTAS_ESTADOS}  # lo escribe la captura diaria (python main.py colima)
    assert generados <= set(fijos)
    for rel in set(fijos) - generados:
        assert (tablero / rel).resolve().is_file(), rel
    for fruta in re.search(r"\.\.\.\[(.*?)\]", sw, re.S).group(1).replace('"', "").replace("\n", "").split(","):
        assert (tablero / f"../data/publico/asistente/fruta_{fruta.strip()}.json").resolve().is_file(), fruta
    assert "serviceWorker" in portal.cabeza(tablero / "colima.html")
