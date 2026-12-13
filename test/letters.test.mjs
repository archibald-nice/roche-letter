import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyLetters, followEvent, loadLetters, reconcileLetters, saveLetters, stopFollowing } from '../src/letters.ts';

const now = Date.parse('2026-12-13T12:00:00Z');
const event = (id, sourceId, overrides = {}) => ({ id, sourceId, title: 'Mission Aurora', titleOriginal: 'Mission Aurora', summary: '', theme: 'space', kind: 'news', publishedAt: '2026-12-12', occurredAt: null, locations: [], sources: [{ name: sourceId, url: `https://example.org/${id}`, publishedAt: '2026-12-12' }], facts: [], summaryMode: 'source', ...overrides });
const source = (id, url = `https://${id}.example/feed`) => ({ id, name: id, url, policyUrl: url, rights: '', status: 'ok', fetchedAt: '', count: 1, error: null });
const snapshot = (events, sources = [...new Set(events.map(e => e.sourceId))].map(id => source(id))) => ({ schemaVersion: 1, generatedAt: '2026-12-13', sources, events });
const reconcile = (state, events, configs = [], stars = new Set(), time = now, sources) => reconcileLetters(state, snapshot(events, sources), configs, stars, time);

test('recommendations require opt-in, match theme directly and suppress owned, muted and repeated sources', () => {
  const own = event('own', 'own');
  const duplicate = event('duplicate', 'duplicate');
  const muted = event('muted', 'muted');
  const candidate = event('candidate', 'catalog');
  const sources = [source('own'), source('duplicate', 'https://own.example/feed?utm_source=x'), source('muted'), source('catalog')];
  const config = [{ id: 'own', url: 'https://own.example/feed' }];
  const base = { ...emptyLetters(), interests: ['space'], muted: ['muted'] };
  assert.equal(reconcile(base, [own, duplicate, muted, candidate], config, new Set(), now, sources), base);
  const enabled = { ...base, enabled: true };
  const result = reconcile(enabled, [own, duplicate, muted, candidate], config, new Set(), now, sources);
  assert.equal(result.letters[0].event.id, 'candidate');
  assert.equal(result.letters[0].reason, 'space');
  assert.equal(reconcile(result, [candidate], config), result);
  const removed = { ...result, letters: [] };
  assert.equal(reconcile(removed, [candidate], config, new Set(), now + 86400000), removed);
});

test('stars supply confirmed theme and tags, never read history; recommendations are rate limited', () => {
  const starred = event('star', 'mine', { theme: 'ai', tags: ['robotics'] });
  const tagged = event('tagged', 'other', { theme: 'earth', tags: ['robotics'] });
  const another = event('another', 'third', { theme: 'ai', publishedAt: '2026-12-11' });
  const state = { ...emptyLetters(), enabled: true };
  assert.equal(reconcile(state, [tagged], [], new Set()), state);
  const next = reconcile(state, [starred, tagged, another], [{ id: 'mine', url: 'https://mine.example/feed' }], new Set(['star']));
  assert.equal(next.letters[0].reason, 'robotics');
  assert.equal(reconcile(next, [another], [], new Set(['star']), now + 1000), next);
  const later = reconcile(next, [starred, another], [{ id: 'mine', url: 'https://mine.example/feed' }], new Set(['star']), now + 86400000);
  assert.equal(later.letters[0].event.id, 'another');
});

test('watch detects evidence-backed changes, suppresses reposts and caps unread updates', () => {
  const original = event('one', 'feed', { occurredAt: '2026-12-20' });
  const state = followEvent(emptyLetters(), 'feed', 'Aurora', original);
  assert.equal(followEvent(state, 'feed', ' aurora ', original), state);
  const repost = event('two', 'feed', { publishedAt: '2026-12-13', title: 'Mission Aurora', titleOriginal: 'Mission Aurora' });
  assert.equal(reconcile(state, [original, repost]), state);
  const revised = { ...original, occurredAt: '2026-12-21' };
  const updated = reconcile(state, [revised]);
  assert.equal(updated.letters[0].previous.occurredAt, '2026-12-20');
  assert.equal(updated.letters[0].event.occurredAt, '2026-12-21');
  assert.equal(updated.letters[0].reason, 'Aurora');
  const next = event('three', 'feed', { publishedAt: '2026-12-14', title: 'Aurora launch delayed', titleOriginal: 'Aurora launch delayed' });
  assert.equal(reconcile(updated, [next]), updated);
  const read = { ...updated, letters: updated.letters.map(l => ({ ...l, read: true })) };
  const again = reconcile(read, [next]);
  assert.equal(again.letters[0].event.id, 'three');
  assert.equal(reconcile(again, [next]), again);
  assert.equal(stopFollowing(again, 'missing'), again);
  assert.equal(stopFollowing(again, again.watches[0].id).watches.length, 0);
});

test('watch without baseline initializes silently and ignores unrelated changes', () => {
  const state = followEvent(emptyLetters(), 'feed', 'Aurora');
  const original = event('one', 'feed');
  const initial = reconcile(state, [original]);
  assert.equal(initial.watches[0].baseline.id, 'one');
  assert.equal(initial.letters.length, 0);
  const unrelated = event('other', 'feed', { title: 'Other launch delayed', titleOriginal: 'Other launch delayed', publishedAt: '2026-12-13' });
  assert.equal(reconcile(initial, [unrelated]), initial);
});

test('storage handles malformed content, unavailable storage and round trips', t => {
  assert.deepEqual(loadLetters(), emptyLetters());
  const values = new Map();
  globalThis.window = { localStorage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) } };
  t.after(() => { delete globalThis.window; });
  const initial = followEvent({ ...emptyLetters(), enabled: true, interests: ['space'] }, 'feed', 'Aurora', event('one', 'feed'));
  saveLetters(initial);
  assert.deepEqual(loadLetters(), initial);
  const key = [...values.keys()][0];
  values.set(key, '{');
  assert.deepEqual(loadLetters(), emptyLetters());
  values.set(key, JSON.stringify({ enabled: true, letters: [{ event: {} }], watches: [null], interests: ['ai', 42] }));
  assert.deepEqual(loadLetters(), { ...emptyLetters(), enabled: true, interests: ['ai'] });
  Object.defineProperty(window, 'localStorage', { get() { throw new Error('restricted'); } });
  assert.deepEqual(loadLetters(), emptyLetters());
  assert.doesNotThrow(() => saveLetters(initial));
});
