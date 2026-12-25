import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openRocheDb } from '../scripts/server/db.mjs';
import { validateSnapshot } from '../src/domain.ts';

function makeEvent(id, sourceId, publishedAt = '2026-12-25T08:00:00Z', extra = {}) {
  return {
    id,
    sourceId,
    title: `Title ${id}`,
    titleOriginal: `Original ${id}`,
    summary: `Summary ${id}`,
    summaryMode: 'source',
    theme: 'ai',
    kind: 'news',
    publishedAt,
    occurredAt: null,
    locations: [],
    facts: [],
    sources: [{ name: 'Example Feed', url: `https://example.org/items/${id}`, publishedAt }],
    ...extra,
  };
}

test('empty database produces a valid empty snapshot and supports internal secrets', () => {
  const db = openRocheDb(':memory:');
  try {
    const snap = db.getSnapshot();
    const validated = validateSnapshot(snap);
    assert.deepEqual(validated.sources, []);
    assert.deepEqual(validated.events, []);
    const s1 = db.ensureInternalSecret('_auth_secret');
    const s2 = db.ensureInternalSecret('_auth_secret');
    assert.equal(s1, s2);
    assert.equal(s1.length, 64);
    assert.deepEqual(db.getPublicUserState(), {});
  } finally {
    db.close();
  }
});

test('source CRUD, duplicate URL guard, item upsert preserves LLM enrichment, and error retains items', () => {
  const db = openRocheDb(':memory:');
  try {
    const src = db.upsertSource(
      { id: 'feed-a', name: 'Feed A', url: 'https://example.org/feed.xml', theme: 'ai', refreshMinutes: 60 },
      { events: [makeEvent('ev-1', 'feed-a'), makeEvent('ev-2', 'feed-a', '2026-12-25T09:00:00Z')] },
    );
    assert.equal(src.status, 'ok');
    assert.equal(src.itemCount, 2);

    assert.throws(
      () => db.upsertSource({ id: 'feed-b', name: 'Feed B', url: 'https://example.org/feed.xml' }),
      /已存在/,
    );

    // Enrich ev-1 with i18n and verify subsequent raw upsert keeps it.
    const enriched = makeEvent('ev-1', 'feed-a', '2026-12-25T08:00:00Z', {
      title: 'AI 标题',
      summary: 'AI 摘要',
      summaryMode: 'ai',
      i18n: { 'zh-CN': { title: '中文标题', summary: '中文摘要' } },
    });
    assert.equal(db.applyEnrichedEvents([enriched], '2026-12-25T09:05:00Z'), 1);

    const upserted = db.upsertItems('feed-a', [
      makeEvent('ev-1', 'feed-a', '2026-12-25T08:00:00Z'),
      makeEvent('ev-3', 'feed-a', '2026-12-25T10:00:00Z'),
    ], '2026-12-25T10:01:00Z');
    assert.deepEqual(upserted.newIds, ['ev-3']);
    assert.equal(upserted.itemCount, 3);

    const snap = db.getSnapshot();
    const ev1 = snap.events.find(e => e.id === 'ev-1');
    assert.equal(ev1.summaryMode, 'ai');
    assert.equal(ev1.i18n['zh-CN'].title, '中文标题');

    // Error must retain all existing items.
    db.recordSourceError('feed-a', '2026-12-25T11:00:00Z', 'HTTP 503');
    const afterErr = db.getSnapshot();
    assert.equal(afterErr.sources[0].status, 'error');
    assert.equal(afterErr.sources[0].count, 3);
    assert.equal(afterErr.events.length, 3);

    // Disable source excludes it from active snapshot but keeps rows.
    db.patchSource('feed-a', { enabled: false });
    assert.equal(db.getSnapshot().sources.length, 0);

    // Delete cascades items.
    assert.equal(db.deleteSource('feed-a'), true);
    assert.equal(db.deleteSource('feed-a'), false);
    assert.equal(db.listSources().length, 0);
  } finally {
    db.close();
  }
});

test('putUserState enforces version checks and performs union merges on conflict', () => {
  const db = openRocheDb(':memory:');
  try {
    const r1 = db.putUserState('reading', { readIds: ['a', 'b'], starredIds: ['s1'] }, undefined);
    assert.equal(r1.version, 1);
    assert.equal(r1.merged, false);

    // Matching version writes directly.
    const r2 = db.putUserState('reading', { readIds: ['a', 'b', 'c'], starredIds: ['s1'] }, 1);
    assert.equal(r2.version, 2);
    assert.equal(r2.merged, false);

    // Stale baseVersion triggers deterministic union merge.
    const r3 = db.putUserState('reading', { readIds: ['d'], starredIds: ['s2'] }, 1);
    assert.equal(r3.version, 3);
    assert.equal(r3.merged, true);
    assert.deepEqual(r3.data.readIds, ['d', 'a', 'b', 'c']);
    assert.deepEqual(r3.data.starredIds, ['s2', 's1']);

    // Arrivals merge keeps latest lastClearedAt.
    db.putUserState('arrivals', { seenIds: ['x'], lastClearedAt: '2026-12-25T10:00:00Z' });
    const a2 = db.putUserState('arrivals', { seenIds: ['y'], lastClearedAt: '2026-12-25T08:00:00Z' }, 99);
    assert.equal(a2.merged, true);
    assert.deepEqual(a2.data.seenIds, ['y', 'x']);
    assert.equal(a2.data.lastClearedAt, '2026-12-25T10:00:00Z');
  } finally {
    db.close();
  }
});

test('refresh_runs prunes past 200 rows and bootstrapCatalogIfEmpty runs only on empty DB', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'roche-db-test-'));
  const catalogPath = path.join(dir, 'catalog.json');
  writeFileSync(catalogPath, JSON.stringify([
    { id: 'cat-1', name: 'Catalog 1', url: 'https://example.org/c1.xml', theme: 'earth' },
  ]));
  const db = openRocheDb(path.join(dir, 'roche.db'));
  try {
    assert.equal(db.bootstrapCatalogIfEmpty(catalogPath), 1);
    assert.equal(db.bootstrapCatalogIfEmpty(catalogPath), 0);
    assert.equal(db.listSources().length, 1);

    for (let i = 0; i < 205; i++) {
      db.recordRefreshRun({ trigger: 'schedule', okCount: 1, failCount: 0, newItems: i });
    }
    const latest = db.getLatestRefreshRun();
    assert.equal(latest.newItems, 204);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
