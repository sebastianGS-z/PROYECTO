# Relatoría final del proyecto · Observatorio de Agro-Inteligencia Colimense (OAIC / AGROCOL)

**Equipo:** Sebastián Grageda Sandoval (*Data Engineer*) y José Negrete Orozco (*Data Statistician*)  
**Periodo:** 2 de noviembre al 8 de diciembre de 2026 (etapas E0 → E4)  
**Repositorio:** [sebastianGS-z/PROYECTO](https://github.com/sebastianGS-z/PROYECTO) · **Sitio público:** <https://sebastiangs-z.github.io/PROYECTO/>

> Esta relatoría integra las relatorías de etapa ([E1](relatoria-E1.md), [E2](relatoria-E2.md), [E3](relatoria-E3.md)) y documenta el cierre E4 siguiendo la estructura de seis preguntas de la guía TRUSTED DATA LAB. Todas las cifras provienen de archivos versionados en el repositorio; los vacíos de proceso (registros PSP posteriores al 9 de noviembre y auditoría cruzada externa) se reportan de forma explícita sin reconstruirse de memoria.

---

## 1. Qué nos propusimos

Construir desde cero, con costo de infraestructura **$0**, un observatorio público y reproducible de precios mayoristas de frutas de Colima (limón, papaya, plátano y cultivos regionales) que responda con evidencia verificable las tres preguntas de todo cliente:

1. **¿De dónde salen los datos? (Ingeniería de Datos):** capturar automáticamente cotizaciones oficiales (SNIIM), clima (NOAA NCEI), cartografía (INEGI), producción municipal (SIAP) y comercio exterior (UN Comtrade), conservarlas inmutables en Bronce con SHA-256, validarlas con puerta de calidad automática hacia Plata y Oro, y publicar un dataset abierto con linaje.
2. **¿Cómo sabemos que es cierto? (Análisis Estadístico):** pronosticar precios mensuales eligiendo modelos por error fuera de muestra (MAE, RMSE, MAPE) con intervalos de predicción, ejecutar un experimento factorial $2^3$ real sobre el extractor y construir perfiles multivariados de productos con PCA y MANOVA respetando supuestos estadísticos.
3. **¿Por qué confiar en el sistema? (Calidad en SI):** medir fiabilidad (MTBF, MTTR, disponibilidad), aplicar Plan SQA (IEEE 730), integración continua (linter, cobertura ≥ 60 %, `pip-audit`, `gitleaks`), evaluar contra ISO/IEC 25010 y 25012, auditar, cerrar hallazgos críticos y solicitar el Sello TDL.

---

## 2. Qué hicimos (cronología E0 → E4)

| Etapa | Periodo / Etiqueta | Hitos verificables en repositorio | Responsable / Registro de horas |
|---|---|---|---|
| **E0 · Arranque** | 2–9 nov 2026 · tag `e0` (`553b6fa`) | Propuesta (`docs/E0/propuesta.md`), 3 entrevistas de campo (limón 18 min, plátano 17 min, papaya 16 min), extractores éticos SNIIM y NOAA NCEI, descarga histórica de 36 meses en Bronce, inicio de bitácora y archivos PSP. | Entrevistas: José; captura e infraestructura: Sebastián. **Horas PSP registradas:** Sebastián 84 min netos (4 entradas, 8–9 nov); José 0 min registrados. |
| **E1 · Datos de confianza y pronóstico** | 9–13 nov 2026 · tag `e1` (`2163c22`) | Pipeline Medallion Bronce → Plata → Oro (`src/tdl_e1/pipeline.py`), puerta Pandera + cuarentena, diagnóstico de faltantes, atípicos IQR/MAD, normalización, discretización y agregación mensual. | Sin bitácora PSP por persona en E1–E3 (documentado en [retrospectiva PSP](calidad/retrospectiva_psp.md)); commits en historial bajo `sebastianGS-z`. |
| **E2 · Experimento y auditoría** | 13–17 nov 2026 · tag `e2` (`34b56a3`) | Fuente geoespacial INEGI Marco Geoestadístico (`src/tdl_e2/geoespacial.py`, 10 municipios, asignación estación Manzanillo `06007`), linaje por registro en Oro, declaración ética (`docs/etica-datos.md`) y mapa municipal. | Commits de integración y ejecución automática verificada en Actions (`#44096242096`). |
| **E3 · Mapa multivariado, optimización y calidad** | 17–27 nov 2026 · tag `e3` (`ce70813`) + cierre de auditoría interna (27 nov) | Benchmark de optimización en 7 pares aleatorizados (−36.45 % mediana de tiempo, −10.33 % RSS, hashes CSV idénticos), dataset curado CC BY 4.0 + datasheet, laboratorios estadísticos E1–E3 (`laboratorio/`), CI completa (`validacion.yml`), evaluaciones ISO 25010/25012, Plan SQA, MoProSoft/CMMI y auditoría interna (14 hallazgos). | Código y pruebas verificados con `pytest --cov` (71 % → 73.65 %) y `ruff`. |
| **E4 · Observatorio público, Demo Day y cierre** | 27 nov–8 dic 2026 · tag `e4` | Despliegue en GitHub Pages como **AGROCOL** (inicio, Colima, vender directo, cliente, inteligencia, preguntas, mapa con clima Open-Meteo, laboratorio y asistente con IA + motor de reglas), 8 series pronosticables con intervalos 80/95 %, reporte técnico, modelo de negocio, cierre de `INT-09` (correo real en `User-Agent`) y relatoría final. | Captura diaria corriendo en GitHub Actions hasta 2026-12-08 (77,074 registros Bronce parseados, 74,926 en Plata, 3,811 filas en Oro). |

---

## 3. Qué decidimos y por qué (alternativas descartadas)

1. **Cambio de fuente climática a NOAA NCEI (E0):** se descartaron Open-Meteo (en su uso histórico inicial) y NASA POWER porque sus `robots.txt` restringían el acceso automatizado para el extractor ético *fail-closed*; se adoptó NOAA NCEI GHCN-Daily (API abierta) y posteriormente Open-Meteo solo para consulta meteorológica en el mapa cliente.
2. **Marco Geoestadístico INEGI en lugar de OpenStreetMap Overpass (E2):** Overpass prohíbe `/api/` en su `robots.txt`. Se eligió el servicio oficial GeoJSON del INEGI (`gaia.inegi.org.mx/wscatgeo/v2/geo/mgem/06`) y se mantuvo como dimensión municipal separada en Oro para no generar uniones espaciales falsas con plazas de Guadalajara o CDMX.
3. **No imputar precios ni precipitación y normalizar a MXN/kg solo con peso explícito (E1/E4):** se descartó rellenar huecos de precios con media/interpolación y convertir presentaciones sin peso verificable (como "pieza" en coco), porque inventar precios o pesos distorsiona los pronósticos y engaña al cliente.
4. **Experimento factorial en ruta ingeniería sobre copias locales de Bronce (E2):** se descartó correr pruebas de carga contra el servidor real del SNIIM para no saturar un sitio gubernamental; las 24 corridas ($2^3 \times 3$ réplicas) y la matriz $3 \times 2$ se ejecutaron sobre copias locales controladas.
5. **Validación temporal estricta (selección + holdout independiente) e intervalos conformales (E1/E4):** se descartó elegir el modelo sobre el mismo periodo reportado o publicar estimaciones puntuales sin rango; el error publicado se mide siempre en meses reservados no vistos (6 o 12 meses según longitud de la serie) y se acompaña de intervalos de 80 % y 95 %.
6. **Pruebas no paramétricas / permutación cuando fallan supuestos (Puerta 3, E3):** al rechazarse la normalidad multivariada (Henze-Zirkler) en los 5 productos, se reportó traza de Pillai con p-valor por permutación ($p = 0.001$) en lugar de asumir normalidad.
7. **Asistente híbrido (motor determinista + IA) en AGROCOL (E4):** se descartó dejar que un LLM invente precios; todas las cifras salen del motor determinista sobre los datos oficiales y la IA únicamente redacta o consulta herramientas controladas.

---

## 4. Qué salió mal y cómo lo corregimos

| ID / Referencia | Problema detectado | Corrección aplicada | Estado |
|---|---|---|---|
| **PSP #1** (`defectos-sebastian.csv`) | El parser SNIIM no reconocía el mensaje `NO HAY REGISTROS` (15 min). | Manejo explícito del estado `sin_resultados` en `extractores/sniim_extractor.py` + pruebas unitarias. | Cerrado |
| **PSP #2** (`defectos-sebastian.csv`) | Open-Meteo/NASA POWER bloqueados por `robots.txt` (30 min). | Migración a NOAA NCEI GHCN-Daily (estación Manzanillo `MXM00076654`). | Cerrado |
| **PSP #3** (`defectos-sebastian.csv`) | Documentación con código de defecto `D05` obsoleto (5 min). | Alineación a los 10 tipos estándar de PSP en `calidad/psp.py` y README. | Cerrado |
| **INT-01 (Crítico)** | `main.py e2` tomaba el GeoJSON más reciente (polígono estatal) en vez del marco municipal y detenía la captura diaria. | Filtrado por etiqueta `marco-municipal-colima` en `src/tdl_e2/geoespacial.py::_latest_geojson` + prueba de regresión. | Cerrado |
| **INT-02 a INT-06 (Mayores)** | Faltaba `validacion.yml` en CI, cobertura real era 38 %, `pytest` 8.4.2 tenía CVE (`PYSEC-2026-1845`) y faltaban laboratorios E1–E3. | Se agregó CI completa, se actualizó `pytest>=9.0.3`, se crearon los laboratorios reproducibles `laboratorio/e1..e3` y se elevó la cobertura a **73.65 %**. | Cerrado |
| **INT-09 (Menor)** | El `User-Agent` tenía el correo ficticio `equipo@correo.mx`. | Reemplazado por `sgragedad@gmail.com` en `config/settings.py` y `.env.example` (2026-12-08). | Cerrado |
| **INT-12 (Menor)** | NOAA quedaba `sin_resultados` en 17 ejecuciones porque se consultaba solo "ayer" y la fuente publica con ~2 semanas de rezago. | Se cambió a ventana móvil de 30 días + alerta de frescura en `calidad/metricas.py` (`alertas: []`, 0 días de atraso al 2026-12-08). | Cerrado |
| **Fallas de cron en Actions (28–30 nov) y captura parcial SNIIM (#18, 5 dic)** | GitHub Actions omitió corridas programadas (28–30 nov) y el 5 dic el SNIIM respondió parcialmente, bajando la disponibilidad móvil de 14 días de 100 % (ventana E3: 14–27 nov) a 71.4 % (ventana 25 nov–8 dic). | Se programaron 4 horarios diarios en `captura_diaria.yml` y respaldo de disparo; la captura se recuperó el 6, 7 y 8 de diciembre. | Mitigado |
| **INT-08 (Mayor, parcial)** | El audio `ENTREVISTA.m4a` (voz = dato personal LFPDPPP) se subió originalmente al repo público. | Se eliminó del árbol vigente y se agregó a `.gitignore` conservando la transcripción anónima; permanece en commits antiguos salvo reescritura de historial. | Parcial |
| **INT-07 (Mayor) y Auditoría cruzada externa** | Los registros PSP se abandonaron tras el 9 nov, José no tiene commits propios registrados en `main`, y los reportes de auditoría cruzada (`auditoria_emitida.md` / `auditoria_recibida.md`) siguen pendientes de anexarse. | Documentados honestamente en `retrospectiva_psp.md` y `cierre_hallazgos.md` sin fabricar registros retroactivos ni hallazgos ficticios. | Abierto (pendiente del equipo) |

---

## 5. Qué aprendimos de cada materia

### Ingeniería de Datos
Una arquitectura Medallion real exige separar estrictamente la captura inmutable (Bronce con SHA-256 y sidecars) de la limpieza (Plata) y la agregación analítica (Oro). En nuestro proyecto comprobamos que las validaciones de rango no bastan: inicialmente 1,024 filas de Oro mezclaban distintas frutas del catálogo nacional y pasaban todas las reglas numéricas hasta que añadimos la regla semántica de separación por producto. También comprobamos con perfilado real que restringir el árbol de BeautifulSoup a tablas (`SoupStrainer`) y vectorizar las reglas redujo la mediana del pipeline en 36.45 % manteniendo idénticos los hashes SHA-256 de salida.

### Análisis Estadístico
El rigor metodológico importa más que la complejidad del modelo. En limón c/semilla #5 (Guadalajara), evaluar 7 modelos en un bloque holdout independiente de 12 meses mostró que la combinación supera al modelo ingenuo en 29.9 %, mientras que en el calendario estacional la prueba de Kruskal-Wallis con 3 años no resultó significativa (y así se comunicó) hasta ampliar la historia a 9–11 años. En el experimento factorial $2^3$ confirmamos que el parser explica el 96 % de la variación del tiempo (con Shapiro $p = 0.20$ y Levene $p = 0.91$) y en E3 la puerta de supuestos nos obligó a usar traza de Pillai con permutación ($p = 0.001$) al rechazarse la normalidad multivariada.

### Calidad en los Sistemas de Información
Lo que no se mide continuamente se degrada sin avisar. Medir cobertura sobre todo el código reveló que el número real era 38 % y no 55 %; medir frescura por fuente detectó que NOAA llevaba 17 ejecuciones sin datos nuevos; y medir disponibilidad diaria mostró de inmediato el impacto de que GitHub Actions omitiera el cron entre el 28 y el 30 de noviembre. Igualmente, abandonar la bitácora PSP después de E0 demostró en carne propia por qué los modelos de proceso (PSP/TSP, MoProSoft, CMMI) exigen disciplina continua y no documentación de último minuto.

### Reflexión individual de cada integrante

> **Sebastián Grageda Sandoval (*Data Engineer*):**  
> Integrar las tres materias en un mismo repositorio cambió la forma en que construyo software de datos: dejar de pensar en scripts sueltos y pasar a un sistema con contratos (Pandera), integridad verificable (SHA-256), linaje por registro y puertas automáticas en CI (`ruff`, `pytest --cov`, `pip-audit`, `gitleaks`). El mayor aprendizaje práctico fue descubrir con la auditoría interna que el observatorio podía parecer "funcionando" mientras ocultaba errores reales (como la ventana de NOAA o el GeoJSON estatal en `e2`), y que solo las pruebas automatizadas y las métricas continuas evitan entregar cifras engañosas a un cliente.

> **José Negrete Orozco (*Data Statistician*):**  
> *(Espacio reservado para que José redacte y haga commit propio de su reflexión personal sobre Ingeniería de Datos, Análisis Estadístico y Calidad en SI antes del cierre final, atendiendo el hallazgo INT-07.)*

---

## 6. Evidencias verificables

* **Etiquetas de entrega:** `e0` (`553b6fa`), `e1` (`2163c22`), `e2` (`34b56a3`), `e3` (`ce70813`) y `e4` (cierre en `main`).
* **Fichas de entrega:** [E0](E0/ENTREGA.md) · [E1](E1/ENTREGA.md) · [E2](E2/ENTREGA.md) · [E3](E3/ENTREGA.md) · [E4](E4/ENTREGA.md).
* **Relatorías de etapa:** [E1](relatoria-E1.md) · [E2](relatoria-E2.md) · [E3](relatoria-E3.md).
* **Ingeniería de Datos:** `extractores/`, `src/tdl_e1/pipeline.py`, `src/tdl_e2/geoespacial.py`, [ética y legalidad](etica-datos.md), [datasheet E3](E3/datasheet.md), [benchmark reproducible](../benchmarks/comparativa.json) y [calidad de Plata/Oro](../data/plata/reporte_calidad.json).
* **Análisis Estadístico:** [series de tiempo E1](E1/laboratorio_series.md), [experimento factorial E2](E2/experimento_factorial.md), [PCA y MANOVA E3](E3/multivariado.md), `laboratorio/`, y [reporte operativo E4](../data/oro/reporte_observatorio_e4.json).
* **Calidad en SI:** [Plan SQA](calidad/plan_sqa.md), [requerimientos](calidad/requerimientos.md), [fiabilidad y seguridad](calidad/fiabilidad_seguridad.md), [ISO/IEC 25010](calidad/iso25010.md), [ISO/IEC 25012](calidad/iso25012.md), [modelos de proceso](calidad/modelos_proceso.md), [retrospectiva PSP](calidad/retrospectiva_psp.md), [tendencias](calidad/tendencias.md), [cierre de hallazgos](calidad/auditoria/cierre_hallazgos.md), [Sello TDL](calidad/sello_tdl.md) y CI en `.github/workflows/validacion.yml`.
* **Producto público y cierre E4:** <https://sebastiangs-z.github.io/PROYECTO/>, [reporte de inteligencia](E4/reporte_inteligencia.md), [reporte técnico final](E4/reporte_tecnico.md), [modelo de negocio](E4/modelo_negocio.md), [guion de defensa](E4/guion_defensa.md) y [video de evidencia de venta / cliente real](E4/evidencias/video_venta.mp4).

---

## Uso de IA generativa

En cumplimiento de la regla de transparencia de TRUSTED DATA LAB, se declara el uso de herramientas de IA generativa durante el proyecto:

* **Claude Code (Anthropic):** utilizado en las etapas E3–E4 (27 nov – 3 dic) para auditar el repositorio contra la guía del proyecto, redactar pruebas unitarias, implementar los scripts reproducibles de `laboratorio/`, construir el módulo comercial/asistente AGROCOL y generar borradores técnicos de documentación de calidad.
* **Antigravity / Gemini (Google):** utilizado el 2026-12-08 para verificar el cumplimiento contra la rúbrica de E4, ejecutar pruebas locales (`ruff`, `pytest --cov`, `node --test`), cerrar `INT-09` (correo real en `User-Agent`), redactar esta relatoría final e incorporar el formato de ficha oficial en `docs/E4/ENTREGA.md`.
* **Control del equipo:** todos los resultados cuantitativos (precios, pronósticos, ANOVA, PCA/MANOVA, benchmarks y métricas ISO/fiabilidad) se calculan mediante código reproducible sobre los datos versionados en `data/bronce/` y el equipo asume la defensa técnica de cada componente.
