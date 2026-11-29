"""Los manifiestos de Bronce guardan rutas relativas a la raíz del proyecto y apuntan a archivos del repositorio.

Un manifiesto con rutas del disco local (/home/…/data/bronce/…) hizo fallar la captura diaria en GitHub Actions el
28 nov 2026: la validación de Bronce no encontraba esos archivos aunque sí estaban versionados.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from almacenamiento.manifest import Manifest, ruta_relativa

RAIZ = Path(__file__).resolve().parents[1]
MANIFIESTOS = sorted((RAIZ / "data/bronce").glob("*/manifests/manifest_*.json"))


def test_ruta_relativa_desde_cualquier_disco():
    assert ruta_relativa("/home/alguien/proyecto/data/bronce/siap/2025/01/x.csv") == "data/bronce/siap/2025/01/x.csv"
    assert ruta_relativa("C:/Users/x/repo/data/bronce/un_comtrade/2024/01/y.json") == "data/bronce/un_comtrade/2024/01/y.json"
    assert ruta_relativa(RAIZ / "data/bronce/sniim/z.csv") == "data/bronce/sniim/z.csv"
    assert ruta_relativa("data/bronce/a.csv") == "data/bronce/a.csv"
    with pytest.raises(ValueError):
        ruta_relativa("/tmp/fuera/del/proyecto.csv")


def test_add_archivo_sin_base_guarda_ruta_relativa(tmp_path):
    m = Manifest("RUN", "siap", "diaria")
    m.add_archivo(Path("/home/sebas/Escritorio/repo/data/bronce/siap/2025/01/a.csv"), "0" * 64, "https://x", 10)
    m.add_archivo(tmp_path / "data/bronce/siap/b.csv", "1" * 64, "https://x", 10, base=tmp_path)
    assert [a["ruta"] for a in m.archivos] == ["data/bronce/siap/2025/01/a.csv", "data/bronce/siap/b.csv"]


@pytest.mark.skipif(not MANIFIESTOS, reason="sin manifiestos de Bronce en el repositorio")
def test_manifiestos_del_repo_sin_rutas_absolutas_y_con_archivos_existentes():
    problemas = []
    for man in MANIFIESTOS:
        for a in json.loads(man.read_text(encoding="utf-8")).get("archivos", []):
            r = Path(a["ruta"])
            if r.is_absolute() or ".." in r.parts or not a["ruta"].startswith("data/bronce/"):
                problemas.append(f"{man.name}: ruta no relativa {a['ruta'][:80]}")
            elif not (RAIZ / r).is_file():
                problemas.append(f"{man.name}: no existe {a['ruta'][:80]}")
    assert problemas == [], "\n".join(problemas[:20])


def test_validar_bronce_acepta_solo_huella_de_lo_no_versionado_y_exige_lo_demas(tmp_path):
    import importlib
    vb = importlib.import_module("scripts.validar_bronce")
    meta = {"contenido_original": {"archivo": "x.zip"}, "metadatos_captura": {"sha256": "0" * 64}}
    (tmp_path / "denue/2026/11").mkdir(parents=True)
    (tmp_path / "denue/2026/11/x.zip.meta.json").write_text(json.dumps(meta), encoding="utf-8")  # el ZIP del DENUE no se versiona
    n, errores = vb.validar(tmp_path)
    assert n == 1 and errores == []
    meta["contenido_original"]["archivo"] = "y.csv"
    (tmp_path / "siap").mkdir()
    (tmp_path / "siap/y.csv.meta.json").write_text(json.dumps(meta), encoding="utf-8")  # un CSV del SIAP sí debe estar
    n, errores = vb.validar(tmp_path)
    assert n == 2 and len(errores) == 1 and "falta el archivo y.csv" in errores[0]
    man = tmp_path / "siap/manifests"; man.mkdir()
    (man / "manifest_R.json").write_text(json.dumps({"estado": "exitosa", "archivos": [{"ruta": "/home/x/data/bronce/siap/y.csv", "sha256": "0" * 64}]}), encoding="utf-8")
    assert any("ruta absoluta" in e for e in vb.validar(tmp_path)[1])
