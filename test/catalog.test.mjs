import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, fetchCatalogFeed } from '../src/catalog.ts';
import { customSourceId } from '../src/customFeeds.ts';
import snapshot from '../src/data/snapshot.json' with { type: 'json' };

const rss = `<?xml version="1.0"?><rss><channel>
<item><title>Older</title><link>https://example.org/older</link><pubDate>Mon, 30 Nov 2026 12:00:00 GMT</pubDate></item>
<item><title>Newer</title><link>https://example.org/newer</link><pubDate>Tue, 01 Dec 2026 12:00:00 GMT</pubDate></item>
</channel></rss>`;

test('catalog entries have unique canonical identities, provenance, and topic coverage', () => {
  const urls = new Set();
  const ids = new Set();
  for (const entry of catalog) {
    assert.equal(entry.id, customSourceId(entry.url));
    assert.equal(new URL(entry.url).protocol, 'https:');
    assert.equal(new URL(entry.policyUrl).protocol, 'https:');
    assert.ok(entry.rights && entry.name && entry.tags.length);
    assert.equal(typeof entry.direct, 'boolean');
    assert.ok(['feed', 'geojson', 'eonet', 'json-feed'].includes(entry.format));
    assert.ok(!urls.has(entry.url) && !ids.has(entry.id));
    assert.ok(!snapshot.sources.some(source => source.url === entry.url));
    urls.add(entry.url);
    ids.add(entry.id);
  }
  for (const theme of ['ai', 'space', 'earth', 'economy']) {
    assert.ok(catalog.filter(entry => entry.theme === theme).length >= 3);
  }
});

test('catalog preview uses canonical source identity, terms and newest-first real events', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(rss, { headers: { 'content-type': 'application/rss+xml' } });
  const entry = catalog.find(item => item.direct && item.theme === 'space');
  const result = await fetchCatalogFeed(entry, false, new AbortController().signal);
  assert.ok(result);
  assert.equal(result.config.id, entry.id);
  assert.equal(result.source.id, entry.id);
  assert.equal(result.source.policyUrl, entry.policyUrl);
  assert.equal(result.source.rights, entry.rights);
  assert.deepEqual(result.events.map(event => event.title), ['Newer', 'Older']);
  assert.ok(result.events.every(event => event.sourceId === entry.id));
  assert.ok(result.events.every(event => event.summary === '' && event.summaryMode === 'metadata'));
  const ai = catalog.find(item => item.theme === 'ai');
  globalThis.fetch = async () => new Response(rss.replace('Newer', '2.1.0').replace('<link>https://example.org/newer', '<description>Private excerpt</description><link>https://example.org/newer'));
  const release = await fetchCatalogFeed(ai, false, new AbortController().signal);
  assert.equal(release.events[0].title, ai.name + ' 2.1.0');
  assert.doesNotMatch(JSON.stringify(release), /Private excerpt/);
});

test('catalog preview does not fetch when aborted or browser access is unavailable', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = () => { throw new Error('unexpected request'); };
  const controller = new AbortController();
  controller.abort();
  assert.equal(await fetchCatalogFeed(catalog[0], false, controller.signal), null);
  assert.equal(await fetchCatalogFeed(catalog.find(entry => !entry.direct), false, new AbortController().signal), null);
});
