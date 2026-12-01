import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMarkdownBrief, loadReadingState, markRead, markUnread, READING_STORAGE_KEY, saveReadingState, toggleStarred } from '../src/readingState.ts';

test('markRead moves a read ID to the front, deduplicates and caps history without mutating the input', () => {
  const readIds = ['older', 'older', ...Array.from({ length: 2000 }, (_, n) => `read-${n}`)];
  const original = { readIds, starredIds: ['star'] };
  const next = markRead(original, 'read-10');
  assert.deepEqual(next.readIds.slice(0, 3), ['read-10', 'older', 'read-0']);
  assert.equal(next.readIds.length, 2000);
  assert.equal(new Set(next.readIds).size, 2000);
  assert.equal(next.readIds.includes('read-1999'), false);
  assert.equal(original.readIds.length, 2002);
  assert.deepEqual(next.starredIds, ['star']);
});

test('markUnread removes all copies and toggleStarred keeps the newest 1000 unique starred IDs', () => {
  const state = { readIds: ['a', 'b', 'a', 'b'], starredIds: ['old', 'old', ...Array.from({ length: 1000 }, (_, n) => `star-${n}`)] };
  assert.deepEqual(markUnread(state, 'a').readIds, ['b']);
  const starred = toggleStarred(state, 'new');
  assert.equal(starred.starredIds.length, 1000);
  assert.equal(new Set(starred.starredIds).size, 1000);
  assert.deepEqual(starred.starredIds.slice(0, 2), ['new', 'old']);
  assert.deepEqual(toggleStarred(starred, 'new').starredIds, starred.starredIds.slice(1));
  assert.deepEqual(starred.readIds, state.readIds);
});

test('reading storage is optional and validates each saved list', t => {
  const empty = { readIds: [], starredIds: [] };
  assert.deepEqual(loadReadingState(), empty);
  assert.doesNotThrow(() => saveReadingState(empty));
  const values = new Map();
  globalThis.window = { localStorage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) } };
  t.after(() => { delete globalThis.window; });
  values.set(READING_STORAGE_KEY, JSON.stringify({ readIds: ['a', 'a', 'b'], starredIds: ['c', 1] }));
  assert.deepEqual(loadReadingState(), { readIds: ['a', 'b'], starredIds: [] });
  const next = { readIds: ['a'], starredIds: ['b'] };
  saveReadingState(next);
  assert.deepEqual(loadReadingState(), next);
  values.set(READING_STORAGE_KEY, 'malformed');
  assert.deepEqual(loadReadingState(), empty);
  Object.defineProperty(window, 'localStorage', { get() { throw new Error('Restricted storage'); } });
  assert.deepEqual(loadReadingState(), empty);
  assert.doesNotThrow(() => saveReadingState(next));
});

const located = {
  id: 'located', title: '中文标题', titleOriginal: 'Original title', summary: 'Dispatch summary.',
  theme: 'earth', kind: 'Natural event', publishedAt: '2026-11-20', occurredAt: '2026-11-19T03:04:05Z',
  sourceId: 'fixture', facts: [], summaryMode: 'source',
  sources: [{ name: 'Field report', url: 'https://example.org/one', publishedAt: '2026-11-20' }, { name: 'Agency', url: 'https://example.org/two', publishedAt: '2026-11-20' }],
  locations: [
    { label: 'Event site', lat: 4, lon: -7, relation: 'event', precision: 'point', evidence: 'GeoRSS point' },
    { label: 'Publisher city', lat: -8, lon: 9, relation: 'publisher', precision: 'city', evidence: 'Publisher declaration' },
    { label: 'Research station', lat: 5.05, lon: 85.95, relation: 'subject', precision: 'point', evidence: 'Mentioned in the release' },
  ],
};
const options = { title: 'Atlas Brief', generatedAt: '2026-11-25T11:00:00.000Z', locale: 'en', scopeNote: 'Filtered dispatches' };
const unlocated = { ...located, id: 'global', title: 'Global note', titleOriginal: 'Global note', occurredAt: null, summary: '', locations: [] };

test('Markdown brief preserves dates, localized titles, source links, coordinates, and geographic evidence', () => {
  const brief = formatMarkdownBrief([located, unlocated], options);
  assert.match(brief, /^# Atlas Brief\n/);
  assert.match(brief, /Snapshot timestamp \(UTC\) · 2026-11-25T11:00:00\.000Z/);
  assert.match(brief, /Dispatches · 2/);
  assert.match(brief, /Filtered dispatches/);
  assert.match(brief, /## Original title[\s\S]+中文标题/);
  assert.match(brief, /Published · 2026-11-20\n/);
  assert.doesNotMatch(brief, /2026-11-20T00/);
  assert.match(brief, /Occurred · 2026-11-19T03:04:05Z/);
  assert.match(brief, /Earth systems \/ Natural event/);
  assert.match(brief, /\[Field report\]\(https:\/\/example.org\/one\)/);
  assert.match(brief, /\[Agency\]\(https:\/\/example.org\/two\)/);
  assert.match(brief, /Event site.*\(event\).*4\.00°N \/ 7\.00°W.*GeoRSS point/);
  assert.match(brief, /Publisher city.*\(publisher\).*8\.00°S \/ 9\.00°E.*Publisher declaration/);
  assert.match(brief, /Research station.*\(subject\).*Mentioned in the release/);
  assert.match(brief, /Dispatch summary\./);
  const globalSection = brief.split('## Global note')[1];
  assert.match(globalSection, /\*Global \/ unlocated\*/);
  assert.doesNotMatch(globalSection, /Occurred|°|Dispatch summary/);

  const zh = formatMarkdownBrief([located, unlocated], { ...options, locale: 'zh-CN' });
  assert.match(zh, /## 中文标题[\s\S]+Original title/);
  assert.match(zh, /\*全球 \/ 未定位\*/);
});
