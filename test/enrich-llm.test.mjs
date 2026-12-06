import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSnapshot } from '../src/domain.ts';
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
        title: 'New inference kernel release',
        titleOriginal: 'New inference kernel release',
        summary: 'A technical note describing throughput benchmarks.',
        theme: 'ai',
        kind: '社区日报',
        publishedAt: '2026-12-02',
        occurredAt: null,
        locations: [],
        sources: [{ name: 'AI Digest', url: 'https://example.org/ai/1', publishedAt: '2026-12-02' }],
        facts: [],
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
        summary: 'Agency press release text.',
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

test('parseModelJson extracts fenced JSON and rejects invalid payloads', () => {
  const parsed = parseModelJson('```json\n{"summary":"中文简报。","facts":["事实一","事实一","事实二"],"entities":["Anthropic","OpenAI"]}\n```');
  assert.deepEqual(parsed, {
    summary: '中文简报。',
    facts: ['事实一', '事实二'],
    entities: ['Anthropic', 'OpenAI'],
  });
  assert.equal(parseModelJson('not json at all'), null);
  assert.equal(parseModelJson('{"summary":""}'), null);
  assert.equal(parseModelJson('["array"]'), null);
});

test('isEnrichableEvent targets metadata, empty, or non-CJK summaries while preserving editorial and ai items', () => {
  const events = sampleSnapshot().events;
  assert.equal(isEnrichableEvent(events[0]), true);
  assert.equal(isEnrichableEvent(events[1]), true);
  assert.equal(isEnrichableEvent(events[2]), false);
  assert.equal(isEnrichableEvent({ ...events[0], summary: '已提炼', summaryMode: 'ai' }), false);
  assert.equal(isEnrichableEvent({ ...events[1], summary: '已有中文原文摘要，无需重复总结。', summaryMode: 'source' }), false);
});

test('CLI exits 0 and leaves snapshot untouched when LLM_API_KEY is unset', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'atlas-llm-skip-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const snapshotPath = path.join(dir, 'snapshot.json');
  const raw = `${JSON.stringify(sampleSnapshot(), null, 2)}\n`;
  await writeFile(snapshotPath, raw, 'utf8');

  const env = { ...process.env };
  delete env.LLM_API_KEY;
  const result = await new Promise(resolve => {
    execFile(
      process.execPath,
      [path.join(project, 'scripts/enrich-llm.mjs'), '--snapshot', snapshotPath, '--cache', path.join(dir, 'cache.json')],
      { env, timeout: 10_000 },
      (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr }),
    );
  });

  assert.equal(result.code, 0);
  assert.match(result.stdout, /skipped: LLM_API_KEY not set/);
  assert.equal(await readFile(snapshotPath, 'utf8'), raw);
});

test('enrichSnapshot summarizes eligible events, merges facts, gates entity geo through allowlist, and caches results', async () => {
  const snapshot = sampleSnapshot();
  let calls = 0;
  const mockFetch = async (_url, init) => {
    calls++;
    const body = JSON.parse(init.body);
    const input = JSON.parse(body.messages[1].content);
    if (input.id === 'tdesign-1') {
      return new Response(JSON.stringify({
        choices: [{
          message: {
            content: JSON.stringify({
              summary: 'TDesign Vue 于 2026-12-01 发布 1.17.1 版本更新，详情请见官方发布说明。',
              facts: ['已发布版本 1.17.1。', '发布日期为 2026-12-01。'],
              entities: ['Tencent'],
            }),
          },
        }],
      }), { status: 200 });
    }
    if (input.id === 'ai-english') {
      return new Response(JSON.stringify({
        choices: [{
          message: {
            content: JSON.stringify({
              summary: '团队公开新版推理内核与吞吐量评测笔记。',
              facts: ['公开了推理内核吞吐评测。'],
              entities: ['NVIDIA', 'Imaginary Hallucinated Corp'],
            }),
          },
        }],
      }), { status: 200 });
    }
    return new Response(JSON.stringify({
      choices: [{
        message: {
          content: JSON.stringify({
            summary: 'NASA 发布空间站例行简报。',
            facts: [],
            entities: ['SpaceX'],
          }),
        },
      }],
    }), { status: 200 });
  };

  const firstRun = await enrichSnapshot({
    snapshot,
    apiKey: 'test-key-not-secret',
    baseUrl: 'https://example.invalid/v1',
    model: 'mock-model',
    maxItems: 10,
    fetchImpl: mockFetch,
  });

  assert.equal(calls, 3);
  assert.equal(firstRun.stats.enriched, 3);
  assert.equal(firstRun.stats.cacheHits, 0);
  assert.equal(firstRun.snapshot.events[0].summaryMode, 'ai');
  assert.deepEqual(firstRun.snapshot.events[0].facts, ['已发布版本 1.17.1。', '发布日期为 2026-12-01。']);
  assert.equal(firstRun.snapshot.events[0].locations[0].label, '深圳市');
  assert.equal(firstRun.snapshot.events[0].locations[0].relation, 'subject');
  // Fictional entity is ignored; NVIDIA resolves deterministically to Santa Clara.
  assert.equal(firstRun.snapshot.events[1].locations.length, 1);
  assert.equal(firstRun.snapshot.events[1].locations[0].label, '圣克拉拉');
  // Editorial untouched.
  assert.equal(firstRun.snapshot.events[2].summaryMode, 'editorial');
  assert.equal(firstRun.snapshot.events[2].summary, 'Already edited by human.');
  // NASA retains empty locations without entity fallback injection.
  assert.deepEqual(firstRun.snapshot.events[3].locations, []);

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
      return new Response('Upstream error', { status: 500 });
    },
  });

  assert.equal(calls, 2);
  assert.equal(result.stats.enriched, 0);
  assert.equal(result.stats.failed, 2);
  assert.equal(result.stats.skipped, 1);
  assert.equal(result.snapshot.events[0].summaryMode, 'metadata');
  assert.equal(result.snapshot.events[0].summary, '');
});
