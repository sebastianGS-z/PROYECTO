# Análisis del proyecto: errores encontrados y mejoras de valor (29 nov 2026)

Revisión del repositorio, de la automatización en GitHub Actions y de las 10 páginas del tablero en un navegador real (escritorio y teléfono).

**Cómo se revisó:**
- consola, solicitudes fallidas, enlaces internos (38 revisados) y ancho en teléfono de cada página;
- registros de las corridas recientes de GitHub Actions;
- historial de los archivos públicos;
- lo que ya está en `docs/mejoras_pendientes.md`.

## A. Errores y riesgos encontrados (con evidencia)

| # | Prioridad | Qué pasa | Evidencia | Qué hacer |
|---|---|---|---|---|
| A1 | **Alta** | **Los precios públicos están congelados en el 25 de noviembre.** El asistente y el portal muestran «precios del miércoles 25» el día 29. | La captura del 28 nov sí bajó el catálogo nacional del 27 nov (50 centrales). La validación de Bronce falló y el paso «Publicar datos» se saltó. | Unir a `main` la corrección de los manifiestos (commits a094b791 y 65c1f291). |
| A2 | **Alta** | **Nadie se enteró de que la captura falló.** | La corrida del 28 nov falló y no hay aviso; solo se ve entrando a Actions. | Notificar el fallo: un issue automático, correo o mensaje al equipo. Mostrar también en la página la **fecha del último dato** y un aviso si tiene más de 2 días hábiles. |
| A3 | **Alta** | **Unir ramas locales puede pisar los datos que publica la captura diaria.** Los archivos de `data/publico/` y `tablero/*.html` se generan en la computadora y también en GitHub. | `data/publico/precios_sniim_actuales.json` en `main` lo cambió por última vez un commit local de documentación (27 nov), no la captura. | Que solo la captura diaria publique los datos generados: no incluirlos en commits locales, o marcarlos en `.gitattributes` con `merge=ours`. Agregar una prueba en CI que avise si un PR cambia esos archivos. |
| A4 | **Alta** | **El asistente depende de una IA gratuita que se agota en minutos.** Groq y Workers AI daban 503 en casi todas las llamadas durante las pruebas. | QA adversarial: 53 de 68 llamadas a la IA terminaron en 503. | Decidir saldo de pago (unos pocos dólares al mes alcanzan para un piloto) o aceptar que funcione como motor de reglas. **Rotar la clave de Groq.** |
| A5 | Media | **Tres páginas se salen de la pantalla en el teléfono** (hay que desplazarse de lado). | Ancho a 375 px: `inteligencia.html` 640, `cliente.html` 488, `index.html` 452. | Envolver tablas anchas con `overflow-x:auto` y usar cuadrículas que se apilen. |
| A6 | Media | **Se publica una plantilla rota.** | `tablero/plantilla.html` da el error de JavaScript «`__PAYLOAD__` is not defined» y GitHub Pages la sube junto con todo `tablero/`. | Moverla fuera de `tablero/` o excluirla en `pages.yml`. |
| A7 | Media | **Las pruebas del asistente con IA no corren en CI.** | `validacion.yml` corre `motor.test.mjs` y `voz.test.mjs`, pero no `ia.test.mjs` (más de 100 pruebas, entre ellas las matrices de frutas y la QA adversarial). | Agregar `tests/js/ia.test.mjs` a la línea de `node --test`. |
| A8 | Media | **El User-Agent tiene un correo inventado** (`equipo@correo.mx`). Para el scraping ético, las fuentes deben poder contactar al equipo. | `config/settings.py` y `.env.example`. | Poner el correo real del equipo, también como secreto en Actions. |
| A9 | Media | **El servidor del asistente se puede usar fuera de la página.** El origen permitido se valida con el encabezado `Origin`, que un cliente que no es navegador puede falsificar. Hay topes por IP, pero alguien con varias IP puede gastar el saldo. | Revisión de `servidor/asistente-ia/src/index.js`. | Agregar Cloudflare Turnstile (gratis, invisible) o un token de sesión firmado por la página, y un tope diario global. |
| A10 | Media | **No hay historial diario de precios para el asistente.** «El de ayer» no se puede contestar y la tendencia de la semana no existe. | El asistente solo recibe `hoy` y señales mensuales. | Publicar los últimos 30 días por central y fruta (son pocos KB) y usarlos para «ayer», «esta semana» y «sube o baja». |
| A11 | Baja | **Las acciones de GitHub usan Node 20, que ya está obsoleto.** | Aviso en cada corrida. | Subir a `actions/checkout@v5`, `setup-python@v6` y `upload-artifact@v5` cuando estén disponibles. |
| A12 | Baja | **Las páginas pesan bastante.** | `index.html` 578 KB y `mapa.html` 418 KB con los datos incrustados. | Cargar los datos con `fetch`, como ya hace la pestaña nacional del mapa. |
| A13 | Baja | **El README está desactualizado.** | Dice «dos fuentes» y no menciona el asistente, el Worker, SIAP, DENUE ni Comtrade. | Actualizarlo con la arquitectura actual y un diagrama. |
| A14 | Proceso | **Varios hilos de trabajo comparten la misma carpeta y cambian de rama.** | Durante esta revisión la carpeta pasó a la rama de otro hilo y un commit mío cayó ahí. | Un `git worktree` por hilo, o una sola persona por carpeta. |
| A15 | **Alta** | **Los pronósticos no se comparan contra un modelo ingenuo.** En 3 de 8 series, repetir el precio del mes anterior pronostica mejor que el modelo publicado, y en otra empata. `MODEL_NAMES` (`src/tdl_e4/observatorio.py`) no incluye ni el ingenuo («mismo precio que el mes pasado») ni el estacional ingenuo («mismo mes del año pasado»). | Recalculado con los 12 meses de holdout de `data/publico/validaciones_pronostico_colima.csv`, pronóstico a un mes, MAE en MXN/kg. **Pierden contra el ingenuo:** guayaba en Guadalajara (modelo 3.86, ingenuo 1.84; 110 % peor), papaya Maradol (2.09 contra 1.22; 71 % peor), sandía Sangría (0.83 contra 0.74; 12 % peor). **Empatan:** tamarindo en Colima (0.22 contra 0.22, solo 6 meses) y tamarindo en Guadalajara (3.76 contra 3.80; 1 %). **Le ganan:** limón (4.17 contra 6.04; 31 % mejor), aguacate Hass (5.34 contra 6.00; 11 %) y plátano macho (0.81 contra 0.88; 8 %). El estacional ingenuo nunca gana (por ejemplo, 24.45 en tamarindo). | Agregar los dos ingenuos al backtest. Publicar el pronóstico solo cuando el modelo le gane al ingenuo en el holdout; si no, decir «el precio del mes pasado es la mejor referencia». Mostrar la mejora contra el ingenuo en `aciertos_resumen.json` y en la página. |

## B. Mejoras que aumentan el valor del proyecto

**Para el productor**
1. **Alertas de precio personales**: «avísame cuando el limón pase de 20 pesos en Guadalajara». Ya existen el RSS y las alertas; falta el canal, con consentimiento: WhatsApp Business o Telegram. Es la función que más regresa al usuario.
2. **Precio que le pagaron, compartido**: el productor anota cuánto le pagaron en huerta, de forma anónima y validada contra el rango histórico. Así existiría el único dato de **precio en huerta casi en tiempo real**, que hoy no publica nadie; el SIAP es anual.
3. **Historial diario y tendencia de la semana** en el asistente y en el portal (ver A10).
4. **Costo de producción y punto de equilibrio** por cultivo: «con lo que gasta por hectárea, ¿a cuánto necesita vender?». Encaja con la cuenta de venta que ya existe.
5. **Pronóstico del clima local** (SMN/CONAGUA) cuando su robots.txt responda; por ahora se puede usar un servicio con permiso explícito.
6. **Uso sin conexión (PWA)**: que el asistente abra en el campo sin señal, con el último precio guardado y la voz natural ya instalada.

**Para compradores y clientes (para sostener el proyecto)**
7. **Compradores verificados**: hoy son del DENUE y están «sin verificar». Una verificación sencilla (llamada o correo) y un distintivo «verificado» darían confianza y abrirían la puerta a un directorio con valor comercial.
8. **Panel para clientes B2B** (empacadoras, compradores, gobierno): reporte semanal por correo, API documentada con clave y suscripción. Ya existe la base: `cliente.html`, la API de solo lectura y el reporte de inteligencia.
9. **Precios de exportación semanales** (USDA AMS) y Comtrade mensual con clave gratuita: valen mucho para quien exporta.

**Para la calidad de los datos**
10. **Monitoreo de la frescura de los datos**: un tablero en `admin.html` con la fecha del último dato de cada fuente y el estado de las últimas 7 corridas, con aviso automático (ver A2).
11. **Capturas anuales automáticas** del SIAP, DENUE y Comtrade, con validaciones de 32 estados, columnas, sin negativos y variaciones razonables. El hilo del mapa ya está en el SIAP.
12. **Pruebas de usabilidad con 3 productores** (pendiente #14): las pruebas automáticas no reemplazan ver a alguien usar el asistente en la huerta.

## C. Orden sugerido

1. Unir la rama a `main`: corrige A1 y trae todo el asistente.
2. Hacer A2, A3, A7, A8 y **A15**: un pronóstico que pierde contra «el precio del mes pasado» no debe publicarse como pronóstico. Cada una es de minutos u horas, y evitan que el problema de los precios congelados se repita sin que nadie lo note.
3. Decidir sobre A4: saldo de la IA y rotación de la clave.
4. Hacer A5 y A6, la parte visible en el teléfono.
5. Seguir con B1, B2 y B3, que dan valor diario al productor, y después B7 y B8 para sostener el proyecto.

## D. Lo que ya se hizo en la rama `claude/project-thread-729l26` (29 nov 2026)

| # | Estado | Qué cambió |
|---|---|---|
| A15 | ✅ | Los ingenuos («igual que el mes pasado» y «mismo mes del año pasado») entran al backtest. Solo se publica pronóstico donde el modelo tiene menor error en los 12 meses de holdout: **4 de 8 series** (limón 31 %, aguacate 11 %, plátano 8 %, tamarindo GDL 1 %). En papaya, guayaba, sandía y tamarindo Colima se dice «el mejor estimado es el precio actual». Está en `pronosticos_colima.csv` (`supera_ingenuo`, `mejora_vs_ingenuo_pct`), en `aciertos_resumen.json` (`contra_ingenuo`), en la portada, en la vista de compradores, en las respuestas del productor y en el asistente. Al ingenuo no se le cuenta «acierto de dirección». |
| A2 (parte) | ✅ | Fecha del último dato visible en la portada, en la vista de compradores y en el asistente. Aviso en ámbar si tiene más de 2 días hábiles. |
| A2 (issue) / A3 / A7 | 📋 | `scripts/verificar_generados.py` falla si un PR toca datos o páginas generadas. Los cambios de workflow para pegar están en `docs/ci/workflows.patch`: la puerta en los PR, `ia.test.mjs` en CI y un issue automático cuando falla la captura, con `issues: write` como único permiso nuevo. |
| A5 | ✅ | Sin desplazamiento lateral a 375 px en las 9 páginas. |
| A6 | ✅ | La plantilla se movió a `src/tdl_e4/plantilla.html` y ya no se publica. |
| A8 | 🟡 | El correo del User-Agent está en un solo lugar, `config/settings.py` → `CONTACTO_EQUIPO`, marcado `PENDIENTE(correo-real)`. Falta el correo real. |
| A10 / B3 | ✅ | Serie diaria de 30 días por fruta y central (`src/inteligencia/tendencia.py`, campo `diario` del asistente). El asistente contesta «¿cómo estaba ayer?» con el día publicado anterior y «¿va subiendo?» con el cambio a 7 y 21 días, el mínimo y el máximo. Si la fruta no tiene captura diaria, lo dice. Hoy hay serie diaria para limón, papaya y plátano. |
| Pantallas | ✅ | **Menú público:** Inicio, Asistente, Para compradores, Mapa, Preguntas del productor y Reporte. **Documentación técnica** (enlazada al pie y en la barra), con la evidencia de E1–E4: panel técnico (`index.html`), laboratorio, operación y calidad (`admin.html`), API y RSS. |
| Portada | ✅ | Nueva portada con el precio de hoy por fruta, dónde pagan mejor, la tendencia de la semana con una gráfica pequeña, el pronóstico (solo si le gana al ingenuo) y accesos directos. Capturas en `docs/capturas/`. |
| Compradores | ✅ | Nueva sección «Precio de hoy en las centrales»: la misma variedad, el precio más alto y el más bajo, y el cambio de la semana. La tarjeta de estimación respeta la regla del ingenuo. |
