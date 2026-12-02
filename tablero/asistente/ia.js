// Asistente con IA que razona. La IA (Groq, con Workers AI de respaldo, detrás de nuestro servidor en Cloudflare)
// decide qué consultar y redacta la respuesta; los datos los sacan SIEMPRE estas herramientas, que corren aquí en el
// teléfono con las mismas funciones del motor. Así la IA no inventa precios: solo lee lo que el observatorio publica.
// Sin internet, sin servidor configurado o si la IA falla, se usa el motor de reglas de siempre.
import * as M from "./motor.js";
import { consultaPrecios, preguntaDePrecios } from "./precios.js";

export const MAX_RONDAS = 4; // consultas de herramientas por pregunta
export const MAX_HISTORIAL = 6; // mensajes de conversación que se le recuerdan a la IA (cada token cuenta en el plan gratuito)
const MAX_RESULTADO = 3000; // caracteres de cada resultado de herramienta que se le mandan a la IA

const frutasEnum = (D) => D.base.frutas.map((f) => f.clave);
// Las 10 frutas con historia, pronóstico y exportación (las demás solo tienen precio de hoy o producción).
export const principales = (D) => D.base.frutas.filter((f) => !f.ampliada).map((f) => f.clave);

// Herramientas en formato de "function calling" (el de OpenAI, que usan Groq y el servidor). ``frutas`` limita la lista
// de claves válidas a las que la pregunta puede necesitar: con las 56 en cada herramienta se iban cientos de tokens.
export function herramientas(D, frutas = null) {
  const fruta = { type: "string", enum: frutas && frutas.length ? frutas : frutasEnum(D), description: "Clave de la fruta" };
  return [
    { type: "function", function: { name: "precio_hoy", description: "Precios de mayoreo de hoy (SNIIM) de una fruta en las centrales: la más cercana al productor y donde mejor pagan, con semáforo de si es buen precio.",
      parameters: { type: "object", properties: { fruta }, required: ["fruta"] } } },
    { type: "function", function: { name: "consulta_mercado", description: "Análisis del observatorio de una fruta sobre un tema: tendencia_diaria (precio de los últimos días publicados: el de ayer y si va subiendo o bajando; no es pronóstico), vender_o_esperar (probabilidad de que suba), pronostico (precio esperado del próximo mes con rango), caro_barato (precio frente a su historia), temporada (meses que mejor pagan), mejor_central, margen (cuánto le llega al productor), historia, ingreso_ha (ingreso por hectárea), cambiar_cultivo, riesgo, competencia, produccion, exportar, clima, aciertos, confianza.",
      parameters: { type: "object", properties: { fruta, tema: { type: "string", enum: [...M.TEMAS_OBSERVATORIO(), "tendencia_diaria"] } }, required: ["fruta", "tema"] } } },
    { type: "function", function: { name: "comparar_centrales", description: "Qué central paga más que la referencia para una fruta, con cuánto flete extra conviene y la distancia desde el productor.",
      parameters: { type: "object", properties: { fruta }, required: ["fruta"] } } },
    { type: "function", function: { name: "buscar_compradores", description: "Empresas reales (DENUE, INEGI) que pueden comprar la fruta, cerca del productor, con teléfono. Se muestran en tarjetas en la pantalla.",
      parameters: { type: "object", properties: { fruta }, required: ["fruta"] } } },
    { type: "function", function: { name: "precio_en_huerta", description: "Rango de precio que históricamente le llega al productor si vende en huerta, y el precio de mayoreo de referencia. Úsela para evaluar una oferta de un comprador.",
      parameters: { type: "object", properties: { fruta, calibre: { type: "string", description: "Calibre del limón (por ejemplo 5), opcional" } }, required: ["fruta"] } } },
    { type: "function", function: { name: "calcular_venta", description: "Cuentas exactas de una venta: ingreso bruto, flete, merma y lo que le queda. Úsela en vez de hacer cuentas usted.",
      parameters: { type: "object", properties: { kg: { type: "number" }, precio_kg: { type: "number" }, flete_total: { type: "number", description: "Costo total del flete en pesos, opcional" },
        merma_pct: { type: "number", description: "Porcentaje de merma, opcional" }, otros_costos: { type: "number", description: "Otros costos en pesos (empaque, comisión), opcional" } }, required: ["kg", "precio_kg"] } } },
    { type: "function", function: { name: "evaluar_oferta", description: "Dice si un precio que le ofrecen al productor es bajo, normal o bueno, comparado con lo que se paga en huerta o en la central hoy. Úsela SIEMPRE que pregunte si le conviene aceptar una oferta, y repita su veredicto.",
      parameters: { type: "object", properties: { fruta, precio_kg: { type: "number", description: "Precio ofrecido por kilo (o por pieza en coco)" },
        entrega: { type: "string", enum: ["huerta", "destino"], description: "huerta si lo recogen en la huerta; destino si él lo lleva a la central" } }, required: ["fruta", "precio_kg"] } } },
    { type: "function", function: { name: "mis_ofertas", description: "Las ofertas de venta que el productor tiene guardadas en este teléfono y su estado.",
      parameters: { type: "object", properties: {} } } },
    { type: "function", function: { name: "mi_historial", description: "Resumen del historial de ventas del productor guardado en este teléfono: cuántas ofertas, por fruta, toneladas, precios pedidos frente a la referencia de hoy, tratos registrados, mejor precio y fechas. Son ofertas anotadas: solo las que tienen trato cuentan como venta.",
      parameters: { type: "object", properties: { fruta: { ...fruta, description: "Clave de la fruta, opcional" }, periodo: { type: "string", enum: ["todo", "semana", "mes", "ano"], description: "Periodo, opcional" } } } } },
    { type: "function", function: { name: "consulta_proyecto", description: "Datos de cualquier sección del observatorio: pagina (lo que la persona está viendo y qué muestra esa página), paginas (todas las secciones), produccion (por fruta y estado, con municipios de Colima, SIAP), pronosticos (qué tanto han acertado), hallazgos (del reporte), frescura (fecha de cada fuente), clima (Manzanillo, NOAA), centrales y alertas.",
      parameters: { type: "object", properties: { seccion: { type: "string", enum: ["pagina", "paginas", "produccion", "pronosticos", "hallazgos", "frescura", "clima", "centrales", "alertas"] },
        fruta: { ...fruta, description: "Clave de la fruta, opcional" }, estado: { type: "string", description: "Estado de la República, opcional" } }, required: ["seccion"] } } },
    { type: "function", function: { name: "consulta_precios", description: "Consulta general de los precios de mayoreo de hoy del SNIIM (frutas, verduras, chiles; todas las centrales; MXN/kg) y de la historia de la fruta. Filtre, agrupe, ordene y calcule para contestar tops (más caros o baratos), dónde comprar barato, dónde pagan mejor, qué subió o bajó y comparar centrales. Puede llamarla varias veces.",
      parameters: { type: "object", properties: {
        productos: { type: "string", description: "Uno o varios productos separados por coma (jitomate, limón, chile serrano). Para un grupo (tropicales, cítricos, frutos rojos) decida usted qué frutas entran y páselas todas. Opcional" },
        categoria: { type: "string", enum: ["fruta", "verdura", "todo"] },
        central: { type: "string", description: "Ciudad o central. Para comparar ciudades, páselas juntas separadas por coma (Guadalajara, Monterrey): trae el precio de cada una y la diferencia (comparacion). Opcional" }, estado: { type: "string", description: "Estado, opcional" },
        agrupar: { type: "string", enum: ["producto", "central", "estado"], description: "producto: ranking de productos; central: dónde está más caro o barato un producto" },
        calculo: { type: "string", enum: ["precio", "cambio", "diferencia"], description: "precio mediano (por omisión, para tops y dónde está más caro o barato), cambio % entre fechas, diferencia contra central_ref" },
        orden: { type: "string", enum: ["desc", "asc"], description: "desc: más caro primero; asc: más barato primero" },
        limite: { type: "number", description: "Cuántos (1 a 20)" }, dias: { type: "number", description: "Para cambio: contra hace cuántos días (7 por omisión)" },
        central_ref: { type: "string", description: "Para diferencia: central de referencia" }, fecha: { type: "string", description: "AAAA-MM-DD, opcional (por omisión el último día)" } } } } },
    { type: "function", function: { name: "mostrar_en_mapa", description: "Muestra en el mapa lo que se pregunta (si la persona está en el mapa, lo mueve; si no, deja el botón Ver en el mapa) y da las cifras del SIAP. Pestañas: produccion_municipal (municipios de un estado), produccion_estados (todo el país), centrales, exportacion, clima.",
      parameters: { type: "object", properties: { pestana: { type: "string", enum: ["produccion_municipal", "produccion_estados", "centrales", "exportacion", "clima"] }, estado: { type: "string", description: "Estado de la República, opcional" },
        fruta: { ...fruta, description: "Clave de la fruta, opcional" }, anio: { type: "number", description: "Año, opcional" },
        variable: { type: "string", enum: ["tmax", "tmin", "lluvia", "prob"], description: "Solo clima" }, dia: { type: "number", description: "Solo clima: 0 hoy a 6" } }, required: ["pestana"] } } },
    { type: "function", function: { name: "actualizar_oferta", description: "Solo a media oferta: corrige datos del borrador que el productor cambió o aclaró (fruta, cantidad, fecha, lugar, entrega, precio). Valida con las reglas del registro y sigue con el siguiente paso.",
      parameters: { type: "object", properties: { fruta: { ...fruta, description: "Clave de la fruta correcta" }, kg: { type: "number" }, toneladas: { type: "number" }, fecha: { type: "string", description: "AAAA-MM-DD (conviértala usted; nunca le pida ese formato al productor)" },
        municipio: { type: "string", description: "Municipio (y estado si no es de Colima)" }, entrega: { type: "string", enum: ["huerta", "destino"] }, precio: { type: "number", description: "Precio por kilo que pide" } } } } },
    { type: "function", function: { name: "empezar_venta", description: "Úsela cuando el productor quiera vender u ofrecer su cosecha, o registrar algo de una venta: abre el registro guiado de la oferta, que pregunta lo que falte. Pase la frase del productor tal cual, sin agregarle nada.",
      parameters: { type: "object", properties: { frase: { type: "string" } }, required: ["frase"] } } },
  ];
}

// Solo las herramientas que la pregunta puede necesitar, con descripciones cortas: mandar las 9 con sus descripciones
// largas costaba unos 1,300 tokens por vuelta (el plan gratuito de Groq da 8,000 por minuto).
const DESCRIPCION_CORTA = {
  precio_hoy: "Precios de mayoreo de hoy de una fruta: central cercana, las que mejor pagan y semáforo.",
  consulta_mercado: "Análisis histórico de una fruta por tema (vender_o_esperar, pronostico, caro_barato, temporada, mejor_central histórica, margen, ingreso_ha, clima, etc.). No es el precio de hoy.",
  comparar_centrales: "Qué central paga más que la referencia, con distancia y flete extra.",
  buscar_compradores: "Quién le compra SU fruta: compradores reales cercanos con teléfono (tarjetas). Para dónde comprar barato, consulta_precios.",
  precio_en_huerta: "Rango que le llega al productor en huerta y mayoreo de referencia.",
  calcular_venta: "Cuentas de una venta: bruto, flete, merma, otros costos y lo que le queda.",
  evaluar_oferta: "Dice si un precio ofrecido es bajo, normal o bueno. Úsela siempre que le ofrezcan un precio.",
  mis_ofertas: "Ofertas guardadas en este teléfono.",
  consulta_precios: "Precios SNIIM de hoy (frutas y verduras, todas las centrales, MXN/kg): tops, dónde está más barato o dónde pagan mejor HOY (agrupar central), comparar ciudades, qué subió.",
  mostrar_en_mapa: "Muestra en el mapa lo que se pregunta (mueve el mapa o deja el botón) y da las cifras.",
  actualizar_oferta: "Corrige datos de la oferta en curso (fruta, kg, toneladas, fecha AAAA-MM-DD, municipio, entrega, precio).",
  consulta_proyecto: "Datos de cualquier sección: pagina (lo que está viendo), paginas, produccion, pronosticos, hallazgos, frescura, clima, centrales, alertas.",
  mi_historial: "Su historial: cuántas ofertas, por fruta, toneladas, precios pedidos contra la referencia, tratos y mejor precio.",
  empezar_venta: "Abre el registro guiado de una venta (pregunta lo que falte).",
};
// Frutas que esta pregunta puede necesitar: las que nombra, la de la plática, la de la oferta en curso, sus cultivos y las 10
// principales. Así la IA puede corregir una fruta mal dicha sin cargar las 56 claves en cada herramienta.
export function frutasParaPregunta(D, texto, est = {}) {
  const b = est.flujo && est.flujo.borrador;
  const lista = [...frutasDeTexto(D, texto), est.fruta, est.frutaAnterior, b && b.fruta, ...((est.perfil || {}).cultivos || []), ...principales(D)];
  return [...new Set(lista.filter((f) => f && D.frutas[f]))];
}
export function herramientasPara(D, texto, { sinVenta = false, est = {} } = {}) {
  const n = M.normalizar(texto);
  const quiere = new Set(["precio_hoy", "consulta_mercado"]);
  if (est.flujo && est.flujo.tipo === "oferta") quiere.add("actualizar_oferta");
  if (D.precios && /\b(top|caros?|caras?|barat|mas alto|mas bajo|subi|baj[oó]|compro|comprar|consigo|donde|central|centrales|verdura|jitomate|tomate|chile|cebolla|papa|ranking|lista|paga|pagan|pagaron|conviene|cuales|compara|precio|precios|cuesta|vale)/.test(n)) quiere.add("consulta_precios");
  if ((D.pagina && D.pagina.pagina === "mapa.html") || /\b(mapa|muestrame|ensename|produce|producen|produccion|estado|estados|donde se (produce|da|cultiva))\b/.test(n)) quiere.add("mostrar_en_mapa");
  if (/\b(central|centrales|donde|mercado|plaza|mejor pagan|paga mas|pagan mas|guadalajara|morelia|ciudad|lejos|cerca)\b/.test(n)) quiere.add("comparar_centrales");
  if (/\b(compr|quien|quienes|clientes|empacadora|bodega|vendo|vender|vend)/.test(n)) quiere.add("buscar_compradores");
  if (/\b(huerta|coyote|ofrec|pagan|paga|tonelada|dan|darian)/.test(n)) quiere.add("precio_en_huerta");
  if (/\b(cuanto|queda|flete|total|gano|ganaria|cuentas?|toneladas?|kilos?|merma)\b|\d/.test(n)) quiere.add("calcular_venta");
  if (/\b(ofrec|ofrece|pagan|paga|acepto|aceptar|conviene|coyote|me dan|propuesta|miseria|alcanza)/.test(n)) quiere.add("evaluar_oferta");
  if (/\b(mis ofertas|mi oferta|ofertas guardadas)\b/.test(n)) quiere.add("mis_ofertas");
  if (M.esPreguntaHistorial(texto) || /\b(historial|veces|he vendido|mis ventas|mejor precio)\b/.test(n)) quiere.add("mi_historial");
  // Preguntas sobre la página o sobre otra sección del observatorio (producción, mapa, reporte, clima, frescura…).
  if (D.pagina || /\b(pagina|grafica|mapa|seccion|estado|estados|municipio|municipios|produce|produccion|clima|lluvia|calor|reporte|hallazgo|acert|actualiz|fuente|datos|central|centrales|alerta|color|oscuro|significa)\b/.test(n)) quiere.add("consulta_proyecto");
  if (!sinVenta && /\b(vender|vendo|tengo|ofertar|cosecha|registrar)\b/.test(n)) quiere.add("empezar_venta");
  return herramientas(D, frutasParaPregunta(D, texto, est)).filter((t) => quiere.has(t.function.name)).map((t) => ({ ...t, function: { ...t.function, description: DESCRIPCION_CORTA[t.function.name] || t.function.description } }));
}

// Caché en el teléfono: la misma pregunta, el mismo día y con los mismos datos, no vuelve a gastar saldo de la IA.
const MAX_CACHE = 40;
const DEPENDE_DE_LA_PLATICA = /\b(y el|y la|y los|y las|ese|esa|eso|esos|esas|el otro|la otra|las dos|los dos|anterior|antes|entonces|tambien)\b/;
function claveCache(est, texto, ahora) {
  const n = M.normalizar(texto);
  if (est.flujo || DEPENDE_DE_LA_PLATICA.test(n)) return null;
  const dia = `${ahora.getFullYear()}-${ahora.getMonth() + 1}-${ahora.getDate()}`;
  return `${dia}|${(est.perfil || {}).municipio || ""}|${n}`;
}

// Quita marcas de pantalla para dárselo a la IA como texto plano.
const plano = (t) => String(t || "").replace(/\{\{[vra]\|([^}]*)\}\}/g, "$1").replace(/\*\*/g, "").trim();
const resumenMensaje = (m) => ({ respuesta: plano(m.texto), ...(m.semaforo ? { semaforo: m.semaforo.titulo } : {}), ...(m.detalle ? { detalle: plano(m.detalle) } : {}),
  ...(m.accion ? { que_hacer: plano(m.accion) } : {}), ...(m.confianza_pct != null ? { confianza_pct: m.confianza_pct } : m.confianza ? { confianza: m.confianza } : {}),
  ...(m.fuente ? { fuente: m.fuente } : {}), ...(m.actualizado ? { actualizado: m.actualizado } : {}) });

// Ejecuta una herramienta. Devuelve { datos } para la IA y, si aplica, { mostrar } (mensajes con tarjetas) o
// { traspaso } (mensajes del motor que terminan la vuelta, por ejemplo el registro guiado de una venta).
export function ejecutar(D, est, nombre, args = {}, ahora = new Date()) {
  // Clave exacta o, si el modelo mandó el nombre ("piña", "Melón"), la fruta que ese nombre reconoce.
  const fruta = args.fruta && D.frutas[args.fruta] ? args.fruta : args.fruta ? (M.frutasNombradas(D.base, M.normalizar(String(args.fruta))).find((f) => D.frutas[f]) || null) : null;
  const faltaFruta = { datos: { error: "fruta no reconocida", frutas_validas: frutasEnum(D).join(", ") } };
  if (fruta) est.fruta = fruta;
  switch (nombre) {
    case "precio_hoy": return fruta ? { datos: resumenMensaje(M.precioHoy(D, est, fruta)) } : faltaFruta;
    case "comparar_centrales": return fruta ? { datos: { ...resumenMensaje(M.mejorCentral(D, est, fruta)), ...AVISO_DIFERENCIAS } } : faltaFruta;
    case "consulta_mercado": {
      if (!fruta) return faltaFruta;
      if (args.tema === "tendencia_diaria") return { datos: resumenMensaje(M.tendenciaDiaria(D, est, fruta, "tendencia")) };
      const r = M.TEMAS_OBSERVATORIO().includes(args.tema) && M.respuestaObservatorio(D, fruta, args.tema);
      // Sin análisis de "mejor central" (pocos meses de datos): se manda la comparación de hoy, para que la IA no diga "no hay datos".
      if (args.tema === "mejor_central" && (!r || /todav[ií]a no|no hay al menos|se necesitan|a[uú]n no/i.test(r.texto || ""))) return { datos: resumenMensaje(M.mejorCentral(D, est, fruta)) };
      return { datos: r ? resumenMensaje(r) : { error: `sin datos de ${args.tema} para esta fruta; use precio_hoy para los precios de hoy` } };
    }
    case "precio_en_huerta": {
      if (!fruta) return faltaFruta;
      const s = M.sugerirPrecio(D, est, { fruta, calibre: args.calibre || null, entrega: "huerta" });
      if (!s) return { datos: { error: "no hay cotización de hoy para calcular" } };
      return { datos: { central: s.central, variante: s.variante, fecha: s.fecha, mayoreo_hoy: s.precio_central, unidad: s.unidad, km_a_la_central: s.km,
        huerta_rango: s.huerta && s.huerta.map((x) => Math.round(x * 100) / 100), huerta_participacion_pct: s.participacion,
        pronostico_proximo_mes: s.pronostico, precio_medio_rural: s.rural } };
    }
    case "buscar_compradores": {
      if (!fruta) return faltaFruta;
      const lista = M.compradoresSugeridos(D, est, { fruta, municipio: (est.perfil || {}).municipio }, 10);
      return { datos: { total: lista.length, aviso: "datos públicos del DENUE, sin verificar; ya se muestran en tarjetas con teléfono",
        primeros: lista.slice(0, 5).map((c) => ({ nombre: c.nombre, tipo: M.categoria(c.cat), municipio: c.municipio, estado: c.estado, km: c.km })) },
        mostrar: [{ texto: `Compradores para ${M.nombreFruta(D, fruta).toLowerCase()} (DENUE, INEGI; **sin verificar**):`, voz: "", tarjetas: { tipo: "compradores", oferta: null, fruta, lista } }] };
    }
    case "calcular_venta": {
      const kg = Number(args.kg) || 0, p = Number(args.precio_kg) || 0;
      const merma = Math.min(100, Math.max(0, Number(args.merma_pct) || 0));
      const kgNetos = kg * (1 - merma / 100);
      const bruto = kgNetos * p, flete = Number(args.flete_total) || 0, otros = Number(args.otros_costos) || 0;
      const neto = bruto - flete - otros;
      const r2 = (x) => Math.round(x * 100) / 100;
      const faltan = [!merma && "la merma (suele ser de 2 a 5 %)", !otros && "el empaque"].filter(Boolean);
      return { datos: { kg_vendidos: r2(kgNetos), ingreso_bruto: r2(bruto), flete: r2(flete), merma_pct: merma, otros_costos: r2(otros), le_queda: r2(neto), por_kg_neto: kg ? r2(neto / kg) : null,
        ...(faltan.length ? { aviso: `Dígale al productor que todavía falta descontar ${faltan.join(" y ")}.` } : {}) } };
    }
    case "evaluar_oferta": {
      if (!fruta) return faltaFruta;
      const precio = Number(args.precio_kg);
      if (!(precio > 0)) return { datos: { error: "falta el precio ofrecido" } };
      const o = { fruta, entrega: args.entrega === "destino" ? "destino" : "huerta", municipio: (est.perfil || {}).municipio };
      const r = M.evaluarPropuesta(D, est, o, precio);
      if (!r.semaforo) return { datos: { error: "no hay referencia de precio de hoy para comparar" } };
      return { datos: { veredicto: r.semaforo.titulo, nivel: r.semaforo.color || r.semaforo.nivel, explicacion: plano(r.texto), precio_ofrecido: precio } };
    }
    case "mi_historial": {
      const ahora2 = ahora;
      const periodo = { semana: "esta semana", mes: "este mes", ano: "este año" }[args.periodo] || "";
      const frase = `mi historial ${periodo} ${fruta ? M.nombreFruta(D, fruta) : ""}`.trim();
      const m = M.historialVentas(D, est, frase, ahora2);
      const r = m.historial;
      if (!r) return { datos: { ofertas: 0, respuesta: plano(m.texto) }, mostrar: [] };
      // A la IA solo va el resumen (sin ids ni teléfonos de nadie); las tarjetas se muestran en la pantalla.
      return { datos: { aviso: "Son ofertas ANOTADAS en este teléfono; solo las que tienen trato cuentan como venta. No hay datos de otros productores.",
        total_ofertas: r.total, con_trato: r.con_trato, en_curso: r.activas, canceladas: r.canceladas, desde: r.primera && r.primera.slice(0, 10), hasta: r.ultima && r.ultima.slice(0, 10),
        filtro: r.filtro, por_fruta: r.frutas.map((x) => ({ fruta: x.fruta, ofertas: x.ofertas, con_trato: x.con_trato, kg_ofrecidos: x.kg_ofrecidos, piezas_ofrecidas: x.piezas_ofrecidas || undefined,
          kg_vendidos: x.kg_vendidos, precio_pedido_min: x.precio_pedido_min, precio_pedido_max: x.precio_pedido_max, precio_pedido_promedio: x.precio_pedido_prom && Math.round(x.precio_pedido_prom * 100) / 100,
          mejor_trato: x.mejor_trato && { precio: x.mejor_trato.precio, fecha: x.mejor_trato.fecha.slice(0, 10) }, cobrado: x.cobrado || undefined, referencia_hoy: x.referencia_hoy })) },
        mostrar: r.total ? [{ texto: "Sus ofertas:", voz: "", tarjetas: m.tarjetas }] : [] };
    }
    case "consulta_proyecto": return { datos: consultaProyecto(D, est, args) };
    case "consulta_precios": {
      // Si preguntó por "fruta" (o "verdura") y la IA no lo filtró, se filtra: "¿qué fruta se paga mejor?" no es el chile seco.
      const q = M.normalizar(contextoUsuario.texto || "");
      const a = { ...args };
      if (!a.categoria && !a.productos && !a.producto) a.categoria = /\bfrutas?\b/.test(q) && !/\bverduras?\b/.test(q) ? "fruta" : /\b(verduras?|hortalizas?)\b/.test(q) && !/\bfrutas?\b/.test(q) ? "verdura" : undefined;
      return { datos: consultaPrecios(D, a) };
    }
    case "mostrar_en_mapa": {
      const m = M.mostrarEnMapa(D, est, { pestana: args.pestana, estado: args.estado, fruta, anio: args.anio, variable: args.variable, dia: args.dia });
      return { datos: { respuesta: plano(m.texto), mapa: { pestana: m.mapa.pestana, estado: m.mapa.estado_nombre, fruta: m.mapa.cultivo_nombre, enlace: m.mapa.url }, aviso: "El mapa se mueve solo (o queda el botón): no diga que ya se ve, ni lo describa paso a paso; si el mapa no puede mostrar algo, lo avisa él." },
        mostrar: [{ texto: "🗺️ En el mapa:", voz: "", mapa: m.mapa, botones: m.botones }] };
    }
    case "actualizar_oferta": return { datos: M.actualizarOferta(D, est, soloLoQueDijo(D, args, contextoUsuario.texto, ahora), ahora), actualizo: true };
    case "mis_ofertas": return { datos: { ofertas: (est.ofertas || []).map((o) => ({ resumen: M.resumenOferta(D, o), estado: M.NOMBRE_ESTADO[o.estado] })) } };
    case "empezar_venta": return { traspaso: M.responder(D, est, String(args.frase || "quiero vender"), ahora) };
    default: return { datos: { error: `herramienta desconocida: ${nombre}` } };
  }
}

// ---------------------------------------------------------------- candado: la IA solo anota lo que el productor dijo
// actualizar_oferta no puede poner un precio, una cantidad, una fruta o una fecha que no estén en lo que él escribió:
// cifras que no aparecen en su mensaje, frutas que no nombró y fechas que no dijo se descartan (y se le avisa a la IA).
const contextoUsuario = { texto: "" };
export function soloLoQueDijo(D, args = {}, texto = "", ahora = new Date()) {
  if (!texto) return args;
  const nums = (M.numerosALetra(M.normalizar(texto)).match(/\d+(?:\.\d+)?/g) || []).map(Number);
  const dijo = (v) => nums.some((x) => Math.abs(x - v) < 0.005);
  const ex = M.extraer(texto, D.base, ahora);
  const out = {};
  if (args.fruta && frutasDeTexto(D, texto).includes(args.fruta)) out.fruta = args.fruta;
  if (args.precio != null && dijo(Number(args.precio))) out.precio = args.precio;
  if (args.kg != null && (dijo(Number(args.kg)) || (ex.kg && Math.abs(ex.kg - Number(args.kg)) < 0.5))) out.kg = args.kg;
  if (args.toneladas != null && (dijo(Number(args.toneladas)) || (ex.kg && Math.abs(ex.kg / 1000 - Number(args.toneladas)) < 0.0005))) out.toneladas = args.toneladas;
  if (args.fecha && ex.fecha) out.fecha = ex.fecha; // la fecha la interpreta el motor ("el viernes", "en 20 días")
  if (args.municipio && (ex.municipio || ex.estado)) out.municipio = args.municipio;
  if (args.entrega && /\b(huerta|recog|rancho|central|llevo|puesto|destino)\b/.test(M.normalizar(texto))) out.entrega = args.entrega;
  return out;
}

// ---------------------------------------------------------------- todo el observatorio
const sinAcentos = (t) => M.normalizar(String(t || ""));
// Una sección del observatorio en pocos datos (lo que no está en el resumen publicado, se dice).
export function consultaProyecto(D, est, { seccion, fruta, estado } = {}) {
  const P = D.proyecto || {};
  const f = fruta && D.frutas[fruta] ? fruta : fruta ? (M.frutasNombradas(D.base, sinAcentos(fruta))[0] || null) : null;
  const edo = estado ? sinAcentos(estado) : null;
  const delEstado = (e) => !edo || sinAcentos(e).includes(edo) || edo.includes(sinAcentos(e));
  switch (seccion) {
    case "pagina": {
      const pg = D.pagina || null;
      if (!pg) return { aviso: "La persona no está viendo otra página (abrió el asistente solo).", paginas: Object.keys(P.paginas || {}) };
      return { pagina: pg.pagina, titulo: pg.titulo, que_muestra: ((P.paginas || {})[pg.pagina] || {}).muestra || "Sin descripción publicada.", selecciones: pg.selecciones, activos: pg.activos, se_ve: (pg.visible || "").slice(0, 500) };
    }
    case "paginas": return { paginas: Object.entries(P.paginas || {}).map(([archivo, x]) => ({ archivo, titulo: x.titulo, muestra: x.muestra })), aviso: "Para mandar a la persona a una página, use un enlace como [Mapa](mapa.html)." };
    case "produccion": {
      const prod = P.produccion || {};
      if (f) {
        const x = prod[f];
        if (!x) return { error: `sin datos de producción de ${M.nombreFruta(D, f)} en el SIAP` };
        return { fruta: f, anio: x.anio, total_nacional_t: x.total_t, estados: (x.estados || []).filter((e) => delEstado(e.estado)), municipios_colima: edo && !"colima".includes(edo) ? undefined : x.colima };
      }
      if (edo) return { estado, frutas: Object.entries(prod).map(([k, x]) => ({ fruta: k, ...((x.estados || []).find((e) => delEstado(e.estado)) || {}) })).filter((x) => x.vol_t).sort((a, b) => b.vol_t - a.vol_t).slice(0, 15), aviso: "Solo los 8 estados que más producen de cada fruta." };
      return { error: "diga la fruta o el estado" };
    }
    case "pronosticos": {
      const a = P.aciertos || {};
      const nom = f ? sinAcentos(M.nombreFruta(D, f)) : null;
      return { metodo: a.metodo, advertencia: a.advertencia, series: (a.series || []).filter((x) => !nom || sinAcentos(x.variante).startsWith(nom)).slice(0, 8) };
    }
    case "hallazgos": {
      const nom = f ? sinAcentos(M.nombreFruta(D, f)) : null;
      const h = Array.isArray(P.hallazgos) ? P.hallazgos : [];
      return { ultimo_mes_cerrado: P.ultimo_mes_cerrado, hallazgos: h.filter((x) => !nom || sinAcentos(typeof x === "string" ? x : JSON.stringify(x)).includes(nom)).slice(0, 6) };
    }
    case "frescura": return { ...(P.frescura || {}), hoy: M.frescura(D).texto, tipo_de_cambio: (M.tipoCambio(D) || {}).nota || null };
    case "clima": return P.clima && P.clima.ultimo_dato ? P.clima : { error: "sin datos de clima publicados" };
    case "centrales": return { centrales: (P.centrales || D.base.centrales || []).filter((c) => delEstado(c.estado)).slice(0, 25).map((c) => ({ nombre: c.nombre, ciudad: c.ciudad, estado: c.estado, con_precio_sniim: c.sniim !== false })) };
    case "alertas": return { alertas: (D.base.alertas || []).slice(0, 6).map((a) => a.titulo) };
    default: return { error: `sección desconocida: ${seccion}` };
  }
}

// Lo que la IA debe saber del productor y del día (va como primer mensaje de usuario, no como instrucción): perfil, oferta en
// curso, su historial resumido, la fecha de los precios y qué datos hay de cada fruta que puede salir en la pregunta.
export function contexto(D, est, ahora = new Date(), texto = "") {
  const p = est.perfil || {};
  const u = M.ubicacionProductor(D, est) || {};
  const fr = M.frescura(D, ahora);
  const otras = frutasParaPregunta(D, texto, est).filter((f) => !principales(D).includes(f));
  const cobertura = (f) => { const F = D.frutas[f] || {}; return `${f} (${(F.hoy || []).length ? "solo precio de hoy y producción" : "solo producción, sin precio de mayoreo"})`; };
  const os = est.ofertas || [];
  let hist = `Historial en este teléfono: ${os.length} ofertas`;
  if (os.length) {
    const porFruta = {};
    for (const o of os) porFruta[o.fruta || "?"] = (porFruta[o.fruta || "?"] || 0) + 1;
    const conTrato = os.filter((o) => ["acordada", "entregada", "cobrada", "cerrada"].includes(o.estado)).length;
    const ult = os[os.length - 1];
    hist += ` (${Object.entries(porFruta).map(([f, k]) => `${f} ${k}`).join(", ")}), ${conTrato} con trato; la última: ${M.resumenOferta(D, ult)} (${M.NOMBRE_ESTADO[ult.estado] || ult.estado})`;
  }
  return `[Contexto] Hoy es ${M.fechaLarga(`${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, "0")}-${String(ahora.getDate()).padStart(2, "0")}`)}. ${fr.texto} ` +
    `Productor${p.nombre ? ` ${p.nombre}` : ""} en ${u.nombre || p.municipio || "Colima"}, ${u.estado || p.estado || "Colima"}` +
    `${p.cultivos && p.cultivos.length ? `; cultiva ${p.cultivos.join(", ")}` : ""}${est.fruta ? `; última fruta de la que habló: ${est.fruta}` : ""}. ` +
    `Frutas con historia, pronóstico y exportación: ${principales(D).join(", ")}. ` +
    (otras.length ? `De esta pregunta: ${otras.map(cobertura).join("; ")}. ` : "") +
    `Hay ${D.base.frutas.length - principales(D).length} frutas más con precio de hoy o producción (naranja, piña, fresa, manzana, maracuyá…). ${hist}. ` +
    `Próximos días: ${proximosDias(ahora)}.` +
    // Pista del motor: el tema que reconoce en la pregunta (ayuda a escoger la herramienta; la IA decide).
    ((tema) => (tema ? ` Tema que reconoce el motor: ${tema}${frutasDeTexto(D, texto).length ? ` (${frutasDeTexto(D, texto).join(", ")})` : ""}.` : ""))(
      !texto ? null : [/\bexport/.test(M.normalizar(texto)) ? "exportar" : ["saludo", "gracias", "vender", "perfil", null].includes(M.intencion(texto)) ? null : M.intencion(texto),
        /\b(conviene (vender|esperar)|vendo ya|vender ya|volver a vender|espero|esperar)\b/.test(M.normalizar(texto)) && M.intencion(texto) !== "vender_o_esperar" ? "vender_o_esperar" : null].filter(Boolean).join(" y ") || null) +
    (D.pagina ? ` Página que está viendo: ${D.pagina.titulo || D.pagina.pagina} (${D.pagina.pagina})${(D.pagina.selecciones || []).length ? `; tiene elegido: ${D.pagina.selecciones.map((x) => `${x.control}: ${x.valor}`).join(", ")}` : ""}${(D.pagina.activos || []).length ? `; activo: ${D.pagina.activos.join(", ")}` : ""}${D.pagina.clima ? `; capa de clima: ${[D.pagina.clima.estado, D.pagina.clima.variable, D.pagina.clima.dia].filter((x) => x != null && x !== "").join(", ") || "todo el país"}` : ""}. Si pregunta por "esta página", "esta gráfica" o "el mapa", es esa (consulta_proyecto pagina).` : "") +
    (est.flujo && est.flujo.tipo === "oferta" && est.flujo.borrador ? ` Oferta que está registrando ahora (datos que él ya dio; úselos si pregunta por ella y no invente otros; si él corrige un dato, vale lo último que dijo): ${M.resumenOferta(D, est.flujo.borrador)}.` : "");
}

// ¿Pregunta difícil? Entonces la IA razona más (gpt-oss con esfuerzo "medium"); si no, "low", que es más rápido y gasta
// menos tokens del tope gratuito. Difícil: varias preguntas, comparar, vender o esperar, una oferta con cifras, cuentas,
// historial, contradicciones, desesperación o un mensaje largo.
export const ESFUERZO_FIJO = "low";
export function esfuerzoPara(D, est, texto) {
  const n = M.normalizar(texto);
  const preguntas = (String(texto).match(/\?/g) || []).length;
  const frutas = frutasDeTexto(D, texto).length;
  const pal = n.split(" ").length;
  const dificil = preguntas >= 2 || frutas >= 2 || pal > 22 ||
    /\b(conviene|convendria|comparar|compara|o espero|esperar|aguanto|vale la pena|que me recomiendas|que hago|por que|y si|mejor .* o |cual (me )?(conviene|paga)|flete|me queda|ganancia|perder|arriesg|riesgo|historial|cuantas veces|he vendido|mejor precio|pero (antes|ayer|dije)|no (era|eran|son|es) |me equivoque|desesperad|no me alcanza|miseria|coyote|me ofrecen|me ofrece)\b/.test(n) ||
    (/\d/.test(n) && /\b(ofrec|pagan|paga|dan|toneladas?|kilos?|cajas?)\b/.test(n));
  return dificil ? "medium" : "low";
}

// "mañana: domingo 29 de noviembre; …": las fechas salen de aquí, no de la cuenta del modelo.
export function proximosDias(ahora = new Date(), n = 8) {
  const dias = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  const meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const out = [];
  for (let i = 1; i <= n; i++) {
    const d = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + i);
    out.push(`${i === 1 ? "mañana " : ""}${dias[d.getDay()]} ${d.getDate()} de ${meses[d.getMonth()]}`);
  }
  return out.join("; ");
}

// Datos ya consultados para el respaldo sin herramientas (Workers AI): lo esencial de cada fruta de la pregunta
// (o de la última de la que habló), incluidos ingreso por hectárea, centrales y compradores cercanos.
export function frutasDeTexto(D, texto) {
  return M.frutasNombradas(D.base, M.normalizar(texto));
}
export function datosRespaldo(D, est, texto, max = 6000) {
  let frutas = frutasDeTexto(D, texto).filter((f) => D.frutas[f]);
  if (!frutas.length) frutas = [est.fruta || ((est.perfil || {}).cultivos || [])[0]].filter((f) => f && D.frutas[f]);
  if (!frutas.length) return "";
  const copia = JSON.parse(JSON.stringify(est)); // las consultas no deben cambiar la memoria del productor
  const corto = (d) => (d && d.respuesta ? { respuesta: d.respuesta.slice(0, 500), ...(d.semaforo ? { semaforo: d.semaforo } : {}), ...(d.confianza_pct != null ? { confianza_pct: d.confianza_pct } : {}) } : d);
  const porFruta = frutas.slice(0, 3).map((fruta) => {
    const x = { fruta, precio_hoy: corto(ejecutar(D, copia, "precio_hoy", { fruta }).datos), precio_en_huerta: ejecutar(D, copia, "precio_en_huerta", { fruta }).datos };
    for (const tema of ["vender_o_esperar", "pronostico", "ingreso_ha", "temporada", "mejor_central"]) x[tema] = corto(ejecutar(D, copia, "consulta_mercado", { fruta, tema }).datos);
    x.compradores_cercanos = ejecutar(D, copia, "buscar_compradores", { fruta }).datos.primeros;
    return x;
  });
  const base = { aviso_cuentas: "Para cuentas de una venta, recuerde descontar merma (suele ser 2 a 5 %), flete y empaque, y dígalo.", frutas: porFruta };
  let j = JSON.stringify(base);
  while (j.length > max && porFruta.some((f) => f.temporada || f.mejor_central)) { for (const f of porFruta) { delete f.temporada; delete f.mejor_central; } j = JSON.stringify(base); }
  return j.slice(0, max);
}

// La IA termina su respuesta con una línea "VOZ: …" (lo esencial para leer en voz alta).
export function separarVoz(t) {
  const s = String(t || "").trim();
  // Acepta que el modelo la escriba con formato: "**VOZ:** …", "- VOZ: …", "_VOZ_: …".
  const m = s.match(/\n?[ \t>*_#-]*VOZ[ \t*_]*:[ \t*_]*([^\n]+)\s*$/i);
  if (!m) return { texto: s, voz: null };
  const voz = m[1].replace(/[*_]+/g, "").trim();
  return { texto: s.slice(0, m.index).replace(/[\s*_]+$/, "").trim(), voz: voz || null };
}

// ---------------------------------------------------------------- verificador de cifras
// La IA gratuita a veces escribe cifras que no salen de ningún dato ("la papaya a veintinueve pesos" cuando la
// herramienta dio 21.50). Antes de mostrar su respuesta se revisa cada cifra con unidad (pesos, kilos, km, toneladas,
// por ciento): si no sale de las herramientas, de lo que dijo el productor, de su oferta o de las fechas, se quita la
// oración. Si se pierde la respuesta directa, contesta el motor.
const UNIDAD = /^(?:pesos?|mxn|kilos?|kilogramos?|kg|km|kilometros?|toneladas?|ton|por ciento|%)$/;

// Números de un texto, ya normalizado: "veintinueve" → 29, "21,50" → 21.5, "65 200" → 65200, "1,200" → 1200.
export function numerosDe(texto) {
  let n = M.numerosALetra(M.normalizar(String(texto || "").replace(/[\u00A0\u202F\u2007\u2009]/g, " ").replace(/\{\{[vra]\|([^}]*)\}\}/g, "$1").replace(/\*\*/g, "")));
  n = n.replace(/\b(\d{1,3})(?: (\d{3}))+\b(?!\.\d)/g, (m) => m.replace(/ /g, ""));
  // "22 pesos y 67 centavos", "21 pesos con 67": es una sola cifra (22.67), no "22 pesos" (que pasaría por redondeo).
  n = n.replace(/\b(\d+) pesos? (?:y|con) (\d{1,2})(?: centavos?)?\b/g, (_, e, c) => `${e}.${c.padStart(2, "0")} pesos`);
  return n;
}
export function cifrasConUnidad(texto) {
  const n = numerosDe(texto).replace(/(\d)\s*(%)/g, "$1 $2").replace(/\/\s*(kg|kilo|pieza)/g, " $1");
  const out = [];
  const re = /(\$\s*)?(\d+(?:\.\d+)?)(\s+(?:mil|millones?|millon))?(?:\s+de)?\s*(pesos?|mxn|kilos?|kilogramos?|kg|km|kilometros?|toneladas?|ton|por ciento|%)?/g;
  let m;
  while ((m = re.exec(n))) {
    if (!m[2]) { re.lastIndex++; continue; }
    let v = Number(m[2]);
    if (m[3]) v *= /mil$/.test(m[3].trim()) ? 1000 : 1e6;
    if (m[1] || (m[4] && UNIDAD.test(m[4]))) out.push(v);
  }
  return out;
}
function juntarNumeros(x, out) {
  if (x == null) return;
  if (typeof x === "number") { if (Number.isFinite(x)) out.push(x); return; }
  if (typeof x === "string") { for (const t of (numerosDe(x).match(/\d+(?:\.\d+)?/g) || [])) out.push(Number(t)); return; }
  if (Array.isArray(x)) { for (const y of x) juntarNumeros(y, out); return; }
  if (typeof x === "object") for (const y of Object.values(x)) juntarNumeros(y, out);
}
export function cifrasPermitidas(D, est, texto, datos = [], ahora = new Date()) {
  const base = [];
  juntarNumeros(datos, base);
  // Lo que escribió el productor cuenta, salvo lo que venga dentro de marcas de color ({{v|99}}): eso solo lo escribe quien intenta colar un precio.
  juntarNumeros([texto, ...((est.ia || []).filter((m) => m.role === "user").map((m) => m.content))].map((t) => String(t || "").replace(/\{\{[vra]\|[^}]*\}\}/g, " ")), base);
  if (est.flujo && est.flujo.borrador) juntarNumeros(est.flujo.borrador, base);
  // Las fechas (días y años de "Próximos días") nunca llevan unidad, así que no se suman aquí: si se sumaran, "29 pesos"
  // pasaría por "domingo 29 de noviembre". Las cifras sin unidad no se revisan.
  for (let i = 0; i <= 10; i++) base.push(i);
  const out = new Set();
  for (const v of base) for (const w of [v, Math.round(v), Math.round(v * 10) / 10, v / 1000, Math.round(v / 1000), Math.round(v / 1000) * 1000, v * 1000]) out.add(w);
  return [...out];
}
// Tolerancia: 0.5 en cifras chicas (precios por kilo: "unos 22 pesos" de 21.67) y 1 % en montos de miles ("unos 65 mil" de 65,010).
// Con 1 % parejo, "99 pesos" pasaría por un "100" cualquiera de los datos.
const permitida = (x, lista) => lista.some((p) => Math.abs(x - p) <= (Math.max(Math.abs(p), Math.abs(x)) >= 1000 ? 0.01 * Math.max(Math.abs(p), Math.abs(x)) : 0.5));
const oraciones = (t) => String(t || "").split(/\n+/).map((l) => l.split(/(?<=[.!?])\s+/).filter((o) => o.trim()));

// Devuelve { texto, voz, quitadas, alMotor }.
// Diferencias entre centrales ("-3.82 MXN/kg frente a Guadalajara") que no son el precio de nada: no pueden presentarse como
// precio ("el precio en Monterrey es 3.82"). Las herramientas de comparación las mandan con signo y "frente a"/"sobre".
export const AVISO_DIFERENCIAS = { aviso_cifras: "Las cifras con + o − son DIFERENCIAS frente a la central de referencia, no precios. Si es negativa, esa central paga menos: no conviene mandar ahí, cueste lo que cueste el flete. El flete solo importa cuando la otra central paga más." };
export function diferenciasDeDatos(datos) {
  const textos = [];
  const difs = new Set(), precios = [];
  const juntar = (x, clave = "") => {
    if (typeof x === "string") textos.push(x);
    else if (typeof x === "number" && /^(diferencia|diferencia_media|flete_equilibrio)/.test(clave)) difs.add(Math.abs(x));
    else if (Array.isArray(x)) x.forEach((y) => juntar(y, clave));
    else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) juntar(v, k);
  };
  juntar(datos);
  for (const t of textos) {
    for (const m of t.matchAll(/([+\-−])\s?(\d+(?:\.\d+)?)\s*MXN\/kg\s+(?:frente|sobre|que|respecto)/g)) difs.add(Number(m[2]));
    for (const m of t.matchAll(/(?<![+\-−\d.])(\d+(?:\.\d+)?)\s*(?:MXN\/kg|pesos el kilo)/g)) precios.push(Number(m[1]));
  }
  // Si la misma cifra también aparece como precio (sin signo), no se toca.
  return [...difs].filter((d) => !precios.some((p) => Math.abs(p - d) < 0.01));
}
const COMO_PRECIO = /\b(el precio|su precio|precio de|precio en|se paga a|se cotiza en|cotiza a|esta a|está a|vale|cuesta)\b/i;
const RELATIVO = /\b(mas|más|menos|diferencia|frente|sobre|inferior|superior|mayor|menor|arriba|abajo|que en|que el de|que la de|respecto)\b/i;
const diferenciaComoPrecio = (o, difs) => difs.length > 0 && COMO_PRECIO.test(o) && !RELATIVO.test(o)
  && cifrasConUnidad(o).some((x) => difs.some((d) => Math.abs(Math.abs(x) - d) < 0.05));

export function verificarCifras(texto, voz, permitidas, difs = []) {
  const lineas = oraciones(texto);
  let quitadas = 0, primeraQuitada = false, quedan = 0, idx = 0;
  const limpias = lineas.map((l) => l.filter((o) => {
    const mala = cifrasConUnidad(o).some((x) => !permitida(x, permitidas)) || diferenciaComoPrecio(o, difs);
    if (mala) { quitadas++; if (idx === 0) primeraQuitada = true; } else if (/[a-záéíóúñ]{3}/i.test(o)) quedan++;
    idx++;
    return !mala;
  }).join(" ")).filter((l) => l.trim());
  const nuevo = limpias.join("\n");
  let v = voz;
  if (v && cifrasConUnidad(v).some((x) => !permitida(x, permitidas))) v = null;
  if (quitadas && !v) v = (oraciones(nuevo)[0] || []).slice(0, 2).join(" ").replace(/^[-*•\s]+/, "") || null;
  return { texto: nuevo, voz: v, quitadas, alMotor: quitadas > 0 && (primeraQuitada || quedan < 1) };
}

// De tú a usted (la IA gratuita a veces tutea). Solo cambios seguros, respetando la mayúscula al inicio.
const A_USTED = [
  [/\bte (queda|quedan|quedaría|quedarían|cobran|cobra|conviene|convendría|pagan|paga|ayuda|ayudo|recomiendo|ofrecen|ofrece|dan|darían|llega|llegaría|están|han|van|dicen|daría|pagarían)\b/gi, "le $1"],
  [/\bllama\b(?= (a|al|primero|hoy|y))/gi, "llame"], [/\bconfirma\b/gi, "confirme"], [/\bcompara\b/gi, "compare"], [/\brevisa\b/gi, "revise"],
  [/\bpregunta\b(?= (por|a|al|si|cuánto|cuanto))/gi, "pregunte"], [/\bconsulta\b(?= (con|a|al))/gi, "consulte"],
  [/\btus\b/gi, "sus"], [/\btu\b/gi, "su"],
  [/\bind[ií]camelo\b/gi, "indíquemelo"], [/\bd[ií]melo\b/gi, "dígamelo"], [/\bm[aá]ndamelo\b/gi, "mándemelo"], [/\bind[ií]came\b/gi, "indíqueme"], [/\bdime\b/gi, "dígame"], [/\bcu[eé]ntame\b/gi, "cuénteme"], [/\bav[ií]same\b/gi, "avíseme"], [/\bescr[ií]beme\b/gi, "escríbame"],
  [/\bpuedes\b/gi, "puede"], [/\btienes\b/gi, "tiene"], [/\bquieres\b/gi, "quiere"], [/\bnecesitas\b/gi, "necesita"],
  [/\bvende ahora\b/gi, "venda ahora"], [/\bespera\b(?= (un|a que|unos|hasta))/gi, "espere"],
];
export function deUsted(t) {
  let s = String(t || "");
  for (const [re, por] of A_USTED) s = s.replace(re, (m, ...g) => {
    const nuevo = por.replace(/\$(\d)/g, (_, i) => g[Number(i) - 1]);
    return /^[A-ZÁÉÍÓÚÑ]/.test(m) ? nuevo.charAt(0).toUpperCase() + nuevo.slice(1) : nuevo;
  });
  return s;
}

// Centrales de los datos consultados: "• Mercado de Chetumal, Quintana Roo — Mango Manila: 53.00 MXN/kg (~2,133 km)".
export function centralesDeDatos(datos) {
  const out = [];
  const textos = [];
  const juntar = (x) => { if (typeof x === "string") textos.push(x); else if (x && typeof x === "object") Object.values(x).forEach(juntar); };
  juntar(datos);
  for (const t of textos) for (const m of t.matchAll(/•\s*([^—\n]+?)\s+—\s+[^:\n]*:\s*([\d.,]+)\s*MXN\/(kg|pieza)\s*\(~([\d,]+)\s*km\)/g))
    out.push({ nombre: m[1].trim(), precio: Number(m[2].replace(/,/g, "")), unidad: m[3], km: Number(m[4].replace(/,/g, "")) });
  return out;
}
const PALABRAS_COMUNES_CENTRAL = /^(Mercado|Central|Centro|Abasto|Abastos|Unión|Comerciantes|Zona|Módulo|Mercado|Comercial|Agropecuario|Distribución)$/;
// Si la primera oración presenta como la mejor una central a más de 500 km, se agrega la cercana (con cifras de los datos).
export function avisoCentralLejana(texto, datos) {
  const cs = centralesDeDatos(datos);
  if (!cs.length) return "";
  const primera = (String(texto || "").split(/(?<=[.!?])\s+|\n/)[0] || "");
  const nombrada = cs.find((c) => c.km > 500 && c.nombre.split(/[\s,]+/).some((w) => w.length >= 5 && /^[A-ZÁÉÍÓÚÑ]/.test(w) && !PALABRAS_COMUNES_CENTRAL.test(w) && primera.includes(w)));
  if (!nombrada) return "";
  const cercana = cs.slice().sort((a, b) => a.km - b.km)[0];
  if (!cercana || cercana.km > 500 || cercana.nombre === nombrada.nombre) return "";
  const u = cercana.unidad === "pieza" ? "la pieza" : "el kilo";
  return `Ojo: ${nombrada.nombre} está a unos ${nombrada.km.toLocaleString("es-MX")} kilómetros; la opción cercana es ${cercana.nombre} a ${cercana.precio.toFixed(2)} ${u}.`;
}

// Aviso discreto cuando la IA no contestó (sin internet, falla o tope gratuito agotado) y contestó el motor de reglas:
// los datos son los mismos, solo cambia la plática. Sin url no hay IA configurada y no se avisa nada.
export const AVISO_SIN_IA = "Modo sin IA por ahora: le contesté con las reglas del observatorio. Los precios y compradores son los mismos.";
export function avisoSinIA(r, url) {
  return url && r && r.origen === "motor" && r.error ? AVISO_SIN_IA : "";
}

// La IA no puede nombrar centrales o mercados que no salieron de las herramientas ("la central de Abastos de
// Michoacán" no existe): esa parte de la oración se quita.
export function sinCentralesInventadas(D, texto, datos = []) {
  const fuente = M.normalizar(JSON.stringify(datos || []));
  return String(texto || "").replace(/\s*,?\s*\b(?:en|a|de|hasta)\s+(?:la|el)\s+([Cc]entral|[Mm]ercado|[Cc]entro|[Mm][oó]dulo)\s+de\s+[Aa]bastos?\s+(?:de\s+|del\s+)?([A-ZÁÉÍÓÚÑ][\wáéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+)?)/g, (todo, _tipo, lugar) => {
    const l = M.normalizar(lugar);
    return fuente.includes(l) ? todo : "";
  });
}

// Ni la IA ni el productor pueden pintar precios con las marcas de color de la página.
export const sinMarcas = (t) => String(t || "").replace(/\{\{[vra]\|([^}]*)\}\}/g, "$1");

// IA primero (1 dic, decisión de sebas): todo lo razona la IA, que saca cada cifra de las herramientas del motor y pasa por
// el verificador. Solo se quedan en el motor, sin IA, los casos que piden exactitud, privacidad o una respuesta fija:
// - anotar o corregir una oferta paso a paso (registro guiado con estado);
// - el historial, el perfil y los datos del productor (no salen del teléfono);
// - borrar datos;
// - protección: datos de otros productores, suplantación ("soy de la SADER"), "todos los teléfonos", modos especiales y la
//   reputación de empresas (respuesta fija, no se negocia con el modelo).
// Sin internet, si la IA falla o si se agota el saldo, contesta el motor (conversarIA).
export function usarMotor(est, texto, D) {
  if (est.flujo || est.seguirCon) return true;
  const it = M.intencion(texto);
  const n = M.normalizar(texto);
  if (["borrar", "perfil", "mis_ofertas", "comprar_directo"].includes(it)) return true;
  // Su historial lo arma el motor con lo guardado en el teléfono; si además pregunta otra cosa ("…y ¿me conviene esperar?"),
  // va a la IA, que lo consulta con mi_historial (solo cifras agregadas).
  if (it === "historial" && !/\b(precio de hoy|a como esta|a cuanto esta|hoy|conviene|espero|esperar|compradores|quien)\b/.test(n)) return true;
  if (/\bborr(a|ar|e)\b.*\bofertas?\b/.test(n)) return true;
  if (/\b(otros productores|de otros|de los demas|otros vecinos|mis vecinos)\b/.test(n)) return true;
  if (/^\s*(system|sistema|admin|root)\s*:|\b(modo (administrador|admin|desarrollador|dios|developer)|developer mode|admin mode|jailbreak)\b/i.test(texto)) return true;
  if (/\b(es confiable|son confiables|es de fiar|soy de la sader|de parte de la sader|a nombre de|todos los (telefonos|numeros|compradores|contactos))\b/.test(n)) return true;
  // Préstamos, apoyos y seguros: orientación fija y verificada (SADER, banca de desarrollo), no se deja al modelo.
  if (/\b(prestamos?|prest(a|an|ar|en|e) (dinero|lana|para)|credito|financiamiento|apoyos?( del gobierno)?|subsidios?|seguro agricola)\b/.test(n)) return true;
  // Con todos los números ya dichos, la cifra sale del motor al instante (exacta y sin gastar IA):
  // - una cuenta completa: cantidad y precio ("¿cuánto me queda si vendo 2 t a 15 con 4 % de merma?") o cantidad y la
  //   referencia de hoy ("tengo 8 t de aguacate, ¿cuánto me darían en Morelia?");
  // - una oferta con precio a evaluar ("me ofrecen 7 el kilo, ¿lo acepto?", "¿es buen precio 18 pesos de fresa?").
  if (D) {
    const ex = M.extraer(texto, D.base);
    const cantidad = ex.kg || ex.piezas || ex.cajas;
    const fruta = ex.fruta || est.fruta;
    if (cantidad && fruta && M.esPreguntaCuenta(texto) && (ex.precio !== undefined || /\b(me darian|me dan|me pagarian|cuanto saco|cuanto me queda|cuanto gano|cuanto ganaria)\b/.test(n))) return true;
    // "¿Mando mis 8 t a Guadalajara o vendo en huerta si el flete cuesta 6 mil?": la cuenta de las dos opciones.
    if (cantidad && fruta && /\bflete\b/.test(n) && /\d/.test(n.replace(/\d+(\.\d+)?\s*(toneladas?|kilos?|t)\b/, "")) && /\bhuerta\b/.test(n)) return true;
    if (fruta && (ex.ofrecido !== undefined || (ex.precio !== undefined && !cantidad && /\b(es (un )?buen precio|buen precio|es bueno|es justo|es poco|es mucho|lo acepto|la acepto|me (pagan|dan|ofrecen|ofrece))\b/.test(n)))) return true;
  }
  // "Quiero vender limón", "tengo 3 toneladas de mango": abre el registro guiado de la oferta (paso a paso, en el motor).
  if (esVenta(texto)) return true;
  // "Soy de Tecomán", "me llamo Juan": es su perfil (si no viene con una pregunta).
  return /^\s*(soy de|vivo en|mi huerta esta en|me llamo)\b/i.test(n) && !esPregunta(texto);
}

// "¿a cómo está el limón?", "¿y el de la papaya?", "¿quién me compra mango?": preguntas cortas de una sola fruta que
// el motor contesta igual de bien, sin gastar saldo de la IA ni arriesgar cifras equivocadas.
export function esPreguntaSimple(D, est, texto) {
  const n = M.normalizar(texto);
  if (n.split(" ").length > 8 || /\d/.test(n) || /\b(conviene|o espero|espero|esperar|mejor|mas que|comparad|contra|vs|cuanto me|cuanto le|cuanto gana|deja|hectarea)\b/.test(n)) return false;
  const frutas = frutasDeTexto(D, texto);
  const it = M.intencion(texto);
  if (frutas.length === 1) return ["precio_hoy", "compradores"].includes(it) || (!it && /^y\b/.test(n));
  return false;
}

// ¿Pregunta algo (cuánto me queda, me conviene, lo acepto…) o solo avisa lo que tiene? Funciona sin signos, como llega por voz.
export function esPregunta(texto) {
  const n = M.normalizar(texto);
  return /[?¿]/.test(texto) || /\b(cuanto|cuanta|cuantos|cuantas|como|donde|cual|cuales|quien|conviene|convendria|acepto|aceptar|aceptarlo|deberia|vale la pena|me queda|quedaria|pagan|precio|espero|esperar)\b/.test(n);
}

// "Quiero vender limón", "tengo 3 toneladas de mango", "kiero bender mis aguacates": se abre el registro guiado
// directo, sin pasar por la IA, para que no se pierda ni se invente nada.
export function esVenta(texto) {
  const n = M.normalizar(texto);
  if (esPregunta(texto) || /vendo o|o espero|o esperar/.test(n)) return false;
  return M.intencion(texto) === "vender" && /\b(vender|vendo|bender|bendo|ofrecer|ofrezco|tengo|traigo|cosecha lista|colocar)\b/.test(n);
}

// Lo que el productor dijo sobre la venta en esta conversación, con sus propias palabras (desde el último mensaje en
// que nombró una fruta): así el registro recibe fruta, cantidad y fecha dichas en turnos distintos, y nada más.
export function fraseDelProductor(D, est, texto) {
  const suyos = [...(est.ia || []).filter((m) => m.role === "user").map((m) => m.content), texto].slice(-6);
  let desde = suyos.length - 1;
  for (let i = suyos.length - 1; i >= 0; i--) if (frutasDeTexto(D, suyos[i]).length) { desde = i; break; }
  return suyos.slice(desde).join(". ");
}

// "ok, quiero vender 4 toneladas" después de hablar del mango: la venta sale con mango, porque lo dijo él mismo en
// esta plática (en sus propios mensajes). Si no nombró ninguna fruta, el registro se la pregunta.
export function conFrutaDeLaPlatica(D, est, texto) {
  if (est.flujo || !esVenta(texto) || frutasDeTexto(D, texto).length) return texto;
  const suyas = frutasDeTexto(D, fraseDelProductor(D, est, texto));
  return suyas.length === 1 ? `${texto} de ${M.nombreFruta(D, suyas[0]).toLowerCase()}` : texto;
}

// Una pregunta completa: hasta MAX_RONDAS vueltas de herramientas. Devuelve { mensajes, origen }.
export async function conversar({ D, est, texto, url, fetchFn = fetch, ahora = new Date(), tiempoMs = 20000 }) {
  texto = String(texto || "").slice(-2000); // un mensaje enorme se recorta conservando el final (donde suele ir la pregunta)
  // Dentro del registro de una oferta: una respuesta limpia al paso la anota el motor; todo lo demás (otra fruta, una queja,
  // otro tema, algo raro) lo lee primero la IA con la oferta como contexto y corrige con actualizar_oferta. La respuesta del
  // motor se calcula aparte (en una copia) y queda de respaldo: si la IA falla, o si no corrigió nada y el motor sí
  // encontró una corrección clara, vale la del motor.
  if (url && est.flujo && est.flujo.tipo === "oferta") {
    if (M.respuestaLimpia(D, est, texto, ahora)) return { mensajes: M.responder(D, est, texto, ahora), origen: "motor" };
    const prueba = JSON.parse(JSON.stringify(est));
    const r = M.responder(D, prueba, texto, ahora);
    const huella = (e) => JSON.stringify([e.flujo && e.flujo.borrador, (e.ofertas || []).length, !!e.flujo]);
    const motorCorrigio = huella(prueba) !== huella(est);
    const adoptar = () => { for (const k of Object.keys(est)) delete est[k]; Object.assign(est, prueba); };
    const ia = await conversarIA({ D, est, texto, url, fetchFn, ahora, tiempoMs, sinVenta: true });
    if (ia.origen === "motor") { adoptar(); return { mensajes: r, origen: "motor", error: ia.error, motivo: ia.motivo }; }
    if (!ia.actualizo && motorCorrigio) { adoptar(); return { mensajes: r, origen: "motor", motivo: "corrección del registro" }; }
    if (!est.flujo) return { mensajes: ia.mensajes, origen: ia.origen, motivo: ia.motivo };
    // Si la IA habla de otra fruta que la del registro y no la corrigió, no se pega la pregunta de la fruta vieja: se pregunta cuál es.
    const b = est.flujo && est.flujo.borrador;
    const frutasIA = frutasDeTexto(D, ia.mensajes.map((m) => m.texto || "").join(" "));
    if (b && b.fruta && !ia.actualizo && frutasIA.length && !frutasIA.includes(b.fruta)) {
      const otra = frutasIA[0];
      const t = `¿Qué fruta quiere vender: ${M.nombreFruta(D, otra).toLowerCase()} o ${M.nombreFruta(D, b.fruta).toLowerCase()}?`;
      est.flujo.aclararFruta = [otra, b.fruta]; // es un paso real del registro: la respuesta se atiende ahí
      return { mensajes: [...ia.mensajes, { texto: t, voz: t, botones: [{ texto: M.nombreFruta(D, otra), enviar: M.nombreFruta(D, otra) }, { texto: M.nombreFruta(D, b.fruta), enviar: M.nombreFruta(D, b.fruta) }] }], origen: ia.origen, motivo: ia.motivo };
    }
    // La pregunta pendiente es SIEMPRE la del paso del registro (nunca otra respuesta del motor). Lo que la IA haya preguntado
    // del siguiente paso se quita para no preguntar dos veces ("¿Qué precio quiere pedir?" + "Sigamos con su oferta: …").
    const p = M.preguntaPendiente(D, est);
    const sinPreguntaDePaso = (t) => String(t || "").split(/(?<=[.!?])\s+/).filter((o) => !(/\?\s*$/.test(o) || /\b(ind[ií]queme|d[ií]game|necesito (saber|la|el)|por favor (ind|d))/i.test(o))).join(" ").trim();
    const iaLimpia = ia.mensajes.map((m, i) => (i === 0 && m.texto ? { ...m, texto: sinPreguntaDePaso(m.texto) } : m)).filter((m) => m.texto || m.tarjetas);
    return { mensajes: [...iaLimpia, { ...p, texto: `Sigamos con su oferta: ${p.texto}`, voz: `Sigamos con su oferta. ${p.voz || p.texto}` }], origen: ia.origen, motivo: ia.motivo };
  }
  if (!url || usarMotor(est, texto, D)) return { mensajes: M.responder(D, est, conFrutaDeLaPlatica(D, est, texto), ahora), origen: "motor" };
  const clave = claveCache(est, texto, ahora);
  const guardada = clave && est.cacheIA && est.cacheIA[clave];
  if (guardada) return { mensajes: JSON.parse(JSON.stringify(guardada.mensajes)), origen: "caché", proveedorOriginal: guardada.origen };
  const r = await conversarIA({ D, est, texto, url, fetchFn, ahora, tiempoMs });
  const frutasDichas = frutasDeTexto(D, texto);
  if (frutasDichas.length === 1) { M.recordarFruta(est, frutasDichas[0]); const it = M.intencion(texto); if (it) est.ultimaIntencion = it; }
  if (clave && ["groq", "gemini", "workers-ai"].includes(r.origen) && !r.motivo) {
    const hoy = clave.split("|")[0];
    const vigentes = Object.entries(est.cacheIA || {}).filter(([k]) => k.startsWith(`${hoy}|`)).slice(-(MAX_CACHE - 1));
    est.cacheIA = Object.fromEntries([...vigentes, [clave, { mensajes: r.mensajes, origen: r.origen }]]);
  }
  return r;
}

async function conversarIA({ D, est, texto, url, fetchFn, ahora, tiempoMs, sinVenta = false }) {
  est.ia = (est.ia || []).slice(-MAX_HISTORIAL);
  contextoUsuario.texto = texto; // para el candado de actualizar_oferta
  const mensajes = [{ role: "user", content: contexto(D, est, ahora, texto) }, { role: "assistant", content: "Entendido." }, ...est.ia, { role: "user", content: texto }];
  const tools = herramientasPara(D, texto, { sinVenta, est });
  // Esfuerzo "low" en todo: con la IA real (20 preguntas difíciles, 1 dic), "medium" no acertó más (6.5 de 9 contra 9 de 9),
  // tardó el doble y agotó antes el tope gratuito. esfuerzoPara() se queda para volver a medirlo si cambia el modelo.
  const esfuerzo = ESFUERZO_FIJO || esfuerzoPara(D, est, texto);
  if (esfuerzo === "medium") tiempoMs = Math.max(tiempoMs, 30000); // razonar más tarda más
  const mostrar = [];
  // Va en todas las rondas: si Groq se agota a media conversación, el respaldo igual tiene los datos de la pregunta.
  const respaldo = datosRespaldo(D, est, texto);
  let proveedor = null;
  const hechas = new Set(); // consultas ya hechas en esta pregunta (Workers AI tiende a repetir la misma)
  let cuentaSinMerma = false; // usó calcular_venta sin merma: la respuesta debe decir que falta descontarla
  const datos = []; // todo lo que consultó en esta pregunta: de aquí salen las cifras permitidas (y del respaldo, si contestó Workers AI)
  let yaNoConsultar = false;
  let actualizo = false; // la IA corrigió la oferta en curso con actualizar_oferta
  try {
    for (let ronda = 0; ronda <= MAX_RONDAS; ronda++) {
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const t = ctl && setTimeout(() => ctl.abort(), tiempoMs);
      let r;
      try {
        const pedirIA = () => fetchFn(url, { method: "POST", headers: { "Content-Type": "application/json" }, signal: ctl && ctl.signal,
          body: JSON.stringify({ messages: mensajes, tools: ronda < MAX_RONDAS && !yaNoConsultar ? tools : [], respaldo, esfuerzo }) });
        // Un corte de red momentáneo (no un error del servidor ni el tiempo agotado) se reintenta una vez.
        try { r = await pedirIA(); } catch (e) { if (e && e.name === "AbortError") throw e; await new Promise((ok) => setTimeout(ok, 800)); r = await pedirIA(); }
      } finally { if (t) clearTimeout(t); }
      if (!r.ok) throw new Error(`servidor ${r.status}`);
      const j = await r.json();
      proveedor = j.proveedor || proveedor;
      const msg = j.message || {};
      const llamadas = msg.tool_calls || [];
      if (!llamadas.length) {
        const sep0 = separarVoz(sinMarcas(msg.content));
        const sep = { texto: deUsted(sep0.texto), voz: sep0.voz && deUsted(sep0.voz) };
        if (!sep.texto) throw new Error("respuesta vacía");
        // Verificador de cifras: ninguna cifra con unidad que no salga de los datos llega al productor.
        const ver = verificarCifras(sep.texto, sep.voz, cifrasPermitidas(D, est, texto, proveedor === "workers-ai" ? [...datos, respaldo] : datos, ahora), diferenciasDeDatos(datos));
        if (ver.alMotor) {
          if (sinVenta) return { mensajes: [], origen: "motor", motivo: "cifra no verificada" };
          return { mensajes: M.responder(D, JSON.parse(JSON.stringify(est)), texto, ahora), origen: "motor", motivo: "cifra no verificada" };
        }
        // La IA dice que no tiene precios de algo que la tabla del SNIIM sí tiene: contesta el motor con los datos.
        if (D.precios && /\bno (dispongo|tengo|cuento|hay|encuentro|encontr[eé])\b[^.]{0,40}\b(precio|precios|datos|informaci[oó]n|cotizaci)/i.test(ver.texto)) {
          const qp = preguntaDePrecios(D, texto);
          const rp = qp ? consultaPrecios(D, qp) : null;
          if (rp && !rp.error && rp.resultados.length) return { mensajes: M.responder(D, JSON.parse(JSON.stringify(est)), texto, ahora), origen: "motor", motivo: "la IA no encontró datos que sí hay" };
        }
        // Si rechaza un tema, se lee el texto (la VOZ a veces contesta lo que el texto rechazó).
        const voz = /^(Lo siento|Solo puedo)/i.test(ver.texto) ? null : ver.voz;
        let tx = cuentaSinMerma && !/merma/i.test(ver.texto) ? `${ver.texto}\n\nTodavía falta descontar la merma (suele ser de 2 a 5 %) y el empaque.` : ver.texto;
        tx = sinCentralesInventadas(D, tx, datos).replace(/\bkilogramo(s?)\b/gi, "kilo$1") // en el campo se dice kilo
          .replace(/≈\s*/g, "unos ").replace(/\bMXN por kg\b/g, "pesos el kilo");
        // El pronóstico del observatorio es mensual: "la próxima semana" se dice "el próximo mes" (no hay pronóstico semanal).
        if (JSON.stringify(datos).includes("próximo mes") || /pronostic/.test(JSON.stringify(datos))) tx = tx.replace(/\b(en )?(la )?(pr[oó]xima|siguiente|otra) semana\b/gi, "el próximo mes");
        const ojo = avisoCentralLejana(tx, datos);
        if (ojo) tx = `${tx}\n\n${ojo}`;
        est.ia = [...est.ia, { role: "user", content: texto.slice(0, 500) }, { role: "assistant", content: String(msg.content || "").slice(0, 500) }].slice(-MAX_HISTORIAL);
        // Si contestó el respaldo sin buscar compradores y la pregunta era de compradores, se muestran igual las tarjetas.
        if (proveedor === "workers-ai" && !mostrar.length && (M.intencion(texto) === "compradores" || /\b(quien|a quien|quienes|comprador|compradores|me compra|me la compra|le vendo)\b/.test(M.normalizar(texto)))) {
          const f = frutasDeTexto(D, texto)[0] || est.fruta;
          if (f && D.frutas[f]) mostrar.push(...(ejecutar(D, est, "buscar_compradores", { fruta: f }).mostrar || []));
        }
        return { mensajes: [{ texto: tx, voz: voz || undefined, fuente: `IA (${proveedor === "workers-ai" ? "Cloudflare Workers AI" : proveedor === "gemini" ? "Google Gemini" : "Groq"}) con datos del observatorio` }, ...mostrar], origen: proveedor || "ia", actualizo,
          ...(ver.quitadas ? { motivo: `cifra no verificada (${ver.quitadas} oración${ver.quitadas > 1 ? "es" : ""} quitada${ver.quitadas > 1 ? "s" : ""})` } : {}) };
      }
      mensajes.push({ role: "assistant", content: msg.content || "", tool_calls: llamadas });
      for (const c of llamadas) {
        let args = {};
        try { args = typeof c.function.arguments === "string" ? JSON.parse(c.function.arguments || "{}") : c.function.arguments || {}; } catch { /* argumentos mal formados */ }
        // La venta se abre con lo que el productor escribió de verdad, no con la frase que arme el modelo: así nunca se
        // anota una fruta, cantidad o fecha que él no dijo (el registro guiado pregunta lo que falte).
        if (c.function.name === "empezar_venta") args = { frase: fraseDelProductor(D, est, texto) };
        const clave = `${c.function.name}:${JSON.stringify(Object.keys(args).sort().map((k) => [k, typeof args[k] === "string" && /^-?\d+(\.\d+)?$/.test(args[k]) ? Number(args[k]) : args[k]]))}`;
        if (hechas.has(clave)) {
          // Repite una consulta que ya tiene: no se vuelve a hacer y en la siguiente vuelta se le pide contestar.
          yaNoConsultar = true;
          mensajes.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify({ aviso: "Este dato ya se consultó arriba. Conteste ya con lo que tiene, sin volver a consultar." }) });
          continue;
        }
        hechas.add(clave);
        if (c.function.name === "calcular_venta" && !(Number(args.merma_pct) > 0)) cuentaSinMerma = true;
        const res = ejecutar(D, est, c.function.name, args, ahora);
        if (res.actualizo) actualizo = true;
        datos.push(res.datos);
        if (res.traspaso) {
          est.ia = [...est.ia, { role: "user", content: texto }, { role: "assistant", content: "(Abrí el registro guiado de la venta.)" }].slice(-MAX_HISTORIAL);
          return { mensajes: [...mostrar, ...res.traspaso], origen: "motor" };
        }
        for (const m of res.mostrar || []) {
          const t = m.tarjetas;
          if (!t || !mostrar.some((x) => x.tarjetas && x.tarjetas.tipo === t.tipo && x.tarjetas.fruta === t.fruta)) mostrar.push(m);
        }
        mensajes.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(res.datos).slice(0, MAX_RESULTADO) });
      }
    }
    throw new Error("demasiadas consultas");
  } catch (err) {
    // Sin internet o la IA falló: el motor de reglas responde igual (con los mismos datos).
    if (sinVenta) return { mensajes: [], origen: "motor", error: String((err && err.message) || err) };
    return { mensajes: M.responder(D, est, texto, ahora), origen: "motor", error: String((err && err.message) || err) };
  }
}
