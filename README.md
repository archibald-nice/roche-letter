<div align="center">

<img src="docs/images/logo.svg" alt="Roche Letter" width="84" height="84" />

# Roche Letter · 洛希来信

**A local-first 3D WebGL2 globe for open news & syndication feeds — evidence-based geolocation, BYO-Feeds, zero backend, single-file offline HTML.**

*Named after the Roche limit — where distant global signals resolve into an orbiting ring of verifiable dispatches.*

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-e6bc8a?style=flat-square&logo=githubpages&logoColor=0b1518)](https://archibald-nice.github.io/roche-letter/)
[![Pages Deploy](https://img.shields.io/github/actions/workflow/status/archibald-nice/roche-letter/update-pages.yml?style=flat-square&label=Pages%20Build&color=6ea8b3)](https://github.com/archibald-nice/roche-letter/actions/workflows/update-pages.yml)
[![License](https://img.shields.io/badge/License-AGPL--3.0-5c919c?style=flat-square)](LICENSE)
[![Node](https://img.shields.io/badge/Node.js-22.18%2B-3c6e78?style=flat-square&logo=nodedotjs&logoColor=white)](package.json)
[![Bundle](https://img.shields.io/badge/Offline%20Bundle-~2.3%20MiB%20HTML-1e3c44?style=flat-square)](#quick-start)
[![Architecture](https://img.shields.io/badge/Backend-Zero%20%C2%B7%20Local--First-0b1518?style=flat-square)](#architecture)
[![LINUX DO](https://img.shields.io/badge/LINUX%20DO-Community-ffb003?style=flat-square&labelColor=1c1c1e&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI%2BPGNsaXBQYXRoIGlkPSJjIj48Y2lyY2xlIGN4PSIxNiIgY3k9IjE2IiByPSIxNSIvPjwvY2xpcFBhdGg%2BPGcgY2xpcC1wYXRoPSJ1cmwoI2MpIj48cmVjdCB3aWR0aD0iMzIiIGhlaWdodD0iMTEiIGZpbGw9IiMxYzFjMWUiLz48cmVjdCB5PSIxMSIgd2lkdGg9IjMyIiBoZWlnaHQ9IjEwIiBmaWxsPSIjZmZmIi8%2BPHJlY3QgeT0iMjEiIHdpZHRoPSIzMiIgaGVpZ2h0PSIxMSIgZmlsbD0iI2ZmYjAwMyIvPjwvZz48Y2lyY2xlIGN4PSIxNiIgY3k9IjE2IiByPSIxNC41IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMSIvPjwvc3ZnPg%3D%3D)](https://linux.do/)

<p>
  <strong>English</strong> &nbsp;|&nbsp;
  <a href="README-zh.md">简体中文</a> &nbsp;|&nbsp;
  <a href="docs/i18n/README-ja.md">日本語</a> &nbsp;|&nbsp;
  <a href="docs/i18n/README-es.md">Español</a> &nbsp;|&nbsp;
  <a href="docs/i18n/README-de.md">Deutsch</a>
</p>

<p>
  <a href="https://archibald-nice.github.io/roche-letter/">Live Demo</a> &nbsp;·&nbsp;
  <a href="https://archibald-nice.github.io/roche-letter/about/">About</a> &nbsp;·&nbsp;
  <a href="#highlights">Highlights</a> &nbsp;·&nbsp;
  <a href="#bring-your-own-feeds">BYO Feeds</a> &nbsp;·&nbsp;
  <a href="#deploy-your-own-atlas-in-5-minutes">5-Min Deploy</a> &nbsp;·&nbsp;
  <a href="#architecture">Architecture</a>
</p>

</div>

<a href="https://archibald-nice.github.io/roche-letter/">
  <img src="docs/images/hero-globe.png" alt="Roche Letter 3D Geographic View" width="100%" />
</a>

> [!IMPORTANT]
> **When uncertain, do not guess.** Events without verifiable geographic evidence stay in *Global / unlocated* instead of being pinned to random capitals. Publisher headquarters (`publisher`), explicit mentions (`subject`), and actual event sites (`event`) are strictly separated — and date-only sources preserve date precision without fabricating timestamps or timezones.

---

## Highlights

- **Globe First, Reader Second** — Tilted **WebGL2** particle Earth backed by **242 Natural Earth country & territory outlines** (delta-varint packed, ~2.3 MiB single-file HTML), surrounded by an equatorial Roche dust ring with behind-globe analytical fade and lockable polar spin-axis tips to prevent motion vertigo.
- **Geographic View ↔ Thematic Space** — Smooth 3D particle morph between Earth coordinates and editorial topic clusters (`Earth systems`, `Economy & policy`, `Artificial intelligence`, `Space & science`), paired with a divider-centered **Anchor Country** orb for instant boundary highlights.
- **Locked Context Reading** — Filtering (`All / Unread / Read / Starred`), switching boards, anchoring a country, or dragging the globe never dismisses an open dispatch (`s` to star, `j`/`k` to step). Copy shareable URL hash links, export filtered items as a Markdown brief, and inspect each card's primary source URL, coordinate precision, and location evidence.
- **Full Quality by Default** — The globe spins slowly and pauses while you read. Turn spin off to stop idle rendering, or use Pulse to switch quality, scene motion, and spin together. If interaction stays choppy, the app switches to light quality and offers a one-click return to full quality.
- **Zero-Install Offline Build** — `npm run build` compiles React 19, Three.js, GLSL shaders, Natural Earth outlines, and your verified snapshot into a single self-contained `dist/index.html`. Double-click from disk; zero server or tracking.
- **5-Language UI & Dispatch Switcher** — Topbar **Translate** orb cleanly separates interface language (**English**, **简体中文**, **日本語**, **Español**, **Deutsch**) from dispatch language (`Original`, `Match UI`, `English`), alongside full keyboard navigation (`/`, `Esc`, `Tab`, `j`/`k`, `s`).

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/thematic-space.png" alt="Thematic Space 3D Particle Morph" width="100%" />
      <p align="center"><strong>02 / Thematic Space</strong> — GPU morph into topic constellations across Earth, Economy, AI, and Space.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/source-studio.png" alt="BYO-Feeds Source Studio" width="100%" />
      <p align="center"><strong>BYO-Feeds Source Studio</strong> — Connect live RSS, GeoRSS, JSON Feed 1.1, Point GeoJSON, or import OPML directly in-app.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/mobile-reader.png" alt="Mobile Responsive Locked Reader" width="68%" />
      <p align="center"><strong>Responsive Mobile Reader</strong> — Evidence-tagged locations, precision timestamps, and source attribution on narrow screens.</p>
    </td>
    <td width="50%" valign="middle">
      <h3>Curate Your Private Roche Letter</h3>
      <ul>
        <li>Add an open feed via <strong>Observatory → Manage</strong> and assign custom <code>#board-tags</code> (filtered in real time in the dispatch rail).</li>
        <li>Bulk-import subscriptions from Feedly / Inoreader / NetNewsWire via <strong>OPML 2.0</strong> — folder names automatically become board tags.</li>
        <li>Export your personal bundle as portable <code>sources.json</code> or <strong>OPML 2.0</strong> for self-hosting on GitHub Pages.</li>
        <li>Optional <code>npm run companion</code> local server adds HTML <code>&lt;link rel="alternate"&gt;</code> auto-discovery and SSRF-guarded CORS relay for desktop use.</li>
      </ul>
    </td>
  </tr>
</table>

---

## Bring Your Own Feeds

> [!TIP]
> **CORS-Free Desktop Mode:** Static hosting works immediately with CORS-enabled feeds (NASA EONET, USGS GeoJSON, Fediverse/GitHub/Cloudflare blogs, etc.). For personal reading of any standard RSS/Atom site without CORS headers, run `npm run companion` locally — requests go through an SSRF-guarded local proxy on `127.0.0.1`.

**Observatory (ringed planet):** Paste a public article or feed link. This edition is checked first; otherwise the app requests the page for feed declarations. Up to three suggestions explain their match, not a credibility score. Choose a topic, comma-separated tags and a refresh interval. Catalog feeds start with the saved edition; other feeds must connect successfully. Use **Observatory → Manage** to add, edit, pause (Manual) or remove feeds, or to import and export OPML.

**Letters** is opt-in. Topics, stars and subscriptions are matched locally for at most one discovery per day. Online, the app requests a matching public feed without sending your profile. If offline or unavailable, it falls back to this edition. Extra feeds join the globe only when saved. Track lets you check now or cancel a check. A keyword watch is independent: it compares matching evidence from one source and can run without adding that feed to the reading list. These are heuristic leads, not verified conclusions. No cloud profile or external model is required.

Static pages refresh while visible and online. Open the page served by `npm run companion` at `http://127.0.0.1:5174` for background refresh. The running process keeps schedules and latest results in memory while tabs are closed. Reopen the same browser profile to sync and compare; after a process restart, reopen to register schedules again. Stop the process to discard its queue. Browser storage is origin-specific.

For optional local topic extraction, set `ROCHE_INTEREST_MODEL` to an installed model name when starting Companion, then opt in under **Letters**. Requires an already running local Ollama at `127.0.0.1:11434`. Only selected topics, starred titles and subscription tags are sent to this local service; its output can suggest interests, never supply evidence.

### Supported Open Standards

| Format / Standard | Coordinate & Metadata Extraction | Custom Tagging |
| --- | --- | --- |
| **RSS 2.0 / Atom 1.0 / RDF** | Clean title, summary, link, ISO/RFC date; optional manual HQ pin or unlocated | User `#tags` |
| **GeoRSS** (`<georss:point>`, `<geo:Point>`) | Exact event coordinates verified onto globe | User `#tags` |
| **JSON Feed 1.1** | Official items + optional `_geo` coordinates & feed tags | Feed + user `#tags` |
| **GeoJSON** (`FeatureCollection`) | `Point` geometries plotted as live geographic dispatches | User `#tags` |
| **NASA EONET v3 & GDACS** | Real-time natural events & global alerts across continents | Built-in adapters |
| **OPML 2.0** | One-click import/export of nested subscription lists | OPML folder → `#tag` |

### Run Modes

| Mode | Command / Entry | Persistence | Network Requirements |
| --- | --- | --- | --- |
| **Single-File Offline** | Open `dist/index.html` | Built-in snapshot + browser `localStorage` | Offline snapshot; finding, discovering and refreshing feeds may use the network |
| **Static Hosting / Pages** | Deploy `dist/` via GitHub Actions | Scheduled CI snapshot + browser BYO feeds | HTTPS for live CORS feeds |
| **Local Companion** | `npm run companion` | Local disk + browser `localStorage` + feed sniffing | Direct localhost relay (SSRF-guarded) |

---

## Architecture

```mermaid
flowchart LR
  A["Official Feeds & User BYO-Feeds (RSS / GeoRSS / JSON Feed / GeoJSON / OPML)"] --> B["Adapters & Custom Parser (scripts/adapters.mjs · src/customFeeds.ts)"]
  B --> C{"Geo-Evidence & Date Discipline"}
  C -->|"Verified Place"| D["Single-File Snapshot + Packed Natural Earth (dist/index.html)"]
  C -->|"No Evidence"| E["Global / Unlocated Bucket"]
  B -->|"Browser Storage"| F["Personal #Board-Tags & Companion Relay (scripts/companion.mjs)"]
  D --> G["WebGL2 Particle Globe & Reading Drawer (Three.js + React 19)"]
  E --> G
  F --> G
```

---

## Quick Start

Requires **Node.js 22.18+** and a **WebGL2**-capable browser.

```sh
npm ci --ignore-scripts
npm run build
# Open dist/index.html directly from disk — no server required.

# Or start the local companion server for CORS-free feed discovery & live additions:
npm run companion
```

Verification commands:

```sh
npm run typecheck
npm test
```

---

<a id="deploy-your-own-atlas-in-5-minutes"></a>
## Deploy Your Own Roche Letter in 5 Minutes

1. Click **Use this template** (or fork this repository) on GitHub.
2. Customize [`scripts/sources.json`](scripts/sources.json) or start from [`presets/public-demo.sources.json`](presets/public-demo.sources.json) (redistributable public catalog) — use [`presets/personal-global.sources.json`](presets/personal-global.sources.json) for personal local reading only.
3. Enable **Settings → Pages → Build and deployment → GitHub Actions**.
4. [`update-pages.yml`](.github/workflows/update-pages.yml) verifies types and tests, runs a scheduled snapshot refresh (actual freshness is shown by each snapshot's last successful collection timestamp), retains the last valid snapshot with CI warnings if upstream feeds fail, and publishes `dist/index.html` and [`llms.txt`](llms.txt) to your GitHub Pages URL.

The official Roche Letter Pages demo has a Roche Cloud waitlist. Downloadable offline builds, `npm run build`, and forks using the default Pages workflow do not show it. The official workflow uses `--official-demo` with the public Web3Forms Access Key configured in GitHub Actions. Use the default build for offline distribution, not the Pages HTML. See the [Web3Forms privacy policy](https://web3forms.com/privacy).

### Optional AI briefing & translations

Build-time LLM enrichment defaults to `LLM_MODE=backfill`, which only fills concise single-language (`zh-CN`) summaries for dispatches missing body text while leaving already-summarized feeds untouched. Set `LLM_MODE=translate` (with `LLM_LOCALES=zh-CN,en` or `all`) when you want multilingual translations across `zh-CN`, `en`, `ja`, `es`, and `de`. Built-in cost controls skip structured hazard feeds (`usgs`, `eonet`, `gdacs` by default, `LLM_SKIP_SOURCES=none` to override), auto-disable DeepSeek thinking mode (`LLM_THINKING=auto`), cache failed entries for 24 hours, and run `--cache-only` on `push` builds. In the language menu, choose **Original** for the default dispatch text, **Match UI** to follow the interface language, or **English** to prefer English. Missing translations fall back to the default text.

- **GitHub Actions** — Under **Settings → Secrets and variables → Actions**, add `LLM_API_KEY` as a repository secret and set `LLM_BASE_URL`, `LLM_MODEL`, and `LLM_MAX_ITEMS` (plus optional `LLM_MODE`, `LLM_LOCALES`, `LLM_ENABLED=false` to pause calls, `LLM_SKIP_SOURCES`, `LLM_THINKING`, `LLM_MAX_TOKENS`) as repository variables. `actions/cache` restores prior enrichment so unchanged entries reuse cached translations even on `push` builds. Without a key, enrichment exits successfully and the build continues.
- **Local CLI** — Run `cp .env.example .env.local`, then set `LLM_API_KEY` and your provider settings in `.env.local`. Run `npm run enrich:llm` before `npm run build` to bundle the enriched snapshot.

---

## License & Boundaries

- **Code:** First-party source code is licensed under [**AGPL-3.0**](LICENSE).
- **Map Geometry:** Bundled country & coastline shapes derive from [**Natural Earth**](THIRD_PARTY_NOTICES.txt) (public domain).
- **Content Rights:** Feed titles, summaries, and links remain subject to their respective publishers' terms; see [`docs/PUBLICATION.md`](docs/PUBLICATION.md) before redistributing third-party feeds publicly.

## Community

- Thanks to the [LINUX DO](https://linux.do/) community for open-source discussion and feedback.
