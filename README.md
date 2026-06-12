# ⚔️ FocusQuest 🛡️

> 🐉 Bloquea sitios distractores durante misiones de concentración — con XP ⚡, niveles 📈, rachas 🔥 y un Guardián del Foco que no te lo pone fácil.

**FocusQuest** es una extensión para Brave/Chrome (Manifest V3) que convierte tus sesiones de concentración en misiones de RPG 🎮. Sin dependencias 📦, sin build 🔧, sin telemetría 🔒: JavaScript puro y `chrome.storage.local`.

![Manifest V3](https://img.shields.io/badge/Manifest-V3-blue)
![Sin dependencias](https://img.shields.io/badge/dependencias-0-brightgreen)
![Tests](https://img.shields.io/badge/tests-52%20✓-success)
![Licencia MIT](https://img.shields.io/badge/licencia-MIT-yellow)

---

## 📜 Tabla de contenidos

- [✨ Características](#-características)
- [📸 Capturas](#-capturas)
- [🚀 Instalación](#-instalación)
- [🎮 Uso](#-uso)
- [⚙️ Configuración](#️-configuración)
- [🎲 Reglas del juego](#-reglas-del-juego)
- [🏗️ Arquitectura](#️-arquitectura)
- [🧪 Tests](#-tests)
- [🤝 Contribuir](#-contribuir)
- [📄 Licencia](#-licencia)

---

## ✨ Características

- 🛡 **Misiones cronometradas** — elige una duración (hasta 3 configurables) y los sitios de tu lista quedan bloqueados hasta que termine.
- 🚫 **Bloqueo de doble capa** — reglas `declarativeNetRequest` + vigilancia de pestañas, para atrapar también SPAs y sitios con service worker propio (x.com, Reddit, Facebook…).
- 🧱 **Bypass con fricción** — si de verdad necesitas entrar: espera de 45 s + justificación escrita de 80+ caracteres (sin pegar texto). Cuesta XP y rompe tu racha.
- ⚡ **Progresión RPG** — XP por completar misiones y resistir bloqueos, niveles con títulos ("Aprendiz del Foco" → "Leyenda del Foco") y racha diaria 🔥.
- 🏅 **14 logros** — medallas por misiones, rachas, bloqueos resistidos, horas de foco y honor intacto.
- 📊 **Historial semanal** — gráfico de tus últimos 7 días de foco en el popup.
- ⏰ **Misión diaria opcional** — una notificación a la hora que elijas; un clic y empieza la misión.
- 💾 **Exportar / importar** — tu aventura completa (progreso + ajustes) en un JSON.
- 🕹 **Estética pixel-RPG** — fuente Press Start 2P, sprites SVG pixel-art y mazmorras oscuras con dorados.

## 📸 Capturas

| Popup | Misión en curso |
|:---:|:---:|
| ![Popup con nivel, XP, trofeos y semana](docs/screenshots/popup.png) | ![Popup durante una misión activa](docs/screenshots/popup-mission.png) |

**El Guardián del Foco** te detiene al visitar un sitio bloqueado:

![Pantalla de bloqueo](docs/screenshots/blocked.png)

Negociar un bypass tiene fricción deliberada (espera + justificación escrita):

![Negociación con el guardián](docs/screenshots/blocked-negotiate.png)

**Opciones** — sitios bloqueados, duraciones, fricción del bypass, misión diaria y copia de seguridad:

![Página de opciones](docs/screenshots/options.png)

## 🚀 Instalación

No hay build: la carpeta del repositorio **es** la extensión. 🎉

1. Clona o descarga este repositorio.
2. Abre `brave://extensions` (o `chrome://extensions`).
3. Activa el **Modo desarrollador** (esquina superior derecha).
4. Pulsa **Cargar descomprimida** y selecciona la carpeta del proyecto.
5. (Opcional) Ancla el icono de FocusQuest a la barra de herramientas.

Tras modificar el código, pulsa **Recargar** en la tarjeta de la extensión.

## 🎮 Uso

1. 📝 **Configura tu lista** — clic derecho en el icono → *Opciones* (o el botón ⚙ del popup). Viene con una lista por defecto (YouTube, X, Reddit, TikTok…).
2. ⏱️ **Inicia una misión** — abre el popup y elige una duración. El badge del icono muestra los minutos restantes.
3. 🧘 **Concéntrate** — si visitas un sitio bloqueado, el Guardián te detiene. Resistir (volver a la misión tras ≥5 s en la pantalla) da XP.
4. 🏆 **Termina** — al acabar el tiempo recibes una notificación, XP, y tu racha avanza si no usaste ningún bypass.

## ⚙️ Configuración

Desde la página de opciones:

| Ajuste | Por defecto | Límites |
|---|---|---|
| Sitios bloqueados | YouTube, X, Reddit, etc. | un dominio por línea; incluye subdominios |
| Duraciones de misión | `25, 50` min | **máx. 3 valores**, solo enteros positivos (sin 0, negativos ni decimales) |
| Espera del guardián | 45 s | 5–600 s |
| Mínimo de caracteres de la justificación | 80 | 10–1000 |
| Minutos de acceso tras un bypass | 10 min | 1–120 |
| Misión diaria | desactivada | hora `HH:MM` + duración en minutos |

Los cambios se aplican de inmediato, incluso con una misión en curso.

## 🎲 Reglas del juego

| Acción | Efecto |
|---|---|
| ✅ Completar una misión | **+50 XP**, racha +1 (si no hubo bypass) |
| 💪 Resistir un bloqueo | **+15 XP** |
| 😈 Usar un bypass | **−30 XP** (mínimo 0) y la racha vuelve a 0 🔥➡️0 |
| 🏳️ Abandonar una misión | sin XP, la racha no avanza |

Invariantes:

- Completar una misión habiendo usado un bypass **no** extiende la racha.
- No se puede iniciar una misión con la lista de sitios bloqueados vacía.
- `levelForXp` y `xpForLevel` son inversas exactas (nivel = ⌊√(XP/100)⌋ + 1).

## 🏗️ Arquitectura

Todo el estado y las mutaciones viven en el service worker; las páginas de UI son clientes ligeros que se comunican por `chrome.runtime.sendMessage`.

```
FocusQuest/
├── manifest.json            # Manifest V3
├── background/
│   └── service-worker.js    # Estado, reglas DNR, alarmas, XP, notificaciones
├── shared/
│   ├── storage.js           # Esquema de storage, niveles, logros, validación
│   ├── domains.js           # Matching de dominios (compartido por ambas capas)
│   └── theme.css            # Tema pixel-RPG
├── popup/                   # Iniciar/abandonar misión, nivel, trofeos, semana
├── blocked/                 # Pantalla de bloqueo y flujo de bypass
├── options/                 # Ajustes, exportar/importar, reset
├── assets/                  # Fuente pixel, sprites SVG, iconos
└── tests/                   # Tests de la lógica pura (node:test)
```

Puntos clave del diseño:

- **El service worker de MV3 es efímero** — todo el estado vive en `chrome.storage.local` y los temporizadores usan `chrome.alarms`. `reconcile()` restaura alarmas/reglas al arrancar el navegador y cierra misiones que expiraron con el navegador cerrado.
- **Dos capas de bloqueo** — `declarativeNetRequest` no basta: los sitios con service worker propio y las rutas SPA no generan peticiones `main_frame`. Una segunda capa (`chrome.tabs.onUpdated` + barrido de pestañas abiertas) redirige lo que DNR no ve. Ambas capas comparten la misma lógica de matching (`shared/domains.js`).
- **Fricción real en el bypass** — la pantalla de bloqueo deshabilita pegar/soltar texto en la justificación, y la URL original se transporta cruda en `?from=` (DNR no puede urlencodear).

## 🧪 Tests

La lógica pura de `shared/` está cubierta con el runner nativo de Node (≥18, **cero dependencias**):

```bash
npm test
# o directamente:
node --test 'tests/*.test.js'
```

## 🤝 Contribuir

¡Las contribuciones son bienvenidas! 💛 Lee [CONTRIBUTING.md](CONTRIBUTING.md) para conocer el flujo de trabajo, las convenciones del proyecto y cómo probar tus cambios.

## 📄 Licencia

Distribuido bajo la licencia [MIT](LICENSE). ⚖️
