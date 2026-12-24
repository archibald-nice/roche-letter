import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverFeedUrl, parseJsonFeed, parseSource } from '../scripts/adapters.mjs';
import { assertSafePublicUrl, fetchSafePublicText, isBlockedIp, resolveAndParseFeed } from '../scripts/companion.mjs';

test('companion SSRF guard blocks loopback, private, link-local, and non-public DNS targets', async () => {
  for (const ip of ['127.0.0.1', '10.0.0.5', '172.16.1.1', '192.168.1.10', '169.254.169.254', '::1', 'fe80::1', 'fc00::1', '::ffff:127.0.0.1']) {
    assert.equal(isBlockedIp(ip), true, `Expected ${ip} to be blocked`);
  }
  assert.equal(isBlockedIp('93.184.216.34'), false);
  await assert.rejects(() => assertSafePublicUrl('http://127.0.0.1/feed'), /HTTPS|内网|本地/);
  await assert.rejects(() => assertSafePublicUrl('https://internal.example/feed', async () => [{ address: '10.2.3.4' }]), /非公网/);
  const okUrl = await assertSafePublicUrl('https://example.org/feed.xml', async () => [{ address: '93.184.216.34' }]);
  assert.equal(okUrl, 'https://example.org/feed.xml');
});

test('discoverFeedUrl, parseJsonFeed, GeoRSS, and companion HTML-to-RSS resolution work together', async () => {
  const html = '<!doctype html><html><head><link rel="alternate" type="application/rss+xml" href="/feed.xml"></head></html>';
  assert.equal(discoverFeedUrl(html, 'https://example.org/blog/'), 'https://example.org/feed.xml');

  const rssWithGeo = `<?xml version="1.0"?><rss version="2.0" xmlns:georss="http://www.georss.org/georss"><channel><title>GeoNews</title>
    <item><title>Port Alert</title><link>https://example.org/1</link><pubDate>Tue, 24 Nov 2026 10:00:00 GMT</pubDate><georss:point>51.92 4.47</georss:point></item>
  </channel></rss>`;
  const result = await resolveAndParseFeed(
    { url: 'https://example.org/blog/', theme: 'earth', tag: 'ports' },
    {
      lookup: async () => [{ address: '93.184.216.34' }],
      fetchText: async url => (url.endsWith('/blog/') ? html : rssWithGeo),
    },
  );
  assert.equal(result.ok, true);
  assert.equal(result.discoveredUrl, 'https://example.org/feed.xml');
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].locations[0].relation, 'event');
  assert.deepEqual(result.events[0].tags, ['ports']);

  const jf = parseJsonFeed({
    version: 'https://jsonfeed.org/version/1.1',
    items: [{ id: '1', url: 'https://example.org/a', title: 'JF Item', date_published: '2026-11-24T10:00:00Z' }],
  });
  assert.equal(jf.length, 1);
  const events = parseSource(JSON.stringify({
    version: 'https://jsonfeed.org/version/1.1',
    items: [{ id: '1', url: 'https://example.org/a', title: 'JF Item', date_published: '2026-11-24T10:00:00Z' }],
  }), { id: 'jf', name: 'JF', shortName: 'JF', url: 'https://example.org/feed.json', theme: 'ai', kind: 'JSON Feed', format: 'json-feed', tags: ['open-ai'] });
  assert.deepEqual(events[0].tags, ['open-ai']);
});

test('companion EONET subscriptions keep feed identity and declared publisher geography', async () => {
  const result = await resolveAndParseFeed({
    id: 'preset-eonet-wildfires', name: 'NASA EONET Wildfires',
    url: 'https://example.org/wildfires', format: 'eonet', theme: 'earth', tag: 'wildfires',
    publisherLocation: { label: 'Publisher city', lat: 0, lon: 4 },
  }, {
    lookup: async () => [{ address: '93.184.216.34' }],
    fetchText: async () => JSON.stringify({
      events: [{
        id: 'EONET_1', title: 'Wildfire',
        sources: [{ url: 'https://example.org/event' }], categories: [{ id: 'wildfires' }],
        geometry: [{ type: 'Point', date: '2026-11-24', coordinates: [-2, 3] }],
      }],
    }),
  });
  assert.equal(result.events.length, 1);
  const [event] = result.events;
  assert.match(event.id, /^preset-eonet-wildfires-/);
  assert.equal(event.sourceId, result.source.id);
  assert.equal(event.sources[0].name, 'NASA EONET Wildfires');
  assert.equal(event.publishedAt, '2026-11-24');
  assert.deepEqual(event.locations.map(place => place.relation), ['event', 'publisher']);
  assert.equal(event.locations[0].lat, 3);
  assert.equal(event.locations[1].lat, 0);
});

test('fetchSafePublicText blocks 302 redirects to private/metadata IPs, excess redirects, XXE, and >4MiB bodies', async () => {
  const publicDns = async () => [{ address: '93.184.216.34' }];

  for (const evilTarget of ['http://127.0.0.1:8080/admin', 'http://169.254.169.254/latest/meta-data/']) {
    await assert.rejects(
      () => fetchSafePublicText('https://example.org/start', {
        lookup: publicDns,
        fetchImpl: async () => new Response(null, { status: 302, headers: { location: evilTarget } }),
      }),
      /HTTPS|内网|本地|非公网/,
    );
  }

  await assert.rejects(
    () => fetchSafePublicText('https://example.org/loop', {
      lookup: publicDns,
      fetchImpl: async () => new Response(null, { status: 302, headers: { location: 'https://example.org/loop' } }),
    }),
    /重定向次数过多/,
  );

  await assert.rejects(
    () => fetchSafePublicText('https://example.org/xxe.xml', {
      lookup: publicDns,
      fetchImpl: async () => new Response('<!DOCTYPE rss [<!ENTITY bomb "x">]><rss/>', {
        status: 200,
        headers: { 'content-type': 'application/xml' },
      }),
    }),
    /ENTITY|DOCTYPE/,
  );

  await assert.rejects(
    () => fetchSafePublicText('https://example.org/huge.xml', {
      lookup: publicDns,
      maxBytes: 128,
      fetchImpl: async () => new Response('x'.repeat(256), { status: 200 }),
    }),
    /上限/,
  );

  const ok = await fetchSafePublicText('https://example.org/ok.xml', {
    lookup: publicDns,
    fetchImpl: async () => new Response('<rss version="2.0"><channel/></rss>', {
      status: 200,
      headers: { 'content-type': 'application/rss+xml' },
    }),
  });
  assert.match(ok, /<rss/);
});

test('validateCompanionPayload enforces endpoint schemas, security theme, and typed error codes', async () => {
  const { validateCompanionPayload, CompanionError, resolveAndParseFeed } = await import('../scripts/companion.mjs');
  assert.throws(() => validateCompanionPayload('fetch', null), err => err instanceof CompanionError && err.code === 'invalid-request');
  assert.throws(() => validateCompanionPayload('fetch', { url: '' }), err => err instanceof CompanionError && err.code === 'invalid-url');
  assert.throws(() => validateCompanionPayload('fetch', { url: 'https://example.org/rss', format: 'yaml' }), err => err instanceof CompanionError && err.code === 'unsupported-format');
  assert.throws(() => validateCompanionPayload('fetch', { url: 'https://example.org/rss', maxEvents: 99 }), err => err instanceof CompanionError && err.code === 'invalid-request');
  assert.throws(() => validateCompanionPayload('interests', { samples: [] }), err => err instanceof CompanionError && err.code === 'invalid-request');
  assert.throws(() => validateCompanionPayload('schedule', { sources: [{ id: '' }] }), err => err instanceof CompanionError && err.code === 'invalid-request');
  assert.doesNotThrow(() => validateCompanionPayload('fetch', { url: 'https://example.org/rss', theme: 'security', maxEvents: 10 }));

  const parsed = await resolveAndParseFeed({
    url: 'https://example.org/sec.xml',
    theme: 'security',
    name: 'Sec Feed',
  }, {
    lookup: async () => [{ address: '93.184.216.34', family: 4 }],
    fetchText: async () => `<rss version="2.0"><channel><title>Sec</title><item><title>CVE-2026-9999 Advisory</title><link>https://example.org/adv-1</link><pubDate>Fri, 18 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`,
  });
  assert.equal(parsed.events[0].theme, 'security');
});
