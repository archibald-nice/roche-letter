import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ARRIVAL_STORAGE_KEY,
  isNewArrival,
  loadArrivalState,
  markEventSeen,
  markSeenBatch,
  saveArrivalState,
} from '../src/arrivalState.ts';
import { createPersonalBackup, parsePersonalBackup } from '../src/storage/storage.ts';

function memoryStorage(maxChars = Infinity) {
  const map = new Map();
  return {
    map,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      if (value.length > maxChars) throw new Error('QuotaExceededError');
      map.set(key, value);
    },
    removeItem: key => map.delete(key),
  };
}

test('markSeenBatch records seen IDs, deduplicates, caps at 3000, and stamps lastClearedAt', () => {
  const existing = Array.from({ length: 2999 }, (_, i) => `old-${i}`);
  const initial = { seenIds: existing };
  const next = markSeenBatch(initial, ['fresh-1', 'fresh-2', 'fresh-1'], '2026-12-25T05:30:00.000Z');
  assert.equal(next.seenIds.length, 3000);
  assert.deepEqual(next.seenIds.slice(0, 3), ['fresh-1', 'fresh-2', 'old-0']);
  assert.equal(next.lastClearedAt, '2026-12-25T05:30:00.000Z');
  assert.equal(initial.seenIds.length, 2999);
  assert.equal(markSeenBatch(next, []), next);
});

test('isNewArrival distinguishes newly arrived items from seen and read items', () => {
  const seen = new Set(['seen-only']);
  const read = new Set(['read-only']);
  assert.equal(isNewArrival('brand-new', seen, read), true);
  assert.equal(isNewArrival('seen-only', seen, read), false);
  assert.equal(isNewArrival('read-only', seen, read), false);
  const afterSingle = markEventSeen({ seenIds: ['seen-only'] }, 'brand-new');
  assert.equal(isNewArrival('brand-new', new Set(afterSingle.seenIds), read), false);
  assert.equal(afterSingle.lastClearedAt, undefined);
});

test('arrival storage persists cleanly, validates malformed values, and trims on quota pressure', () => {
  const storage = memoryStorage();
  assert.deepEqual(loadArrivalState(storage), { seenIds: [] });
  saveArrivalState({ seenIds: ['a', 'b', 'a'], lastClearedAt: '2026-12-25T05:30:00.000Z' }, storage);
  assert.deepEqual(loadArrivalState(storage), { seenIds: ['a', 'b'], lastClearedAt: '2026-12-25T05:30:00.000Z' });

  storage.setItem(ARRIVAL_STORAGE_KEY, JSON.stringify({ seenIds: ['ok', 123, ''], lastClearedAt: 'not-a-date' }));
  assert.deepEqual(loadArrivalState(storage), { seenIds: ['ok'] });

  const tight = memoryStorage(260);
  const many = Array.from({ length: 200 }, (_, i) => `evt-${i}`);
  saveArrivalState({ seenIds: many, lastClearedAt: '2026-12-25T05:30:00.000Z' }, tight);
  const trimmed = loadArrivalState(tight);
  assert.ok(trimmed.seenIds.length > 0 && trimmed.seenIds.length < many.length);
  assert.equal(trimmed.lastClearedAt, '2026-12-25T05:30:00.000Z');
});

test('personal backup preserves optional seenIds while staying compatible with v1 backups without seenIds', () => {
  const backup = createPersonalBackup({
    reading: { readIds: ['r1'], starredIds: ['s1'], seenIds: ['n1', 'n1', 'n2'] },
    customConfigs: [],
    letters: { enabled: false, interests: [], muted: [], watches: [], discovered: [] },
  });
  const parsed = parsePersonalBackup(JSON.stringify(backup));
  assert.deepEqual(parsed.reading.seenIds, ['n1', 'n2']);

  const legacy = structuredClone(backup);
  delete legacy.reading.seenIds;
  const parsedLegacy = parsePersonalBackup(JSON.stringify(legacy));
  assert.equal(parsedLegacy.reading.seenIds, undefined);
});
