import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { discoverSources, isCatalogFeed, localCandidates } from '../src/discovery.ts';
import { discoverPublicText, validateDiscoveryUrl } from '../scripts/companion.mjs';

const snapshot = JSON.parse(await readFile(new URL('../src/data/snapshot.json', import.meta.url), 'utf8'));
const empty = { schemaVersion: 1, generatedAt: '', sources: [], events: [] };
const signal = () => new AbortController().signal;

test('actual catalog article URLs resolve offline to their own subscription endpoints', async () => {
  for (const [id, feed, format] of [
    ['usgs', 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson', 'geojson'],
    ['arxiv', 'https://export.arxiv.org/api/query', 'feed'],
  ]) {
    const article = snapshot.events.find(event => event.sourceId === id).sources[0].url;
    const result = await discoverSources(article, snapshot, false, signal());
    assert.equal(result.candidates[0].reason, 'article');
    assert.ok(result.candidates[0].url.startsWith(feed));
    assert.equal(result.candidates[0].format, format);
    assert.equal(result.candidates[0].sample.sources[0].url, article);
  }
});

test('ranks exact article above domain matches and only relates shared actual tags', () => {
  const sources = [
    { id: 'a', name: 'A', url: 'https://example.org/feed/a.xml' },
    { id: 'b', name: 'B', url: 'https://example.org/feed/b.xml' },
    { id: 'c', name: 'C', url: 'https://other.org/feed.xml' },
    { id: 'd', name: 'D', url: 'https://other.org/home' },
  ];
  const events = [
    { id: 'a', sourceId: 'a', theme: 'ai', tags: ['robotics'], sources: [{ url: 'https://example.org/one' }] },
    { id: 'b', sourceId: 'b', theme: 'ai', tags: ['models'], sources: [{ url: 'https://example.org/two' }] },
    { id: 'c', sourceId: 'c', theme: 'ai', tags: ['robotics'], sources: [{ url: 'https://other.org/article' }] },
    { id: 'd', sourceId: 'd', theme: 'ai', tags: ['robotics'], sources: [{ url: 'https://other.org/page' }] },
  ];
  const result = localCandidates('https://example.org/two', { ...empty, sources, events });
  assert.deepEqual(result.map(x => [x.name, x.reason]), [['B', 'article'], ['A', 'domain'], ['C', 'related']]);
  assert.deepEqual(result[0].tags, ['models']);
});

test('declared alternates are deduplicated, bounded and exclude protected targets', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(`<html><head>
    <link rel="alternate" type="application/rss+xml" title="News" href="/news.xml">
    <link type="application/rss+xml" href="/news.xml" rel="alternate">
    <link rel="alternate" type="application/atom+xml" href="https://127.0.0.1/private">
    <link rel="alternate" type="application/feed+json" href="/feed.json?token=secret">
    <link rel="alternate" type="application/feed+json" title="JSON" href="/feed.json">
    <link rel="alternate" type="application/atom+xml" href="/atom.xml">
    <link rel="alternate" type="application/rss+xml" href="/fourth.xml">
    </head></html>`);
  try {
    const result = await discoverSources('https://example.org/article', empty, false, signal());
    assert.deepEqual(result.candidates.map(x => [x.url, x.reason, x.format]), [
      ['https://example.org/news.xml', 'declared', 'feed'],
      ['https://example.org/feed.json', 'declared', 'json-feed'],
      ['https://example.org/atom.xml', 'declared', 'feed'],
    ]);
  } finally { globalThis.fetch = original; }
});

test('direct feeds require feed structure; pages and failures do not invent endpoints', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('<rss version="2.0"><channel><title>World</title><item><title>Story</title><link>https://example.org/story</link><pubDate>2026-01-01</pubDate></item></channel></rss>');
    const direct = await discoverSources('https://example.org/feed', empty, false, signal());
    assert.equal(direct.candidates[0].reason, 'direct');
    assert.equal(direct.candidates[0].name, 'World');
    globalThis.fetch = async () => new Response('<html><title>Article</title></html>');
    assert.equal((await discoverSources('https://example.org/story', empty, false, signal())).issue, 'empty');
    globalThis.fetch = async () => { throw new TypeError('network'); };
    assert.equal((await discoverSources('https://example.org/story', empty, false, signal())).issue, 'restricted');
  } finally { globalThis.fetch = original; }
});

test('protected input, aborts, redirects and oversized bodies are rejected', async () => {
  for (const url of ['https://localhost/feed', 'https://10.0.0.1/feed', 'https://user:pass@example.org/feed', 'https://example.org/feed?api_key=abc', 'http://example.org/feed']) {
    assert.equal((await discoverSources(url, empty, false, signal())).issue, 'invalid');
    assert.throws(() => validateDiscoveryUrl(url));
  }
  const controller = new AbortController();
  controller.abort(new Error('cancelled'));
  await assert.rejects(discoverSources('https://example.org', empty, false, controller.signal), /cancelled/);
  const lookup = async () => [{ address: '8.8.8.8' }];
  await assert.rejects(discoverPublicText('https://example.org', { lookup, fetchImpl: async () => new Response(null, { status: 302, headers: { location: 'https://example.org/feed' } }) }), /重定向次数/);
  await assert.rejects(discoverPublicText('https://example.org', { lookup, fetchImpl: async () => new Response('x'.repeat(1024 * 1024 + 1)) }), /上限/);
  await assert.rejects(discoverPublicText('https://example.org', { lookup: async () => [{ address: '127.0.0.1' }] }), /拦截/);
});

test('catalog recognizes explicit query formats without accepting arbitrary search terms', () => {
  assert.equal(isCatalogFeed(snapshot.sources.find(source => source.id === 'eurostat').url), true);
  assert.equal(isCatalogFeed('https://example.org/search?format=rss'), true);
  assert.equal(isCatalogFeed('https://example.org/search?q=atom'), false);
  assert.equal(isCatalogFeed('https://example.org/search?format=atom-news'), false);
  assert.equal(isCatalogFeed('https://example.org/search?format=atom&token=secret'), false);
});

test('redirected pages resolve relative declarations against their final URL', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async url => url === 'https://example.org/start'
      ? new Response(null, { status: 301, headers: { location: '/blog/article' } })
      : new Response('<link rel="alternate" type="application/rss+xml" href="feed.xml">');
    let result = await discoverSources('https://example.org/start', empty, false, signal());
    assert.equal(result.candidates[0].url, 'https://example.org/blog/feed.xml');
    globalThis.fetch = async () => new Response('<link rel="alternate" type="application/rss+xml" href="feed.xml">', { headers: { 'x-atlas-final-url': 'https://example.org/blog/article' } });
    result = await discoverSources('https://example.org/start', empty, true, signal());
    assert.equal(result.candidates[0].url, 'https://example.org/blog/feed.xml');
    globalThis.fetch = async () => new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/private' } });
    assert.equal((await discoverSources('https://example.org/start', empty, false, signal())).issue, 'redirect');
    globalThis.fetch = async () => ({ type: 'opaqueredirect', status: 0 });
    assert.equal((await discoverSources('https://example.org/start', empty, false, signal())).issue, 'redirect');
  } finally { globalThis.fetch = original; }
});

test('companion validates every redirect and enforces a three-hop limit', async () => {
  const lookup = async () => [{ address: '8.8.8.8' }];
  const seen = [];
  const result = await discoverPublicText('https://example.org/start', {
    lookup, includeFinalUrl: true,
    fetchImpl: async url => {
      seen.push(url);
      return seen.length <= 3
        ? new Response(null, { status: seen.length === 1 ? 301 : 302, headers: { location: `/step${seen.length}` } })
        : new Response('done');
    },
  });
  assert.deepEqual(result, { text: 'done', url: 'https://example.org/step3' });
  assert.equal(seen.length, 4);
  for (const location of ['https://127.0.0.1/', 'http://example.org/', 'https://example.org/?token=secret', 'https://user:pass@example.org/', 'https://example.org:8443/']) {
    let count = 0;
    await assert.rejects(discoverPublicText('https://example.org/start', {
      lookup, fetchImpl: async () => { count++; return new Response(null, { status: 302, headers: { location } }); },
    }));
    assert.equal(count, 1);
  }
  await assert.rejects(discoverPublicText('https://example.org/start', {
    lookup: async hostname => [{ address: hostname === 'internal.example.org' ? '127.0.0.1' : '8.8.8.8' }],
    fetchImpl: async () => new Response(null, { status: 302, headers: { location: 'https://internal.example.org/' } }),
  }), /非公网/);
});
