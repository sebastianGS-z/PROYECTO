// Liquidación al productor para la venta directa. Misma fórmula que src/economia/liquidacion.py
// (las pruebas de tests/js/liquidacion.test.mjs usan los mismos casos que tests/test_liquidacion.py).
//   kg vendibles = kg entregados × (1 − merma)
//   venta        = kg vendibles × precio del comprador
//   comisión     = venta × comisión (10 % por omisión)
//   pago         = venta − comisión − flete − otros costos
// Merma y comisión se pasan como fracción (0.05 = 5 %).

export const COMISION = 0.10;
export const MEJORA_OBJETIVO = 0.15;

function num(v, nombre, positivo = false) {
  const x = typeof v === "string" && v.trim() === "" ? NaN : Number(v);
  if (!Number.isFinite(x) || x < 0 || (positivo && x === 0)) throw new RangeError(`${nombre} debe ser ${positivo ? "mayor que cero" : "cero o mayor"}`);
  return x;
}

function fraccion(v, nombre) {
  const x = num(v, nombre);
  if (x >= 1) throw new RangeError(`${nombre} debe ser menor que 100 %`);
  return x;
}

export function liquidar(precioComprador, kgEntregados, { flete = 0, merma = 0, comision = COMISION, otros = 0, rural = null } = {}) {
  const precio = num(precioComprador, "El precio del comprador", true);
  const kg = num(kgEntregados, "La cantidad de kilos", true);
  const fl = num(flete, "El flete"), ot = num(otros, "Otros costos");
  const m = fraccion(merma, "La merma"), c = fraccion(comision, "La comisión");
  const r = rural === null || rural === undefined || rural === "" ? null : num(rural, "El precio rural", true);
  const vendibles = kg * (1 - m);
  const venta = vendibles * precio;
  const com = venta * c;
  const pago = venta - com - fl - ot;
  const pagoKg = pago / kg;
  const mejora = r === null ? null : (pagoKg / r - 1) * 100;
  const conviene = pago <= 0 ? false : mejora === null ? null : mejora >= MEJORA_OBJETIVO * 100;
  return { kg, vendibles, precio, venta, comision: com, flete: fl, otros: ot, pago, pagoKg, comisionPct: c * 100, mermaPct: m * 100, rural: r, mejora, conviene };
}

// Cuánto debe pagar el comprador por kg para que el productor reciba `objetivoKg` por kg entregado.
export function precioMinimoComprador(objetivoKg, kgEntregados, { flete = 0, merma = 0, comision = COMISION, otros = 0 } = {}) {
  const obj = num(objetivoKg, "El pago objetivo");
  const kg = num(kgEntregados, "La cantidad de kilos", true);
  const m = fraccion(merma, "La merma"), c = fraccion(comision, "La comisión");
  return (obj * kg + num(flete, "El flete") + num(otros, "Otros costos")) / (1 - c) / (kg * (1 - m));
}

export function lectura(l) {
  const p = l.pagoKg.toFixed(2);
  if (l.pago <= 0) return "No conviene: el flete y la comisión se comen toda la venta. Hay que juntar más kilos o buscar un comprador más cerca.";
  if (l.mejora === null) return `Recibiría ${p} MXN/kg. No hay precio rural SIAP para comparar.`;
  if (l.conviene) return `Conviene: recibiría ${p} MXN/kg, ${Math.round(l.mejora)} % más que el precio rural de referencia.`;
  if (l.mejora > 0) return `Recibiría ${p} MXN/kg, solo ${Math.round(l.mejora)} % más que el precio rural. La meta es al menos ${MEJORA_OBJETIVO * 100} %: hay que negociar mejor precio con el comprador.`;
  return `No conviene: recibiría ${p} MXN/kg, ${Math.round(Math.abs(l.mejora))} % menos que el precio rural de referencia.`;
}

// Enlace de WhatsApp con el mensaje armado. Sin número configurado devuelve null (el botón se desactiva).
export function enlaceWhatsApp(numero, texto) {
  const n = String(numero || "").replace(/\D/g, "");
  if (n.length < 10) return null;
  return `https://wa.me/${n.length === 10 ? "52" + n : n}?text=${encodeURIComponent(texto)}`;
}
