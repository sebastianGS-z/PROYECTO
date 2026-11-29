"""Nombres de países en español (por código ISO 3166 numérico) y dónde consultar los requisitos para exportarles fruta.

Los nombres de UN Comtrade vienen en inglés ("Rep. of Korea", "USA"); el asistente y el mapa hablan con productores,
así que se traducen aquí. Un país sin traducción conserva el nombre de Comtrade.

Requisitos: se enlaza el portal OFICIAL del país importador cuando existe uno de consulta pública, y siempre el trámite
mexicano (Certificado Fitosanitario Internacional del SENASICA). No se resume ningún requisito: cambian por fruta,
estado de origen y fecha, y un resumen viejo haría más daño que ayudar.
"""
from __future__ import annotations

NOMBRES: dict[int, str] = {
    8: "Albania", 20: "Andorra", 28: "Antigua y Barbuda", 32: "Argentina", 51: "Armenia", 36: "Australia", 40: "Austria",
    31: "Azerbaiyán", 44: "Bahamas", 48: "Baréin", 52: "Barbados", 112: "Bielorrusia", 56: "Bélgica", 84: "Belice", 60: "Bermudas",
    70: "Bosnia y Herzegovina", 76: "Brasil", 96: "Brunéi", 100: "Bulgaria", 132: "Cabo Verde", 124: "Canadá", 152: "Chile",
    156: "China", 344: "Hong Kong (China)", 446: "Macao (China)", 170: "Colombia", 188: "Costa Rica", 192: "Cuba", 531: "Curazao",
    196: "Chipre", 203: "Chequia", 384: "Costa de Marfil", 208: "Dinamarca", 214: "República Dominicana", 818: "Egipto",
    222: "El Salvador", 233: "Estonia", 231: "Etiopía", 246: "Finlandia", 250: "Francia", 266: "Gabón", 276: "Alemania",
    288: "Ghana", 300: "Grecia", 320: "Guatemala", 340: "Honduras", 348: "Hungría", 352: "Islandia", 360: "Indonesia",
    368: "Irak", 372: "Irlanda", 376: "Israel", 380: "Italia", 388: "Jamaica", 392: "Japón", 400: "Jordania", 398: "Kazajistán",
    414: "Kuwait", 422: "Líbano", 428: "Letonia", 440: "Lituania", 442: "Luxemburgo", 458: "Malasia", 462: "Maldivas", 470: "Malta",
    480: "Mauricio", 496: "Mongolia", 499: "Montenegro", 504: "Marruecos", 524: "Nepal", 528: "Países Bajos",
    554: "Nueva Zelanda", 558: "Nicaragua", 562: "Níger", 566: "Nigeria", 807: "Macedonia del Norte", 578: "Noruega", 512: "Omán",
    591: "Panamá", 604: "Perú", 608: "Filipinas", 616: "Polonia", 620: "Portugal", 634: "Catar", 410: "Corea del Sur", 498: "Moldavia",
    642: "Rumania", 643: "Rusia", 662: "Santa Lucía", 670: "San Vicente y las Granadinas", 682: "Arabia Saudita", 688: "Serbia",
    690: "Seychelles", 702: "Singapur", 703: "Eslovaquia", 705: "Eslovenia", 710: "Sudáfrica", 724: "España", 740: "Surinam",
    752: "Suecia", 756: "Suiza", 764: "Tailandia", 626: "Timor Oriental", 780: "Trinidad y Tobago", 788: "Túnez", 792: "Turquía",
    840: "Estados Unidos", 804: "Ucrania", 784: "Emiratos Árabes Unidos", 826: "Reino Unido", 858: "Uruguay", 860: "Uzbekistán",
    191: "Croacia", 218: "Ecuador", 356: "India", 364: "Irán", 586: "Pakistán", 704: "Vietnam", 12: "Argelia", 68: "Bolivia",
    600: "Paraguay", 862: "Venezuela", 332: "Haití", 158: "Taiwán",
}

# Sinónimos con que un productor nombra a un país (sin acentos, en minúsculas) → código ISO numérico.
SINONIMOS: dict[str, int] = {
    "estados unidos": 840, "usa": 840, "eua": 840, "gringo": 840, "gabacho": 840,
    "canada": 124, "japon": 392, "china": 156, "corea": 410, "corea del sur": 410, "hong kong": 344,
    "alemania": 276, "francia": 250, "espana": 724, "italia": 380, "paises bajos": 528, "holanda": 528, "belgica": 56,
    "reino unido": 826, "inglaterra": 826, "londres": 826, "suiza": 756, "suecia": 752, "noruega": 578, "polonia": 616,
    "portugal": 620, "dinamarca": 208, "finlandia": 246, "irlanda": 372, "austria": 40, "grecia": 300, "rusia": 643,
    "guatemala": 320, "el salvador": 222, "honduras": 340, "nicaragua": 558, "costa rica": 188, "panama": 591, "belice": 84,
    "cuba": 192, "republica dominicana": 214, "colombia": 170, "chile": 152, "argentina": 32, "brasil": 76, "uruguay": 858,
    "peru": 604, "ecuador": 218, "emiratos": 784, "emiratos arabes": 784, "dubai": 784, "arabia saudita": 682, "catar": 634, "qatar": 634,
    "kuwait": 414, "israel": 376, "turquia": 792, "singapur": 702, "malasia": 458, "tailandia": 764, "filipinas": 608,
    "indonesia": 360, "australia": 36, "nueva zelanda": 554, "india": 356, "marruecos": 504, "egipto": 818, "sudafrica": 710,
}

UE = {40, 56, 100, 191, 196, 203, 208, 233, 246, 250, 276, 300, 348, 372, 380, 428, 440, 442, 470, 528, 616, 620, 642, 703, 705, 724, 752}

SENASICA = {"nombre": "SENASICA · Certificado Fitosanitario Internacional (trámite en México)",
            "url": "https://www.gob.mx/cms/uploads/attachment/file/911884/Gu_a_r_pida_de_usuario_CFI-2024.pdf"}
PORTALES: dict[str, dict[str, str]] = {
    "840": {"nombre": "USDA APHIS · ACIR (requisitos de importación de Estados Unidos)", "url": "https://acir.aphis.usda.gov/"},
    "124": {"nombre": "CFIA · AIRS (requisitos de importación de Canadá)",
            "url": "https://inspection.canada.ca/plants/imports/automated-import-reference-system/eng/1300127512994/1300127627409"},
    "UE": {"nombre": "Comisión Europea · Access2Markets (requisitos de la Unión Europea)", "url": "https://trade.ec.europa.eu/access-to-markets/es/home"},
    "826": {"nombre": "Gobierno del Reino Unido · importar plantas y producto fresco", "url": "https://www.gov.uk/guidance/import-and-export-plants-and-fresh-produce"},
}


def nombre(iso: int, respaldo: str = "") -> str:
    return NOMBRES.get(int(iso), respaldo or f"País {iso}")


def portal(iso: int) -> str | None:
    """Clave del portal oficial donde ese país publica qué fruta acepta y con qué condiciones (``PORTALES``), si hay uno."""
    clave = "UE" if int(iso) in UE else str(int(iso))
    return clave if clave in PORTALES else None


def requisitos(iso: int) -> list[dict[str, str]]:
    """Dónde revisar si ese país acepta la fruta mexicana y con qué condiciones (portal oficial + trámite mexicano)."""
    c = portal(iso)
    return ([PORTALES[c]] if c else []) + [SENASICA]
