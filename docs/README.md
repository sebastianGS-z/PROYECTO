# Documentación completa · Observatorio de Agro-Inteligencia Colimense (OAIC / AGROCOL)

Índice maestro de toda la documentación, fichas de entrega, relatorías, reportes técnicos, auditorías, guías comerciales y evidencias del proyecto **TRUSTED DATA LAB (OAIC / AGROCOL)**.

* **Guía principal del repositorio:** [`README.md`](../README.md)
* **Sitio público (AGROCOL):** <https://sebastiangs-z.github.io/PROYECTO/>
* **Cierre E4 (ficha oficial):** [`docs/E4/ENTREGA.md`](E4/ENTREGA.md)
* **Relatoría final integrada (E0 → E4):** [`docs/relatoria-final.md`](relatoria-final.md)

---

## 1. Entregas por etapa (E0 → E4) y relatorías

| Etapa | Ficha oficial | Relatoría | Documentos y evidencias de la etapa |
|---|---|---|---|
| **E0 · Arranque** | [E0/ENTREGA.md](E0/ENTREGA.md) | *(integrada en [relatoria-final.md](relatoria-final.md))* | [Propuesta E0](E0/propuesta.md) · [Entrevistas de campo](E0/entrevistas.md) |
| **E1 · Datos de confianza y pronóstico** | [E1/ENTREGA.md](E1/ENTREGA.md) | [relatoria-E1.md](relatoria-E1.md) | [Laboratorio E1: series de tiempo](E1/laboratorio_series.md) · Gráficas en [`E1/laboratorio/`](E1/laboratorio/) (12 PNG de limón #5 y papaya Maradol) |
| **E2 · Experimento y geoespacial** | [E2/ENTREGA.md](E2/ENTREGA.md) | [relatoria-E2.md](relatoria-E2.md) | [Laboratorio E2: experimento factorial](E2/experimento_factorial.md) · [Mapa Marco Geoestadístico de Colima](E2/mapa_marco_geoestadistico_colima.png) · Gráficas en [`E2/experimento/`](E2/experimento/) (4 PNG) |
| **E3 · Optimización, multivariado y dataset abierto** | [E3/ENTREGA.md](E3/ENTREGA.md) | [relatoria-E3.md](relatoria-E3.md) | [Datasheet del panel mensual](E3/datasheet.md) · [Laboratorio E3: PCA y MANOVA](E3/multivariado.md) · [Gráfica comparativa de benchmark](E3/evidencias/comparativa.png) · Gráficas en [`E3/multivariado/`](E3/multivariado/) (4 PNG) |
| **E4 · Observatorio público, Demo Day y cierre** | [E4/ENTREGA.md](E4/ENTREGA.md) | [relatoria-final.md](relatoria-final.md) | [Reporte de inteligencia](E4/reporte_inteligencia.md) · [Reporte técnico final](E4/reporte_tecnico.md) · [Modelo de negocio](E4/modelo_negocio.md) · [Guion de defensa](E4/guion_defensa.md) · [Preguntas del productor](E4/preguntas_agricultor.md) · [Video evidencia de venta / cliente real](E4/evidencias/video_venta.mp4) |

---

## 2. Documentación por materia (TRUSTED DATA LAB)

### Ingeniería de Datos
* [Declaración de ética y legalidad de datos](etica-datos.md) — términos de fuentes (SNIIM, NOAA NCEI, INEGI, SIAP, UN Comtrade), `robots.txt`, privacidad LFPDPPP, aviso del asistente, sesgos y retención.
* [Datasheet del dataset público OAIC](E3/datasheet.md) — motivación, composición, recolección, preprocesamiento, usos, distribución y mantenimiento.
* [Reporte técnico final](E4/reporte_tecnico.md) — arquitectura Medallion, operación diaria y lecciones técnicas.
* [Dataset público OAIC (`data/publico/README.md`)](../data/publico/README.md) y [Licencia CC BY 4.0 y atribución (`data/publico/LICENSE.md`)](../data/publico/LICENSE.md).
* Evidencia reproducible de optimización: [`benchmarks/comparativa.json`](../benchmarks/comparativa.json), [`benchmarks/comparativa.py`](../benchmarks/comparativa.py) y [gráfica de benchmark](E3/evidencias/comparativa.png).

### Análisis Estadístico
* [Laboratorio E1 · Series de tiempo y pronóstico](E1/laboratorio_series.md) — descomposición, pruebas ADF/KPSS, ACF/PACF, comparación de modelos, Ljung-Box e intervalos de predicción.
  * Gráficas generadas: [`E1/laboratorio/limon_c5_*.png`](E1/laboratorio/) y [`E1/laboratorio/papaya_maradol_*.png`](E1/laboratorio/).
* [Laboratorio E2 · Experimento factorial sobre el extractor](E2/experimento_factorial.md) — diseño $2^3$ con bloques, $3\times 2$ con interacción, $2^{4-1}$ y corridas de confirmación.
  * Gráficas generadas: [`efectos_2k.png`](E2/experimento/efectos_2k.png), [`interacciones_2k.png`](E2/experimento/interacciones_2k.png), [`interaccion_3x2.png`](E2/experimento/interaccion_3x2.png), [`residuos_2k.png`](E2/experimento/residuos_2k.png).
* [Laboratorio E3 · Mapa multivariado (PCA y MANOVA)](E3/multivariado.md) — pruebas de normalidad multivariada (Mardia, Henze-Zirkler), PCA y MANOVA con traza de Pillai por permutación.
  * Gráficas generadas: [`sedimentacion.png`](E3/multivariado/sedimentacion.png), [`biplot.png`](E3/multivariado/biplot.png), [`correlaciones.png`](E3/multivariado/correlaciones.png), [`qq_mahalanobis.png`](E3/multivariado/qq_mahalanobis.png).
* [Reporte de inteligencia (2 páginas)](E4/reporte_inteligencia.md) — hallazgos ejecutivos con p-valores, flete de equilibrio e incertidumbre.
* [Preguntas del productor respondidas con índice de confianza](E4/preguntas_agricultor.md) — respuestas estructuradas para 10 cultivos.

### Calidad en los Sistemas de Información
* [Plan de Aseguramiento de la Calidad del Software (SQA · IEEE 730)](calidad/plan_sqa.md)
* [Requerimientos verificables del observatorio](calidad/requerimientos.md)
* [Fiabilidad, disponibilidad y seguridad](calidad/fiabilidad_seguridad.md) — MTBF, MTTR, disponibilidad, frescura y controles de seguridad.
* [Evaluación del producto · ISO/IEC 25010](calidad/iso25010.md)
* [Evaluación de calidad de datos · ISO/IEC 25012](calidad/iso25012.md)
* [Antecedentes normativos (ISO/IEC 9126, SQuaRE e ISO 9001)](calidad/antecedentes_normativos.md)
* [Modelos de proceso (MoProSoft, CMMI, SPICE, ISO 9001 y PSP/TSP)](calidad/modelos_proceso.md)
* [Retrospectiva PSP (E0 → E3)](calidad/retrospectiva_psp.md)
* [Tendencia aplicada: observabilidad de datos (DataOps)](calidad/tendencias.md)
* [Solicitud del Sello TDL](calidad/sello_tdl.md)

#### Auditorías
* [Índice de auditorías (`docs/calidad/auditoria/README.md`)](calidad/auditoria/README.md)
* [Auditoría interna (2026-11-27)](calidad/auditoria/auditoria_interna_2026-11-27.md)
* [Cierre de hallazgos de auditoría](calidad/auditoria/cierre_hallazgos.md)
* [Auditoría cruzada emitida](calidad/auditoria/auditoria_emitida.md)
* [Auditoría cruzada recibida](calidad/auditoria/auditoria_recibida.md)

---

## 3. Producto AGROCOL, Asistente de Venta (IA) y Área Comercial

### Asistente de venta con IA y voz
* [Plan del asistente de venta ("OAIC Vende")](chatbot/PLAN.md)
* [Guion de demostración del asistente (5 min)](chatbot/GUION_DEMO.md)
* [QA del chatbot · ronda 5 (2026-11-29)](chatbot/QA-chatbot-ronda5-2026-11-29.md)
* [QA adversarial del asistente (2026-11-29)](chatbot/QA-adversarial-2026-11-29.md) y [registro JSONL de pruebas](chatbot/QA-adversarial-2026-11-29-registro.jsonl)
* [Documentación del servidor Cloudflare Worker + Groq (`servidor/asistente-ia/README.md`)](../servidor/asistente-ia/README.md)

### Comercial, negocio y validación con clientes
* [Modelo de negocio (OAIC / AGROCOL)](E4/modelo_negocio.md)
* [Video de evidencia de venta / cliente real (`docs/E4/evidencias/video_venta.mp4`)](E4/evidencias/video_venta.mp4)
* [Analítica de decisiones comerciales (destinos, costos y comercio exterior)](comercial/analitica_decisiones.md)
* [Guía de entrevista de necesidad de compra](comercial/entrevista_comprador.md)
* [Formato de solicitud de cotización comparable](comercial/solicitud_cotizacion.md)
* [Formato de cierre y decisión de piloto](comercial/cierre_piloto.md)
* [Estructura de datos comerciales locales (`data/comercial/README.md`)](../data/comercial/README.md)

### Capturas de interfaz (AGROCOL)
* [Portada escritorio](capturas/portada-escritorio.jpg) · [Portada teléfono](capturas/portada-telefono.jpg)
* [Vista cliente escritorio](capturas/cliente-escritorio.jpg) · [Vista cliente teléfono](capturas/cliente-telefono.jpg)

---

## 4. Planeación, Mejoras e Integración Continua (CI)

* [Plan de acción y modificación](plan_de_accion_y_modificacion.md)
* [Análisis del proyecto: errores encontrados y mejoras de valor (2026-11-29)](analisis-mejoras-2026-11-29.md)
* [Ventanas de mejora pendientes](mejoras_pendientes.md)
* [Notas de integración de workflows (`docs/ci/LEEME.md`)](ci/LEEME.md) y [parche de referencia (`workflows-delta.patch`)](ci/workflows-delta.patch)
* Workflows activos en GitHub Actions:
  * [`.github/workflows/validacion.yml`](../.github/workflows/validacion.yml) — puerta de calidad 2 (gitleaks, ruff, pip-audit, pytest ≥ 60 %, pruebas JS y puerta de datos).
  * [`.github/workflows/captura_diaria.yml`](../.github/workflows/captura_diaria.yml) — captura automática diaria (SNIIM, NOAA, INEGI, catálogo nacional y publicación).
  * [`.github/workflows/captura_historica.yml`](../.github/workflows/captura_historica.yml) — captura histórica controlada.
  * [`.github/workflows/pages.yml`](../.github/workflows/pages.yml) — armado y despliegue en GitHub Pages.

---

## 5. Mapa rápido de código y datos del repositorio

| Carpeta / archivo | Responsabilidad |
|---|---|
| [`main.py`](../main.py) | CLI principal (`diaria`, `historica`, `validar`, `capas`, `e2`, `observatorio`, `siap`, `comercio-intl`, `exportacion`, `aciertos`, `inteligencia`, `reporte`, `preguntas`, `alertas`, `asistente`, `mapa`, `colima`, `portal`, `comercial`, `objetivos`) |
| `config/` | Configuración ética de fuentes, mercados, localidades y catálogo local de Colima |
| `extractores/` | Transporte HTTP ético (`robots.txt` *fail-closed*, pausas, reintentos) y parsers SNIIM / NOAA |
| `almacenamiento/` | Escritura inmutable de Capa Bronce con sidecars `.meta.json` (SHA-256) y manifiestos |
| `pipeline/` | Orquestación de captura diaria e histórica |
| `src/tdl_e1/`, `src/tdl_e2/`, `src/tdl_e4/` | Capas Medallion (Bronce → Plata → Oro), integración geoespacial INEGI y observatorio/pronósticos |
| `src/inteligencia/`, `src/economia/`, `src/modelos/` | Generación del portal AGROCOL, inteligencia comercial, liquidación directa, costeo y modelos comerciales |
| `laboratorio/` | Scripts reproducibles de los laboratorios estadísticos E1, E2 y E3 + generación de `tablero/laboratorio.html` |
| `calidad/` | Métricas de fiabilidad/ISO 25012, auditoría del repo, PSP, objetivos y bitácora de capturas |
| `benchmarks/` | Comparativa aleatorizada de optimización E2 vs E3 con verificación SHA-256 |
| `tablero/` y `servidor/asistente-ia/` | Sitio estático publicado en GitHub Pages, PWA sin conexión y Worker de IA |
| `data/` | Capas `bronce/`, `plata/`, `cuarentena/`, `oro/`, `publico/` (incluye API `v1/`) y plantilla `comercial/` |
| `tests/` | Pruebas unitarias y de integración en Python (`pytest`) y pruebas del asistente en Node (`tests/js/*.mjs`) |
