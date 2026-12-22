# Roche Letter · Agent Collaboration Guide

This repository is the **single source of truth** for **Roche Letter (`洛希来信`)** (`roche-letter`, formerly `atlas-dispatch`).

## 1. Architecture & Working Boundaries

- Keep the existing **React 19 + Three.js + esbuild** stack and single-file offline `dist/index.html` output (`~2.2 MiB`, zero backend, zero tracking).
- Do not introduce a server backend, extra runtime dependencies, or scene rewrites for localized UI issues.
- The user runs `npm run dev` on demand. Unless explicitly authorized, do not start/restart background servers, bind listening ports, schedule cron jobs, publish packages, or run `git push`.

## 2. Codebase Layer Map

| Responsibility | Primary Files |
| --- | --- |
| Observation boards, filters, reader, responsive UI | `src/App.tsx`, `src/styles.css`, `src/AtlasSelect.tsx`, `src/RegionAnchor.tsx`, `src/TooltipLayer.tsx`, `src/sourceFilter.ts`, `src/AnimatedIcon.tsx`, `src/NumberTicker.tsx`, `src/readingState.ts`, `src/urlState.ts`, `src/i18n.ts` |
| BYO-Feeds Studio, OPML, local companion | `src/SourceStudio.tsx`, `src/customFeeds.ts`, `scripts/companion.mjs` |
| 3D particle globe, camera, shaders, boundaries | `src/scene/AtlasScene.ts`, `src/scene/shaders.ts`, `src/scene/geometry.ts`, `src/scene/regionOutline.ts`, `src/scene/globeOrientation.ts`, `src/scene/renderBudget.ts`, `src/geoCodec.ts` |
| Official adapters, entity fallback, LLM enrichment, build | `scripts/adapters.mjs`, `scripts/refresh.mjs`, `scripts/enrich-llm.mjs`, `scripts/build.mjs`, `src/entityGeo.ts`, `src/entityResolver.ts`, `src/domain.ts`, `presets/` |
| Tests, UI QA & public showcase assets | `test/` (`node --test`), `scripts/verify-ui.mjs` (`npm run verify:ui`), `docs/images/` (curated screenshots only) |

## 3. Non-Negotiable Product & Data Semantics

- **Globe first, reader second.** Preserve All / Finance / Tech boards, Geographic ↔ Thematic morph, click-to-read / place grouping / locked reading. Filtering, switching views, or dragging the globe must never dismiss an open article. Maintain full keyboard navigation and keep all 5 supported UI locales (`zh-CN`, `en`, `ja`, `es`, `de`) updated in `src/i18n.ts`.
- **Interaction layer separation & reversibility (no one-way traps).** Classify overlays strictly via `src/interactionLayers.ts`: **Modal dialogs** block globe hover/clicks and pause rendering; **Floating popovers** temporarily suppress globe hover to avoid overlap; **Side workspaces** (`Reader`, `eventGroup` rail, `search`) operate in parallel with the globe and must **never** block globe hover previews, marker clicking, drag inertia after dragging free of a focus pin, or region anchoring. Opening any detail panel, place group, filter, or anchor must never require refreshing, clicking reset, or closing the panel before core globe interactions work again. Every new globe or overlay interaction must add a **cross-state regression check** in `scripts/verify-ui.mjs` confirming globe exploration remains live while `Reader` and `eventGroup` are open.
- **Desktop + Mobile parity on every UI change.** Treat desktop as the full-control workspace and mobile (`<= 760px`) as the core consumption space. Any PR touching layout, overlays, touch gestures, or top/bottom chrome must verify both `1440×900` and `390×844` / `375×667` in `npm run verify:ui` (including touch gesture isolation, `>= 36px` tap targets, notch/safe-area clearance, and zero horizontal overflow across all 5 locales).
- **When uncertain, do not guess.** Strictly separate `event`, `publisher`, and `subject` locations; records without geographic evidence stay in *Global / unlocated* (never invent coordinates). Distinguish official releases from research preprints and publication timestamps from fetch timestamps. Preserve date-only precision without fabricating times or timezones.
- **Verify rights before adding public feeds.** Public HTTP accessibility or RSS availability does not equal redistribution permission. Keep `scripts/sources.json` and `presets/public-demo.sources.json` strictly redistributable; personal-reading-only feeds belong in gitignored `local/` or in-browser BYO-Feeds. Never fabricate records on fetch failure; partial failures retain previous valid content and timestamps.

## 4. Verification & Public-Repo Commit Hygiene

- Run `npm run typecheck`, `npm test`, and `npm run build` after code changes; never claim unverified runs passed.
- For UI changes, run `npm run verify:ui` to verify `dist/index.html` offline (`file://`) in headless Chromium across desktop (`1440×900`) and narrow (`390×844`) viewports.
- **Low-load WebGL verification rules:** Always run headless UI verification with `reducedMotion: 'reduce'` (renders the initial WebGL2 frame and halts `AtlasScene`'s continuous `rAF` loop), hardware GPU acceleration on macOS (`--use-gl=angle --use-angle=metal`, avoiding SwiftShader CPU software rasterization), strict offline network blocking, short fail-fast timeouts (`<= 5s`), and guaranteed `browser.close()` cleanup. Keep logic coverage in fast `node --test` unit tests rather than continuous 3D render loops.
- **Commit safety (critical):** Never commit files from `/local/`, `/drafts/`, `/scratch/`, `/verification/`, `*.local.*`, `*.draft.*`, credentials/secrets, or machine-specific local paths. Always inspect `git status` and `git diff --cached` before committing.
