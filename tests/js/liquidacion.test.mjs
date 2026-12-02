// Misma fórmula que src/economia/liquidacion.py: los casos coinciden con tests/test_liquidacion.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { liquidar, precioMinimoComprador, lectura, enlaceWhatsApp, COMISION } from "../../tablero/asistente/liquidacion.js";

const cerca = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

test("ejemplo del informe, igual que en Python", () => {
  const l = liquidar(20, 1000, { flete: 1500, merma: 0.05, rural: 12 });
  cerca(l.vendibles, 950); cerca(l.venta, 19000); cerca(l.comision, 1900);
  cerca(l.pago, 15600); cerca(l.pagoKg, 15.6); cerca(l.mejora, 30);
  assert.equal(l.conviene, true);
  assert.match(lectura(l), /^Conviene/);
});

test("comisión del 10 % por omisión y sin referencia rural", () => {
  assert.equal(COMISION, 0.10);
  const l = liquidar(15, 200);
  cerca(l.pago, 200 * 15 * 0.9);
  assert.equal(l.mejora, null); assert.equal(l.conviene, null);
  assert.match(lectura(l), /No hay precio rural/);
});

test("flete mayor que la venta y mejoras insuficientes", () => {
  const caro = liquidar(5, 100, { flete: 2000 });
  assert.ok(caro.pago < 0); assert.equal(caro.conviene, false); assert.match(lectura(caro), /^No conviene/);
  const poca = liquidar(14, 1000, { rural: 12 });
  assert.equal(poca.conviene, false); assert.match(lectura(poca), /negociar/);
  const menos = liquidar(10, 1000, { rural: 12 });
  assert.ok(menos.mejora < 0); assert.match(lectura(menos), /menos que el precio rural/);
});

test("rechaza datos inválidos", () => {
  for (const [p, kg, o] of [[0, 10, {}], [-1, 10, {}], [10, 0, {}], ["x", 10, {}], ["", 10, {}], [10, 10, { flete: -1 }], [10, 10, { merma: 1 }], [10, 10, { comision: 1 }], [10, 10, { rural: 0 }]]) {
    assert.throws(() => liquidar(p, kg, o), RangeError);
  }
});

test("precio mínimo del comprador es el inverso exacto", () => {
  for (const [kg, flete, merma, comision, otros] of [[1000, 1500, 0.05, 0.10, 0], [300, 800, 0, 0.12, 250], [2500, 4000, 0.08, 0.08, 600]]) {
    const p = precioMinimoComprador(13.8, kg, { flete, merma, comision, otros });
    cerca(liquidar(p, kg, { flete, merma, comision, otros }).pagoKg, 13.8, 1e-9);
  }
});

test("enlace de WhatsApp: sin número no hay enlace; 10 dígitos llevan lada 52", () => {
  assert.equal(enlaceWhatsApp("", "hola"), null);
  assert.equal(enlaceWhatsApp("123", "hola"), null);
  assert.equal(enlaceWhatsApp("312 123 4567", "a b"), "https://wa.me/523121234567?text=a%20b");
  assert.equal(enlaceWhatsApp("+52 1 312 123 4567", "x"), "https://wa.me/5213121234567?text=x");
});
