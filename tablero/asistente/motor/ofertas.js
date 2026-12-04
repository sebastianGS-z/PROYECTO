// Ofertas, transiciones de estado, evaluación de propuestas, historial, documentos HTML y venta directa.
import {
  ESTADOS, MESES, TRANSICIONES,
  corto, extraer, f0, f2, fechaLarga, frutasDichas, normalizar, numerosALetra, pct,
} from "./texto.js";
import {
  articulo, datosFruta, delFruta, hablarPesos, nombreFruta,
  pinta, rangoPesos, semaforo, sugerirPrecio,
} from "./mercado.js";

// ---------------------------------------------------------------- ofertas y estados
let contadorOfertas = 0;
export function nuevaOferta(datos, ahora = new Date()) {
  // En el borrador, "estado" es el estado de la República ("Michoacán"); en la oferta guardada, "estado" es su situación
  // (borrador, lista…). El lugar se guarda aparte como estado_mx (antes se encimaba y truena "No se puede pasar de Michoacán a lista").
  const { estado: lugar, ...resto } = datos || {};
  // El id lleva un contador: dos ofertas guardadas en el mismo milisegundo (o con el mismo reloj en pruebas) no se enciman.
  return { id: `of-${ahora.getTime().toString(36)}${(contadorOfertas++).toString(36)}`, creada: ahora.toISOString(), contactos: [], ...resto,
    ...(lugar && !ESTADOS.includes(lugar) ? { estado_mx: lugar } : {}), estado: "borrador", historial: [{ estado: "borrador", fecha: ahora.toISOString(), motivo: "creada" }] };
}

export function cambiarEstado(oferta, nuevo, motivo = "", ahora = new Date()) {
  if (!(TRANSICIONES[oferta.estado] || []).includes(nuevo)) throw new Error(`No se puede pasar de ${oferta.estado} a ${nuevo}`);
  return { ...oferta, estado: nuevo, historial: [...oferta.historial, { estado: nuevo, fecha: ahora.toISOString(), motivo }] };
}

export function evaluarPropuesta(D, est, oferta, precio) {
  const s = sugerirPrecio(D, est, oferta);
  if (!s || !precio) return { texto: "Registré la propuesta." };
  const ref = oferta.entrega === "destino" ? s.precio_central : (s.huerta ? (s.huerta[0] + s.huerta[1]) / 2 : null);
  let t = `Le ofrecen **$${f2(precio)} ${s.unidad}**.`;
  let sem;
  if (oferta.entrega === "destino") {
    const dif = (precio / s.precio_central - 1) * 100;
    sem = dif >= 0 ? semaforo("verde", "Buena oferta: igual o más que el mayoreo de hoy") : dif >= -10 ? semaforo("amarillo", "Oferta un poco abajo del mayoreo: puede pedir algo más") : semaforo("rojo", "Le están pagando poco: pida más o busque otro comprador");
    t += ` En ${corto(s.central)} hoy se paga ${f2(s.precio_central)} de mayoreo (${pinta(dif >= 0 ? "v" : dif >= -10 ? "a" : "r", pct(dif))}).`;
  } else if (s.huerta) {
    sem = precio < s.huerta[0] ? semaforo("rojo", "Le están pagando poco: pida más o busque otro comprador") : precio > s.huerta[1] ? semaforo("verde", "Buena oferta: arriba de lo normal en huerta") : semaforo("amarillo", "Oferta normal para venta en huerta");
    t += ` En huerta, la referencia es ${f2(s.huerta[0])}–${f2(s.huerta[1])} (lo que históricamente le llega al productor de Colima del precio de ${corto(s.central)}).`;
    t += precio < s.huerta[0] ? " **Está por debajo de lo normal**: pida más o busque otro comprador." : precio > s.huerta[1] ? " **Está por arriba de lo normal**: es buena oferta." : " Está dentro de lo normal.";
  }
  else if (s.rural) {
    // Frutas sin margen histórico (solo precio de hoy y SIAP): se compara contra lo que el campo cobró en promedio el último año.
    const r = s.rural.precio_kg;
    sem = precio < r * 0.85 ? semaforo("rojo", "Le están pagando poco: pida más o busque otro comprador") : precio > r * 1.15 ? semaforo("verde", "Buena oferta: arriba de lo que se pagó en campo") : semaforo("amarillo", "Oferta normal para venta en huerta");
    t += ` En ${s.rural.estado}, el SIAP ${s.rural.anio} registró que al productor se le pagó en promedio ${f2(r)} por kilo en campo (dato de un año, no de hoy); hoy en ${corto(s.central)} el mayoreo está en ${f2(s.precio_central)}.`;
    t += precio < r * 0.85 ? " **Está por debajo** de ese promedio." : precio > r * 1.15 ? " **Está arriba** de ese promedio." : " Está cerca de ese promedio.";
  }
  if (oferta.precio) t += ` Usted pidió $${f2(oferta.precio)}.`;
  const mejor = (datosFruta(D, oferta.fruta).centrales || []).filter((c) => c.diferencia > 0 && c.confianza === "alta").sort((a, b) => b.diferencia - a.diferencia)[0];
  if (mejor) t += ` Alternativa: ${corto(mejor.central)} paga en promedio +${f2(mejor.diferencia)} MXN/kg sobre ${corto(mejor.referencia)}; le conviene si el flete extra cuesta menos.`;
  const u = oferta.piezas ? "la pieza" : "el kilo";
  const voz = `${sem ? `${sem.titulo}. ` : ""}Le ofrecen ${hablarPesos(precio)} ${u}. ` + (oferta.entrega === "destino" ? `En ${corto(s.central)} hoy se paga ${hablarPesos(s.precio_central)}.`
    : s.huerta ? `En huerta, lo normal es ${rangoPesos(s.huerta[0], s.huerta[1])}.` : s.rural ? `En campo se pagó en promedio ${hablarPesos(s.rural.precio_kg)} el kilo el año pasado.` : "");
  return { texto: t, referencia: ref, semaforo: sem, voz };
}

export function resumenOferta(D, o) {
  const cant = o.kg ? (o.kg >= 1000 ? `${f2(o.kg / 1000).replace(/\.00$/, "")} t` : o.kg < 10 ? `${String(Math.round(o.kg * 1000) / 1000)} kg` : `${f0(o.kg)} kg`) : o.piezas ? `${f0(o.piezas)} piezas` : "cantidad por definir";
  // Solo lo que se sabe: nunca "undefined" ni huecos.
  const partes = [o.fruta ? `${nombreFruta(D, o.fruta)}${o.calibre ? ` #${o.calibre}` : ""}${o.variedad ? ` ${o.variedad}` : ""}` : "fruta por definir", cant,
    o.fecha ? fechaLarga(o.fecha) : null, o.municipio || o.estado_mx || (o.estado && !ESTADOS.includes(o.estado) ? o.estado : null) || null, // en una oferta guardada, "estado" es su situación, no un lugar
    o.entrega === "destino" ? "puesto en destino" : o.entrega === "huerta" ? `en huerta${o.recoge ? ` (la recoge ${o.recoge})` : ""}` : "entrega por definir",
    o.precio ? `$${f2(o.precio)}/${o.piezas ? "pieza" : "kg"}${o.precio_caja ? ` ($${f2(o.precio_caja)} la ${o.unidad || "caja"})` : ""}` : o.precio_caja ? `$${f2(o.precio_caja)} la ${o.unidad || "caja"}` : null];
  return partes.filter(Boolean).join(" · ");
}

export function misOfertas(D, est) {
  const os = (est.ofertas || []).slice().reverse();
  if (!os.length) return { texto: "Todavía no tiene ofertas. Dígame qué quiere vender, por ejemplo \"tengo 5 toneladas de papaya\".", botones: [{ texto: "Quiero vender", enviar: "quiero vender" }] };
  return { texto: `Tiene ${os.length} oferta${os.length > 1 ? "s" : ""}:`, voz: `Tiene ${os.length === 1 ? "una oferta" : `${os.length} ofertas`}. Se ${os.length === 1 ? "la" : "las"} muestro en la pantalla.`, tarjetas: { tipo: "ofertas", lista: os.map((o) => o.id) } };
}

// ---------------------------------------------------------------- historial del productor (solo lo guardado en este teléfono)
const CON_TRATO = ["acordada", "entregada", "cobrada", "cerrada"];
const ACTIVAS = ["borrador", "lista", "contactando", "negociando"];
const kgDe = (o) => (o.entrega_kg || (o.entrega && o.entrega.kg) || o.kg || 0);
const fechaCorta = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : `${d.getDate()} de ${MESES[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` de ${d.getFullYear()}` : ""}`; };
function cantidadTexto(kg, piezas) {
  const t = [];
  if (kg) t.push(kg >= 1000 ? `${f2(kg / 1000).replace(/\.00$/, "")} t` : `${f0(kg)} kg`);
  if (piezas) t.push(`${f0(piezas)} piezas`);
  return t.join(" y ") || "sin cantidad";
}
// Periodo que pide ("este mes", "este año", "esta semana", "en noviembre"); sin periodo, todo.
function periodoDe(n, ahora) {
  const ini = (y, m, d) => new Date(y, m, d);
  if (/\b(esta semana|en la semana|los ultimos 7 dias)\b/.test(n)) { const d = new Date(ahora); d.setDate(d.getDate() - 7); return { desde: d, nombre: "en los últimos 7 días" }; }
  if (/\b(este mes|en el mes)\b/.test(n)) return { desde: ini(ahora.getFullYear(), ahora.getMonth(), 1), nombre: `en ${MESES[ahora.getMonth()]}` };
  if (/\b(este ano|en el ano|este año)\b/.test(n)) return { desde: ini(ahora.getFullYear(), 0, 1), nombre: `en ${ahora.getFullYear()}` };
  const m = MESES.findIndex((x) => new RegExp(`\\ben ${x}\\b`).test(n));
  if (m >= 0) { const y = m > ahora.getMonth() ? ahora.getFullYear() - 1 : ahora.getFullYear(); return { desde: ini(y, m, 1), hasta: ini(y, m + 1, 1), nombre: `en ${MESES[m]}` }; }
  return null;
}
// Resumen del historial: número de ofertas, por fruta, toneladas, precio pedido frente a la referencia de hoy, tratos y fechas.
// Son ofertas ANOTADAS por el productor; una venta solo cuenta como hecha si él registró el trato.
export function resumenHistorial(D, est, filtro = {}, ahora = new Date()) {
  let os = (est.ofertas || []).slice();
  if (filtro.fruta) os = os.filter((o) => o.fruta === filtro.fruta);
  if (filtro.periodo) os = os.filter((o) => { const d = new Date(o.creada); return d >= filtro.periodo.desde && (!filtro.periodo.hasta || d < filtro.periodo.hasta); });
  const porFruta = {};
  for (const o of os) {
    const k = o.fruta || "sin_fruta";
    const x = (porFruta[k] = porFruta[k] || { fruta: k, ofertas: 0, con_trato: 0, activas: 0, canceladas: 0, kg_ofrecidos: 0, piezas_ofrecidas: 0, kg_vendidos: 0, cobrado: 0, precios_pedidos: [], precios_trato: [] });
    x.ofertas++;
    if (CON_TRATO.includes(o.estado)) { x.con_trato++; x.kg_vendidos += kgDe(o); if (o.trato && o.trato.precio) x.precios_trato.push({ precio: o.trato.precio, fecha: o.creada, comprador: o.trato.comprador, id: o.id }); }
    else if (o.estado === "cancelada") x.canceladas++;
    else x.activas++;
    x.kg_ofrecidos += o.kg || 0; x.piezas_ofrecidas += o.piezas || 0;
    if (o.cobro && o.cobro.monto) x.cobrado += o.cobro.monto;
    if (o.precio) x.precios_pedidos.push({ precio: o.precio, fecha: o.creada, id: o.id, unidad: o.piezas ? "pieza" : "kg", entrega: o.entrega });
  }
  const frutas = Object.values(porFruta).sort((a, b) => b.ofertas - a.ofertas).map((x) => {
    const ref = x.fruta !== "sin_fruta" ? sugerirPrecio(D, est, { fruta: x.fruta }) : null;
    const pp = x.precios_pedidos.map((p) => p.precio);
    // Se compara contra lo que corresponde: en huerta, el rango normal en huerta; puesto en la central, el mayoreo de hoy.
    const enHuerta = x.precios_pedidos.filter((p) => p.entrega !== "destino").length >= x.precios_pedidos.length / 2;
    const prom = pp.length ? pp.reduce((a, b) => a + b, 0) / pp.length : null;
    return { ...x, precio_pedido_prom: prom, precio_pedido_max: pp.length ? Math.max(...pp) : null, precio_pedido_min: pp.length ? Math.min(...pp) : null,
      mejor_trato: x.precios_trato.slice().sort((a, b) => b.precio - a.precio)[0] || null,
      referencia_hoy: ref && ref.precio_central ? { precio: ref.precio_central, central: corto(ref.central), unidad: ref.unidad,
        ...(enHuerta && ref.huerta ? { huerta: ref.huerta.map((v) => Math.round(v * 100) / 100) } : enHuerta && ref.rural ? { rural: { estado: ref.rural.estado, anio: ref.rural.anio, precio_kg: ref.rural.precio_kg } } : {}) } : null };
  });
  const fechas = os.map((o) => o.creada).filter(Boolean).sort();
  return { total: os.length, con_trato: frutas.reduce((a, x) => a + x.con_trato, 0), activas: frutas.reduce((a, x) => a + x.activas, 0),
    canceladas: frutas.reduce((a, x) => a + x.canceladas, 0), primera: fechas[0] || null, ultima: fechas.at(-1) || null, frutas, ids: os.slice().reverse().map((o) => o.id),
    filtro: { fruta: filtro.fruta || null, periodo: filtro.periodo ? filtro.periodo.nombre : null } };
}

export function historialVentas(D, est, texto, ahora = new Date()) {
  const n = numerosALetra(normalizar(texto));
  const ex = extraer(texto, D.base, ahora);
  const fruta = frutasDichas(D.base, texto).afirmadas[0] || null;
  const periodo = periodoDe(n, ahora);
  const r = resumenHistorial(D, est, { fruta, periodo }, ahora);
  // "¿Cuántas veces he comprado?": aquí se anotan las ventas de su fruta, no compras. Se aclara y se contesta con sus ventas.
  const compra = /\b(he|hemos|ha) comprado|mis compras|historial de compras/.test(n) && !/\b(me|le) han comprado\b/.test(n);
  const aclara = compra ? "Aquí no se anotan compras: este asistente lleva las **ventas** de su fruta. Si se refiere a cuántas veces le han comprado, esto es lo que tiene anotado:\n" : "";
  const de = fruta ? ` ${delFruta(D, fruta)}` : "";
  const cuando = r.filtro.periodo ? ` ${r.filtro.periodo}` : "";
  const botonesBase = [{ texto: "Ver todas mis ofertas", enviar: "mis ofertas" }, { texto: "Nueva oferta", enviar: fruta ? `quiero vender ${nombreFruta(D, fruta).toLowerCase()}` : "quiero vender" }];
  if (!r.total) {
    const nada = (est.ofertas || []).length ? `No tiene ofertas${de}${cuando} anotadas en este teléfono (tiene ${est.ofertas.length} en total).` : "Todavía no tiene ninguna venta ni oferta anotada en este teléfono.";
    const t = `${aclara}${nada} Cuando anote una venta («tengo 5 toneladas de limón»), aquí le digo cuántas lleva, cuánto ha vendido y a qué precio.`;
    return { texto: t, voz: compra ? "Aquí no se anotan compras, solo las ventas de su fruta, y todavía no tiene ninguna anotada en este teléfono." : `${nada} Cuando anote una venta, aquí le llevo la cuenta.`, botones: botonesBase };
  }
  const lineas = [];
  lineas.push(`${aclara}**Su historial${de}${cuando}** (solo lo guardado en este teléfono):`);
  lineas.push(`• **${r.total} oferta${r.total > 1 ? "s" : ""}** anotada${r.total > 1 ? "s" : ""}: ${r.con_trato} con trato registrado, ${r.activas} en curso, ${r.canceladas} cancelada${r.canceladas === 1 ? "" : "s"}.`);
  if (r.primera) lineas.push(`• Desde el ${fechaCorta(r.primera)}${r.ultima && fechaCorta(r.ultima) !== fechaCorta(r.primera) ? ` hasta el ${fechaCorta(r.ultima)}` : ""}.`);
  for (const x of r.frutas.slice(0, 6)) {
    const nom = x.fruta === "sin_fruta" ? "Sin fruta" : nombreFruta(D, x.fruta);
    let l = `• **${nom}**: ${x.ofertas} oferta${x.ofertas > 1 ? "s" : ""}, ${cantidadTexto(x.kg_ofrecidos, x.piezas_ofrecidas)} ofrecid${x.kg_ofrecidos || x.piezas_ofrecidas ? "as" : "o"}`;
    if (x.con_trato) l += `; ${x.con_trato} con trato${x.kg_vendidos ? ` (${cantidadTexto(x.kg_vendidos)})` : ""}`;
    if (x.precio_pedido_prom != null) l += `; pidió ${x.precio_pedido_min === x.precio_pedido_max ? `$${f2(x.precio_pedido_min)}` : `de $${f2(x.precio_pedido_min)} a $${f2(x.precio_pedido_max)}`}`;
    if (x.mejor_trato) l += `; mejor trato: **$${f2(x.mejor_trato.precio)}** (${fechaCorta(x.mejor_trato.fecha)})`;
    const rf = x.referencia_hoy;
    if (rf && x.precio_pedido_prom != null && rf.huerta) {
      const [a, b] = rf.huerta, p = x.precio_pedido_prom;
      l += `. Hoy, en huerta lo normal es $${f2(a)}–$${f2(b)}: lo que pidió ${p < a ? pinta("r", "queda abajo") : p > b ? pinta("v", "queda arriba") : pinta("a", "está dentro")}`;
    } else if (rf && x.precio_pedido_prom != null && rf.rural) {
      const p = x.precio_pedido_prom, r = rf.rural.precio_kg;
      l += `. En ${rf.rural.estado} al productor se le pagó en promedio $${f2(r)} en ${rf.rural.anio} (SIAP): lo que pidió ${p < r * 0.85 ? pinta("r", "queda abajo") : p > r * 1.15 ? pinta("v", "queda arriba") : pinta("a", "está cerca")}; hoy el mayoreo en ${rf.central} es $${f2(rf.precio)}`;
    } else if (rf && x.precio_pedido_prom != null) {
      const dif = (x.precio_pedido_prom / rf.precio - 1) * 100;
      l += `. Hoy en ${rf.central} se paga $${f2(rf.precio)} de mayoreo (lo que pidió en promedio queda ${pinta(dif >= 0 ? "v" : dif >= -15 ? "a" : "r", pct(dif))})`;
    }
    if (x.cobrado) l += `; cobrado: $${f2(x.cobrado)}`;
    lineas.push(`${l}.`);
  }
  if (r.frutas.length > 6) lineas.push(`• Y ${r.frutas.length - 6} fruta${r.frutas.length - 6 > 1 ? "s" : ""} más.`);
  // "¿Cuál fue mi mejor precio?": el mejor trato registrado; si no hay tratos, el precio más alto que pidió (y se dice que es pedido).
  if (/\bmejor(es)? precios?\b/.test(n)) {
    const tratos = r.frutas.flatMap((x) => (x.precios_trato || []).map((p) => ({ ...p, fruta: x.fruta }))).sort((a, b) => b.precio - a.precio);
    const pedidos = r.frutas.flatMap((x) => x.precios_pedidos.map((p) => ({ ...p, fruta: x.fruta }))).sort((a, b) => b.precio - a.precio);
    if (tratos.length) lineas.splice(1, 0, `**Su mejor precio con trato registrado: $${f2(tratos[0].precio)} por kilo** de ${nombreFruta(D, tratos[0].fruta).toLowerCase()}, el ${fechaCorta(tratos[0].fecha)}${tratos[0].comprador ? ` con ${tratos[0].comprador}` : ""}.`);
    else if (pedidos.length) lineas.splice(1, 0, `Todavía no registra ningún trato, así que no sé a cuánto vendió. **El precio más alto que ha pedido es $${f2(pedidos[0].precio)} por ${pedidos[0].unidad}** de ${nombreFruta(D, pedidos[0].fruta).toLowerCase()} (${fechaCorta(pedidos[0].fecha)}).`);
    else lineas.splice(1, 0, "Ninguna de sus ofertas tiene precio anotado ni trato registrado, así que no tengo un mejor precio que decirle.");
  }
  if (!r.con_trato) lineas.push("Nota: son ofertas anotadas, no ventas cerradas. Cuando acuerde con un comprador, toque «Aceptar» o «Registrar entrega» en la oferta y aquí contará como venta.");
  const ultima = (est.ofertas || []).find((o) => o.id === r.ids[0]);
  const botones = [...botonesBase];
  if (ultima && ultima.fruta) botones.splice(1, 0, { texto: "Repetir la última oferta", accion: { tipo: "repetir", oferta: ultima.id } });
  const vozFrutas = r.frutas.filter((x) => x.fruta !== "sin_fruta").slice(0, 2).map((x) => `${x.ofertas} de ${nombreFruta(D, x.fruta).toLowerCase()}`).join(" y ");
  const voz = `${compra ? "Aquí no se anotan compras, solo sus ventas. " : ""}Tiene ${r.total === 1 ? "una oferta anotada" : `${r.total} ofertas anotadas`}${cuando}${vozFrutas && !fruta ? `: ${vozFrutas}` : ""}, ` +
    `${r.con_trato ? `${r.con_trato === 1 ? "una" : r.con_trato} con trato` : "ninguna con trato registrado todavía"}. En la pantalla le dejo el detalle.`;
  return { texto: lineas.join("\n"), voz, botones, tarjetas: { tipo: "ofertas", lista: r.ids.slice(0, 12) }, historial: r };
}

// ---------------------------------------------------------------- documentos (HTML para imprimir o guardar como PDF)
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function documentoFicha(D, est, o) {
  const s = sugerirPrecio(D, est, o);
  const p = est.perfil || {};
  return `<h1>Oferta de ${esc(nombreFruta(D, o.fruta).toLowerCase())} de Colima</h1><p class="m">Folio ${esc(o.id)} · ${esc(new Date(o.creada).toLocaleDateString("es-MX"))}</p>` +
    `<table><tr><th>Producto</th><td>${esc(nombreFruta(D, o.fruta))}${o.calibre ? ` #${esc(o.calibre)}` : ""}${o.variedad ? ` ${esc(o.variedad)}` : ""}${o.calidad ? `, ${esc(o.calidad)}` : ""}</td></tr>` +
    `<tr><th>Cantidad</th><td>${o.kg ? `${f0(o.kg)} kg` : `${f0(o.piezas)} piezas`}</td></tr><tr><th>Disponible</th><td>${esc(fechaLarga(o.fecha))}</td></tr>` +
    `<tr><th>Origen</th><td>${esc(o.municipio || p.municipio || "")}, Colima</td></tr><tr><th>Entrega</th><td>${o.entrega === "destino" ? "Puesto en destino" : "En huerta (el comprador recoge)"}</td></tr>` +
    `<tr><th>Empaque</th><td>${esc(o.empaque || "por acordar")}</td></tr><tr><th>Precio</th><td>${o.precio ? `$${f2(o.precio)} por ${o.piezas ? "pieza" : "kg"}` : "A propuesta del comprador"}</td></tr>` +
    `<tr><th>Productor</th><td>${esc(p.nombre || "—")}</td></tr></table>` +
    (s ? `<h2>Referencia de mercado</h2><p>${esc(corto(s.central))}, ${esc(fechaLarga(s.fecha))}: ${f2(s.precio_central)} ${esc(s.unidad)} de mayoreo (SNIIM).` +
      `${s.pronostico ? ` Pronóstico ${esc(s.pronostico.mes)}: ${f2(s.pronostico.precio)} (rango ${f2(s.pronostico.min)}–${f2(s.pronostico.max)}).` : ""}</p>` : "") +
    `<p class="m">Referencias calculadas por AGROCOL con datos oficiales (SNIIM, SIAP). No es una garantía de precio.</p>`;
}

export function documentoAcuerdo(D, est, o) {
  const t = o.trato || {};
  // El mismo precio que la ficha: el del trato si lo hay, si no el de la oferta; el importe sale de ese precio.
  const precioAc = t.precio != null ? t.precio : o.precio != null ? o.precio : null;
  const totalAc = t.total != null ? t.total : precioAc != null ? (o.kg || o.piezas || 0) * precioAc : null;
  const p = est.perfil || {};
  return `<h1>Acuerdo de compraventa de fruta</h1><p class="m">Folio ${esc(o.id)} · ${esc(new Date(t.fecha_acuerdo || Date.now()).toLocaleDateString("es-MX"))}</p>` +
    `<table><tr><th>Vendedor (productor)</th><td>${esc(p.nombre || "________________")}, ${esc(o.municipio || p.municipio || "")}, Colima</td></tr>` +
    `<tr><th>Comprador</th><td>${esc(t.comprador || "________________")}</td></tr><tr><th>Producto</th><td>${esc(resumenOferta(D, o))}</td></tr>` +
    `<tr><th>Precio</th><td>${precioAc != null ? `$${f2(precioAc)} por ${o.kg ? "kg" : "pieza"}` : "A propuesta del comprador"}</td></tr><tr><th>Cantidad acordada</th><td>${o.kg ? `${f0(o.kg)} kg` : `${f0(o.piezas)} piezas`}</td></tr>` +
    `<tr><th>Importe estimado</th><td>${totalAc != null ? `$${f2(totalAc)} MXN` : "Por definir"}</td></tr><tr><th>Entrega</th><td>${esc(fechaLarga(o.fecha))}, ${o.entrega === "destino" ? "en las instalaciones del comprador" : "en la huerta del vendedor"}</td></tr>` +
    `<tr><th>Pago</th><td>Anticipo de ${t.anticipo_pct || 30} % al confirmar y el resto contra entrega, sobre el peso recibido</td></tr>` +
    `<tr><th>Calidad</th><td>${esc(o.calidad || "primera")}; el comprador revisa al recibir y anota merma y motivo</td></tr></table>` +
    `<p>Las partes acuerdan lo anterior de buena fe. Cualquier diferencia de peso o calidad se registra por escrito al momento de la entrega.</p>` +
    `<div class="f"><div>Vendedor<br><br>__________________</div><div>Comprador<br><br>__________________</div></div>` +
    `<p class="m">Formato generado por el asistente de AGROCOL. AGROCOL no es parte del acuerdo ni maneja el pago.</p>`;
}

// ---------------------------------------------------------------- venta directa (AGROCOL)
// El equipo consigue comprador, compra lo que ya está vendido y le paga al productor el mismo día, con comisión del 10 %.
// El número del equipo llega en D.whatsapp_equipo (config.local.js, fuera del repositorio público). Sin número no se inventa
// ningún contacto: se manda a la página Vender directo, que hace la cuenta.
export function mensajeVentaEquipo(D, o) {
  return `Hola, quiero que AGROCOL me ayude a vender mi fruta.\n${resumenOferta(D, o)}\nLa oferta la armé en el asistente.`;
}

export function venderConEquipo(D, est, o, guardar, ahora) {
  if (!o) return { mensajes: [{ texto: "No encontré esa oferta." }] };
  const num = String(D.whatsapp_equipo || "").replace(/\D/g, "");
  if (num.length < 10) {
    return { mensajes: [{ texto: "La venta directa con el equipo todavía no tiene WhatsApp publicado. Mientras tanto, en la página **Vender directo** puede ver cuánto recibiría: precio del comprador, flete, merma y comisión del 10 %, pagado el mismo día.",
      voz: "Todavía no está publicado el WhatsApp del equipo. En la página Vender directo puede ver cuánto recibiría.",
      botones: [{ texto: "Abrir Vender directo", accion: { tipo: "pedido_directo_productor" } }] }] };
  }
  const url = `https://wa.me/${num.length === 10 ? "52" + num : num}?text=${encodeURIComponent(mensajeVentaEquipo(D, o))}`;
  if (o.estado === "lista") guardar(cambiarEstado(o, "contactando", "ofrecida al equipo AGROCOL", ahora));
  return { abrir: url, mensajes: [{ texto: "Abrí WhatsApp con su oferta para el equipo. Revísela y envíela usted. Le contestamos con comprador, precio y fecha; usted cobra el mismo día de la entrega.",
    voz: "Le abrí WhatsApp con su oferta para el equipo. Revísela y envíela usted." }] };
}

export function comprarDirecto(D, fruta, estado) {
  const que = fruta ? ` ${articulo(D, fruta)}` : " fruta de Colima";
  const t = `Este asistente es para productores que venden su fruta, pero AGROCOL también le consigue${que} directo del productor, sin pasar por bodega: arme su pedido (fruta, calidad, kilos, fecha y lugar de entrega en Colima) y se lo mandamos al equipo por WhatsApp.${fruta ? " Abajo le dejo el precio de mayoreo de hoy como referencia." : ""}`;
  return { texto: t, voz: "AGROCOL le consigue la fruta directo del productor. Arme su pedido y se lo mandamos al equipo por WhatsApp.", botones: [{ texto: "Hacer pedido", accion: { tipo: "pedido_directo", fruta: fruta || null, estado: estado || null } }] };
}
