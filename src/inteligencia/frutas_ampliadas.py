"""Frutas que el asistente de venta reconoce además de las 10 del catálogo del observatorio.

"Nuestro rango de frutas" = toda fruta con datos reales en el proyecto:

* precio de mayoreo del día en el catálogo del SNIIM (``data/publico/precios_sniim_actuales.csv``, todas las centrales,
  filtrado con ``FRUIT_PREFIXES`` de ``scripts/capturar_sniim_catalogo.py``), y/o
* producción, superficie y precio medio rural del SIAP (cierres agrícolas municipales 2016 en adelante).

No se agregan frutas sin datos (la nectarina está en la lista de prefijos del SNIIM pero no tiene cotización ni producción).
De estas frutas el observatorio **no** tiene serie histórica de precios (el SNIIM día por día solo se captura para las
10 del catálogo), así que no hay pronóstico, temporada de precio ni "vender o esperar": las respuestas lo dicen claro.
Tampoco se capturó UN Comtrade para ellas.
"""
from __future__ import annotations

import math
import re
import unicodedata
from pathlib import Path
from typing import Any

import pandas as pd

# clave: nombre, artículo, productos del SNIIM (prefijo del nombre, sin acentos) y los que NO son esa fruta fresca,
# cultivos del SIAP, sinónimos (plurales, variedades, nombres regionales y como llegan por voz), palabras en inglés.
AMPLIADAS: dict[str, dict[str, Any]] = {
    "naranja": {"nombre": "Naranja", "articulo": "la naranja", "sniim": ["naranja"], "siap": ["Naranja"],
                "sinonimos": ["naranja", "naranjas", "naranja valencia", "naranja agria", "naranja dulce", "naranja de jugo", "naranja tardia", "naranjitas"],
                "ingles": ["orange", "oranges"]},
    "lima": {"nombre": "Lima", "articulo": "la lima", "sniim": ["lima"], "siap": ["Lima"],
             "sinonimos": ["lima", "limas", "lima dulce", "limas dulces", "lima chichona"], "ingles": ["sweet lime", "sweet limes"]},
    "toronja": {"nombre": "Toronja", "articulo": "la toronja", "sniim": ["toronja"], "siap": ["Toronja (pomelo)"],
                "sinonimos": ["toronja", "toronjas", "pomelo", "pomelos", "toronja roja", "toronja rosada", "toronja blanca"], "ingles": ["grapefruit", "grapefruits"]},
    "mandarina": {"nombre": "Mandarina", "articulo": "la mandarina", "sniim": ["mandarina"], "siap": ["Mandarina", "Tangerina", "Tangelo"],
                  "sinonimos": ["mandarina", "mandarinas", "tangerina", "tangerinas", "tangelo", "tangelos", "mandarina monica", "clementina", "clementinas"],
                  "ingles": ["tangerine", "tangerines", "mandarin", "mandarins"]},
    "pina": {"nombre": "Piña", "articulo": "la piña", "sniim": ["pina"], "siap": ["Piña"],
             "sinonimos": ["piña", "piñas", "pina", "pinas", "pina miel", "piña miel", "piña cayena", "ananas"], "ingles": ["pineapple", "pineapples"]},
    "melon": {"nombre": "Melón", "articulo": "el melón", "sniim": ["melon"], "siap": ["Melón"],
              "sinonimos": ["melon", "melón", "melones", "cantaloupe", "cantalupo", "melon chino", "melon gota de miel", "honeydew"], "ingles": ["melon", "melons", "cantaloupes"]},
    "manzana": {"nombre": "Manzana", "articulo": "la manzana", "sniim": ["manzana"], "siap": ["Manzana", "Perón"],
                "sinonimos": ["manzana", "manzanas", "golden", "red delicious", "starking", "peron", "perón", "manzana golden", "manzana roja"],
                "ingles": ["apple", "apples"]},
    "pera": {"nombre": "Pera", "articulo": "la pera", "sniim": ["pera"], "siap": ["Pera"],
             "sinonimos": ["pera", "peras", "pera danjou", "pera de anjou", "pera bosc", "pera mantequilla"], "ingles": ["pear", "pears"]},
    "uva": {"nombre": "Uva", "articulo": "la uva", "sniim": ["uva"], "no_sniim": ["uva pasa"], "siap": ["Uva"],
            "sinonimos": ["uva", "uvas", "uva globo", "uva thompson", "uva flame", "uva sin semilla", "uva de mesa"], "ingles": ["grape", "grapes"]},
    "fresa": {"nombre": "Fresa", "articulo": "la fresa", "sniim": ["fresa"], "siap": ["Fresa"],
              "sinonimos": ["fresa", "fresas", "fresa chandler", "frutilla", "frutillas"], "ingles": ["strawberry", "strawberries"]},
    "zarzamora": {"nombre": "Zarzamora", "articulo": "la zarzamora", "sniim": ["zarzamora"], "siap": ["Zarzamora"],
                  "sinonimos": ["zarzamora", "zarzamoras", "mora", "moras", "zarza"], "ingles": ["blackberry", "blackberries"]},
    "frambuesa": {"nombre": "Frambuesa", "articulo": "la frambuesa", "sniim": [], "siap": ["Frambuesa"],
                  "sinonimos": ["frambuesa", "frambuesas"], "ingles": ["raspberry", "raspberries"]},
    "arandano": {"nombre": "Arándano", "articulo": "el arándano", "sniim": [], "siap": ["Arándano"],
                 "sinonimos": ["arandano", "arándano", "arandanos", "arándanos", "mora azul", "moras azules", "blueberry"], "ingles": ["blueberry", "blueberries", "cranberry"]},
    "durazno": {"nombre": "Durazno", "articulo": "el durazno", "sniim": ["durazno"], "siap": ["Durazno"],
                "sinonimos": ["durazno", "duraznos", "melocoton", "melocotón", "melocotones", "prisco", "priscos", "durazno amarillo"], "ingles": ["peach", "peaches"]},
    "chabacano": {"nombre": "Chabacano", "articulo": "el chabacano", "sniim": [], "siap": ["Chabacano"],
                  "sinonimos": ["chabacano", "chabacanos", "albaricoque", "albaricoques"], "ingles": ["apricot", "apricots"]},
    "ciruela": {"nombre": "Ciruela", "articulo": "la ciruela", "sniim": ["ciruela"], "no_sniim": ["ciruela pasa"], "siap": ["Ciruela"],
                "sinonimos": ["ciruela", "ciruelas", "jocote", "jocotes", "ciruela huesuda", "ciruela del pais", "ciruela roja", "ciruela mexicana"], "ingles": ["plum", "plums"]},
    "cereza": {"nombre": "Cereza", "articulo": "la cereza", "sniim": [], "siap": ["Cereza"],
               "sinonimos": ["cereza", "cerezas"], "ingles": ["cherry", "cherries"]},
    "kiwi": {"nombre": "Kiwi", "articulo": "el kiwi", "sniim": ["kiwi"], "siap": [],
             "sinonimos": ["kiwi", "kiwis", "kiwi verde"], "ingles": ["kiwifruit"]},
    "granada": {"nombre": "Granada", "articulo": "la granada", "sniim": ["granada roja"], "siap": ["Granada"],
                "sinonimos": ["granada", "granada roja", "granadas", "granada de fruta", "granada fruta"], "ingles": ["pomegranate", "pomegranates"]},
    "higo": {"nombre": "Higo", "articulo": "el higo", "sniim": ["higo"], "siap": ["Higo"],
             "sinonimos": ["higo", "higos", "breva", "brevas"], "ingles": ["fig", "figs"]},
    "membrillo": {"nombre": "Membrillo", "articulo": "el membrillo", "sniim": ["membrillo"], "siap": ["Membrillo"],
                  "sinonimos": ["membrillo", "membrillos"], "ingles": ["quince", "quinces"]},
    "tejocote": {"nombre": "Tejocote", "articulo": "el tejocote", "sniim": ["tejocote"], "siap": ["Tejocote"],
                 "sinonimos": ["tejocote", "tejocotes"], "ingles": ["hawthorn"]},
    "tuna": {"nombre": "Tuna", "articulo": "la tuna", "sniim": ["tuna"], "siap": ["Tuna"],
             "sinonimos": ["tuna", "tunas", "tuna blanca", "tuna roja", "tuna cardona", "xoconostle", "xoconostles"], "ingles": ["prickly pear", "prickly pears", "cactus pear"]},
    "mamey": {"nombre": "Mamey", "articulo": "el mamey", "sniim": ["mamey"], "siap": ["Mamey"],
              "sinonimos": ["mamey", "mameyes", "zapote mamey"], "ingles": ["mamey sapote"]},
    "zapote": {"nombre": "Zapote", "articulo": "el zapote", "sniim": ["zapote"], "siap": ["Zapote"],
               "sinonimos": ["zapote", "zapotes", "zapote negro", "zapote prieto", "zapotes negros", "zapote blanco"], "ingles": ["black sapote"]},
    "chicozapote": {"nombre": "Chicozapote", "articulo": "el chicozapote", "sniim": [], "siap": ["Zapote chiclero"],
                    "sinonimos": ["chicozapote", "chicozapotes", "chico zapote", "zapote chico", "zapote chiclero", "chicle zapote"], "ingles": ["sapodilla", "sapodillas"]},
    "nanche": {"nombre": "Nanche", "articulo": "el nanche", "sniim": ["nanche"], "siap": ["Nanche"],
               "sinonimos": ["nanche", "nanches", "nance", "nances", "nanche amarillo"], "ingles": ["nance"]},
    "pitahaya": {"nombre": "Pitahaya", "articulo": "la pitahaya", "sniim": ["pitahaya"], "siap": ["Pitahaya"],
                 "sinonimos": ["pitahaya", "pitahayas", "pitajaya", "fruta del dragon", "dragon fruit"], "ingles": ["dragonfruit"]},
    "pitaya": {"nombre": "Pitaya", "articulo": "la pitaya", "sniim": ["pitaya"], "siap": ["Pitaya"],
               "sinonimos": ["pitaya", "pitayas", "pitaya de mayo", "pitaya agria"], "ingles": []},
    "maracuya": {"nombre": "Maracuyá", "articulo": "el maracuyá", "sniim": [], "siap": ["Maracuyá"],
                 "sinonimos": ["maracuya", "maracuyá", "maracuyas", "fruta de la pasion", "parchita"], "nota_sinonimos": "la granada china (granadilla) es otra fruta: no se cuenta aquí", "ingles": ["passion fruit", "passionfruit"]},
    "litchi": {"nombre": "Litchi", "articulo": "el litchi", "sniim": [], "siap": ["Litchi"],
               "sinonimos": ["litchi", "litchis", "lichi", "lichis", "lychee", "lichee"], "ingles": ["lychee", "lychees"]},
    "rambutan": {"nombre": "Rambután", "articulo": "el rambután", "sniim": [], "siap": ["Rambután"],
                 "sinonimos": ["rambutan", "rambután", "rambutanes", "mamon chino"], "ingles": ["rambutans"]},
    "jaca": {"nombre": "Yaca", "articulo": "la yaca", "sniim": [], "siap": ["Jaca (jackfruit)"],
             "sinonimos": ["yaca", "yacas", "jaca", "jacas", "jackfruit", "jaka", "nangka"], "ingles": ["jack fruit"]},
    "carambola": {"nombre": "Carambola", "articulo": "la carambola", "sniim": [], "siap": ["Carambolo"],
                  "sinonimos": ["carambola", "carambolas", "carambolo", "fruta estrella", "fruta de estrella"], "ingles": ["starfruit", "star fruit"]},
    "chirimoya": {"nombre": "Chirimoya", "articulo": "la chirimoya", "sniim": [], "siap": ["Chirimoya"],
                  "sinonimos": ["chirimoya", "chirimoyas"], "ingles": ["cherimoya", "custard apple"]},
    "saramuyo": {"nombre": "Saramuyo", "articulo": "el saramuyo", "sniim": [], "siap": ["Saramuyo"],
                 "sinonimos": ["saramuyo", "saramuyos", "anona", "anonas"], "ingles": ["sugar apple", "sweetsop"]},
    "datil": {"nombre": "Dátil", "articulo": "el dátil", "sniim": [], "siap": ["Dátil"],
              "sinonimos": ["datil", "dátil", "datiles", "dátiles", "datil medjool"], "ingles": ["date fruit", "dates fruit", "medjool"]},
    "maranon": {"nombre": "Marañón", "articulo": "el marañón", "sniim": [], "siap": ["Marañón"],
                "sinonimos": ["maranon", "marañon", "marañón", "maranones", "marañones", "nuez de la india", "caju"], "ingles": ["cashew apple"]},
    "mangostan": {"nombre": "Mangostán", "articulo": "el mangostán", "sniim": [], "siap": ["Mangostán"],
                  "sinonimos": ["mangostan", "mangostán", "mangostanes"], "ingles": ["mangosteen", "mangosteens"]},
    "noni": {"nombre": "Noni", "articulo": "el noni", "sniim": [], "siap": ["Noni"],
             "sinonimos": ["noni", "nonis"], "ingles": []},
    "capulin": {"nombre": "Capulín", "articulo": "el capulín", "sniim": [], "siap": ["Capulín"],
                "sinonimos": ["capulin", "capulín", "capulines"], "ingles": []},
    "caqui": {"nombre": "Caqui", "articulo": "el caqui", "sniim": [], "siap": ["Persimonio"],
              "sinonimos": ["caqui", "caquis", "persimonio", "persimonios", "kaki"], "ingles": ["persimmon", "persimmons"]},
    "nispero": {"nombre": "Níspero", "articulo": "el níspero", "sniim": [], "siap": ["Níspero"],
                "sinonimos": ["nispero", "níspero", "nisperos", "nísperos"], "ingles": ["loquat", "loquats"]},
    "caimito": {"nombre": "Caimito", "articulo": "el caimito", "sniim": [], "siap": ["Caimito"],
                "sinonimos": ["caimito", "caimitos"], "ingles": ["star apple"]},
    "guamuchil": {"nombre": "Guamúchil", "articulo": "el guamúchil", "sniim": [], "siap": ["Guamúchil"],
                  "sinonimos": ["guamuchil", "guamúchil", "guamuchiles", "guamúchiles", "pinzan", "pinzán"], "ingles": []},
    "arrayan": {"nombre": "Arrayán", "articulo": "el arrayán", "sniim": [], "siap": ["Arrayán"],
                "sinonimos": ["arrayan", "arrayán", "arrayanes"], "ingles": []},
}

PREGUNTAS = ["¿A cuánto se va a pagar {f} el próximo mes?", "¿Me conviene vender ahora o esperar un mes?", "¿Qué tanto ha acertado antes el pronóstico?",
             "¿El precio de hoy está caro o barato comparado con otros años?", "¿En qué meses suele pagarse mejor?",
             "¿A qué central de abasto me conviene mandar mi fruta?", "¿Cuánto se está pagando hoy en otras centrales del país?",
             "De lo que paga la central, ¿cuánto le llega al productor?", "¿Cómo ha cambiado lo que se le paga al productor en los últimos años?",
             "¿Cuánto deja una hectárea de este cultivo en mi municipio?", "¿Me convendría sembrar otro cultivo?",
             "¿Qué tanto puede bajar el precio de un mes a otro?", "¿De qué otros estados llega fruta a competir en Guadalajara?",
             "¿Cuánto se produce en mi municipio y a cuánto se pagó?", "¿Podría exportar? ¿A qué países y cuánto pagan?",
             "¿El calor o la lluvia mueven el precio?", "¿Por qué debería creerle a estos números?"]


def _sa(t: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", str(t)) if not unicodedata.combining(c)).casefold().strip()


def _r(x: Any, d: int = 2) -> float | None:
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(v) or math.isinf(v) else round(v, d)


def es_producto(clave: str, producto: str) -> bool:
    """¿El producto del SNIIM es esta fruta fresca? ("Uva pasa" no es uva fresca; "Granada China" es granadilla)."""
    d = AMPLIADAS[clave]
    p = _sa(producto)
    if any(p.startswith(x) for x in d.get("no_sniim", [])):
        return False
    return any(p == x or p.startswith(x + " ") for x in d["sniim"])


def precios_hoy(actuales: pd.DataFrame, clave: str) -> list[dict[str, Any]]:
    """Cotización del día por central (mediana por variante), en MXN/kg; como el resto del asistente."""
    if actuales.empty or not AMPLIADAS[clave]["sniim"]:
        return []
    p = actuales[actuales["producto"].map(lambda x: es_producto(clave, x)) & actuales["precio_frecuente_mxn_kg"].notna()]
    filas = []
    for (mid, mer, var), g in p.groupby(["mercado_id", "mercado", "variante"]):
        filas.append({"central": str(mid), "nombre": mer, "variante": var, "precio": _r(g["precio_frecuente_mxn_kg"].median()), "unidad": "MXN/kg",
                      "fecha": str(g["fecha"].max()), "presentacion": str(g["presentacion"].iloc[0]),
                      "origenes": sorted({str(o) for o in g["origen"].dropna()})[:4]})
    return sorted(filas, key=lambda x: -(x["precio"] or 0))


def _estado(t: Any) -> str:
    e = str(t).strip().title().replace(" De ", " de ")
    return {"Michoacán de Ocampo": "Michoacán", "Coahuila de Zaragoza": "Coahuila", "Veracruz de Ignacio de la Llave": "Veracruz"}.get(e, e)


def produccion(siap: pd.DataFrame, clave: str, estados: dict[str, str], municipios: dict[str, str]) -> dict[str, Any]:
    """Producción SIAP de la fruta: último año por estado y municipio, y serie anual nacional del precio medio rural."""
    nombres = AMPLIADAS[clave]["siap"]
    s = siap[siap["Nomcultivo"].isin(nombres)] if not siap.empty and nombres else pd.DataFrame()
    s = s[s["Volumenproduccion"] > 0] if not s.empty else s
    if s.empty:
        return {}
    anio = int(s["Anio"].max())
    u = s[s["Anio"].eq(anio)]
    e = u.groupby("ent", as_index=False)[["Volumenproduccion", "Valorproduccion", "Cosechada"]].sum().sort_values("Volumenproduccion", ascending=False)
    m = u.groupby("cve", as_index=False)[["Volumenproduccion", "Valorproduccion", "Cosechada"]].sum().sort_values("Volumenproduccion", ascending=False)
    serie = s.groupby("Anio")[["Volumenproduccion", "Valorproduccion", "Cosechada"]].sum()
    fila = lambda r: {"vol_t": round(float(r.Volumenproduccion), 1), "ha": round(float(r.Cosechada), 1),  # noqa: E731
                      "precio_kg": _r(r.Valorproduccion / r.Volumenproduccion / 1000), "rend_t_ha": _r(r.Volumenproduccion / r.Cosechada, 1) if r.Cosechada > 0 else None}
    return {"anio": anio, "total_t": round(float(u["Volumenproduccion"].sum()), 1), "ha": round(float(u["Cosechada"].sum()), 1),
            "precio_kg": _r(u["Valorproduccion"].sum() / u["Volumenproduccion"].sum() / 1000),
            "estados": [{"estado": _estado(estados.get(r.ent, r.ent)), **fila(r)} for r in e.itertuples()],
            "colima": [{"municipio": municipios.get(r.cve, r.cve), **fila(r)} for r in m[m["cve"].str.startswith("06")].itertuples()],
            "municipios_top": [{"municipio": municipios.get(r.cve, r.cve), "estado": _estado(estados.get(r.cve[:2], r.cve[:2])), **fila(r)} for r in m.head(10).itertuples()],
            "serie": [{"anio": int(a), "vol_t": round(float(r.Volumenproduccion), 1), "precio_kg": _r(r.Valorproduccion / r.Volumenproduccion / 1000)}
                      for a, r in serie.iterrows() if r.Volumenproduccion > 0]}


def _q(i: int, f: str, respuesta: str, confianza: str = "no aplica", pct: int | None = None, fuente: str = "—", actualizado: str = "—",
       accion: str = "", motivo: str = "", veredicto: str | None = None) -> dict[str, Any]:
    return {"pregunta": PREGUNTAS[i].format(f=f), "respuesta": respuesta, "confianza": confianza, "confianza_pct": pct, "motivo": motivo, "accion": accion,
            "fuente": fuente, "actualizado": actualizado, "veredicto": veredicto or respuesta.split(". ")[0].rstrip(".") + "."}


def _tendencia_txt(serie: dict[str, Any] | None) -> str:
    """Lo que dice la serie diaria (si ya hay 5 días o más): el cambio de la última semana en la central con más días."""
    if not serie:
        return ""
    mid, s = max(serie.items(), key=lambda kv: kv[1]["dias"])
    c = s.get("cambio_7d_pct")
    if c is None:
        return ""
    rumbo = "va subiendo" if c >= 3 else "va bajando" if c <= -3 else "se mantiene estable"
    return (f" Lo que sí se ve en los últimos {s['dias']} días publicados ({s['variante']}): {rumbo} ({c:+.0f} % frente a hace una semana). "
            "No es un pronóstico: si va bajando y su fruta no aguanta, conviene vender pronto.")


def respuestas(clave: str, hoy: list[dict[str, Any]], prod: dict[str, Any], confianza: dict[str, Any] | None = None,
               serie: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Las 17 respuestas del productor, honestas: lo que hay (precio de hoy, SIAP) y lo que no (historia, pronóstico)."""
    d = AMPLIADAS[clave]
    art = d["articulo"]
    nom = d["nombre"].lower()
    de = art.replace("el ", "del ", 1) if art.startswith("el ") else f"de {art}"
    sin_hist = f"el observatorio no tiene historia de precios de mayoreo {de} (el SNIIM día por día solo se guarda para las 10 frutas principales de Colima)"
    hoy_txt = "solo el precio de hoy del catálogo del SNIIM" if hoy else "solo la producción del SIAP: el SNIIM no la cotiza en ninguna central"
    rural = prod.get("serie", [])
    out = [
        _q(0, art, f"No hay pronóstico: {sin_hist}; de esta fruta tengo {hoy_txt}.", motivo="sin serie histórica de precios", accion="Use el precio de hoy y compare centrales."),
        _q(1, art, f"No hay pronóstico para decir si conviene esperar: {sin_hist}.{_tendencia_txt(serie)}", motivo="sin serie histórica de precios",
           accion="Si su fruta no aguanta, venda; si aguanta, pregunte el precio de hoy unos días seguidos y compare."),
        _q(2, art, f"No hay pronóstico de {nom}, así que no hay aciertos que medir.", motivo="sin pronóstico"),
        _q(3, art, f"No puedo decir si está caro o barato frente a otros años: {sin_hist}.", motivo="sin serie histórica de precios",
           accion="Compare el precio de hoy entre centrales y contra el precio medio rural del SIAP."),
        _q(4, art, f"No tengo los meses que mejor pagan {art}: {sin_hist}.", motivo="sin serie mensual de precios"),
    ]
    if hoy:
        top = hoy[0]
        out.append(_q(5, art, f"Hoy la que mejor paga {art} es {top['nombre'].split(':')[-1].strip()} con **{top['precio']:.2f} MXN/kg** ({top['variante']}). "
                              "Solo hay precio de hoy, no comparación de varios meses: compare el flete antes de mandar lejos.", "baja", 40, "SNIIM · catálogo del día",
                      top["fecha"], "Compare el flete y la merma contra la central más cercana.", "un solo día de cotización"))
        lista = "; ".join(f"{h['nombre'].split(':')[-1].strip()}: {h['precio']:.2f}" for h in hoy[:8])
        out.append(_q(6, art, f"Precios de hoy ({hoy[0]['fecha']}, MXN/kg): {lista}.", "alta", 90, "SNIIM · catálogo del día", hoy[0]["fecha"],
                      "Pida la cotización de su central más cercana.", "cotización oficial del día"))
    else:
        out.append(_q(5, art, f"No hay cotización de {nom} hoy en las centrales del SNIIM: no puedo decir a cuál mandarla.", motivo="sin precio de mayoreo"))
        out.append(_q(6, art, f"El SNIIM no publicó precio de {nom} en ninguna central.", motivo="sin precio de mayoreo"))
    if hoy and prod.get("precio_kg"):
        med = float(pd.Series([h["precio"] for h in hoy if h["precio"]]).median())
        part = prod["precio_kg"] / med * 100 if med else None
        out.append(_q(7, art, f"En {prod['anio']} el productor recibió en promedio **{prod['precio_kg']:.2f} MXN/kg** en el país (SIAP, precio medio rural) y hoy la mediana de "
                              f"las centrales es {med:.2f} MXN/kg: al productor le llega cerca del **{part:.0f} %**. Son años distintos: tómelo como orden de magnitud.",
                      "baja", 35, "SIAP · SNIIM", str(prod["anio"]), "Úselo para ver si una oferta en huerta está en línea.", "precio rural anual contra un solo día de mayoreo"))
    else:
        out.append(_q(7, art, f"No puedo calcular cuánto le llega al productor de {nom}: falta " + ("el precio rural del SIAP." if hoy else "el precio de mayoreo."),
                      motivo="falta una de las dos fuentes"))
    if len(rural) >= 2:
        ini, fin = rural[0], rural[-1]
        cambio = (fin["precio_kg"] / ini["precio_kg"] - 1) * 100 if ini["precio_kg"] else 0
        txt = ", ".join(f"{r['anio']}: {r['precio_kg']:.2f}" for r in rural)
        out.append(_q(8, art, f"Precio medio rural nacional (MXN/kg, SIAP): {txt}. De {ini['anio']} a {fin['anio']} cambió **{cambio:+.0f} %** (sin descontar inflación).",
                      "alta", 75, "SIAP · cierres agrícolas", str(fin["anio"]), "Compare su precio de venta de cada año con esta serie.", "estadística oficial anual"))
    else:
        out.append(_q(8, art, f"No hay serie del precio al productor de {nom} en el SIAP.", motivo="sin datos SIAP"))
    col = prod.get("colima", [])
    if col:
        partes = "; ".join(f"{m['municipio']}: ${m['precio_kg'] * m['rend_t_ha'] * 1000:,.0f}/ha ({m['rend_t_ha']} t/ha)" for m in col if m.get("rend_t_ha") and m.get("precio_kg"))
        out.append(_q(9, art, f"En {prod['anio']}, por municipio de Colima (ingreso **bruto** = rendimiento × precio rural): {partes}. No descuenta costos.",
                      "media", 60, "SIAP", str(prod["anio"]), "Reste sus costos para saber la ganancia.", "estadística oficial; sin costos"))
    elif prod.get("estados"):
        e0 = prod["estados"][0]
        ing = f"${e0['precio_kg'] * e0['rend_t_ha'] * 1000:,.0f}/ha" if e0.get("rend_t_ha") and e0.get("precio_kg") else "sin dato"
        out.append(_q(9, art, f"En Colima el SIAP no reporta {nom}. En {e0['estado']}, el estado que más produce, una hectárea dejó en {prod['anio']} unos **{ing}** de ingreso bruto "
                              f"({e0['rend_t_ha']} t/ha a {e0['precio_kg']:.2f} MXN/kg). No descuenta costos.", "media", 55, "SIAP", str(prod["anio"]),
                      "Antes de sembrar, consulte a un técnico: el clima de Colima puede no ser el adecuado.", "otro estado; sin costos",
                      veredicto=f"En Colima no se registra {nom}; en {e0['estado']} una hectárea dejó unos {ing} de ingreso bruto en {prod['anio']}."))
    else:
        out.append(_q(9, art, f"No hay datos de producción de {nom} en el SIAP.", motivo="sin datos SIAP"))
    out.append(_q(10, art, f"No tengo comparación de cultivos para {nom}.", motivo="fuera del alcance de los datos"))
    out.append(_q(11, art, f"No sé cuánto puede bajar de un mes a otro: {sin_hist}.", motivo="sin serie mensual"))
    if prod.get("estados"):
        tot = prod["total_t"] or 1
        txt = ", ".join(f"{e['estado']} {e['vol_t'] / tot * 100:.0f} %" for e in prod["estados"][:5])
        out.append(_q(12, art, f"Quién produce {art} en México ({prod['anio']}, SIAP): {txt}. Es producción, no lo que llega a cada central.", "media", 60, "SIAP",
                      str(prod["anio"]), "Si otro estado domina, compita por calidad o por calendario.", "producción por estado"))
    else:
        out.append(_q(12, art, f"No hay datos de producción de {nom} por estado.", motivo="sin datos SIAP"))
    if col:
        txt = "; ".join(f"{m['municipio']}: {m['vol_t']:,.0f} t a {m['precio_kg']:.2f} MXN/kg" for m in col)
        out.append(_q(13, art, f"Cierre agrícola {prod['anio']} en Colima: {txt}. Total Colima: {sum(m['vol_t'] for m in col):,.0f} t.", "alta", 95, "SIAP", str(prod["anio"]),
                      "Compare su rendimiento con el promedio de su municipio.", "estadística oficial anual"))
    elif prod.get("estados"):
        txt = "; ".join(f"{e['estado']}: {e['vol_t']:,.0f} t" for e in prod["estados"][:5])
        out.append(_q(13, art, f"En Colima el SIAP no reporta producción de {nom} en {prod['anio']}. En el país: {prod['total_t']:,.0f} t; los que más producen: {txt}.",
                      "alta", 90, "SIAP", str(prod["anio"]), "", "estadística oficial anual",
                      veredicto=f"En Colima no se registra {nom}; en el país se produjeron {prod['total_t']:,.0f} t en {prod['anio']}, sobre todo en {prod['estados'][0]['estado']}."))
    else:
        out.append(_q(13, art, f"El SIAP no reporta producción de {nom} en México: lo que llega a las centrales es de importación o de huertos sin registro.",
                      "media", 60, "SIAP", motivo="sin registro de producción"))
    out.append(_q(14, art, f"Todavía no tengo datos de exportación de {nom} (UN Comtrade solo se capturó para las 10 frutas principales).", motivo="sin datos de comercio exterior",
                  accion="Para exportar, consulte requisitos con SENASICA y su asociación de productores."))
    out.append(_q(15, art, f"No hay análisis de clima para {nom}: falta la serie de precios.", motivo="sin serie de precios"))
    conf = (confianza or {}).get("respuesta") or ("Vienen de fuentes oficiales: el precio de hoy del SNIIM (Secretaría de Economía) y la producción del SIAP (Agricultura). "
                                                  "Cada cifra se puede rastrear al archivo original.")
    out.append(_q(16, art, conf, "alta", 90, "SNIIM · SIAP", accion="Si una respuesta dice confianza baja, úsela como pista."))
    return out


def diario(historia: pd.DataFrame, clave: str, dias: int = 30) -> dict[str, Any]:
    """Serie de los últimos ``dias`` días por central (catálogo SNIIM día por día), en el mismo formato que la tendencia de
    las 10 frutas principales: así "¿va subiendo?" funciona igual. Solo días publicados; sin rellenar huecos."""
    from src.inteligencia.tendencia import cambio_pct

    if historia is None or historia.empty or not AMPLIADAS[clave]["sniim"]:
        return {}
    h = historia[historia["producto"].map(lambda x: es_producto(clave, x))].copy()
    if h.empty:
        return {}
    h["fecha"] = pd.to_datetime(h["fecha"], errors="coerce")
    fin = h["fecha"].max()
    h = h[h["fecha"] > fin - pd.Timedelta(days=dias)]
    out: dict[str, Any] = {}
    for mercado, g in h.groupby(h["mercado_id"].astype(str)):
        var = g.groupby("variante")["fecha"].nunique().sort_values(ascending=False)
        v = var.index[0]
        serie = g[g["variante"].eq(v)].groupby("fecha")["precio_frecuente_mxn_kg"].median().sort_index()
        if len(serie) < 5 or (fin - serie.index[-1]).days > 7:
            continue
        puntos = [[f.strftime("%Y-%m-%d"), round(float(p), 2)] for f, p in serie.items()]
        out[str(mercado)] = {"variante": str(v), "dias": len(puntos), "serie": puntos, "cambio_7d_pct": cambio_pct(puntos, 7), "cambio_30d_pct": cambio_pct(puntos, 21)}
    return out


def fruta_json(clave: str, actuales: pd.DataFrame, siap: pd.DataFrame, estados: dict[str, str], municipios: dict[str, str], corte: str | None,
               demanda: dict[str, Any], confianza: dict[str, Any] | None = None, historia: pd.DataFrame | None = None) -> dict[str, Any]:
    d = AMPLIADAS[clave]
    hoy = precios_hoy(actuales, clave)
    serie = diario(historia, clave)
    prod = produccion(siap, clave, estados, municipios)
    return {"clave": clave, "nombre": d["nombre"], "corte": corte, "ampliada": True,
            # Qué datos hay de esta fruta: el asistente lo dice claro en vez de inventar.
            "cobertura": {"precio_hoy": bool(hoy), "historia_precio": bool(serie), "pronostico": False, "produccion": bool(prod), "exportacion": False},
            "hoy": hoy, "diario": serie, "senales": [], "pronostico": [], "centrales": [], "temporada": [],
            "respuestas": respuestas(clave, hoy, prod, confianza, serie),
            "exportacion": {"nombre": d["nombre"], "hs": None, "disponible": False, "nota": "Sin datos de UN Comtrade capturados para esta fruta."},
            "demanda": demanda, "margen": [], "produccion": prod,
            "rural_estados": {e["estado"]: {"anio": prod["anio"], "precio_kg": e["precio_kg"], "vol_t": e["vol_t"]} for e in prod.get("estados", [])}}


def con_datos(actuales: pd.DataFrame, siap: pd.DataFrame) -> list[str]:
    """Solo las frutas con algún dato real (precio de hoy o producción SIAP): ninguna se agrega vacía."""
    out = []
    for k, d in AMPLIADAS.items():
        hay_precio = not actuales.empty and bool(d["sniim"]) and actuales["producto"].map(lambda x, k=k: es_producto(k, x)).any()
        hay_siap = not siap.empty and bool(d["siap"]) and bool(siap[siap["Nomcultivo"].isin(d["siap"]) & (siap["Volumenproduccion"] > 0)].shape[0])
        if hay_precio or hay_siap:
            out.append(k)
    return out


def nombres_siap(base: Path) -> tuple[dict[str, str], dict[str, str]]:
    """Nombre de estado (clave de 2 dígitos) y de municipio (clave de 5) del SIAP más reciente."""
    rutas = sorted((base / "data/bronce/siap").rglob("siap__cierre-agricola-municipal-*.csv"))
    if not rutas:
        return {}, {}
    t = pd.read_csv(rutas[-1], encoding="latin-1", low_memory=False, usecols=["Idestado", "Nomestado", "Idmunicipio", "Nommunicipio"]).drop_duplicates()
    ent = t["Idestado"].astype(int).astype(str).str.zfill(2)
    cve = ent + t["Idmunicipio"].astype(int).astype(str).str.zfill(3)
    return dict(zip(ent, t["Nomestado"].astype(str).str.strip(), strict=True)), dict(zip(cve, t["Nommunicipio"].astype(str).str.strip(), strict=True))


def siap_nacional(base: Path) -> pd.DataFrame:
    """Cierres agrícolas municipales del SIAP (2016 en adelante), solo frutas de este módulo y en toneladas.
    (Igual que ``mapa.siap_nacional``, sin depender de geopandas.)"""
    por_anio: dict[int, Path] = {}
    for r in sorted((base / "data/bronce/siap").rglob("siap__cierre-agricola-municipal-*.csv")):
        m = re.search(r"municipal-(\d{4})", r.name)
        if m:
            por_anio[int(m.group(1))] = r
    cultivos = {c for d in AMPLIADAS.values() for c in d["siap"]}
    columnas = ["Anio", "Idestado", "Idmunicipio", "Nomunidad", "Nomcultivo", "Cosechada", "Volumenproduccion", "Valorproduccion"]
    tablas = []
    for anio, r in sorted(por_anio.items()):
        t = pd.read_csv(r, encoding="latin-1", low_memory=False).rename(columns={"Nomcultivo Sin Um": "Nomcultivo"})
        t["Nomcultivo"] = t["Nomcultivo"].astype(str).str.strip()
        t = t[t["Nomcultivo"].isin(cultivos) & t["Nomunidad"].astype(str).str.strip().eq("Tonelada")][columnas].copy()
        for c in ("Cosechada", "Volumenproduccion", "Valorproduccion"):
            t[c] = pd.to_numeric(t[c].astype(str).str.replace(",", "", regex=False).str.strip(), errors="coerce").fillna(0)
        t["Anio"] = pd.to_numeric(t["Anio"], errors="coerce").fillna(anio).astype(int)
        tablas.append(t)
    if not tablas:
        return pd.DataFrame(columns=columnas + ["ent", "cve"])
    s = pd.concat(tablas, ignore_index=True)
    s["ent"] = s["Idestado"].astype(int).astype(str).str.zfill(2)
    s["cve"] = s["ent"] + s["Idmunicipio"].astype(int).astype(str).str.zfill(3)
    return s
