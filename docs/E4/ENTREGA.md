# Entrega E4 · Observatorio de Agro-Inteligencia Colimense (OAIC / AGROCOL)

Equipo: Sebastián Grageda Sandoval y José Negrete Orozco · Etiqueta: `e4` · Tablero: <https://sebastiangs-z.github.io/PROYECTO/>  
**Corte actualizado:** 8 de diciembre de 2026

## Resumen en tres líneas

OAIC (publicado como **AGROCOL**) captura diariamente precios mayoristas de SNIIM, clima NOAA NCEI, cartografía INEGI, producción municipal SIAP y comercio exterior UN Comtrade en capas Medallion inmutables (Bronce → Plata → Oro con SHA-256 y cuarentena). Con esa base genera pronósticos mensuales evaluados en holdout independiente con intervalos de 80/95 %, comparaciones pareadas entre plazas, experimento factorial $2^3$ y mapas multivariados PCA/MANOVA. Todo se publica automáticamente en GitHub Pages tras pasar integración continua (`ruff`, 238 pruebas Python con 73.65 % de cobertura, pruebas JS, `pip-audit`, `gitleaks` y puerta de datos).

## Rúbrica E4 · Demo Day y reporte final

| Criterio de la rúbrica | Puntos | Evidencia (enlace) | Nota del equipo |
|---|---:|---|---|
| Pitch (7 min) | 20 | [guion_defensa.md](guion_defensa.md) | Organizado alrededor de las 3 preguntas del cliente (obtener, demostrar, certificar) |
| Demo en vivo (+ Plan B) | 20 | <https://sebastiangs-z.github.io/PROYECTO/> · `.github/workflows/captura_diaria.yml` | Disparo en vivo por Actions → *Captura diaria TDL*; **pendiente** enlazar video Plan B grabado |
| Reporte de inteligencia (2 págs) | 20 | [`tablero/inteligencia.html`](../../tablero/inteligencia.html) · [reporte_inteligencia.md](reporte_inteligencia.md) | Hallazgos con p-valores, flete de equilibrio e incertidumbre explícita |
| Reporte técnico y relatoría final | 20 | [reporte_tecnico.md](reporte_tecnico.md) · [relatoria-final.md](../relatoria-final.md) | Reproducible desde Bronce; falta que José añada su reflexión individual en commit propio |
| Preguntas cruzadas (defensa individual) | 10 | [guion_defensa.md](guion_defensa.md) · [preguntas_agricultor.md](preguntas_agricultor.md) | Ambos integrantes preparan defensa de las tres materias |
| Modelo de negocio | 10 | [modelo_negocio.md](modelo_negocio.md) | Segmentos, precios, costos de operación ($0 infra, ~$2,700 MXN/mes con mantenimiento) y modelo "coyote justo" |
| Bono: Sello TDL obtenido | +5 | [sello_tdl.md](../calidad/sello_tdl.md) | Cumple cobertura (73.65 %), completitud (100 %), 0 secretos y 0 críticos internos; **pendiente** auditoría cruzada externa y verificación de tercero |
| Bono: cliente real | +5 | [evidencias/video_venta.mp4](evidencias/video_venta.mp4) · [docs/E0/entrevistas.md](../E0/entrevistas.md) | Video de evidencia de venta / cliente real grabado el 2026-12-08 (5 min 2 s) |
| Video de 2 min para portafolio | — | *(pendiente de grabar y enlazar)* | Requerido en el cierre de E4 |

## Ingeniería de Datos

| Criterio de la rúbrica | Evidencia (enlace) | Nota del equipo |
|---|---|---|
| Captura multifuente ética y automatizada | `extractores/`, `config/settings.py`, `.github/workflows/captura_diaria.yml` | 4 horarios diarios; `CONTACTO_EQUIPO` actualizado a `sgragedad@gmail.com` (`INT-09` cerrado) |
| Capas Medallion, puerta de calidad y linaje | `src/tdl_e1/pipeline.py`, [`data/plata/reporte_calidad.json`](../../data/plata/reporte_calidad.json) | Al 2026-12-08: 77,074 parseados, 74,926 válidos en Plata, 2,148 duplicados resueltos, 3,811 filas Oro con linaje SHA-256 |
| Fuente especializada y ética de datos | `src/tdl_e2/geoespacial.py`, [etica-datos.md](../etica-datos.md) | Marco Geoestadístico INEGI + SIAP + UN Comtrade; cero datos personales |
| Optimización medida y dataset abierto | [`benchmarks/comparativa.json`](../../benchmarks/comparativa.json), [datasheet.md](../E3/datasheet.md), [`data/publico/api/v1/index.json`](../../data/publico/api/v1/index.json) | −36.45 % mediana de tiempo, hashes CSV idénticos, licencia CC BY 4.0 |

## Análisis Estadístico

| Criterio de la rúbrica | Evidencia (enlace) | Nota del equipo |
|---|---|---|
| Series de tiempo y pronósticos (E1/E4) | [laboratorio_series.md](../E1/laboratorio_series.md), [`data/oro/reporte_observatorio_e4.json`](../../data/oro/reporte_observatorio_e4.json) | Al 2026-12-08: 8 series pronosticables (24 pronósticos), intervalos 80/95 %, holdout independiente |
| Experimento factorial $2^3$, $3\times 2$ y $2^{4-1}$ (E2) | [experimento_factorial.md](../E2/experimento_factorial.md), `laboratorio/e2_experimento.py` | Corrido sobre copias locales de Bronce; parser explica 96 % de variación; confirmación verificada |
| Análisis multivariado PCA y MANOVA (E3) | [multivariado.md](../E3/multivariado.md), `laboratorio/e3_multivariado.py`, [`tablero/laboratorio.html`](../../tablero/laboratorio.html) | Normalidad rechazada → puerta 3 aplica Pillai con permutación ($p = 0.001$) |

## Calidad en los Sistemas de Información

| Criterio de la rúbrica | Evidencia (enlace) | Nota del equipo |
|---|---|---|
| Plan SQA, requerimientos y CI (E1) | [plan_sqa.md](../calidad/plan_sqa.md), [requerimientos.md](../calidad/requerimientos.md), `.github/workflows/validacion.yml` | `ruff` sin avisos, `pytest --cov` 73.65 % (238 pruebas), `pip-audit`, `gitleaks` |
| Fiabilidad, disponibilidad y frescura | [`calidad/reportes/fiabilidad.json`](../../calidad/reportes/fiabilidad.json), [fiabilidad_seguridad.md](../calidad/fiabilidad_seguridad.md) | 100 % en ventana E3 (14–27 nov); 71.4 % en ventana móvil al 8 dic por fallas de cron 28–30 nov y 5 dic parcial; alertas de frescura: `[]` |
| ISO/IEC 25010, ISO/IEC 25012 y modelos de proceso | [iso25010.md](../calidad/iso25010.md), [iso25012.md](../calidad/iso25012.md), [modelos_proceso.md](../calidad/modelos_proceso.md), [tendencias.md](../calidad/tendencias.md) | Completitud obligatoria 100 %, exactitud/consistencia/unicidad/trazabilidad/comprensibilidad 100 % al 2026-12-08 |
| Auditoría, retrospectiva PSP y Sello TDL | [cierre_hallazgos.md](../calidad/auditoria/cierre_hallazgos.md), [retrospectiva_psp.md](../calidad/retrospectiva_psp.md), [sello_tdl.md](../calidad/sello_tdl.md) | 0 críticos internos abiertos; **pendientes del equipo:** auditoría cruzada externa (`auditoria_emitida.md` / `auditoria_recibida.md`) e `INT-07` (commits y PSP de José) |

## Relatoría final del proyecto

Enlace directo: [`docs/relatoria-final.md`](../relatoria-final.md) (integra [E1](../relatoria-E1.md), [E2](../relatoria-E2.md) y [E3](../relatoria-E3.md)).

## Issues de la entrega anterior

* **Issue `#18` (`Falló la captura diaria del 2026-12-05`, etiqueta `captura-fallida`):** respuesta parcial de SNIIM el 5 de diciembre. Mitigado con 4 horarios diarios en `captura_diaria.yml`; la captura diaria y la publicación en Pages se ejecutaron correctamente el 6, 7 y 8 de diciembre (`dias_desde_ultimo_dato_nuevo: 0` en SNIIM y NOAA).
* **Auditoría interna (`INT-01` a `INT-14`):** 11 cerrados (incluyendo `INT-01` crítico e `INT-09` correo real en `User-Agent` cerrado el 2026-12-08), 1 parcial (`INT-08` historial de audio) y 1 abierto dependiente del segundo integrante (`INT-07`). Detalle en [`cierre_hallazgos.md`](../calidad/auditoria/cierre_hallazgos.md).

---

## Detalle técnico histórico (cortes del 26 nov al 2 dic 2026)

**Propósito:** mostrar el flujo operativo, los datos observados, la interfaz del cliente y los límites de uso con evidencia reproducible.

## Qué hace el sistema y qué valor aporta

OAIC captura cotizaciones mayoristas públicas de SNIIM y observaciones climáticas NOAA, conserva los originales en Bronce con huellas SHA-256, valida y estandariza los registros en Plata, y agrega series mensuales en Oro. La vista de cliente presenta indicadores que un comprador puede interpretar, compara únicamente periodos y especificaciones coincidentes, separa precios por unidad cuando no se conoce el peso, y muestra estimaciones solo para series con historia suficiente.

Su valor es ofrecer contexto verificable para preparar preguntas y contrastar cotizaciones. No sustituye una cotización vigente, una inspección de calidad ni un cálculo de rentabilidad puesto en destino. El código económico complementario permite registrar costos y escenarios, pero requiere evidencia real de flete, merma, volumen y condiciones comerciales.

## Evidencia regenerada

La ejecución con capturas Bronce locales produjo:

- **18,963** registros Bronce parseados; **18,061** registros normalizados en Plata; **0** en cuarentena; **809** claves duplicadas con discrepancia resueltas según la regla documentada; **895** filas mensuales en Oro.
- **865** observaciones mensuales públicas comparables por kilogramo, de **13 cultivos**, **13 orígenes reportados** y **4 plazas**: Colima, Guadalajara, Ciudad de México y Morelia. Entre los productos capturados están limón, papaya y plátano, además de mango Ataulfo/Manila, aguacate Hass, coco, tamarindo, guayaba, guanábana y variedades identificadas de sandía.
- **3** precios de coco por pieza en octubre de 2026. Se muestran en su unidad reportada, aparte del análisis por kg; no se infiere peso por pieza ni se convierten a MXN/kg.
- **Tres series pronosticables** de origen reportado Colima y 36 meses cerrados entre noviembre de 2023 y octubre de 2026: limón c/semilla #5 y papaya Maradol en Guadalajara, y tamarindo en los Centros de distribución de Colima. El mes actual (noviembre) se excluye por estar incompleto. El umbral de elegibilidad de 36 meses permite separar entrenamiento, selección y evaluación; no se amplía el pronóstico a variedades con cobertura incompleta.
- **9 estimaciones** (3 meses por serie). Se elige el modelo con menor MAE en seis meses de selección y se mide el error reportado en otros seis meses holdout independientes. Desde el 2026-11-27 el ARIMA se reestima con orden elegido por Dickey-Fuller y AIC en cada punto de validación (antes era un ARIMA(1,1,1) fijo); los errores vigentes por serie y modelo están en `data/oro/metricas_backtest_colima.csv`.
- **1 comparación pareada** para una misma variante/origen Colima entre plazas: tamarindo tiene 27 meses comunes entre Colima y Guadalajara. Es descriptiva y no basta por sí sola para recomendar una plaza. La vista también muestra pares de otros orígenes cuando coinciden meses, identifica el tamaño de muestra y advierte que menos de 12 meses no sustenta una recomendación.
- El contexto climático procede de la estación de Manzanillo: 32 meses con observaciones, con el dato más reciente en octubre de 2026. No representa directamente las parcelas productoras ni las plazas mayoristas y no alimenta el pronóstico de precios.

Las nuevas frutas y plazas agregan amplitud de consulta, pero solo tamarindo reunió 36 meses consecutivos con origen Colima en la plaza local. Mango Ataulfo y guayaba incorporan observaciones históricas, aunque no reúnen los criterios de elegibilidad por origen/continuidad para un pronóstico. Otras combinaciones nuevas solo tienen octubre de 2026. No se extrapola un pronóstico ni se rellenan meses ausentes. Cada pronóstico se publica con intervalos de 80 % y 95 % construidos con errores fuera de muestra (cobertura auditada en el holdout). No modelan flete, calidad ni volumen; el precio en parcela se reporta aparte con SIAP.

## Interfaz para clientes

- [`tablero/cliente.html`](../../tablero/cliente.html): consulta con filtros de producto/variedad, origen y plaza; historial mensual, variación, estimación, MAE, comparación entre plazas, tabla por unidad reportada y glosario.
- [`data/publico/resumen_cliente.json`](../../data/publico/resumen_cliente.json): fuente pública compacta de la interfaz. No incorpora rutas de linaje por registro ni datos comerciales privados.
- La página distingue precio observado (reporte histórico) de estimación (salida del modelo), explica origen reportado y MAE, y recomienda validar peso, calidad, volumen, vigencia, flete y condiciones de pago antes de operar.

### Funciones comerciales añadidas

- La interfaz compara precios brutos entre plazas únicamente cuando coinciden la variante, el origen reportado y los meses. La diferencia se calcula sobre esos mismos meses; el número de observaciones y la cobertura temporal quedan visibles.
- El simulador ordena las plazas por resultado estimado una vez que se capturan compra, manejo, merma, costos fijos, volumen y flete por destino. Calcula margen por kg comprado, neto del lote y punto de equilibrio. Es un escenario definido por el usuario, no recomienda comprar sin una orden/demanda confirmada.
- El mapa geográfico muestra la producción cosechada anual SIAP por municipio de Colima para el cultivo elegido. No es mapa de inventario, huertas ni proveedores.
- La comparación internacional usa UN Comtrade 2024. Al corte, la captura archivada integra tres grupos HS (aguacate; mango/guayaba/mangostán; limones/limas), 479 filas y 133 países reportantes entre importadores con México como socio y exportadores mundiales. Los previews públicos tienen límite de 500 filas por consulta. Son flujos agregados y valores unitarios aduanales; no son precios mayoristas/retail ni validan compradores. No hay cobertura capturada para toda fruta ni una capa cartográfica de rutas/destinos internacionales.
- El resultado depende de la cobertura real. Por ejemplo, Mango Ataulfo con origen Guerrero tiene una sola cotización mensual en este corte: se muestra el precio y la producción municipal, pero no se habilita pronóstico ni una comparación de plazas. Sin precio compatible no se recomienda destino.

Para verla localmente: `python3 scripts/servir_tablero.py --port 8000` y abrir `http://127.0.0.1:8000/tablero/cliente.html`.

## Archivos de evidencia

- [`data/oro/reporte_observatorio_e4.json`](../../data/oro/reporte_observatorio_e4.json): corte, cobertura, modelos, linaje de las series y límites.
- [`data/oro/metricas_backtest_colima.csv`](../../data/oro/metricas_backtest_colima.csv): MAE, RMSE y MAPE por modelo y segmento; solo holdout mide los meses reservados no usados para seleccionar.
- [`data/oro/validaciones_pronostico_colima.csv`](../../data/oro/validaciones_pronostico_colima.csv): valores observados y estimados con la etiqueta del segmento de selección u holdout.
- [`data/oro/pronosticos_colima.csv`](../../data/oro/pronosticos_colima.csv): estimaciones con fechas y huellas de linaje.
- [`data/oro/comparativa_mercados_colima.csv`](../../data/oro/comparativa_mercados_colima.csv): comparación de mercados para las series con origen Colima.
- [`data/publico/comparativa_plazas_cliente.csv`](../../data/publico/comparativa_plazas_cliente.csv): resumen comparativo para la consulta pública.
- [`data/plata/reporte_calidad.json`](../../data/plata/reporte_calidad.json): validaciones, cuarentena, faltantes y normalización.
- [`docs/comercial/`](../comercial/): formatos para solicitar cotizaciones y evaluar operaciones piloto; requiere completar evidencia real.

## Reproducción

```bash
python main.py historica --productos mango_ataulfo guayaba tamarindo --mercados colima guadalajara
python main.py capas
python main.py observatorio --horizonte 3 --corte 2026-11-26
python3 scripts/servir_tablero.py --port 8000
```

La captura histórica consulta 36 meses por mes y mercado, conserva cada respuesta y su estado (con datos, sin resultados o fallida) en los manifiestos. El flujo también descarga NOAA para Manzanillo. Respeta el retraso, robots.txt y reintentos del extractor.

La regeneración final reportó 18,963 registros Bronce parseados, 18,061 en Plata, cero en cuarentena, 895 filas Oro, tres series pronosticables y nueve estimaciones. La selección del modelo usa seis meses anteriores y la evaluación de error se reserva para los seis meses posteriores; sus fechas exactas se publican en el reporte por serie y en las predicciones de validación. La interfaz se revisó con tamarindo (MAE holdout y comparación pareada), mango (producción municipal y flujos internacionales) y una simulación de costos que señaló “No vender con estos costos” cuando el resultado neto era negativo. Los datos municipales SIAP y las tablas internacionales se regeneraron desde sus archivos Bronce.


## Actualización 2026-11-27 · entregables E4

| Entregable de la guía | Evidencia |
|---|---|
| Reporte de inteligencia (2 páginas) | [`tablero/inteligencia.html`](../../tablero/inteligencia.html) (imprimible a PDF) · [reporte_inteligencia.md](reporte_inteligencia.md) |
| Respuestas a las preguntas del productor, con nivel de confianza | [`tablero/preguntas.html`](../../tablero/preguntas.html) · [preguntas_agricultor.md](preguntas_agricultor.md) |
| Reporte técnico final | [reporte_tecnico.md](reporte_tecnico.md) |
| Modelo de negocio | [modelo_negocio.md](modelo_negocio.md) |
| Observatorio en línea | <https://sebastiangs-z.github.io/PROYECTO/> (se publica tras cada captura diaria) |
| API de datos | `data/publico/api/v1/index.json` |
| Demo en vivo | Actions → "Captura diaria TDL" → *Run workflow*: captura, puerta de calidad, pronóstico, reporte y publicación |
| Relatoría final y guion de pitch | [relatoria-final.md](../relatoria-final.md) · [guion_defensa.md](guion_defensa.md) *(video de 2 min y reflexión de José pendientes)* |

Cambios de fondo en esta actualización: intervalos de predicción en todas las series; pronóstico de referencia de mercado para productos sin 36 meses de origen Colima (plátano); captura de 12 meses en 16 centrales destino para comparar plazas con pruebas de Wilcoxon / signos; margen del productor con SIAP; calendario de venta con prueba de Kruskal-Wallis (resultado: **no significativo** con 3 años, y así se comunica); captura climática con ventana de 30 días por el rezago de NOAA.

## Actualización 2026-12-02 · AGROCOL

Desde el 2 de diciembre el sitio público se presenta como **AGROCOL · Agro-inteligencia de Colima**; OAIC sigue siendo el nombre académico de las entregas. Lo que se agregó después del 27 de noviembre:

| Pieza | Qué hace | Evidencia |
|---|---|---|
| Página de Colima | Precio de hoy en la central de Colima frente al precio rural SIAP, producción 2025 por cultivo y municipio, compradores posibles por municipio (DENUE) | [`tablero/colima.html`](../../tablero/colima.html) · `src/inteligencia/colima.py` · `tests/test_colima.py` |
| Vender directo (todo México) | Estado, municipio y central más cercana; liquidación transparente al productor (venta − comisión 10 % − flete − otros costos) y mensaje de WhatsApp al equipo | [`tablero/directo.html`](../../tablero/directo.html) · `src/economia/liquidacion.py` · `tablero/asistente/liquidacion.js` · `tests/js/liquidacion.test.mjs` |
| Modelo "coyote justo" | Acopio por pedido: sin inventario, sin camión propio y sin crédito; el comprador paga al recibir y el productor cobra el mismo día | [modelo_negocio.md](modelo_negocio.md) |
| Asistente de venta con IA y voz | IA (Groq `openai/gpt-oss-120b`) con herramientas sobre los datos; las cifras salen del motor de reglas, que también contesta si la IA no está disponible; dictado con Whisper y voz natural en el navegador | [`tablero/asistente.html`](../../tablero/asistente.html) · `tablero/asistente/` · `servidor/asistente-ia/` · `tests/js/` (213 pruebas) · [QA del chatbot](../chatbot/) |
| Mapa con clima | Producción por estado y municipio, centrales y pestaña de clima (Open-Meteo) | [`tablero/mapa.html`](../../tablero/mapa.html) · `tablero/clima.js` |
| Sin conexión e instalable | Service worker con la última copia de las páginas y los datos del asistente; manifiesto para instalar en el teléfono | `tablero/sw.js` · `tablero/manifest.webmanifest` |
| Privacidad | Aviso de lo que sale del teléfono hacia los proveedores de IA | [etica-datos.md](../etica-datos.md#aviso-de-privacidad-del-asistente) |

Operación: la captura diaria está programada cuatro veces al día porque GitHub se saltó las corridas programadas del 1 y 2 de diciembre; si ninguna corre, se lanza a mano (Actions → "Captura diaria TDL" → Run workflow). Pendiente del equipo al 2026-12-08: video de 2 min (+ Plan B grabado), auditoría cruzada externa (`auditoria_emitida.md` y `auditoria_recibida.md`) y reflexión/commits/PSP de José (`INT-07`). Video de evidencia de venta / cliente real agregado en `docs/E4/evidencias/video_venta.mp4`.
