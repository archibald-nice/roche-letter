<div align="center">

<img src="../images/logo.svg" alt="Atlas Dispatch" width="84" height="84" />

# Atlas Dispatch

**Un globo terráqueo 3D WebGL2 local-first para fuentes abiertas y sindicación — geolocalización basada en evidencia, BYO-Feeds, sin backend y HTML offline en un solo archivo.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-e6bc8a?style=flat-square&logo=githubpages&logoColor=0b1518)](https://archibald-nice.github.io/atlas-dispatch/)
[![Pages Deploy](https://img.shields.io/github/actions/workflow/status/archibald-nice/atlas-dispatch/update-pages.yml?style=flat-square&label=Pages%20Build&color=6ea8b3)](https://github.com/archibald-nice/atlas-dispatch/actions/workflows/update-pages.yml)
[![License](https://img.shields.io/badge/License-Apache--2.0-5c919c?style=flat-square)](../../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-22.18%2B-3c6e78?style=flat-square&logo=nodedotjs&logoColor=white)](../../package.json)
[![Bundle](https://img.shields.io/badge/Offline%20Bundle-~1.9%20MiB%20HTML-1e3c44?style=flat-square)](#quick-start)
[![Architecture](https://img.shields.io/badge/Backend-Zero%20%C2%B7%20Local--First-0b1518?style=flat-square)](#architecture)

<p>
  <a href="../../README.md">English</a> &nbsp;|&nbsp;
  <a href="../../README-zh.md">简体中文</a> &nbsp;|&nbsp;
  <a href="README-ja.md">日本語</a> &nbsp;|&nbsp;
  <strong>Español</strong> &nbsp;|&nbsp;
  <a href="README-de.md">Deutsch</a>
</p>

<p>
  <a href="https://archibald-nice.github.io/atlas-dispatch/">Demo en vivo</a> &nbsp;·&nbsp;
  <a href="#highlights">Características</a> &nbsp;·&nbsp;
  <a href="#bring-your-own-feeds">Tus propias fuentes</a> &nbsp;·&nbsp;
  <a href="#deploy-your-own-atlas-in-5-minutes">Despliegue en 5 min</a> &nbsp;·&nbsp;
  <a href="#architecture">Arquitectura</a> &nbsp;·&nbsp;
  <a href="https://github.com/archibald-nice/atlas-dispatch/issues/new?title=Atlas%20Cloud%20Waitlist&body=Interested%20in%20Atlas%20Cloud%20%28hosted%20feed%20sync%2C%20AI%20geo-evidence%2C%20Time%20Machine%29.%0A%0AUse%20case%20%2F%20feeds%20you%20want%20to%20follow%3A">Cloud Waitlist ↗</a>
</p>

</div>

<a href="https://archibald-nice.github.io/atlas-dispatch/">
  <img src="../images/hero-globe.png" alt="Vista geográfica 3D de Atlas Dispatch" width="100%" />
</a>

> [!IMPORTANT]
> **Si hay incertidumbre, no adivines.** Los eventos sin evidencia geográfica verificable permanecen en *Global / unlocated* en lugar de fijarse a capitales al azar. Se separan estrictamente la sede del editor (`publisher`), las menciones explícitas (`subject`) y el lugar real del evento (`event`), y las fuentes que solo aportan fecha conservan esa precisión sin inventar horas ni zonas horarias.

---

<a id="highlights"></a>
## Características principales

- **El globo primero, el lector después** — Globo interactivo de partículas **WebGL2** con **242 contornos de países y territorios de Natural Earth**, empaquetado con delta-varint en un único archivo (~1,9 MiB en total).
- **Vista Geográfica ↔ Espacio Temático** — Transición fluida de partículas 3D entre coordenadas terrestres y 4 constelaciones temáticas (`Earth & Climate`, `Economy & Policy`, `AI & Models`, `Space & Exploration`).
- **Lectura con contexto bloqueado (`v0.2.0`)** — Filtrar, cambiar de tablero o girar el globo nunca cierra la noticia abierta. Gestiona estado leído / no leído / favorito (`s` para destacar, `j`/`k` para navegar), copia enlaces con estado en el hash URL o exporta un resumen en Markdown. Cada ficha cita la fuente original, la precisión y la evidencia geográfica.
- **Compilación offline sin instalación** — `npm run build` empaqueta React 19, Three.js, shaders GLSL, contornos de Natural Earth y tu instantánea verificada en un único `dist/index.html` autónomo. Ábrelo desde el disco; cero servidores y cero rastreo.
- **Interfaz en 5 idiomas** — La interfaz web detecta automáticamente el idioma del navegador y permite cambiar al instante entre **Español**, **English**, **简体中文**, **日本語** y **Deutsch** (conservando los textos originales de cada fuente), con atajos de teclado completos (`/`, `Esc`, `Tab`, `j`/`k`, `s`).

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="../images/thematic-space.png" alt="Transformación 3D al espacio temático" width="100%" />
      <p align="center"><strong>02 / Espacio Temático</strong> — Morfismo por GPU hacia constelaciones de Tierra, Economía, IA y Espacio.</p>
    </td>
    <td width="50%" valign="top">
      <img src="../images/source-studio.png" alt="Estudio de fuentes BYO-Feeds" width="100%" />
      <p align="center"><strong>BYO-Feeds Source Studio</strong> — Conecta RSS, GeoRSS, JSON Feed 1.1, Point GeoJSON o importa OPML directamente.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="../images/mobile-reader.png" alt="Lector móvil adaptable" width="68%" />
      <p align="center"><strong>Lector móvil adaptable</strong> — Ubicaciones con evidencia, marcas de tiempo precisas y atribución clara en pantallas pequeñas.</p>
    </td>
    <td width="50%" valign="middle">
      <h3>Crea tu Atlas privado</h3>
      <ul>
        <li>Añade cualquier fuente abierta con el botón <strong>+</strong> y organiza con tus propias <code>#etiquetas</code>.</li>
        <li>Importación masiva desde Feedly / Inoreader / NetNewsWire mediante <strong>OPML 2.0</strong> (las carpetas se convierten en etiquetas).</li>
        <li>Edita y refresca tus fuentes en la app o exporta <code>sources.json</code> / <strong>OPML 2.0</strong> para alojarlo en GitHub Pages.</li>
        <li>El servidor local opcional <code>npm run companion</code> añade detección automática <code>&lt;link rel="alternate"&gt;</code> y un proxy CORS local en <code>127.0.0.1</code> protegido contra SSRF.</li>
      </ul>
    </td>
  </tr>
</table>

---

<a id="bring-your-own-feeds"></a>
## Trae tus propias fuentes (BYO-Feeds)

> [!TIP]
> **Modo escritorio sin límites de CORS:** El alojamiento estático funciona directamente con fuentes que habilitan CORS (NASA EONET, USGS GeoJSON, blogs de Fediverse/GitHub/Cloudflare, etc.). Para leer sitios RSS/Atom estándar sin cabeceras CORS en tu equipo, ejecuta `npm run companion` — las peticiones pasan por un proxy local en `127.0.0.1` con protección SSRF.

### Estándares abiertos compatibles

| Formato / Estándar | Extracción de coordenadas y metadatos | Etiquetado |
| --- | --- | --- |
| **RSS 2.0 / Atom 1.0 / RDF** | Título, resumen, enlace, fecha ISO/RFC; pin manual opcional de sede o sin ubicar | `#tags` del usuario |
| **GeoRSS** (`<georss:point>`, `<geo:Point>`) | Coordenadas exactas del evento verificadas en el globo | `#tags` del usuario |
| **JSON Feed 1.1** | Elementos oficiales + coordenadas `_geo` y etiquetas opcionales | Fuente + `#tags` |
| **GeoJSON** (`FeatureCollection`) | Geometrías `Point` trazadas como eventos geográficos | `#tags` del usuario |
| **NASA EONET v3 y GDACS** | Eventos naturales y alertas globales en tiempo real | Adaptadores integrados |
| **OPML 2.0** | Importación y exportación en un clic de listas anidadas | Carpeta OPML → `#tag` |

### Modos de ejecución

| Modo | Comando / Entrada | Persistencia | Requisitos de red |
| --- | --- | --- | --- |
| **Archivo único offline** | Abrir `dist/index.html` | Instantánea integrada + `localStorage` | Cero peticiones remotas |
| **Hosting estático / Pages** | Desplegar `dist/` con GitHub Actions | Instantánea periódica de CI + BYO en navegador | HTTPS para fuentes CORS en vivo |
| **Compañero local** | `npm run companion` | Disco local + `localStorage` + autodetección | Proxy en localhost (con filtro SSRF) |

---

<a id="architecture"></a>
## Arquitectura

```mermaid
flowchart LR
  A["Fuentes oficiales y BYO-Feeds (RSS / GeoRSS / JSON Feed / GeoJSON / OPML)"] --> B["Adaptadores y parser (scripts/adapters.mjs · src/customFeeds.ts)"]
  B --> C{"Disciplina geográfica y temporal"}
  C -->|"Lugar verificado"| D["Instantánea única + Natural Earth comprimido (dist/index.html)"]
  C -->|"Sin evidencia"| E["Global / Unlocated"]
  B -->|"Almacenamiento local"| F["#Etiquetas personales y Companion (scripts/companion.mjs)"]
  D --> G["Globo WebGL2 y lector bloqueado (Three.js + React 19)"]
  E --> G
  F --> G
```

---

<a id="quick-start"></a>
## Inicio rápido

Requiere **Node.js 22.18+** y un navegador compatible con **WebGL2**.

```sh
npm ci --ignore-scripts
npm run build
# Abre dist/index.html directamente desde el disco, sin servidor.

# O inicia el servidor compañero local para descubrir fuentes sin CORS:
npm run companion
```

Comandos de verificación:

```sh
npm run typecheck
npm test
```

---

<a id="deploy-your-own-atlas-in-5-minutes"></a>
## Despliega tu propio Atlas en 5 minutos

1. Pulsa **Use this template** (o haz fork) en GitHub.
2. Personaliza [`scripts/sources.json`](../../scripts/sources.json) o parte de [`presets/public-demo.sources.json`](../../presets/public-demo.sources.json) (catálogo público redistribuible; usa [`presets/personal-global.sources.json`](../../presets/personal-global.sources.json) solo para lectura personal local).
3. Activa **Settings → Pages → Build and deployment → GitHub Actions**.
4. [`update-pages.yml`](../../.github/workflows/update-pages.yml) ejecuta comprobación de tipos y tests, actualiza las fuentes cada **6 horas** (conservando la última instantánea válida si fallan) y publica `dist/index.html` y [`llms.txt`](../../llms.txt) en tu URL de GitHub Pages. (Opcional: define la variable `ATLAS_WAITLIST_URL` si quieres personalizar el enlace Cloud Waitlist.)

---

## Licencia y límites

- **Código:** El código fuente propio se distribuye bajo licencia [**Apache-2.0**](../../LICENSE).
- **Geometría de mapas:** Los límites y costas incluidos provienen de [**Natural Earth**](../../THIRD_PARTY_NOTICES.txt) (dominio público).
- **Derechos de contenido:** Los titulares, resúmenes y enlaces pertenecen a sus respectivos editores; consulta [`docs/PUBLICATION.md`](../PUBLICATION.md) antes de redistribuir fuentes de terceros públicamente.
