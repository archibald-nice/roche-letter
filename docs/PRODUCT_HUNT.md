# Atlas Dispatch · Launch Pack (Wave 1: Show HN / X → Wave 2: Product Hunt)

## 1. Product Hunt Listing Copy (`v0.2.0`)

- **Name:** Atlas Dispatch
- **Tagline (58 chars):** `Local-first 3D globe for your own RSS, GeoRSS & OPML feeds`
- **Alternative Tagline (55 chars):** `Turn your RSS & GeoJSON feeds into an offline 3D globe`
- **Topics:** `Open Source`, `Developer Tools`, `News`, `Productivity`, `Data Visualization`
- **Short Description (247 chars):**
  > A local-first WebGL2 globe and thematic space for your own feeds. Connect RSS, Atom, GeoRSS, JSON Feed, Point GeoJSON, or import OPML. Evidence-based geo pinning (no AI guessing), reading state & Markdown brief export, and single-file offline HTML.

### Maker's First Comment (English)

> Hey Product Hunt! 👋
>
> Most "global news maps" either guess fake city coordinates from headlines with an LLM, mix unverified social posts with official releases, or lock your feeds behind a SaaS paywall.
>
> **Atlas Dispatch** takes the opposite approach:
>
> 1. **When uncertain, do not guess.** Events without verifiable coordinates stay in *Global / unlocated* instead of being pinned to random cities. Publisher headquarters (e.g., central banks), explicit facility mentions, and actual event sites (USGS, NASA EONET, GDACS) are strictly separated.
> 2. **Bring Your Own Feeds (BYO-Feeds).** Click `+` to connect RSS/Atom, GeoRSS, JSON Feed 1.1, or Point GeoJSON feeds, organize them with `#board-tags`, edit/refresh them in-app, or bulk-import/export **OPML 2.0**.
> 3. **Built for calm reading (`v0.2.0`).** Track read / unread / starred dispatches (`s` to star, `j`/`k` to step), copy shareable deep-link URL hashes (`#board=tech&layout=themes&region=DE`), and export filtered items as a Markdown brief.
> 4. **Local-first & single-file offline.** Zero runtime backend, zero tracking. Run `npm run build` and you get a single ~1.9 MiB `dist/index.html` containing React 19, Three.js, GLSL shaders, 242 Natural Earth country outlines, and your snapshot — double-click it offline anywhere (plus an `llms.txt` index for AI agents).
> 5. **Own your instance in 5 minutes.** Fork the template repository, drop in your `sources.json`, and GitHub Actions refreshes and deploys your personal Atlas to GitHub Pages every 6 hours.
>
> Built with React 19, Three.js, esbuild, and 4 runtime dependencies. Apache-2.0 open source — would love your feedback on which open-standard sources or spatial views you'd like next!

---

## 2. Wave 1 · Show HN & X Drafts

### Show HN
- **Title:** `Show HN: Atlas Dispatch – Local-first 3D globe for RSS, GeoRSS, GeoJSON & OPML`
- **Body:**
  > I built Atlas Dispatch, an offline-capable WebGL2 3D globe for reading open feeds (RSS/Atom, GeoRSS, JSON Feed 1.1, Point GeoJSON, OPML) without guessing locations or running a hosted backend.
  >
  > Key design choices:
  > - **Epistemic geo discipline:** every plotted pin carries a `relation` (`event` | `publisher` | `subject`), `precision`, and explicit `evidence` string; country-level pins are rejected from polygon spatial joins; Natural Earth 1:50m boundaries handle holes and antimeridian cuts.
  > - **Two spatial views:** one continuous particle morph between the geographic globe and a 4-cluster thematic space, keeping the active article locked in the reader.
  > - **Single-file distribution:** esbuild + custom ZigZag/varint geo packing compiles 242 country outlines, GLSL shaders, React 19, Three.js, and the verified snapshot into one self-contained ~1.9 MiB HTML file (plus `llms.txt` for AI discovery).
  > - **Reading loop & URL state (`v0.2.0`):** `localStorage` read/unread/star tracking, `j`/`k`/`s` keyboard navigation, Markdown brief export, and shareable URL hash state.
  > - **Optional local companion (`npm run companion`):** pure Node server on `127.0.0.1` with SSRF filtering to auto-discover `<link rel="alternate">` feeds for sites without browser CORS headers.

### X (Build in Public / Launch Post Hook)
- **Angle A (Engineering Craft):** `We packed 242 Natural Earth country outlines (delta-varint compressed), WebGL2 particle shaders, React 19, Three.js, and an offline RSS/GeoJSON/OPML reader into a single ~1.9 MiB HTML file — zero backend, zero tracking, zero AI-guessed pins.` (+ 15–30s screen recording)
- **Angle B (Spatial Intelligence):** `Watching this week's central bank statements, AI lab releases, and seismic alerts on one 3D globe — strictly separating event sites from publisher HQ so uncertain pins never get guessed onto random capitals.`

---

## 3. Gallery & 30-Second Demo Video Storyboard

1. **Cover Video / GIF (30s):**
   - `0:00–0:06`: Drag the globe across North/South America & Europe showing real-time USGS/EONET/GDACS event dots.
   - `0:06–0:13`: Open **Anchor region**, select **Germany** / **Japan** — show the golden great-circle border outline lighting up, click *View dispatches*.
   - `0:13–0:20`: Click **Globe ↔ Themes** toggle to show the GPU particle morph into the 4 thematic clusters while keeping a selected article locked in the Reader (`s` to star, `j`/`k` to step).
   - `0:20–0:30`: Click `+` (**Add Source**) → paste an OPML or connect a live preset → show the custom `#tag` filter lighting up the list & globe.
2. **Gallery Image 1:** `docs/images/hero-globe.png` — English desktop hero with lit globe + anchored country outline.
3. **Gallery Image 2:** `docs/images/source-studio.png` — Add Source / OPML Studio modal showing open standards & live feed preview.
4. **Gallery Image 3:** `docs/images/thematic-space.png` — 4-cluster Thematic Space view.
5. **Gallery Image 4:** `docs/images/mobile-reader.png` — Mobile responsive layout & locked reader.

---

## 4. Two-Wave Pre-Launch Checklist

1. Run `npm run typecheck && npm test && npm run build && npm run verify:ui`.
2. Verify `git status` is clean and no private files (`local/`, `releases/`, `verification/`, `docs/Q&A/`) are tracked (`npm run oss:export` remains available if staging an external clean export).
3. Confirm **Template repository** and **GitHub Pages** (`Source: GitHub Actions`, powered by `.github/workflows/update-pages.yml`) are enabled in GitHub Settings; optionally set repo variable `ATLAS_WAITLIST_URL` if routing Cloud Waitlist to an external form; tag/create the `v0.2.0` GitHub Release.
4. **Wave 1 (Show HN + X + Reddit):** Record the 30s MP4/GIF from the live deployed Pages URL and gather initial GitHub Stars + Waitlist emails.
5. **Wave 2 (Product Hunt, Tue–Thu 00:01 PT):** Launch on Product Hunt with Wave 1 social proof and live demo.
