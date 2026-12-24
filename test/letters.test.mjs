import assert from 'node:assert/strict';
import test from 'node:test';
import { discoveryDue, discoverySignals, emptyLetters, followEvent, loadLetters, reconcileLetters, saveLetters, stopFollowing } from '../src/letters.ts';
import { customSourceId } from '../src/customFeeds.ts';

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

test('watch detects new routine reports and strong revisions without duplicate alerts', () => {
  const original = event('quake1', 'usgs', { title: 'M 4.0 - Pacific', titleOriginal: 'M 4.0 - Pacific', summary: 'Pacific report released' });
  const state = followEvent(emptyLetters(), 'usgs', 'Pacific', original);
  const repost = event('repost', 'usgs', { title: ' M 4.0 - Pacific ', titleOriginal: ' M 4.0 - Pacific ', publishedAt: '2026-12-13' });
  assert.equal(reconcile(state, [repost]), state);
  const older = event('older', 'usgs', { title: 'M 5.0 - Pacific', titleOriginal: 'M 5.0 - Pacific', publishedAt: '2026-12-11' });
  assert.equal(reconcile(state, [older]), state);
  const newest = event('quake2', 'usgs', { title: 'M 5.4 - Pacific', titleOriginal: 'M 5.4 - Pacific', publishedAt: '2026-12-13' });
  const updated = reconcile(state, [older, newest]);
  assert.equal(updated.letters[0].event.id, 'quake2');
  assert.equal(reconcile(updated, [event('quake3', 'usgs', { title: 'M 6.0 - Pacific', titleOriginal: 'M 6.0 - Pacific', publishedAt: '2026-12-14' })]), updated);
  const corrected = { ...original, summary: 'Pacific report released and corrected' };
  assert.equal(reconcile(state, [corrected]).letters[0].event.summary, corrected.summary);
  const dated = { ...original, occurredAt: '2026-12-21' };
  assert.equal(reconcile(state, [dated]).letters[0].event.occurredAt, dated.occurredAt);
  assert.equal(reconcile(state, [{ ...original, summary: '  PACIFIC report   released ' }]), state);
});

test('preview wins over snapshot, pending still processes watches, and invalid previews fall back', () => {
  const original = event('baseline', 'watch');
  const state = followEvent({ ...emptyLetters(), enabled: true, interests: ['space'] }, 'watch', 'Aurora', original);
  const change = event('change', 'watch', { title: 'Aurora new event', titleOriginal: 'Aurora new event', publishedAt: '2026-12-13' });
  const fallback = event('fallback', 'catalog', { publishedAt: '2026-12-13' });
  const preview = event('preview', customSourceId('https://new.example/feed'), { publishedAt: '2026-12-11' });
  const snap = snapshot([change, fallback], [source('catalog')]);
  const pending = reconcileLetters(state, snap, [], new Set(), now, 'pending');
  assert.deepEqual(pending.letters.map(l => l.kind), ['update']);
  const result = reconcileLetters(state, snap, [], new Set(), now, preview);
  assert.equal(result.letters[0].event.id, 'preview');
  assert.equal(result.letters[1].kind, 'update');
  for (const invalid of [
    { ...preview, theme: 'ai' },
    { ...preview, publishedAt: '2026-12-14' },
    { ...preview, sourceId: 'catalog' },
    { ...preview, i18n: { en: { summary: 123 } } },
  ]) assert.equal(reconcileLetters(state, snap, [], new Set(), now, invalid).letters[0].event.id, 'fallback');
  for (const altered of [
    { ...state, muted: [preview.sourceId] },
    { ...state, discovered: [preview.sourceId] },
  ]) assert.equal(reconcileLetters(altered, snap, [], new Set(), now, preview).letters[0].event.id, 'fallback');
  assert.equal(reconcileLetters(state, snap, [{ id: 'different', url: 'https://new.example/feed' }], new Set(), now, preview).letters[0].event.id, 'fallback');
  assert.equal(reconcileLetters(state, snap, [], new Set([preview.id]), now, preview).letters[0].event.id, 'fallback');
  assert.equal(reconcileLetters(result, snap, [], new Set(), now + 1000, preview), result);
});

test('discovery helpers share opt-in, cadence and interest signals', () => {
  const star = event('star', 'mine', { theme: 'ai', tags: ['robotics'] });
  const state = { ...emptyLetters(), enabled: true, interests: ['space'], modelEnabled: true, learned: ['earth'] };
  assert.deepEqual(discoverySignals(state, snapshot([star]), [{ theme: 'economy', tags: ['markets'] }, { theme: 'space', watchOnly: true }], new Set(['star'])), ['space', 'earth', 'economy', 'markets', 'ai', 'robotics']);
  assert.equal(discoveryDue(state, now), true);
  assert.equal(discoveryDue({ ...state, enabled: false }, now), false);
  assert.equal(discoveryDue({ ...state, lastDiscoveryAt: new Date(now).toISOString() }, now + 1000), false);
  assert.equal(discoveryDue({ ...state, lastDiscoveryAt: new Date(now).toISOString() }, now + 86400000), true);
  assert.equal(discoveryDue(state, NaN), false);
});

test('persisted localized content is validated before reader reuse', t => {
  const values = new Map();
  globalThis.window = { localStorage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) } };
  t.after(() => { delete globalThis.window; });
  const localized = event('localized', 'feed', { i18n: { en: { summary: 'Translated', facts: ['Fact'] } } });
  const state = reconcile({ ...emptyLetters(), enabled: true, interests: ['space'] }, [localized]);
  saveLetters(state);
  assert.equal(loadLetters().letters[0].event.i18n.en.summary, 'Translated');
  const key = [...values.keys()][0];
  const raw = JSON.parse(values.get(key));
  raw.letters[0].event.i18n.en.summary = {};
  values.set(key, JSON.stringify(raw));
  assert.equal(loadLetters().letters.length, 0);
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

test('suppresses syndicated repost headlines without real updates and builds structured diffs', async () => {
  const { summarizeLetterDiff } = await import('../src/letters.ts');
  const baseline = event('orig', 'feed', {
    title: 'Global Robotics Conference in Tokyo Opens Friday Morning',
    titleOriginal: 'Global Robotics Conference in Tokyo Opens Friday Morning',
    summary: 'Organizers announce conference schedule.',
    publishedAt: '2026-12-10',
    occurredAt: '2026-12-18',
    facts: ['Location: Tokyo'],
  });
  const state = followEvent(emptyLetters(), 'feed', 'Robotics Conference', baseline);
  // Syndicated repost with minor prefix/suffix variation should be suppressed
  const repost = event('repost', 'feed', {
    title: 'Global Robotics Conference in Tokyo Opens Friday Morning (Wire)',
    titleOriginal: 'Global Robotics Conference in Tokyo Opens Friday Morning (Wire)',
    summary: 'Organizers announce conference schedule.',
    publishedAt: '2026-12-11',
    occurredAt: '2026-12-18',
    facts: ['Location: Tokyo'],
  });
  assert.equal(reconcile(state, [repost]), state);

  // Genuine schedule shift or explicit revision triggers an update with structured diff
  const revised = event('revised', 'feed', {
    title: 'Global Robotics Conference in Tokyo Postponed to Monday',
    titleOriginal: 'Global Robotics Conference in Tokyo Postponed to Monday',
    summary: 'Organizers revised and postponed the conference schedule.',
    publishedAt: '2026-12-12',
    occurredAt: '2026-12-21',
    facts: ['Location: Tokyo', 'New date: Monday'],
  });
  const next = reconcile(state, [revised]);
  assert.equal(next.letters.length, 1);
  const diff = summarizeLetterDiff(baseline, revised);
  assert.deepEqual(diff.occurredChanged, { before: '2026-12-18', after: '2026-12-21' });
  assert.deepEqual(diff.publishedChanged, { before: '2026-12-10', after: '2026-12-12' });
  assert.ok(diff.titleChanged);
  assert.deepEqual(diff.addedFacts, ['New date: Monday']);
});
