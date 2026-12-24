import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPersonalBackup,
  hasCorruptBackup,
  loadVersioned,
  parsePersonalBackup,
  saveVersioned,
} from '../src/storage/storage.ts';
import { loadReadingState, saveReadingState, READING_STORAGE_KEY } from '../src/readingState.ts';
import { loadCustomState, saveCustomState, CUSTOM_STORAGE_KEY } from '../src/customFeeds.ts';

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

test('loadVersioned reads legacy unversioned v1 JSON and migrates v1 -> v2 seamlessly', () => {
  const storage = memoryStorage();
  storage.setItem('test-pref', JSON.stringify({ items: ['a', 'b'] }));
  const schema = {
    key: 'test-pref',
    version: 2,
    fallback: () => ({ items: [], upgraded: false }),
    validate: raw => ({
      items: Array.isArray(raw?.items) ? raw.items : [],
      upgraded: raw?.upgraded === true,
    }),
    migrations: {
      1: prev => ({ ...prev, upgraded: true }),
    },
  };
  const loaded = loadVersioned(schema, storage);
  assert.deepEqual(loaded, { items: ['a', 'b'], upgraded: true });
  assert.equal(saveVersioned(schema, loaded, storage), true);
  assert.equal(JSON.parse(storage.getItem('test-pref')).__storageVersion, 2);
});

test('loadVersioned backs up corrupt JSON without losing raw string', () => {
  const storage = memoryStorage();
  storage.setItem(READING_STORAGE_KEY, '{corrupt-json');
  const state = loadReadingState(storage);
  assert.deepEqual(state, { readIds: [], starredIds: [] });
  assert.equal(hasCorruptBackup(READING_STORAGE_KEY, storage), true);
  assert.equal(storage.getItem(`${READING_STORAGE_KEY}:corrupt-backup`), '{corrupt-json');
});

test('saveVersioned trims payload on quota failure while preserving configs and stars', () => {
  const storage = memoryStorage(350);
  const bigReadIds = Array.from({ length: 400 }, (_, i) => `evt-${i}`);
  saveReadingState({ readIds: bigReadIds, starredIds: ['star-1'] }, storage);
  const loaded = loadReadingState(storage);
  assert.deepEqual(loaded.starredIds, ['star-1']);
  assert.ok(loaded.readIds.length < bigReadIds.length);
});

test('customFeeds storage preserves configs when event cache overflows quota', () => {
  const storage = memoryStorage(260);
  const config = {
    id: 'custom-demo',
    name: 'Demo',
    url: 'https://example.com/feed.xml',
    format: 'feed',
    theme: 'ai',
    tag: 'ai',
    maxEvents: 10,
  };
  const fakeEvent = {
    id: 'evt-1',
    sourceId: 'custom-demo',
    title: 'x'.repeat(240),
  };
  saveCustomState({ configs: [config], sources: [], events: [fakeEvent] }, storage);
  const loaded = loadCustomState(storage);
  assert.equal(loaded.configs.length, 1);
  assert.equal(loaded.configs[0].id, 'custom-demo');
  assert.equal(loaded.events.length, 0);
});

test('personal backup exports and parses cleanly while rejecting malformed payloads', () => {
  const backup = createPersonalBackup({
    reading: { readIds: ['e1', 'e1'], starredIds: ['s1'] },
    customConfigs: [{ id: 'c1', url: 'https://example.com/rss.xml' }],
    letters: { enabled: true, interests: ['ai', 'ai'], muted: ['m1'], watches: [], discovered: ['d1'] },
  });
  const parsed = parsePersonalBackup(JSON.stringify(backup));
  assert.deepEqual(parsed.reading.readIds, ['e1']);
  assert.deepEqual(parsed.reading.starredIds, ['s1']);
  assert.equal(parsed.custom.configs.length, 1);
  assert.deepEqual(parsed.letters.interests, ['ai']);
  assert.throws(() => parsePersonalBackup('{"schemaVersion":99}'), /Unsupported backup/);
  assert.throws(() => parsePersonalBackup('{bad'), /not valid JSON/);
});
