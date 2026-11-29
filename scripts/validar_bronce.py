"""Valida la Capa Bronce: SHA-256 de cada archivo y coherencia manifiesto ↔ archivos.

Código de salida: 0 todo íntegro · 1 hay inconsistencias · 3 no hay nada que validar (con --exigir-archivos).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

try:
    from scripts import _bootstrap  # noqa: F401
except ImportError:
    import _bootstrap  # type: ignore # noqa: F401

from almacenamiento.bronze_writer import META_SUFFIX, sha256_file, verificar_archivo
from config.settings import get_settings

# Archivos que por política NO se versionan (ver .gitignore): de ellos solo se guarda la huella (.meta.json). En una
# copia del repositorio (GitHub Actions) faltan, y eso no es un error; si el archivo sí está, se verifica su huella.
NO_VERSIONADOS = ("denue/**/*.zip",)


def _no_versionado(bronze_dir: Path, meta: Path) -> bool:
    archivo = meta.with_name(meta.name[: -len(META_SUFFIX)])
    try:
        rel = archivo.relative_to(bronze_dir)
    except ValueError:
        return False
    from fnmatch import fnmatch  # "*" de fnmatch también cruza carpetas: "denue/**/*.zip" ≈ "denue/*.zip"
    return any(fnmatch(rel.as_posix(), p.replace("**/", "")) for p in NO_VERSIONADOS) and not archivo.exists()


def validar(bronze_dir: Path, run_id: str | None = None) -> tuple[int, list[str]]:
    errores: list[str] = []
    n = 0
    for meta in sorted(bronze_dir.rglob(f"*{META_SUFFIX}")):
        if run_id and run_id not in meta.name:
            continue
        n += 1
        if _no_versionado(bronze_dir, meta):
            continue  # solo huella: el archivo pesado no se versiona
        ok, msg = verificar_archivo(meta)
        if not ok:
            errores.append(f"{meta.name}: {msg}")
    for man in sorted(bronze_dir.glob("*/manifests/manifest_*.json")):
        if run_id and run_id not in man.name:
            continue
        data = json.loads(man.read_text(encoding="utf-8"))
        raiz = man.parents[4]  # <raiz>/data/bronce/<fuente>/manifests/manifest.json -> <raiz>
        for arch in data.get("archivos", []):
            if Path(arch["ruta"]).is_absolute() or ".." in Path(arch["ruta"]).parts:
                errores.append(f"{man.name}: ruta absoluta o fuera del proyecto ({arch['ruta'][:80]}); debe ser relativa a la raíz, p. ej. data/bronce/…")
                continue
            ruta = raiz / arch["ruta"]
            if not ruta.is_file():
                errores.append(f"{man.name}: falta {arch['ruta']}")
            elif sha256_file(ruta) != arch["sha256"]:
                errores.append(f"{man.name}: hash distinto en {arch['ruta']}")
        if data.get("estado") is None:
            errores.append(f"{man.name}: sin estado final")
    return n, errores


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--run-id"); ap.add_argument("--exigir-archivos", action="store_true")
    a = ap.parse_args(argv)
    n, errores = validar(get_settings().bronze_dir, a.run_id)
    print(f"Archivos verificados: {n}")
    for e in errores:
        print(f"ERROR: {e}", file=sys.stderr)
    if errores:
        return 1
    if n == 0 and a.exigir_archivos:
        print("ERROR: no se generó ningún archivo Bronce", file=sys.stderr)
        return 3
    print("Capa Bronce íntegra.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
