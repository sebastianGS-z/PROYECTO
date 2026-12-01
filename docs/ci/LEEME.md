# Cambios de workflow para pegar a mano

`workflows-delta.patch` reúne los cambios pendientes de `.github/workflows/`, que solo se aplican a mano. La primera parte
(aviso con issue si falla, puerta de datos generados en los PR y `ia.test.mjs` en CI) ya se aplicó en main el 1 dic
(43ce6064); este parche trae lo que falta, empezando por el arreglo de la publicación de la captura:

```bash
git apply docs/ci/workflows-delta.patch
git add .github/workflows && git commit -m "ci: captura dos veces al día, publicar sin atorarse y aviso si falla"
```

Qué cambia y por qué:

- **Captura diaria (`captura_diaria.yml`)**
  - **Por qué falló del 30 de noviembre en adelante.** El pipeline reescribe `tablero/laboratorio.html` (`portal.py` le pone el menú), pero ese archivo no estaba en el `git add`. Quedaba un cambio sin publicar y `git pull --rebase` se negaba: `error: cannot pull with rebase: You have unstaged changes`, con código 128. Las corridas del 28 y del 29 fallaron antes, en la validación de Bronce, que ya se corrigió el 29.
  - El arreglo: `laboratorio.html` entra al `git add`, el pull usa `--autostash` y el log muestra lo que quedó sin publicar.
  - Corre dos veces al día: 07:17 y 12:47 en Colima. No va a la hora en punto porque GitHub atrasa los `schedule` (se vieron atrasos de 8 a 10 horas).
  - Toma el tipo de cambio USD→MXN del año en curso (`--refrescar`) para que el asistente convierta a dólares con el dato de ayer.
  - Si falla, abre o comenta un issue con la etiqueta `captura-fallida` (necesita `issues: write`).
- **Captura histórica (`captura_historica.yml`):** el mismo `--autostash` y el mismo `git add`.
- **Validación (`validacion.yml`):**
  - La puerta de datos generados corre en cada PR.
  - Las pruebas del asistente incluyen `ia.test.mjs`, `frutas_historial.test.mjs` y `proyecto.test.mjs`.
  - Fetch con profundidad 2.

Nota sobre el PR #4: trae datos generados (`data/publico/asistente/`, `precios_sniim_actuales.json`, `sniim_catalogo_frutas_diario.csv` y las páginas que regenera `portal.py`), a propósito, porque la captura no publica desde el 28 de noviembre. Si este parche se aplica antes de unir el PR, la puerta de datos generados lo va a marcar. Únalo con `PERMITIR_GENERADOS=1` o aplique el parche después del merge.
