"""Captura a Bronce los municipios de cada estado (INEGI, Marco Geoestadístico) para el mapa municipal de todo México.

    python main.py municipios-captura                 # solo los estados que aún no están en Bronce
    python main.py municipios-captura --estados 14 16 # forzar estos estados (p. ej. tras una nueva edición del marco)

Cada respuesta se guarda tal como llega (con su .meta.json y huella SHA-256) y queda en el manifiesto y la bitácora.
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

from almacenamiento.bronze_writer import BronzeWriter, sha256_file
from almacenamiento.manifest import Manifest, append_bitacora, new_run_id
from config.settings import get_settings
from src.tdl_e2.geoespacial import INEGIMarcoExtractor

TODOS = [f"{i:02d}" for i in range(1, 33)]


def ultimos_municipales(bronze: Path) -> dict[str, Path]:
    """Último archivo municipal íntegro (huella correcta) de cada estado."""
    hallados: dict[str, tuple[str, Path]] = {}
    for meta_p in (bronze / "inegi_marco").rglob("*.geojson.meta.json"):
        try:
            meta = json.loads(meta_p.read_text(encoding="utf-8"))["metadatos_captura"]
        except (OSError, ValueError, KeyError):
            continue
        if meta.get("tipo") != "marco-municipal":
            continue
        contenido = meta_p.with_name(meta_p.name.removesuffix(".meta.json"))
        if not contenido.is_file() or sha256_file(contenido) != meta.get("sha256"):
            continue
        clave = str(meta["cve_ent"]).zfill(2)
        orden = str(meta.get("fecha_captura", ""))
        if clave not in hallados or orden > hallados[clave][0]:
            hallados[clave] = (orden, contenido)
    return {k: v[1] for k, v in hallados.items()}


def capturar(estados: list[str] | None = None, settings=None, extractor: INEGIMarcoExtractor | None = None) -> dict:
    settings = settings or get_settings()
    pendientes = estados or [c for c in TODOS if c not in ultimos_municipales(settings.bronze_dir)]
    resultado = {"capturados": [], "fallidos": [], "ya_estaban": [c for c in TODOS if c not in pendientes]}
    if not pendientes:
        return resultado
    run_id = new_run_id()
    ext = extractor or INEGIMarcoExtractor(settings)
    writer = BronzeWriter(settings.bronze_dir)
    manifest = Manifest(run_id, ext.fuente, "municipios-captura", "local o GitHub Actions",
                        parametros={"entidades": pendientes, "producto": "Marco Geoestadístico municipal"})
    for clave in pendientes:
        try:
            cap = ext.fetch_municipios(clave)
            saved = writer.write(cap, run_id)
            manifest.add_archivo(saved.ruta, saved.sha256, cap.url, saved.bytes, base=settings.data_dir.parent)
            manifest.add_consulta({"cve_ent": clave}, "ok", cap.registros, saved.ruta.name)
            resultado["capturados"].append({"cve_ent": clave, "municipios": cap.registros})
            print(f"INEGI {clave}: {cap.registros} municipios", flush=True)
        except Exception as exc:  # un estado que falla no detiene a los demás
            manifest.add_consulta({"cve_ent": clave}, "fallida", error=f"{type(exc).__name__}: {exc}")
            resultado["fallidos"].append({"cve_ent": clave, "error": f"{type(exc).__name__}: {exc}"})
    manifest.solicitudes = ext.stats["solicitudes"]
    manifest.finalizar().save(settings.bronze_dir / ext.fuente / "manifests")
    append_bitacora(settings.bitacora_path, manifest)
    return resultado


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--estados", nargs="+", choices=TODOS, help="claves INEGI a capturar aunque ya existan")
    a = ap.parse_args(argv)
    r = capturar(a.estados)
    print(json.dumps({k: (len(v) if k == "ya_estaban" else v) for k, v in r.items()}, ensure_ascii=False))
    return 1 if r["fallidos"] else 0


if __name__ == "__main__":
    sys.exit(main())
