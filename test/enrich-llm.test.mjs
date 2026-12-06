import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPPORTED_LOCALES, validateSnapshot } from '../src/domain.ts';
import {
  cacheKeyForEvent,
  enrichSnapshot,
  isEnrichableEvent,
  parseModelJson,
} from '../scripts/enrich-llm.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));

function sampleSnapshot() {
  return validateSnapshot({
    schemaVersion: 1,
    generatedAt: '2026-12-06T08:00:00.000Z',
    sources: [
      {
        id: 'tdesign',
        name: 'TDesign Vue',
        url: 'https://raw.githubusercontent.com/Tencent/tdesign-vue/develop/CHANGELOG.md',
        policyUrl: 'https://github.com/Tencent/tdesign-vue/blob/develop/LICENSE',
        rights: 'Metadata only.',
        status: 'ok',
        fetchedAt: '2026-12-06T08:00:00.000Z',
        count: 1,
        error: null,
      },
      {
        id: 'ai-digest',
        name: 'AI Digest',
        url: 'https://example.org/ai.xml',
        policyUrl: 'https://example.org/license',
        rights: 'MIT',
        status: 'ok',
        fetchedAt: '2026-12-06T08:00:00.000Z',
        count: 2,
        error: null,
      },
      {
        id: 'nasa',
        name: 'NASA',
        url: 'https://www.nasa.gov/news-release/feed/',
        policyUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/',
        rights: 'Public domain',
        status: 'ok',
        fetchedAt: '2026-12-06T08:00:00.000Z',
        count: 1,
        error: null,
      },
    ],
    events: [
      {
        id: 'tdesign-1',
        title: 'TDesign Vue 1.17.1',
        titleOriginal: 'TDesign Vue 1.17.1',
        summary: '',
        theme: 'space',
        kind: '机构发布',
        publishedAt: '2026-12-01',
        occurredAt: null,
        locations: [],
        sources: [{ name: 'TDesign Vue', url: 'https://github.com/Tencent/tdesign-vue/releases/tag/1.17.1', publishedAt: '2026-12-01' }],
        facts: ['已发布版本 1.17.1。'],
        sourceId: 'tdesign',
        summaryMode: 'metadata',
      },
      {
        id: 'ai-english',
        title: 'NVIDIA 新版推理内核',
        titleOriginal: 'NVIDIA releases a new inference kernel',
        summary: '  A technical note describing throughput benchmarks.\nThe note accompanies the release.  ',
        theme: 'ai',
        kind: '社区日报',
        publishedAt: '2026-12-02',
        occurredAt: null,
        locations: [],
        sources: [{ name: 'AI Digest', url: 'https://example.org/ai/1', publishedAt: '2026-12-02' }],
        facts: ['Throughput benchmarks accompany the release.'],
        sourceId: 'ai-digest',
        summaryMode: 'source',
      },
      {
        id: 'ai-editorial',
        title: '人工编辑条目',
        titleOriginal: 'Editorial item',
        summary: 'Already edited by human.',
        theme: 'ai',
        kind: '机构发布',
        publishedAt: '2026-12-03',
        occurredAt: null,
        locations: [],
        sources: [{ name: 'AI Digest', url: 'https://example.org/ai/2', publishedAt: '2026-12-03' }],
        facts: [],
        sourceId: 'ai-digest',
        summaryMode: 'editorial',
      },
      {
        id: 'nasa-1',
        title: 'Orbital station briefing',
        titleOriginal: 'Orbital station briefing',
        summary: 'Agency press release about SpaceX.',
        theme: 'space',
        kind: 'NASA 发布',
        publishedAt: '2026-12-04',
        occurredAt: null,
        locations: [],
        sources: [{ name: 'NASA', url: 'https://www.nasa.gov/news-release/test-2/', publishedAt: '2026-12-04' }],
        facts: [],
        sourceId: 'nasa',
        summaryMode: 'source',
      },
    ],
  });
}

test('parseModelJson maps fenced v1 payloads and rejects invalid shapes', () => {
  const parsed = parseModelJson('```json\n{"summary":"中文简报。","facts":["事实一","事实一","事实二"],"entities":["Anthropic","OpenAI"]}\n```');
  assert.deepEqual(parsed, {
    locales: { 'zh-CN': { summary: '中文简报。', facts: ['事实一', '事实二'] } },
    entities: ['Anthropic', 'OpenAI'],
  });
  assert.equal(parseModelJson('not json at all'), null);
  assert.equal(parseModelJson('{"summary":""}'), null);
  assert.equal(parseModelJson('["array"]'), null);
  assert.equal(parseModelJson('[{"summary":"old"}]'), null);
  assert.equal(parseModelJson('{"locales":[],"summary":"old"}'), null);
  assert.equal(parseModelJson('{"locales":{"es":{"facts":["fact"]}}}'), null);
});

test('parseModelJson cleans locales, caps content and ignores unknown keys', () => {
  const parsed = parseModelJson(JSON.stringify({
    locales: {
      'zh-CN': { title: ' 中文标题 ', summary: ' ', facts: [] },
      en: { title: 't'.repeat(300), summary: 's'.repeat(300), facts: ['f'.repeat(180), 'second', 'second', 'third', 'fourth'] },
      ja: { title: false, facts: ['', 123] },
      es: null,
      de: { summary: ' Kurze Meldung ' },
      fr: { title: 'Titre' },
      ['__proto__']: { title: 'Ignored' },
    },
    entities: ['e'.repeat(90), 'NVIDIA', 'NVIDIA', 'SpaceX', 'Tencent'],
  }));
  assert.deepEqual(parsed.locales['zh-CN'], { title: '中文标题' });
  assert.deepEqual(Object.keys(parsed.locales), ['zh-CN', 'en', 'de']);
  assert.equal(parsed.locales.en.title.length, 240);
  assert.equal(parsed.locales.en.summary.length, 260);
  assert.deepEqual(parsed.locales.en.facts.map(fact => fact.length), [160, 6, 5]);
  assert.deepEqual(parsed.locales.de, { summary: 'Kurze Meldung' });
  assert.deepEqual(parsed.entities, [`${'e'.repeat(79)}…`, 'NVIDIA', 'SpaceX']);
});

test('isEnrichableEvent skips editorial records and records with all five translations', () => {
  const events = sampleSnapshot().events;
  assert.equal(isEnrichableEvent(events[0]), true);
  assert.equal(isEnrichableEvent(events[1]), true);
  assert.equal(isEnrichableEvent(events[2]), false);
  assert.equal(isEnrichableEvent({ ...events[0], summary: '已提炼', summaryMode: 'ai' }), true);
  assert.equal(isEnrichableEvent({ ...events[1], summary: '已有中文原文摘要。' }), true);
  const i18n = Object.fromEntries(SUPPORTED_LOCALES.map(locale => [locale, { title: locale }]));
  assert.equal(isEnrichableEvent({ ...events[1], i18n }), false);
  assert.equal(isEnrichableEvent({ ...events[1], i18n: { ...i18n, de: { facts: ['Fakt'] } } }), true);
  assert.notEqual(cacheKeyForEvent(events[1]), cacheKeyForEvent({ ...events[1], titleOriginal: 'Changed' }));
});

for (const [scenario, useEnvFileFlag] of [['without an env file flag', false], ['with a missing optional env file', true]]) {
  test(`CLI ${scenario} exits 0 and leaves snapshot untouched when LLM_API_KEY is unset`, async t => {
    const dir = await mkdtemp(path.join(tmpdir(), 'atlas-llm-skip-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const snapshotPath = path.join(dir, 'snapshot.json');
    const raw = `${JSON.stringify(sampleSnapshot(), null, 2)}\n`;
    await writeFile(snapshotPath, raw, 'utf8');

    const env = { ...process.env };
    delete env.LLM_API_KEY;
    const nodeArgs = useEnvFileFlag ? [`--env-file-if-exists=${path.join(dir, 'missing.env')}`] : [];
    const result = await new Promise(resolve => {
      execFile(
        process.execPath,
        [...nodeArgs, path.join(project, 'scripts/enrich-llm.mjs'), '--snapshot', snapshotPath, '--cache', path.join(dir, 'cache.json')],
        { env, timeout: 10_000 },
        (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr }),
      );
    });

    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /skipped: LLM_API_KEY not set/);
    assert.equal(await readFile(snapshotPath, 'utf8'), raw);
  });
}

function modelResponse(payload) {
  return Response.json({ choices: [{ message: { content: JSON.stringify(payload) } }] });
}

test('enrichSnapshot requests all five locales once per event, preserves source copy and caches the result', async () => {
  const snapshot = sampleSnapshot();
  const releaseLocales = {
    'zh-CN': { title: 'TDesign Vue 1.17.1', summary: 'TDesign Vue 发布了 1.17.1 版，详情见官方说明。', facts: [] },
    en: { title: 'TDesign Vue 1.17.1', summary: 'TDesign Vue released version 1.17.1. See the official release notes.', facts: [] },
    ja: { title: 'TDesign Vue 1.17.1', summary: 'TDesign Vue 1.17.1 が公開されました。詳細は公式リリースをご覧ください。', facts: [] },
    es: { title: 'TDesign Vue 1.17.1', summary: 'TDesign Vue publicó la versión 1.17.1. Consulta el anuncio oficial.', facts: [] },
    de: { title: 'TDesign Vue 1.17.1', summary: 'TDesign Vue 1.17.1 ist erschienen. Details stehen in den offiziellen Versionshinweisen.', facts: [] },
  };
  const payloads = {
    'tdesign-1': { locales: releaseLocales, entities: [] },
    'ai-english': {
      locales: {
        'zh-CN': { title: 'NVIDIA 发布新版推理内核', summary: '技术说明介绍了吞吐量基准测试。', facts: ['附有吞吐量基准测试。'] },
        en: { title: 'NVIDIA inference kernel release' },
        ja: { title: 'NVIDIA が推論カーネルを公開' },
        es: { title: 'NVIDIA publica un núcleo de inferencia' },
        de: { title: 'NVIDIA veröffentlicht einen Inferenzkernel' },
      },
      entities: ['Tencent', 'NVIDIA', 'Imaginary Hallucinated Corp'],
    },
    'nasa-1': { locales: { en: { title: 'Orbital station briefing' } }, entities: ['SpaceX'] },
  };
  snapshot.events[1].i18n = { en: { summary: 'Existing English summary.' }, de: { summary: '   ', facts: [''] } };
  const requests = [];

  const firstRun = await enrichSnapshot({
    snapshot,
    apiKey: 'test-key-not-secret',
    baseUrl: 'https://example.invalid/v1',
    model: 'mock-model',
    maxItems: 10,
    fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body);
      const input = JSON.parse(body.messages[1].content);
      requests.push({ url, body, id: input.id });
      return modelResponse(payloads[input.id]);
    },
  });

  assert.deepEqual(requests.map(request => request.id).sort(), ['ai-english', 'nasa-1', 'tdesign-1']);
  for (const { url, body } of requests) {
    assert.equal(url, 'https://example.invalid/v1/chat/completions');
    assert.equal(body.response_format.type, 'json_object');
    for (const locale of SUPPORTED_LOCALES) assert.ok(body.messages[0].content.includes(`"${locale}"`));
  }
  assert.equal(firstRun.stats.enriched, 3);
  assert.equal(firstRun.stats.cacheHits, 0);
  const [release, source, editorial, nasa] = firstRun.snapshot.events;
  assert.equal(release.summaryMode, 'ai');
  assert.equal(release.summary, releaseLocales['zh-CN'].summary);
  assert.deepEqual(release.facts, snapshot.events[0].facts);
  assert.deepEqual(Object.keys(release.i18n), SUPPORTED_LOCALES);
  assert.deepEqual(release.i18n.es, { title: releaseLocales.es.title, summary: releaseLocales.es.summary });
  for (const key of ['title', 'titleOriginal', 'summary', 'summaryMode', 'facts']) {
    assert.deepEqual(source[key], snapshot.events[1][key]);
  }
  assert.equal(source.i18n.en.summary, 'Existing English summary.');
  assert.deepEqual(source.i18n.de, payloads['ai-english'].locales.de);
  assert.equal(source.locations.length, 1);
  assert.equal(source.locations[0].label, '圣克拉拉');
  assert.equal(source.locations[0].relation, 'subject');
  assert.equal(source.locations[0].precision, 'city');
  assert.deepEqual(editorial, snapshot.events[2]);
  assert.deepEqual(nasa.locations, []);

  // Re-run against fresh snapshot using saved cache: zero HTTP requests needed.
  let secondCalls = 0;
  const secondRun = await enrichSnapshot({
    snapshot,
    cache: firstRun.cache,
    apiKey: 'test-key-not-secret',
    fetchImpl: async () => {
      secondCalls++;
      throw new Error('Should not be called on cache hit');
    },
  });
  assert.equal(secondCalls, 0);
  assert.equal(secondRun.stats.cacheHits, 3);
  assert.equal(secondRun.stats.enriched, 0);
  assert.ok(secondRun.cache.entries[cacheKeyForEvent(snapshot.events[0])]);
  assert.deepEqual(secondRun.snapshot, firstRun.snapshot);
});

test('legacy cache entries backfill empty metadata and merge unique facts up to four', async () => {
  const snapshot = sampleSnapshot();
  const event = snapshot.events[0];
  event.facts.push('数值二。', '数值三。');
  const key = cacheKeyForEvent(event);
  const result = await enrichSnapshot({
    snapshot,
    cache: { entries: { [key]: { summary: '中文简报。', facts: ['数值二。', '新事实。', '略过的事实。'] } } },
  });
  assert.equal(result.stats.cacheHits, 1);
  const backfill = result.snapshot.events[0];
  assert.equal(backfill.summary, '中文简报。');
  assert.equal(backfill.summaryMode, 'ai');
  assert.deepEqual(backfill.facts, [...event.facts, '新事实。']);
  assert.deepEqual(result.cache.entries[key].locales, backfill.i18n);
  assert.equal(Object.hasOwn(result.cache.entries[key], 'summary'), false);
});

test('metadata backfill uses the first available summary and leaves title-only results sparse', async () => {
  const snapshot = sampleSnapshot();
  const event = snapshot.events[0];
  const key = cacheKeyForEvent(event);
  const run = async locales => enrichSnapshot({ snapshot, cache: { entries: { [key]: { locales } } } });
  const first = await run({ 'zh-CN': { title: '简短标题' }, ja: { summary: '公式発表です。' } });
  assert.equal(first.snapshot.events[0].summary, '公式発表です。');
  assert.equal(first.snapshot.events[0].summaryMode, 'ai');
  const second = await run({ 'zh-CN': { title: '简短标题' } });
  assert.equal(second.snapshot.events[0].summary, '');
  assert.equal(second.snapshot.events[0].summaryMode, 'metadata');
  assert.deepEqual(second.snapshot.events[0].i18n, { 'zh-CN': { title: '简短标题' } });
});

test('geolocation keeps existing evidence and never treats an older AI summary as source evidence', async () => {
  const snapshot = sampleSnapshot();
  const [release, source] = snapshot.events;
  release.summary = 'NVIDIA 曾提及 TDesign Vue。';
  release.summaryMode = 'ai';
  source.locations = [{ lat: 1, lon: 2, label: 'Fixture', relation: 'event', precision: 'point', evidence: 'Source evidence' }];
  const payload = { locales: { en: { title: 'Translated title' } }, entities: ['NVIDIA'] };
  const keys = [release, source].map(cacheKeyForEvent);
  const cache = { entries: Object.fromEntries(keys.map(key => [key, payload])) };
  const result = await enrichSnapshot({ snapshot, cache });
  assert.equal(result.stats.cacheHits, 2);
  assert.deepEqual(result.snapshot.events[0].locations, []);
  assert.deepEqual(result.snapshot.events[1].locations, source.locations);
});

test('enrichSnapshot fails soft on HTTP errors or bad JSON and respects maxItems budget', async () => {
  const snapshot = sampleSnapshot();
  let calls = 0;
  const result = await enrichSnapshot({
    snapshot,
    apiKey: 'test-key',
    maxItems: 2,
    fetchImpl: async () => {
      calls++;
      return calls === 1
        ? new Response('Upstream error', { status: 500 })
        : Response.json({ choices: [{ message: { content: 'not JSON' } }] });
    },
  });

  assert.equal(calls, 2);
  assert.equal(result.stats.enriched, 0);
  assert.equal(result.stats.failed, 2);
  assert.equal(result.stats.skipped, 1);
  assert.deepEqual(result.snapshot, snapshot);
  assert.deepEqual(result.cache.entries, {});
});
