# Servidor del asistente con IA (Cloudflare Worker + Groq)

El asistente de venta (`tablero/asistente.html`) puede razonar con IA. Cómo funciona:

```
teléfono del productor ──► este servidor (Cloudflare) ──► Groq · gpt-oss-120b   (principal)
  │  herramientas con los            │  guarda la clave       ├► Groq · gpt-oss-20b (si se agota el anterior)
  │                                  │                        └► Workers AI · Llama 3.3 70B (si se agotan todos los de Groq)
  │  datos del observatorio          │  pone las instrucciones
  └► sin internet o si todo falla: motor de reglas de siempre (tablero/asistente/motor.js)
```

- La IA **no inventa cifras**: pide los datos a herramientas que corren en el teléfono con las funciones del motor
  (`tablero/asistente/ia.js`): precio de hoy, análisis del observatorio, centrales, compradores, precio en huerta,
  cuentas de una venta y ofertas guardadas.
- El servidor **no guarda conversaciones**. Solo acepta peticiones de las páginas en `ORIGENES` (y `localhost`)
  y pone un tope de 20 preguntas por minuto por dirección (las vueltas de herramientas de una misma pregunta tienen
  un tope aparte de 100 por minuto).
- La clave de Groq vive **solo** como secreto de Cloudflare. Nunca va en el repositorio ni en la página.
- **Cuánto razona**: la página manda `esfuerzo: "low"` en todo. El servidor también acepta `"medium"`
  (`reasoning_effort: "medium"`, hasta 1,600 tokens y 25 s de espera), pero con 20 preguntas difíciles contra la IA real
  (1 dic) no acertó más, tardó el doble y agotó antes el tope gratuito. Para volver a medirlo:
  `ESFUERZO_FIJO` en `tablero/asistente/ia.js`.
- **Historial**: la herramienta `mi_historial` resume las ofertas guardadas en el teléfono (cuántas, por fruta, tratos,
  mejor precio). El resumen se arma en el teléfono; al servidor solo llegan cifras agregadas, sin ids ni teléfonos.

## Costo

Gratis con los planes gratuitos: Groq (límite diario de peticiones del plan gratuito; revíselo en
<https://console.groq.com/settings/limits>) y Workers AI (10,000 "neuronas" al día). Cloudflare Workers gratuito
permite 100,000 peticiones al día.

## Desplegar (una vez)

1. **Cuenta de Groq** → <https://console.groq.com> → *API Keys* → *Create API Key*. Copie la clave (empieza con `gsk_`).
2. **Cuenta de Cloudflare** → <https://dash.cloudflare.com/sign-up> (gratis).
3. En una terminal, dentro de esta carpeta:
   ```bash
   cd servidor/asistente-ia
   npx wrangler login                   # abre el navegador para autorizar
   npx wrangler secret put GROQ_API_KEY # pegue la clave de Groq cuando la pida
   npx wrangler deploy                  # imprime la dirección, por ejemplo https://oaic-asistente-ia.SU-CUENTA.workers.dev
   ```
4. Pruebe: abra `https://oaic-asistente-ia.SU-CUENTA.workers.dev/salud`. Debe decir `"groq": true`.
5. Ponga la dirección (con `/chat` al final) en `tablero/asistente/config.js`:
   ```js
   export const IA_URL = "https://oaic-asistente-ia.SU-CUENTA.workers.dev/chat";
   ```
   Esa dirección no es secreta.

Para probar en su computadora: `python scripts/servir_tablero.py` y abra <http://127.0.0.1:8000/tablero/asistente.html>.

## Cambiar de modelo

En `wrangler.toml`:
- `GROQ_MODEL`: el modelo principal de Groq (lista en <https://console.groq.com/docs/models>).
- `GROQ_MODEL_RESPALDO`: modelos de Groq que se prueban en orden si el principal se agota, separados por coma. Cada
  modelo tiene su propio tope gratuito; uno que ya no exista (404) o no acepte la petición (400) se salta. `""` lo
  desactiva. Cuando Groq se agota, el motivo dice qué tope fue (por ejemplo `tokens/min 8000`); en un 400 trae el
  principio del error de Groq. (Llama 4 Scout se quitó: respondía 404 en esta cuenta.)
- `CF_MODELOS`: los modelos de Workers AI (último respaldo), en orden y separados por coma. Hoy solo Llama 3.3 70B: gpt-oss-120b de Workers AI se midió el 3 de diciembre y no pedía las herramientas.

Luego `npx wrangler deploy`.

## Cron puntual para la captura diaria (OQ1 ≥ 95 %)

GitHub Actions suele atrasar varias horas (o saltarse) sus propios eventos `schedule`. Este mismo Worker incluye un
**Cron Trigger** (`[triggers]` en `wrangler.toml`) que corre puntualmente a las **06:30** y **12:30** hora de Colima
(`12:30` y `18:30` UTC) y dispara `.github/workflows/captura_diaria.yml` vía `workflow_dispatch`:

- Antes de disparar, consulta las últimas corridas del workflow y **omite** el disparo si ya hay una corrida en curso
  o si terminó una exitosa hace menos de 3 horas.
- Para activarlo, cree un *Fine-grained Personal Access Token* en GitHub limitado únicamente al repositorio
  `sebastianGS-z/PROYECTO` con permiso **Actions: Read and write**, y guárdelo como secreto:
  ```bash
  npx wrangler secret put GITHUB_DISPATCH_TOKEN
  npx wrangler deploy
  ```
- Verifique en `/salud` que aparezca `"cron": true`. Sin ese secreto el cron se omite de forma segura.

## Pruebas

`node --test tests/js/ia.test.mjs` (la IA se simula: herramientas, ciclo de consultas, respaldo, cron y servidor).
