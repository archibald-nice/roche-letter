<div align="center">

<img src="../images/logo.svg" alt="Atlas Dispatch" width="84" height="84" />

# Atlas Dispatch

**Ein Local-First-3D-WebGL2-Globus für offene Nachrichten- und Syndikations-Feeds — evidenzbasierte Geolokalisierung, BYO-Feeds, kein Backend, eine einzige Offline-HTML-Datei.**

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
  <a href="README-es.md">Español</a> &nbsp;|&nbsp;
  <strong>Deutsch</strong>
</p>

<p>
  <a href="https://archibald-nice.github.io/atlas-dispatch/">Live-Demo</a> &nbsp;·&nbsp;
  <a href="#highlights">Highlights</a> &nbsp;·&nbsp;
  <a href="#bring-your-own-feeds">Eigene Feeds (BYO)</a> &nbsp;·&nbsp;
  <a href="#deploy-your-own-atlas-in-5-minutes">5-Minuten-Deploy</a> &nbsp;·&nbsp;
  <a href="#architecture">Architektur</a> &nbsp;·&nbsp;
  <a href="https://github.com/archibald-nice/atlas-dispatch/issues/new?title=Atlas%20Cloud%20Waitlist&body=Interested%20in%20Atlas%20Cloud%20%28hosted%20feed%20sync%2C%20AI%20geo-evidence%2C%20Time%20Machine%29.%0A%0AUse%20case%20%2F%20feeds%20you%20want%20to%20follow%3A">Cloud Waitlist ↗</a>
</p>

</div>

<a href="https://archibald-nice.github.io/atlas-dispatch/">
  <img src="../images/hero-globe.png" alt="Atlas Dispatch 3D-Globus-Ansicht" width="100%" />
</a>

> [!IMPORTANT]
> **Bei Unsicherheit niemals raten.** Meldungen ohne verifizierbare Ortsbelege verbleiben unter *Global / unlocated*, statt willkürlich auf Hauptstädte gesetzt zu werden. Herausgebersitz (`publisher`), explizite Erwähnung (`subject`) und tatsächlicher Ereignisort (`event`) werden strikt getrennt — und reine Datumsquellen behalten ihre Datumsgenauigkeit ohne erfundene Uhrzeiten oder Zeitzonen.

---

<a id="highlights"></a>
## Highlights

- **Globus zuerst, Leseliste danach** — Interaktiver **WebGL2**-Partikelglobus mit **242 Natural-Earth-Länder- und Gebietsgrenzen**, delta-varint-komprimiert in einem kompakten Gesamt-Bundle (~1,9 MiB).
- **Geografische Ansicht ↔ Themenraum** — Flüssiger 3D-Partikel-Morph zwischen Weltkoordinaten und vier redaktionellen Themenclustern (`Earth & Climate`, `Economy & Policy`, `AI & Models`, `Space & Exploration`).
- **Fixierter Lesekontext (`v0.2.0`)** — Filtern, Board-Wechsel oder Drehen des Globus schließt niemals einen geöffneten Artikel. Verwalte Gelesen-/Ungelesen-/Favoriten-Status (`s` zum Markieren, `j`/`k` zum Blättern), kopiere teilbare URL-Hash-Links oder exportiere ein Markdown-Briefing. Jede Karte nennt Primärquelle, Koordinatenpräzision und Ortsbeleg.
- **Installationsfreier Offline-Build** — `npm run build` kompiliert React 19, Three.js, GLSL-Shader, Natural-Earth-Grenzen und deinen verifizierten Snapshot in eine eigenständige `dist/index.html`. Direkt von der Festplatte öffnen; kein Server, kein Tracking.
- **App-Oberfläche in 5 Sprachen** — Die Web-Oberfläche erkennt die Browsersprache automatisch und wechselt per Auswahlmenü zwischen **Deutsch**, **English**, **简体中文**, **日本語** und **Español** (Originaltexte der Quellen bleiben unverfälscht), inklusive Tastaturkürzeln (`/`, `Esc`, `Tab`, `j`/`k`, `s`).

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="../images/thematic-space.png" alt="3D-Partikel-Morph im Themenraum" width="100%" />
      <p align="center"><strong>02 / Themenraum</strong> — GPU-Morph in Themen-Konstellationen für Erde, Wirtschaft, KI und Raumfahrt.</p>
    </td>
    <td width="50%" valign="top">
      <img src="../images/source-studio.png" alt="BYO-Feeds Source Studio" width="100%" />
      <p align="center"><strong>BYO-Feeds Studio</strong> — RSS, GeoRSS, JSON Feed 1.1, Point GeoJSON oder OPML direkt in der App verbinden.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="../images/mobile-reader.png" alt="Responsiver mobiler Reader" width="68%" />
      <p align="center"><strong>Responsiver Mobile-Reader</strong> — Belegte Orte, präzise Zeitstempel und Quellenangaben auf schmalen Displays.</p>
    </td>
    <td width="50%" valign="middle">
      <h3>Deinen privaten Atlas kuratieren</h3>
      <ul>
        <li>Beliebige offene Feeds über <strong>+</strong> hinzufügen und mit eigenen <code>#board-tags</code> filtern.</li>
        <li>Massenimport aus Feedly / Inoreader / NetNewsWire per <strong>OPML 2.0</strong> — Ordnernamen werden automatisch zu Tags.</li>
        <li>Eigene Quellen in der App bearbeiten/aktualisieren oder als portables <code>sources.json</code> / <strong>OPML 2.0</strong> für GitHub Pages exportieren.</li>
        <li>Der optionale lokale Begleitserver <code>npm run companion</code> bietet automatische <code>&lt;link rel="alternate"&gt;</code>-Erkennung und ein SSRF-geschütztes CORS-Relay auf <code>127.0.0.1</code>.</li>
      </ul>
    </td>
  </tr>
</table>

---

<a id="bring-your-own-feeds"></a>
## Eigene Feeds mitbringen (BYO-Feeds)

> [!TIP]
> **CORS-freier Desktop-Modus:** Statisches Hosting funktioniert sofort mit CORS-fähigen Feeds (NASA EONET, USGS GeoJSON, Fediverse/GitHub/Cloudflare-Blogs usw.). Für normale RSS/Atom-Websites ohne CORS-Header starte lokal `npm run companion` — Anfragen laufen über einen SSRF-geschützten Localhost-Proxy auf `127.0.0.1`.

### Unterstützte offene Standards

| Format / Standard | Koordinaten- & Metadaten-Extraktion | Tagging |
| --- | --- | --- |
| **RSS 2.0 / Atom 1.0 / RDF** | Titel, Zusammenfassung, Link, ISO/RFC-Datum; optionaler manueller Sitz-Pin oder unplatziert | Eigene `#tags` |
| **GeoRSS** (`<georss:point>`, `<geo:Point>`) | Exakte Ereigniskoordinaten direkt auf dem Globus | Eigene `#tags` |
| **JSON Feed 1.1** | Offizielle Einträge + optionale `_geo`-Koordinaten & Feed-Tags | Feed + `#tags` |
| **GeoJSON** (`FeatureCollection`) | `Point`-Geometrien als geografische Meldungen | Eigene `#tags` |
| **NASA EONET v3 & GDACS** | Naturereignisse & globale Warnmeldungen in Echtzeit | Integrierte Adapter |
| **OPML 2.0** | Ein-Klick-Import/-Export verschachtelter Abonnements | OPML-Ordner → `#tag` |

### Betriebsmodi

| Modus | Befehl / Einstieg | Persistenz | Netzwerkanforderungen |
| --- | --- | --- | --- |
| **Single-File Offline** | `dist/index.html` öffnen | Eingebauter Snapshot + `localStorage` | Null Remote-Anfragen |
| **Static Hosting / Pages** | `dist/` via GitHub Actions deployen | Periodischer CI-Snapshot + Browser-BYO-Feeds | HTTPS für Live-CORS-Feeds |
| **Local Companion** | `npm run companion` | Lokale Festplatte + `localStorage` + Feed-Erkennung | Localhost-Relay (SSRF-geschützt) |

---

<a id="architecture"></a>
## Architektur

```mermaid
flowchart LR
  A["Offizielle Feeds & BYO-Feeds (RSS / GeoRSS / JSON Feed / GeoJSON / OPML)"] --> B["Adapter & Parser (scripts/adapters.mjs · src/customFeeds.ts)"]
  B --> C{"Geo-Evidenz & Datumsdisziplin"}
  C -->|"Verifizierter Ort"| D["Single-File-Snapshot + Natural Earth (dist/index.html)"]
  C -->|"Kein Beleg"| E["Global / Unlocated"]
  B -->|"Browser-Speicher"| F["Persönliche #Board-Tags & Companion (scripts/companion.mjs)"]
  D --> G["WebGL2-Partikelglobus & Reader (Three.js + React 19)"]
  E --> G
  F --> G
```

---

<a id="quick-start"></a>
## Schnellstart

Erfordert **Node.js 22.18+** und einen **WebGL2**-fähigen Browser.

```sh
npm ci --ignore-scripts
npm run build
# dist/index.html direkt von der Festplatte öffnen — kein Server nötig.

# Optional: lokalen Companion-Server für CORS-freies Entdecken starten:
npm run companion
```

Prüfbefehle:

```sh
npm run typecheck
npm test
```

---

<a id="deploy-your-own-atlas-in-5-minutes"></a>
## Eigenen Atlas in 5 Minuten deployen

1. Auf GitHub **Use this template** klicken (oder forken).
2. [`scripts/sources.json`](../../scripts/sources.json) anpassen oder von [`presets/public-demo.sources.json`](../../presets/public-demo.sources.json) starten (frei weiterverbreitbarer Katalog; [`presets/personal-global.sources.json`](../../presets/personal-global.sources.json) ist nur für das persönliche lokale Lesen bestimmt).
3. **Settings → Pages → Build and deployment → GitHub Actions** aktivieren.
4. [`update-pages.yml`](../../.github/workflows/update-pages.yml) prüft Typen und Tests, aktualisiert deine Feeds alle **6 Stunden** (behält bei Ausfällen den letzten gültigen Snapshot) und veröffentlicht `dist/index.html` sowie [`llms.txt`](../../llms.txt) auf deiner GitHub-Pages-URL. (Optional: Repository-Variable `ATLAS_WAITLIST_URL` setzen, um den Cloud-Waitlist-Link anzupassen.)

---

## Lizenz & Grenzen

- **Code:** Erstanbieter-Quellcode steht unter der [**Apache-2.0**](../../LICENSE)-Lizenz.
- **Kartengeometrie:** Enthaltenes Länder- und Küstenlinienmaterial stammt von [**Natural Earth**](../../THIRD_PARTY_NOTICES.txt) (Public Domain).
- **Inhaltsrechte:** Titel, Zusammenfassungen und Links unterliegen den Bedingungen der jeweiligen Herausgeber; vor öffentlicher Weiterverbreitung von Dritt-Feeds bitte [`docs/PUBLICATION.md`](../PUBLICATION.md) lesen.
