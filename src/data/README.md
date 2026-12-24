# `src/data/` — Generated Snapshot & Editorial Overrides

This directory separates **machine-generated snapshot output** from **human-maintained editorial overrides**.

| File | Role | Hand-edit? | Regenerate / Update |
| --- | --- | --- | --- |
| `snapshot.json` | Offline edition snapshot embedded into `dist/index.html` (`schemaVersion: 1`) | **No** — generated artifact | `npm run refresh` (and optional `npm run enrich:llm`) |
| `editorial-overrides.json` | Optional curated metadata/editorial overrides keyed by canonical HTTPS source URL | **Yes** (follow `docs/PUBLICATION.md`) | Applied automatically during `npm run refresh` |

## Invariants

- **Never fabricate records on fetch failure.** When an upstream source fails during `npm run refresh`, previous valid records and timestamps are retained with `status: "error"` and an explicit error note.
- **Geographic honesty.** Coordinates strictly distinguish `event`, `publisher`, and `subject` relations. Records without verifiable geographic evidence remain unlocated (`locations: []`) on the global orbit.
- **Redistribution rights.** Only feeds whose public redistribution terms have been verified belong in `scripts/sources.json` and `presets/public-demo.sources.json`. Personal-reading-only feeds belong in gitignored `local/` or in-browser BYO-Feeds.
- **Quality audit.** Run `node scripts/data-quality.mjs` (or pass `--report <path>` to `npm run refresh`) to inspect geographic coverage, translation coverage, source health, and board distributions.
