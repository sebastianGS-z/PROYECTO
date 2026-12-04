"""Puerta de publicación: los datos y páginas generadas solo los publica la captura diaria.

    python scripts/verificar_generados.py --base origin/main

Falla (código 1) si el cambio frente a ``--base`` toca archivos que genera el pipeline (``data/publico``, Plata, Oro,
las páginas del tablero que se regeneran y las alertas). Así, unir una rama hecha en una computadora no pisa los datos
que publicó GitHub Actions con la captura del día. Para un caso excepcional y revisado se puede pasar
``--permitir`` (o la variable ``PERMITIR_GENERADOS=1``) y dejarlo dicho en el PR.
"""
from __future__ import annotations

import argparse
import fnmatch
import os
import subprocess
import sys

# Lo que escribe el pipeline y publica el commit «datos: captura diaria … [skip ci]».
GENERADOS = (
    "data/publico/*", "data/plata/*", "data/oro/*",
    "tablero/inicio.html", "tablero/admin.html", "tablero/index.html", "tablero/preguntas.html", "tablero/inteligencia.html",
    "tablero/mapa.html", "tablero/laboratorio.html", "tablero/alertas.xml",
)

# Derivados pesados (~132 MB) regenerables desde Bronce que captura_diaria.yml excluye de git add
# y pages.yml construye al vuelo antes de desplegar GitHub Pages.
DERIVADOS_PESADOS = (
    "data/plata/precios_clima.csv",
    "data/oro/panel_mensual.csv",
    "data/publico/panel_mensual_actual.csv",
    "data/publico/api/v1/panel_mensual.json",
)


def generados(rutas: list[str]) -> list[str]:
    return [r for r in rutas if any(fnmatch.fnmatch(r, p) for p in GENERADOS)]


def cambiados(base: str) -> list[str]:
    salida = subprocess.run(["git", "diff", "--name-only", f"{base}...HEAD"], check=True, capture_output=True, text=True).stdout
    return [x.strip() for x in salida.splitlines() if x.strip()]


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--base", default="origin/main", help="rama o commit contra el que se compara (por omisión origin/main)")
    ap.add_argument("--permitir", action="store_true", help="aceptar el cambio (solo con revisión explícita)")
    a = ap.parse_args(argv)
    tocados = generados(cambiados(a.base))
    if not tocados:
        print("OK: el cambio no toca archivos generados.")
        return 0
    lista = "\n".join(f"  - {r}" for r in tocados)
    if a.permitir or os.environ.get("PERMITIR_GENERADOS") == "1":
        print(f"AVISO: se permiten cambios en archivos generados:\n{lista}")
        return 0
    print(f"::error::Este cambio modifica archivos que solo publica la captura diaria:\n{lista}\n"
          "Quítelos del commit (git checkout origin/main -- <archivo>) y deje que la captura los regenere.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
