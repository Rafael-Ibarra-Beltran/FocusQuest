# Contribuir a FocusQuest

¡Gracias por tu interés en mejorar FocusQuest! Esta guía explica cómo montar el entorno, las convenciones del proyecto y el flujo para enviar cambios.

## Filosofía del proyecto

- **Cero dependencias, cero build.** La carpeta del repo es la extensión tal cual. No se aceptan PRs que añadan bundlers, frameworks ni paquetes de npm en runtime.
- **Vanilla JS con módulos ES** (Manifest V3).
- **UI en español.** Todo texto visible para el usuario debe estar en español.
- **Lógica pura testeable en `shared/`.** Si añades lógica que no depende de las APIs de `chrome.*`, ponla en `shared/` y cúbrela con tests.

## Entorno de desarrollo

1. Haz fork y clona el repositorio.
2. Abre `brave://extensions` (o `chrome://extensions`), activa el **Modo desarrollador** y carga la carpeta con **Cargar descomprimida**.
3. Tras cada cambio, pulsa **Recargar** en la tarjeta de la extensión.

Para depurar:

- **Service worker** — enlace "service worker" en la tarjeta de la extensión.
- **Popup** — clic derecho en el popup abierto → *Inspeccionar*.
- **Páginas de bloqueo/opciones** — DevTools normal (F12) en la propia página.

## Tests

La lógica pura de `shared/` se testea con el runner nativo de Node (≥18), sin dependencias:

```bash
npm test
# o:
node --test 'tests/*.test.js'
```

**Todo PR debe pasar los tests existentes**, y los cambios en `shared/` deben venir con tests nuevos o actualizados.

Lo que toca APIs del navegador (service worker, popup, blocked, options) se prueba manualmente: carga la extensión, inicia una misión y verifica el flujo afectado.

## Convenciones de código

- Indentación de 2 espacios, comillas dobles, punto y coma.
- Comentarios solo para explicar restricciones no evidentes (el porqué, no el qué), en español.
- El **service worker es el único que muta estado**; las páginas de UI le hablan por `chrome.runtime.sendMessage`. No escribas a `chrome.storage` directamente desde el popup/blocked salvo que sea estrictamente de ajustes (options).
- Las dos capas de bloqueo (DNR y vigilancia de pestañas) deben **compartir la lógica de matching** de `shared/domains.js`. Si tocas el matching, actualiza ambas y sus tests.

## Invariantes que no se negocian

Antes de enviar un PR comprueba que tu cambio respeta las reglas de juego (ver `CLAUDE.md` y el README):

- Usar un bypass resta XP (con suelo en 0) y resetea la racha a 0; la misión completada con bypass no extiende la racha.
- No se puede iniciar misión con la lista de sitios vacía.
- `levelForXp` y `xpForLevel` deben mantenerse inversas exactas.
- Las duraciones de misión: máximo 3, solo enteros positivos (`sanitizeDurations` en `shared/storage.js`).

## Flujo para enviar cambios

1. Crea una rama desde `main`: `git checkout -b mi-cambio`.
2. Haz cambios pequeños y enfocados; un PR = un tema.
3. Ejecuta `npm test` y prueba manualmente el flujo afectado en el navegador.
4. Escribe mensajes de commit descriptivos en imperativo (ej. `Limita las duraciones de misión a 3 enteros positivos`).
5. Abre el PR describiendo **qué** cambia, **por qué**, y cómo lo probaste (incluye capturas si cambia la UI).

## Reportar bugs y proponer ideas

Abre un issue incluyendo:

- Navegador y versión (Brave/Chrome).
- Pasos para reproducir, comportamiento esperado y observado.
- Si es relevante, los logs de la consola del service worker.

## Licencia

Al contribuir aceptas que tu aportación se distribuya bajo la licencia [MIT](LICENSE) del proyecto.
