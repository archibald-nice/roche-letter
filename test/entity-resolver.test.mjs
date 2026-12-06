import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSource } from '../scripts/adapters.mjs';
import { parseBrowserFeed } from '../src/customFeeds.ts';
import { resolveEntityLocations } from '../src/entityResolver.ts';
import { placeEvidence, placeLabel } from '../src/i18n.ts';
import PUBLIC_DEMO_SOURCES from '../presets/public-demo.sources.json' with { type: 'json' };
import OFFICIAL_SOURCES from '../scripts/sources.json' with { type: 'json' };

function rssItemXml({ title, description = '', guid = 'item-1', link = 'https://example.org/post-1' }) {
  return `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>Fixture Feed</title><item><guid>${guid}</guid><title>${title}</title><link>${link}</link><pubDate>Mon, 16 Nov 2026 10:00:00 GMT</pubDate><description>${description}</description></item></channel></rss>`;
}

test('resolves major AI, semiconductor, and global institutions to HQ cities with subject relation', () => {
  const cases = [
    ['OpenAI introduces new reasoning evals', '旧金山'],
    ['Anthropic ships Claude Opus 4.5 safety updates', '旧金山'],
    ['Google DeepMind publishes AlphaFold protein atlas', '伦敦'],
    ['NVIDIA unveils next-generation Rubin rack architecture', '圣克拉拉'],
    ['台积电 2nm 晶圆试产良率突破', '新竹'],
    ['深度求索公布 DeepSeek-R2 架构报告', '杭州市'],
    ['通义千问发布 Qwen3 多模态权重新进展', '杭州市'],
    ['月之暗面发布 Kimi K2 开源长文本技术报告', '北京'],
    ['MiniMax updates speech synthesis benchmark', '上海'],
    ['xAI trains Grok cluster with expanded capacity', '帕罗奥图'],
    ['Mistral AI releases Codestral code model weights', '巴黎'],
    ['ASML ships next High-NA EUV lithography system', '埃因霍温'],
  ];

  for (const [title, expectedCityZh] of cases) {
    const locations = resolveEntityLocations(title);
    assert.equal(locations.length, 1, `Expected 1 match for "${title}"`);
    assert.equal(locations[0].label, expectedCityZh);
    assert.equal(locations[0].relation, 'subject');
    assert.equal(locations[0].precision, 'city');
    assert.match(locations[0].evidence, /关联主体所在地，并非事件发生地/);
  }
});

test('prioritizes headline order, deduplicates shared cities, and caps at maxLocations', () => {
  const sameCity = resolveEntityLocations('OpenAI and Anthropic collaborate on eval standards');
  assert.equal(sameCity.length, 1);
  assert.equal(sameCity[0].label, '旧金山');
  assert.match(sameCity[0].evidence, /OpenAI/);

  const multiCity = resolveEntityLocations(
    'NVIDIA works with Mistral AI',
    'The joint announcement also cites DeepSeek, ASML, and TSMC.',
  );
  assert.equal(multiCity.length, 2);
  assert.deepEqual(
    multiCity.map(item => item.label),
    ['圣克拉拉', '巴黎'],
  );
});

test('anti-false-positive guards prevent substring and ambiguous common-word matches', () => {
  const nonMatches = [
    'Fresh apple pie recipe for autumn weekends',
    'A meta-analysis of x-ray diffraction experiments',
    'Claude Shannon Centennial Symposium on Information Theory',
    'General AI benchmarks without named laboratories',
    'Low-power amd64 Linux kernel scheduler tuning',
    'Open-source cursor theme pack for desktop panels',
  ];

  for (const title of nonMatches) {
    assert.deepEqual(resolveEntityLocations(title), [], `Expected no match for "${title}"`);
  }

  const caseMatch = resolveEntityLocations('AMD Instinct MI350 benchmarks published');
  assert.equal(caseMatch.length, 1);
  assert.equal(caseMatch[0].label, '圣克拉拉');
});

test('adapters attach entity subject city for unlocated community feeds but never override explicit/publisher/NASA/Gemma sources', () => {
  const pulsarDef = PUBLIC_DEMO_SOURCES.find(source => source.id === 'pulsar-ai');
  const pulsarEvents = parseSource(
    rssItemXml({
      title: 'Daily AI Digest: DeepSeek and Anthropic agent tooling updates',
      link: 'https://sou350121.github.io/pulsar-web/daily/1',
    }),
    pulsarDef,
  );
  assert.equal(pulsarEvents.length, 1);
  assert.deepEqual(
    pulsarEvents[0].locations.map(({ label, relation, precision }) => ({ label, relation, precision })),
    [
      { label: '杭州市', relation: 'subject', precision: 'city' },
      { label: '旧金山', relation: 'subject', precision: 'city' },
    ],
  );

  // Feed with publisherLocation keeps publisherLocation intact without mixing fallback entities.
  const fedDef = OFFICIAL_SOURCES.find(source => source.id === 'fed');
  const fedEvents = parseSource(
    rssItemXml({
      title: 'Federal Reserve note referencing NVIDIA supply chains',
      link: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20261201a.htm',
    }),
    fedDef,
  );
  assert.equal(fedEvents[0].locations.length, 1);
  assert.equal(fedEvents[0].locations[0].relation, 'publisher');

  // NASA feed uses explicit facility extractor only, never entity fallback.
  const nasaDef = OFFICIAL_SOURCES.find(source => source.id === 'nasa');
  const nasaEvents = parseSource(
    rssItemXml({
      title: 'NASA partners with SpaceX on orbital resupply',
      link: 'https://www.nasa.gov/news-release/test-1/',
    }),
    nasaDef,
  );
  assert.deepEqual(nasaEvents[0].locations, []);
});

test('browser custom feed parser attaches subject city fallback only when unlocated', () => {
  const parsed = parseBrowserFeed(
    JSON.stringify({
      title: 'AI Brief',
      items: [
        {
          id: '1',
          title: 'MiniMax ships speech synthesis benchmark',
          url: 'https://example.org/minimax',
          date_published: '2026-12-01',
        },
        {
          id: '2',
          title: 'NVIDIA keynote from venue',
          url: 'https://example.org/nv',
          date_published: '2026-12-01',
          _geo: { latitude: 36.1699, longitude: -115.1398 },
        },
      ],
    }),
    {
      id: 'custom-ai',
      name: 'AI Brief',
      url: 'https://example.org/feed.json',
      format: 'auto',
      theme: 'ai',
      tag: '',
      maxEvents: 10,
    },
  );
  assert.equal(parsed.events[0].locations.length, 1);
  assert.equal(parsed.events[0].locations[0].label, '上海');
  assert.equal(parsed.events[0].locations[0].relation, 'subject');
  assert.equal(parsed.events[1].locations.length, 1);
  assert.equal(parsed.events[1].locations[0].relation, 'event');
  assert.equal(parsed.events[1].locations[0].lat, 36.1699);
});

test('placeLabel and placeEvidence translate resolved entity cities and evidence into English', () => {
  const [loc] = resolveEntityLocations('Mistral AI launches open weights');
  assert.equal(placeLabel(loc.label, 'zh-CN'), '巴黎');
  assert.equal(placeLabel(loc.label, 'en'), 'Paris');
  const enEvidence = placeEvidence(loc.evidence, 'en');
  assert.match(enEvidence, /Mistral AI/);
  assert.match(enEvidence, /Paris/);
  assert.match(enEvidence, /subject association rather than the event site/);
});
