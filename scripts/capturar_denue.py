"""Directorio Estadístico Nacional de Unidades Económicas (DENUE, INEGI): descarga masiva oficial a Bronce.

    python main.py denue-captura                       # los 32 estados (omite los ya descargados)
    python main.py denue-captura --estados 06 14 --forzar

Descarga el CSV oficial comprimido por estado (no requiere token; la API del DENUE sí). Extractor ético:
robots.txt (fallo cerrado), User-Agent identificable y pausa por dominio. El ZIP original se guarda en
Bronce con su SHA-256; por su tamaño **no se versiona en Git** (se conserva su ``.meta.json``). El directorio
filtrado de compradores de fruta lo arma ``python main.py asistente``.
"""
from __future__ import annotations

import argparse
import json
import sys
import zipfile
from io import BytesIO
from pathlib import Path
from typing import Any

try:
    from scripts import _bootstrap  # noqa: F401
except ImportError:
    import _bootstrap  # type: ignore # noqa: F401

from almacenamiento.bronze_writer import BronzeWriter
from almacenamiento.manifest import new_run_id
from config.settings import get_settings, setup_logging
from extractores.base import BaseExtractor, RawCapture

URL = "https://www.inegi.org.mx/contenidos/masiva/denue/denue_{clave}_csv.zip"
URL_PARTE = "https://www.inegi.org.mx/contenidos/masiva/denue/denue_{clave}_{parte}_csv.zip"  # estados grandes vienen partidos
ESTADOS = {"01": "Aguascalientes", "02": "Baja California", "03": "Baja California Sur", "04": "Campeche", "05": "Coahuila", "06": "Colima",
           "07": "Chiapas", "08": "Chihuahua", "09": "Ciudad de México", "10": "Durango", "11": "Guanajuato", "12": "Guerrero", "13": "Hidalgo",
           "14": "Jalisco", "15": "México", "16": "Michoacán", "17": "Morelos", "18": "Nayarit", "19": "Nuevo León", "20": "Oaxaca", "21": "Puebla",
           "22": "Querétaro", "23": "Quintana Roo", "24": "San Luis Potosí", "25": "Sinaloa", "26": "Sonora", "27": "Tabasco", "28": "Tamaulipas",
           "29": "Tlaxcala", "30": "Veracruz", "31": "Yucatán", "32": "Zacatecas"}


class DenueExtractor(BaseExtractor):
    fuente = "denue"

    def _captura(self, r, clave: str, parte: int | None) -> RawCapture:
        with zipfile.ZipFile(BytesIO(r.content)) as z:
            csvs = [n for n in z.namelist() if n.lower().endswith(".csv") and "diccionario" not in n.lower()]
        etiqueta = f"denue-{clave}{f'-parte{parte}' if parte else ''}-{ESTADOS.get(clave, clave)}"
        return RawCapture(fuente=self.fuente, url=r.url, contenido=r.content, formato="zip", http_status=r.status_code, registros=len(csvs), estado="ok",
                          metadatos={"etiqueta": etiqueta, "estado_clave": clave, "parte": parte, "estado": ESTADOS.get(clave, clave), "archivos_csv": csvs,
                                     "nota": "Descarga masiva oficial del DENUE (INEGI). Información pública declarada por cada unidad económica."})

    def estado(self, clave: str) -> list[RawCapture]:
        """Un ZIP por estado; si INEGI lo publica partido (p. ej. Estado de México), todas sus partes."""
        r = self.get(URL.format(clave=clave))
        if r.content.startswith(b"PK"):
            return [self._captura(r, clave, None)]
        partes = []
        for parte in range(1, 10):
            r = self.get(URL_PARTE.format(clave=clave, parte=parte))
            if not r.content.startswith(b"PK"):
                break
            partes.append(self._captura(r, clave, parte))
        if not partes:
            raise ValueError(f"INEGI no devolvió un ZIP para el estado {clave}")
        return partes


def meta_de(ruta: Path) -> dict[str, Any]:
    """Metadatos de una captura en Bronce (BronzeWriter los guarda en ``metadatos_captura``)."""
    meta = Path(str(ruta) + ".meta.json")
    crudo = json.loads(meta.read_text(encoding="utf-8")) if meta.is_file() else {}
    return {**crudo, **(crudo.get("metadatos") or {}), **(crudo.get("metadatos_captura") or {})}


def zips(bronze: Path) -> dict[str, list[Path]]:
    """Últimos ZIP capturados por estado (uno, o varias partes): {clave: [rutas]}."""
    carpeta = bronze / "denue"
    res: dict[str, dict[Any, Path]] = {}
    for p in sorted(carpeta.rglob("*.zip"), key=lambda x: x.name.rsplit("__", 1)[-1]) if carpeta.is_dir() else []:
        md = meta_de(p)
        clave = md.get("estado_clave") or p.name.split("denue-")[-1][:2]
        res.setdefault(clave, {})[md.get("parte")] = p  # la captura más reciente de cada parte gana
    return {k: [v[x] for x in sorted(v, key=lambda x: x or 0)] for k, v in res.items()}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--estados", nargs="+", default=list(ESTADOS))
    ap.add_argument("--forzar", action="store_true", help="volver a descargar estados que ya están en Bronce")
    a = ap.parse_args(argv)
    settings = get_settings()
    run_id = new_run_id()
    setup_logging(run_id, settings)
    ext, writer, salida = DenueExtractor(settings), BronzeWriter(settings.bronze_dir), {}
    ya = zips(settings.bronze_dir)
    for clave in a.estados:
        if clave in ya and not a.forzar:
            salida[clave] = {"archivo": str(ya[clave]), "omitido": "ya descargado"}
            continue
        try:
            caps = ext.estado(clave)
        except ValueError as e:  # un estado que falla no detiene a los demás
            salida[clave] = {"error": str(e)}
            continue
        salida[clave] = [{"archivo": str(writer.write(c, run_id).ruta), "mb": round(len(c.contenido) / 1e6, 1)} for c in caps]
    print(json.dumps(salida, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
