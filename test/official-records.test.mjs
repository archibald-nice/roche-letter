import test from 'node:test';
import assert from 'node:assert/strict';
import { collectSource, parseSource } from '../scripts/adapters.mjs';
import sources from '../scripts/sources.json' with { type: 'json' };
import boundaries from '../assets/country-boundaries.json' with { type: 'json' };
import { indexRegionLocations } from '../src/regions.ts';

const source = id => sources.find(entry => entry.id === id);

test('NBS includes macro releases only, keeps date precision and omits upstream text', () => {
  const root = 'https://www.stats.gov.cn/sj/zxfb/202611/';
  const row = (title, url, date) => `<li>
    <a href="${url}">${title}</a>
    <a href="${url}">${title}</a>
    <span>${date}</span><p>Upstream prose not authorized for mirroring.</p>
  </li>`;
  const html = [
    row('2026年11月中国采购经理指数运行情况', './202611/t20261130_123.html', '2026-11-30'),
    row('2026年11月下旬流通领域重要生产资料市场价格变动情况', `${root}t20261130_456.html`, '2026-11-30'),
    row('2026年11月居民消费价格', `${root}t20261130_789.html`, '2026-11-31'),
    row('2026年11月居民消费价格', 'https://another.example/sj/zxfb/202611/t20261130_789.html', '2026-11-30'),
  ].join('\n');
  const events = parseSource(html, source('nbs'));
  assert.deepEqual(events.map(event => [event.title, event.publishedAt]), [['2026年11月 · 采购经理指数（PMI）', '2026-11-30']]);
  const [event] = events;
  assert.equal(event.summaryMode, 'metadata');
  assert.doesNotMatch(JSON.stringify(event), /Upstream prose/);
  assert.equal(event.locations[0].relation, 'publisher');
  assert.equal(event.sources[0].url, `${root}t20261130_123.html`);
});

test('LPR accepts only dated announcements from the official listing', () => {
  const definition = source('nifc-lpr');
  const root = new URL('.', definition.url);
  const title = '全国银行间同业拆借中心受权公布贷款市场报价利率（LPR）公告';
  const entry = (url, date) => `<font><a href="${url}" title="${title}">${title}</a></font><span class="hui12">${date}</span>`;
  const html = [
    entry(`${root}202611201200/index.html`, '2026-11-20'),
    entry('https://unrelated.example/202611201200/index.html', '2026-11-20'),
    entry(`${root}202610201200/index.html`, 'invalid'),
    entry(`${root}other/index.html`, '2026-11-20'),
  ].join('\n');
  const events = parseSource(html, definition);
  assert.deepEqual(events.map(event => event.sources[0].url), [`${root}202611201200/index.html`]);
  assert.equal(events[0].publishedAt, '2026-11-20');
  assert.match(events[0].locations[0].label, /Shanghai/);
  assert.equal(events[0].locations[0].relation, 'publisher');
  assert.equal(events[0].summary, '');
});

test('NSF publishes award date and only places exact awardee city and state matches', async t => {
  const sample = {
    id: '2000001', title: 'A computing project', awardeeName: 'Example Institute',
    date: '12/04/2026', startDate: '01/15/2027', dateUpdated: '12/05/2026',
    awardeeCity: 'Seattle', awardeeStateCode: 'WA', awardeeCountryCode: 'US',
    perfCity: 'Another city', piEmail: 'private@example.org',
  };
  let query;
  t.mock.method(globalThis, 'fetch', async url => {
    query = new URL(url);
    return new Response(JSON.stringify({ response: { award: [
      sample, { ...sample, id: '2000002', awardeeStateCode: 'MN' },
      { ...sample, id: '2000003', date: '02/30/2026' },
    ] } }));
  });
  const { events, status } = await collectSource(source('nsf-cise'));
  assert.equal(status.status, 'ok');
  assert.match(query.searchParams.get('dateStart'), /^\d{2}\/\d{2}\/\d{4}$/);
  assert.deepEqual(events.map(event => event.publishedAt), ['2026-12-04', '2026-12-04']);
  assert.deepEqual(events.map(event => event.locations.map(({ label, relation }) => [label, relation])), [[['Seattle, WA', 'subject']], []]);
  assert.equal(events[0].occurredAt, null);
  assert.match(events[0].sources[0].url, /AWD_ID=2000001$/);
  assert.doesNotMatch(JSON.stringify(events), /private@example\.org|Another city|2027/);
});

test('Qwen dispatches sharing a changelog still have distinct IDs and an exact evidence link', () => {
  const events = parseSource([
    '## News',
    '- 2026-11-15: We release Qwen3.8-32B.',
    '- 2026-11-04: We release Qwen3.8-27B.',
  ].join('\n'), source('qwen-releases'));
  assert.deepEqual(events.map(event => event.title), ['Qwen3.8-32B 发布', 'Qwen3.8-27B 发布']);
  assert.notEqual(events[0].id, events[1].id);
  for (const event of events) {
    assert.equal(new URL(event.sources[0].url).hash, '#news');
    assert.deepEqual(event.locations, []);
  }
});

test('an NSF award in Boston is visible when filtering the globe to the United States', () => {
  const input = { response: { award: [{
    id: '2000004', title: 'A Boston project', date: '12/04/2026',
    awardeeCity: 'Boston', awardeeStateCode: 'MA', awardeeCountryCode: 'US',
  }] } };
  const [event] = parseSource(JSON.stringify(input), source('nsf-cise'));
  const usa = boundaries.regions.find(region => region.id === 'USA');
  assert.equal(indexRegionLocations([event], usa).get(event.id)?.[0].label, 'Boston, MA');
});

test('BLS metro listings place only locally named news releases and use the issue date', () => {
  const row = (title, day, type = 'News Release', slug = 'consumerpriceindex_sanfrancisco') => `<tr>
    <td><a href="/regions/west/news-release/${slug}.htm">${title}</a></td>
    <td>Consumer price indexes</td><td>${type}</td><td><span title="${day}">Nov 2026</span></td>
  </tr>`;
  const valid = row('Consumer Price Index, San Francisco Area — October 2026', '20261110');
  const html = `${valid}
    ${row('Compensation Costs in the San Jose Metropolitan Area', '20261104')}
    ${row('San Francisco Area Economic Summary', '20261105', 'Economic Summary')}
    ${row('San Francisco Consumer Price Index', '20261131')}`;
  const definition = source('bls-metro-san-francisco');
  const events = parseSource(html, definition);
  assert.deepEqual(events.map(event => [event.title, event.publishedAt]), [
    ['Consumer Price Index, San Francisco Area — October 2026', '2026-11-10'],
  ]);
  const [event] = events;
  const usa = boundaries.regions.find(region => region.id === 'USA');
  const [point] = indexRegionLocations(events, usa).get(event.id) ?? [];
  assert.equal(point?.label, 'San Francisco, CA');
  assert.equal(point?.relation, 'subject');
  assert.equal(event.occurredAt, null);
  assert.notEqual(parseSource(valid.replace('20261110', '20261210'), definition)[0].id, event.id);
});

test('Icelandic economy feeds keep metadata-only boundaries and place Reykjavík publishers inside ISL', () => {
  const isl = boundaries.regions.find(region => region.id === 'ISL');
  assert.ok(isl);
  const rssFor = (title, link, guid) => `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>Feed</title><item><guid>${guid}</guid><title>${title}</title><link>${link}</link><pubDate>Fri, 11 Dec 2026 09:00:00 +0000</pubDate><description>Full upstream prose that must be omitted in metadata-only mode.</description></item></channel></rss>`;

  const staticeEvents = parseSource(
    rssFor('Job vacancy rate 0.7% in the third quarter', 'https://statice.is/publications/news-archive/labour-market/job-vacancies-3rd-quarter-2026/', 'statice-1'),
    source('statice-iceland'),
  );
  const cbEvents = parseSource(
    rssFor('Statement of the Financial Stability Committee 9 December 2026', 'https://www.cb.is/news-and-publications/article/statement-of-the-financial-stability-committee-9-december-2026', 'cb-1'),
    source('cb-iceland'),
  );

  for (const [events, label] of [
    [staticeEvents, 'Reykjavík (Statistics Iceland)'],
    [cbEvents, 'Reykjavík (Central Bank of Iceland)'],
  ]) {
    assert.equal(events.length, 1);
    const [event] = events;
    assert.equal(event.summary, '');
    assert.equal(event.summaryMode, 'metadata');
    assert.equal(event.occurredAt, null);
    assert.doesNotMatch(JSON.stringify(event), /Full upstream prose/);
    assert.equal(event.locations[0].relation, 'publisher');
    assert.equal(event.locations[0].label, label);
    assert.equal(indexRegionLocations(events, isl).get(event.id)?.[0].label, label);
  }
});
