import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPPORTED_LOCALES, validateSnapshot } from '../src/domain.ts';
import {
  buildSystemPrompt,
  cacheKeyForEvent,
  enrichSnapshot,
  isEnrichableEvent,
  isLlmEnabled,
  parseLlmMode,
  parseLocalesOption,
  parseModelJson,
  parseSkipSourcesOption,
  shouldDisableThinking,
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

test('isEnrichableEvent respects mode, locales, editorial mode, and structured source skips', () => {
  const events = sampleSnapshot().events;
  assert.equal(isEnrichableEvent(events[0]), true);
  assert.equal(isEnrichableEvent(events[1]), false);
  assert.equal(isEnrichableEvent(events[1], { mode: 'translate' }), true);
  assert.equal(isEnrichableEvent(events[2]), false);
  assert.equal(isEnrichableEvent(events[2], { mode: 'translate' }), false);
  assert.equal(isEnrichableEvent({ ...events[0], summary: '已提炼', summaryMode: 'ai' }), false);
  assert.equal(isEnrichableEvent({ ...events[0], summary: '已提炼', summaryMode: 'ai' }, { mode: 'translate' }), true);
  assert.equal(isEnrichableEvent({ ...events[1], summary: '已有中文原文摘要。' }, { mode: 'translate' }), true);

  const bilingual = { 'zh-CN': { title: '中文' }, en: { title: 'English' } };
  assert.equal(isEnrichableEvent({ ...events[1], i18n: bilingual }, { mode: 'translate' }), false);
  assert.equal(
    isEnrichableEvent({ ...events[1], i18n: bilingual }, { mode: 'translate', locales: SUPPORTED_LOCALES }),
    true,
  );

  const i18n = Object.fromEntries(SUPPORTED_LOCALES.map(locale => [locale, { title: locale }]));
  assert.equal(
    isEnrichableEvent({ ...events[1], i18n }, { mode: 'translate', locales: SUPPORTED_LOCALES }),
    false,
  );
  assert.equal(
    isEnrichableEvent(
      { ...events[1], i18n: { ...i18n, de: { facts: ['Fakt'] } } },
      { mode: 'translate', locales: SUPPORTED_LOCALES },
    ),
    true,
  );

  for (const structuredId of ['usgs', 'eonet', 'gdacs']) {
    assert.equal(isEnrichableEvent({ ...events[0], sourceId: structuredId }), false);
    assert.equal(isEnrichableEvent({ ...events[0], sourceId: structuredId }, { skipSources: [] }), true);
  }
  assert.equal(parseLlmMode(''), 'backfill');
  assert.equal(parseLlmMode('translate'), 'translate');
  assert.deepEqual(parseSkipSourcesOption('none'), []);
  assert.deepEqual(parseSkipSourcesOption(''), ['usgs', 'eonet', 'gdacs']);
  assert.deepEqual(parseLocalesOption('', 'backfill'), ['zh-CN']);
  assert.deepEqual(parseLocalesOption('', 'translate'), ['zh-CN', 'en']);
  assert.deepEqual(parseLocalesOption('all'), SUPPORTED_LOCALES);
  assert.equal(isLlmEnabled('false'), false);
  assert.equal(isLlmEnabled(''), true);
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
    mode: 'translate',
    maxItems: 10,
    locales: 'all',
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
    mode: 'translate',
    locales: 'all',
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
    mode: 'translate',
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
  assert.equal(Object.keys(result.cache.failures).length, 2);
});

test('translate mode defaults to bilingual prompt, upgrades cache on all, and hits legacy cache', async () => {
  const snapshot = sampleSnapshot();
  const requests = [];
  const bilingualRun = await enrichSnapshot({
    snapshot,
    apiKey: 'test-key',
    baseUrl: 'https://example.invalid/v1',
    model: 'mock-model',
    mode: 'translate',
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      const input = JSON.parse(body.messages[1].content);
      requests.push(body);
      return Response.json({
        choices: [{
          message: {
            content: JSON.stringify({
              locales: {
                'zh-CN': { title: `中文-${input.id}`, summary: '中文摘要。' },
                en: { title: `EN-${input.id}`, summary: 'English summary.' },
              },
              entities: [],
            }),
          },
        }],
        usage: {
          prompt_tokens: 100,
          completion_tokens: 80,
          completion_tokens_details: { reasoning_tokens: 0 },
        },
      });
    },
  });

  assert.equal(requests.length, 3);
  assert.equal(requests[0].max_tokens, 1400);
  assert.equal(requests[0].thinking, undefined);
  assert.ok(requests[0].messages[0].content.includes('"zh-CN"'));
  assert.ok(requests[0].messages[0].content.includes('"en"'));
  assert.equal(requests[0].messages[0].content.includes('"ja"'), false);
  assert.equal(bilingualRun.stats.promptTokens, 300);
  assert.equal(bilingualRun.stats.completionTokens, 240);
  assert.equal(bilingualRun.stats.reasoningTokens, 0);

  const key0 = cacheKeyForEvent(snapshot.events[0]);
  assert.deepEqual(bilingualRun.cache.entries[key0].requestedLocales, ['zh-CN', 'en']);

  // Upgrading to 5 locales re-enriches because requestedLocales only had ['zh-CN', 'en'].
  let allCalls = 0;
  const upgradeRun = await enrichSnapshot({
    snapshot,
    cache: bilingualRun.cache,
    apiKey: 'test-key',
    mode: 'translate',
    locales: 'all',
    fetchImpl: async () => {
      allCalls++;
      return modelResponse({
        locales: Object.fromEntries(SUPPORTED_LOCALES.map(loc => [loc, { title: loc, summary: loc }])),
        entities: [],
      });
    },
  });
  assert.equal(allCalls, 3);
  assert.equal(upgradeRun.stats.cacheHits, 0);
  assert.equal(upgradeRun.stats.enriched, 3);

  // Legacy cache without requestedLocales still hits under default bilingual mode.
  const legacyCache = {
    entries: {
      [key0]: { locales: { 'zh-CN': { summary: '旧缓存摘要' } }, entities: [] },
    },
  };
  let legacyCalls = 0;
  const legacyHit = await enrichSnapshot({
    snapshot,
    cache: legacyCache,
    apiKey: 'test-key',
    mode: 'translate',
    maxItems: 10,
    fetchImpl: async () => {
      legacyCalls++;
      return modelResponse({ locales: { 'zh-CN': { title: 't' } }, entities: [] });
    },
  });
  assert.equal(legacyHit.stats.cacheHits, 1);
  assert.equal(legacyCalls, 2);
});

test('skipSources filters structured hazard feeds by default and respects none/empty override', async () => {
  const snapshot = sampleSnapshot();
  snapshot.sources.push({
    id: 'usgs',
    name: 'USGS',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson',
    policyUrl: 'https://www.usgs.gov/information-policies-and-copyrights',
    rights: 'Public domain',
    status: 'ok',
    fetchedAt: '2026-12-06T08:00:00.000Z',
    count: 1,
    error: null,
  });
  snapshot.events.push({
    ...snapshot.events[0],
    id: 'usgs-1',
    sourceId: 'usgs',
    kind: '地震',
    title: 'M5.2 Earthquake',
    titleOriginal: 'M5.2 Earthquake',
  });

  const requestedIds = [];
  const skippedRun = await enrichSnapshot({
    snapshot,
    apiKey: 'test-key',
    fetchImpl: async (_url, init) => {
      const input = JSON.parse(JSON.parse(init.body).messages[1].content);
      requestedIds.push(input.id);
      return modelResponse({ locales: { en: { title: input.title } }, entities: [] });
    },
  });
  assert.equal(skippedRun.stats.skippedStructured, 1);
  assert.equal(requestedIds.includes('usgs-1'), false);

  const allIds = [];
  const includedRun = await enrichSnapshot({
    snapshot,
    apiKey: 'test-key',
    skipSources: 'none',
    fetchImpl: async (_url, init) => {
      const input = JSON.parse(JSON.parse(init.body).messages[1].content);
      allIds.push(input.id);
      return modelResponse({ locales: { en: { title: input.title } }, entities: [] });
    },
  });
  assert.equal(includedRun.stats.skippedStructured, 0);
  assert.equal(allIds.includes('usgs-1'), true);
});

test('shouldDisableThinking and maxTokens=0 behave correctly across providers', async () => {
  assert.equal(shouldDisableThinking({ thinkingMode: 'auto', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-flash' }), true);
  assert.equal(shouldDisableThinking({ thinkingMode: 'auto', baseUrl: 'https://proxy.example/v1', model: 'deepseek-chat' }), true);
  assert.equal(shouldDisableThinking({ thinkingMode: 'auto', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' }), false);
  assert.equal(shouldDisableThinking({ thinkingMode: 'disabled', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' }), true);
  assert.equal(shouldDisableThinking({ thinkingMode: 'enabled', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-flash' }), false);

  const snapshot = sampleSnapshot();
  const bodies = [];
  await enrichSnapshot({
    snapshot,
    apiKey: 'test-key',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-flash',
    maxItems: 1,
    maxTokens: 0,
    fetchImpl: async (_url, init) => {
      bodies.push(JSON.parse(init.body));
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ locales: { 'zh-CN': { title: 't', summary: 's' } }, entities: [] }) } }],
        usage: {
          prompt_tokens: 400,
          completion_tokens: 300,
          completion_tokens_details: { reasoning_tokens: 50 },
        },
      });
    },
  });
  assert.equal(bodies.length, 1);
  assert.deepEqual(bodies[0].thinking, { type: 'disabled' });
  assert.equal(Object.hasOwn(bodies[0], 'max_tokens'), false);
  assert.ok(buildSystemPrompt(['zh-CN']).includes('"zh-CN"'));
});

test('negative failure cache cools down repeated errors per model and aborts cleanly on 401/402/429', async () => {
  const snapshot = sampleSnapshot();
  const now = Date.parse('2026-12-09T12:00:00.000Z');
  let calls = 0;

  // Run 1: tdesign-1 returns 500, ai-english returns invalid JSON, nasa-1 succeeds.
  const run1 = await enrichSnapshot({
    snapshot,
    apiKey: 'test-key',
    model: 'model-a',
    mode: 'translate',
    concurrency: 1,
    now,
    fetchImpl: async (_url, init) => {
      calls++;
      const id = JSON.parse(JSON.parse(init.body).messages[1].content).id;
      if (id === 'tdesign-1') return new Response('err', { status: 500 });
      if (id === 'ai-english') return Response.json({ choices: [{ message: { content: 'bad json' } }] });
      return modelResponse({ locales: { en: { title: 'NASA ok' } }, entities: [] });
    },
  });
  assert.equal(calls, 3);
  assert.equal(run1.stats.failed, 2);
  assert.equal(run1.stats.enriched, 1);
  assert.deepEqual(run1.stats.failureReasons, { 'HTTP 500': 1, 'Invalid JSON': 1 });
  assert.equal(Object.keys(run1.cache.failures).length, 2);

  // Run 2 within 24h with same model: both failed items cooledDown, zero API calls.
  let run2Calls = 0;
  const run2 = await enrichSnapshot({
    snapshot: run1.snapshot,
    cache: run1.cache,
    apiKey: 'test-key',
    model: 'model-a',
    mode: 'translate',
    now: now + 60 * 60 * 1000,
    fetchImpl: async () => {
      run2Calls++;
      return modelResponse({ locales: { en: { title: 'ok' } }, entities: [] });
    },
  });
  assert.equal(run2Calls, 0);
  assert.equal(run2.stats.cooledDown, 2);

  // Run 3 with a different model retries immediately!
  let run3Calls = 0;
  const run3 = await enrichSnapshot({
    snapshot: run1.snapshot,
    cache: run1.cache,
    apiKey: 'test-key',
    model: 'model-b',
    mode: 'translate',
    now: now + 60 * 60 * 1000,
    fetchImpl: async () => {
      run3Calls++;
      return modelResponse({ locales: { en: { title: 'ok' } }, entities: [] });
    },
  });
  assert.equal(run3Calls, 2);
  assert.equal(run3.stats.enriched, 2);

  // 401/402/403 aborts remaining calls and does NOT write to failure cache; 429 also skips failure cache.
  let authCalls = 0;
  const authRun = await enrichSnapshot({
    snapshot,
    apiKey: 'bad-key',
    model: 'model-a',
    mode: 'translate',
    concurrency: 1,
    now,
    fetchImpl: async () => {
      authCalls++;
      return new Response('Unauthorized', { status: 401 });
    },
  });
  assert.equal(authCalls, 1);
  assert.equal(authRun.stats.failed, 1);
  assert.equal(authRun.stats.skipped, 2);
  assert.deepEqual(authRun.cache.failures, {});

  let rateCalls = 0;
  const rateRun = await enrichSnapshot({
    snapshot,
    apiKey: 'test-key',
    model: 'model-a',
    mode: 'translate',
    concurrency: 1,
    now,
    fetchImpl: async () => {
      rateCalls++;
      return new Response('Rate limited', { status: 429 });
    },
  });
  assert.equal(rateCalls, 3);
  assert.equal(rateRun.stats.failed, 3);
  assert.deepEqual(rateRun.cache.failures, {});
});

test('CLI --cache-only and LLM_ENABLED=false apply cached entries without API calls', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'atlas-llm-cache-only-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const snapshot = sampleSnapshot();
  const snapshotPath = path.join(dir, 'snapshot.json');
  const cachePath = path.join(dir, 'cache.json');
  await writeFile(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');

  // Without cache file, --cache-only exits 0 and skips cleanly.
  const noCacheRes = await new Promise(resolve => {
    execFile(
      process.execPath,
      [path.join(project, 'scripts/enrich-llm.mjs'), '--cache-only', '--snapshot', snapshotPath, '--cache', cachePath],
      { env: { ...process.env, LLM_API_KEY: 'should-not-be-used' }, timeout: 10_000 },
      (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr }),
    );
  });
  assert.equal(noCacheRes.code, 0, noCacheRes.stderr);
  assert.match(noCacheRes.stdout, /skipped: cache-only and no cache file/);

  // With cache file present, --cache-only applies cached entry and leaves cache untouched.
  const key = cacheKeyForEvent(snapshot.events[0]);
  await writeFile(
    cachePath,
    JSON.stringify({
      schemaVersion: 1,
      entries: {
        [key]: {
          locales: { 'zh-CN': { title: '缓存标题', summary: '缓存摘要。' } },
          entities: [],
          updatedAt: '2026-12-09T10:00:00.000Z',
        },
      },
    }),
    'utf8',
  );

  const cacheHitRes = await new Promise(resolve => {
    execFile(
      process.execPath,
      [path.join(project, 'scripts/enrich-llm.mjs'), '--cache-only', '--snapshot', snapshotPath, '--cache', cachePath],
      { env: { ...process.env, LLM_API_KEY: 'should-not-be-used' }, timeout: 10_000 },
      (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr }),
    );
  });
  assert.equal(cacheHitRes.code, 0, cacheHitRes.stderr);
  assert.match(cacheHitRes.stdout, /mode=cache-only/);
  assert.match(cacheHitRes.stdout, /cacheHits=1/);
  assert.match(cacheHitRes.stdout, /enriched=0/);
  const updatedSnapshot = JSON.parse(await readFile(snapshotPath, 'utf8'));
  assert.equal(updatedSnapshot.events[0].i18n['zh-CN'].title, '缓存标题');

  // LLM_ENABLED=false pauses live calls even with API key set.
  const disabledRes = await new Promise(resolve => {
    execFile(
      process.execPath,
      [path.join(project, 'scripts/enrich-llm.mjs'), '--snapshot', snapshotPath, '--cache', path.join(dir, 'missing-cache.json')],
      { env: { ...process.env, LLM_API_KEY: 'test-key', LLM_ENABLED: 'false' }, timeout: 10_000 },
      (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr }),
    );
  });
  assert.equal(disabledRes.code, 0, disabledRes.stderr);
  assert.match(disabledRes.stdout, /skipped: LLM_ENABLED=false/);
});

test('default backfill mode queries only empty-summary items in zh-CN with max_tokens=600 and reuses cached translations', async () => {
  const snapshot = sampleSnapshot();
  const cachedKeyForAi = cacheKeyForEvent(snapshot.events[1]);
  const cache = {
    entries: {
      [cachedKeyForAi]: {
        locales: { 'zh-CN': { title: '缓存中文标题', summary: '缓存中文摘要。' } },
        entities: [],
        updatedAt: '2026-12-09T10:00:00.000Z',
      },
    },
  };

  const requests = [];
  const result = await enrichSnapshot({
    snapshot,
    cache,
    apiKey: 'test-key',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-flash',
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      const id = JSON.parse(body.messages[1].content).id;
      requests.push({ id, body });
      return modelResponse({
        locales: { 'zh-CN': { title: 'TDesign Vue 1.17.1', summary: 'TDesign Vue 发布 1.17.1。' } },
        entities: [],
      });
    },
  });

  // Only tdesign-1 has an empty summary; ai-english (cached) and nasa-1 (uncached, has summary) must not call API.
  assert.deepEqual(requests.map(r => r.id), ['tdesign-1']);
  assert.equal(requests[0].body.max_tokens, 600);
  assert.deepEqual(requests[0].body.thinking, { type: 'disabled' });
  assert.ok(requests[0].body.messages[0].content.includes('"zh-CN"'));
  assert.equal(requests[0].body.messages[0].content.includes('"en"'), false);

  assert.equal(result.stats.eligible, 1);
  assert.equal(result.stats.skippedHasSummary, 1);
  assert.equal(result.stats.cacheHits, 1);
  assert.equal(result.stats.enriched, 1);
  assert.equal(result.snapshot.events[0].summary, 'TDesign Vue 发布 1.17.1。');
  assert.equal(result.snapshot.events[0].summaryMode, 'ai');
  assert.equal(result.snapshot.events[1].i18n['zh-CN'].title, '缓存中文标题');
});
