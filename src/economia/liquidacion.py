"""Liquidación transparente al productor para la venta directa ("coyote justo").

El equipo solo compra lo que ya está vendido: el comprador paga al recibir y el productor cobra ese mismo día.
Esta liquidación le muestra al productor cada peso del trato:

    kg vendibles   = kg entregados × (1 − merma)
    venta          = kg vendibles × precio que paga el comprador
    comisión       = venta × comisión del proyecto (10 % por omisión)
    pago productor = venta − comisión − flete del viaje − otros costos

Y lo compara con el precio rural SIAP (precio medio que recibió el productor de Colima en el último año), que es la
mejor referencia pública de lo que paga hoy el intermediario. Si el pago no supera esa referencia, el trato no conviene.

El inverso (`precio_minimo_comprador`) dice cuánto tiene que pagar el comprador para que el productor reciba un
precio objetivo; sirve para negociar antes de aceptar un pedido.

No hay datos de operaciones reales en este módulo ni en sus pruebas: los nombres, teléfonos y precios por productor
del piloto viven fuera del repositorio, que es público.
"""
from __future__ import annotations

import math
from dataclasses import asdict, dataclass
from typing import Any

COMISION_PREDETERMINADA = 0.10
"""Comisión del proyecto sobre la venta (10 %), decidida para el piloto."""

MEJORA_OBJETIVO = 0.15
"""El piloto busca pagarle al productor al menos 15 % más que la referencia rural."""


def _fraccion(valor: float, nombre: str) -> float:
    """Acepta 0.05 o 5 (por ciento) y devuelve una fracción entre 0 y 1."""
    v = _numero(valor, nombre)
    f = v / 100.0 if v > 1.0 else v
    if not 0.0 <= f < 1.0:
        raise ValueError(f"{nombre} debe estar entre 0 y 100 % (sin llegar a 100), recibido: {valor}")
    return f


def _numero(valor: Any, nombre: str, *, positivo: bool = False) -> float:
    try:
        v = float(valor)
    except (TypeError, ValueError):
        raise ValueError(f"{nombre} no es un número: {valor!r}") from None
    if not math.isfinite(v) or v < 0 or (positivo and v == 0):
        raise ValueError(f"{nombre} debe ser {'mayor que cero' if positivo else 'cero o mayor'}, recibido: {valor}")
    return v


@dataclass(frozen=True)
class Liquidacion:
    """Resultado de un viaje o pedido, listo para mostrar al productor."""

    kg_entregados: float
    kg_vendibles: float
    precio_comprador_kg: float
    venta: float
    comision: float
    flete: float
    otros_costos: float
    pago_productor: float
    pago_productor_kg: float
    """Pago dividido entre los kg que entregó el productor (incluye el efecto de la merma)."""
    comision_pct: float
    merma_pct: float
    precio_rural_kg: float | None
    mejora_vs_rural_pct: float | None
    """Cuánto más (o menos) recibe el productor frente al precio rural SIAP, en %."""

    @property
    def conviene(self) -> bool | None:
        """True si el productor recibe al menos 15 % más que la referencia rural; None si no hay referencia."""
        if self.pago_productor <= 0:
            return False
        if self.mejora_vs_rural_pct is None:
            return None
        return self.mejora_vs_rural_pct >= MEJORA_OBJETIVO * 100

    def lectura(self) -> str:
        """Una frase para el productor."""
        if self.pago_productor <= 0:
            return "No conviene: el flete y la comisión se comen toda la venta. Hay que juntar más kilos o buscar un comprador más cerca."
        if self.mejora_vs_rural_pct is None:
            return f"Recibiría {self.pago_productor_kg:.2f} MXN/kg. No hay precio rural SIAP para comparar."
        if self.conviene:
            return f"Conviene: recibiría {self.pago_productor_kg:.2f} MXN/kg, {self.mejora_vs_rural_pct:.0f} % más que el precio rural de referencia."
        if self.mejora_vs_rural_pct > 0:
            return (f"Recibiría {self.pago_productor_kg:.2f} MXN/kg, solo {self.mejora_vs_rural_pct:.0f} % más que el precio rural. "
                    f"La meta es al menos {MEJORA_OBJETIVO * 100:.0f} %: negociar mejor precio con el comprador.")
        return (f"No conviene: recibiría {self.pago_productor_kg:.2f} MXN/kg, {abs(self.mejora_vs_rural_pct):.0f} % menos que el precio rural de referencia.")

    def comprobante(self, producto: str, fecha: str) -> str:
        """Texto para mandarle al productor por WhatsApp. No lleva nombres ni datos del comprador."""
        filas = [
            f"Liquidación · {producto} · {fecha}",
            f"Entregados: {self.kg_entregados:,.1f} kg",
            f"Merma o rechazo: {self.merma_pct:.1f} % → vendibles {self.kg_vendibles:,.1f} kg",
            f"Precio del comprador: {self.precio_comprador_kg:,.2f} MXN/kg",
            f"Venta: {self.venta:,.2f} MXN",
            f"Comisión del proyecto ({self.comision_pct:.0f} %): −{self.comision:,.2f} MXN",
            f"Flete: −{self.flete:,.2f} MXN",
        ]
        if self.otros_costos:
            filas.append(f"Otros costos: −{self.otros_costos:,.2f} MXN")
        filas.append(f"Pago al productor: {self.pago_productor:,.2f} MXN ({self.pago_productor_kg:,.2f} MXN/kg)")
        if self.precio_rural_kg is not None:
            filas.append(f"Precio rural de referencia (SIAP): {self.precio_rural_kg:,.2f} MXN/kg")
        return "\n".join(filas)

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["conviene"] = self.conviene
        d["lectura"] = self.lectura()
        return d


def liquidar(precio_comprador_kg: float, kg_entregados: float, flete: float = 0.0, merma: float = 0.0,
             comision: float = COMISION_PREDETERMINADA, otros_costos: float = 0.0, precio_rural_kg: float | None = None) -> Liquidacion:
    """Calcula el pago al productor de un viaje.

    Parámetros:
        precio_comprador_kg: lo que paga el comprador por kg vendible (MXN/kg).
        kg_entregados: kg que entregó el productor.
        flete: costo total del viaje (MXN), no por kg.
        merma: fracción o porcentaje rechazado o perdido (0.05 o 5).
        comision: fracción o porcentaje del proyecto sobre la venta (10 % por omisión).
        otros_costos: cajas, cuadrilla u otros gastos del viaje (MXN).
        precio_rural_kg: precio rural SIAP de referencia (MXN/kg); None si no se conoce.
    """
    precio = _numero(precio_comprador_kg, "El precio del comprador", positivo=True)
    kg = _numero(kg_entregados, "Los kg entregados", positivo=True)
    flete_v = _numero(flete, "El flete")
    otros = _numero(otros_costos, "Otros costos")
    merma_f = _fraccion(merma, "La merma")
    comision_f = _fraccion(comision, "La comisión")
    rural = None if precio_rural_kg is None else _numero(precio_rural_kg, "El precio rural", positivo=True)

    vendibles = kg * (1 - merma_f)
    venta = vendibles * precio
    com = venta * comision_f
    pago = venta - com - flete_v - otros
    pago_kg = pago / kg
    mejora = None if rural is None else (pago_kg / rural - 1) * 100
    return Liquidacion(
        kg_entregados=round(kg, 3), kg_vendibles=round(vendibles, 3), precio_comprador_kg=round(precio, 4), venta=round(venta, 2),
        comision=round(com, 2), flete=round(flete_v, 2), otros_costos=round(otros, 2), pago_productor=round(pago, 2),
        pago_productor_kg=round(pago_kg, 4), comision_pct=round(comision_f * 100, 2), merma_pct=round(merma_f * 100, 2),
        precio_rural_kg=None if rural is None else round(rural, 4), mejora_vs_rural_pct=None if mejora is None else round(mejora, 2),
    )


def precio_minimo_comprador(pago_objetivo_kg: float, kg_entregados: float, flete: float = 0.0, merma: float = 0.0,
                            comision: float = COMISION_PREDETERMINADA, otros_costos: float = 0.0) -> float:
    """Precio por kg que debe pagar el comprador para que el productor reciba `pago_objetivo_kg` por kg entregado.

    Es el inverso exacto de `liquidar`: liquidar(precio_minimo_comprador(x, …), …).pago_productor_kg == x.
    """
    objetivo = _numero(pago_objetivo_kg, "El pago objetivo")
    kg = _numero(kg_entregados, "Los kg entregados", positivo=True)
    flete_v = _numero(flete, "El flete")
    otros = _numero(otros_costos, "Otros costos")
    merma_f = _fraccion(merma, "La merma")
    comision_f = _fraccion(comision, "La comisión")
    venta_necesaria = (objetivo * kg + flete_v + otros) / (1 - comision_f)
    return round(venta_necesaria / (kg * (1 - merma_f)), 4)


def precio_objetivo_productor(precio_rural_kg: float, mejora: float = MEJORA_OBJETIVO) -> float:
    """Pago por kg que cumple la meta del piloto: precio rural SIAP más 15 % (o la mejora indicada)."""
    rural = _numero(precio_rural_kg, "El precio rural", positivo=True)
    return round(rural * (1 + _fraccion(mejora, "La mejora")), 4)
