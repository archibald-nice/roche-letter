import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSnapshot } from '../src/domain.ts';

const capturedAt = '2026-11-17T12:00:00.000Z';
function snapshot() {
  return {
    schemaVersion: 1, generatedAt: capturedAt,
    sources: [{ id: 'source', name: 'Public source', url: 'https://example.org/feed', policyUrl: 'https://example.org/policy', rights: 'Fixture', status: 'ok', fetchedAt: capturedAt, count: 1, error: null }],
    events: [{ id: 'event', title: 'Fixture event', titleOriginal: 'Fixture event', summary: 'Fixture description', theme: 'earth', kind: 'Observation', publishedAt: capturedAt, occurredAt: capturedAt, locations: [{ lat: 35, lon: 120, label: 'Source coordinates', relation: 'event', precision: 'point', evidence: 'Fixture' }], sources: [{ name: 'Public source', url: 'https://example.org/event', publishedAt: capturedAt }], facts: [], sourceId: 'source', summaryMode: 'metadata' }],
  };
}

test('rejects unsafe or credential-bearing article links before importing', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,unsafe', 'http://example.org/event', 'https://user:private@example.org/event']) {
    const next = snapshot();
    next.events[0].sources[0].url = url;
    assert.throws(() => validateSnapshot(next), /HTTPS/);
  }
});

test('rejects prototype names as themes and numeric dates that parse ambiguously', () => {
  for (const theme of ['__proto__', 'constructor', 'toString']) {
    const next = snapshot(); next.events[0].theme = theme;
    assert.throws(() => validateSnapshot(next), /事件字段/);
  }
  const next = snapshot(); next.events[0].publishedAt = 0;
  assert.throws(() => validateSnapshot(next), /事件字段/);
});

test('rejects invalid geographic relationships and duplicate or dangling identities', () => {
  const badLocation = snapshot(); badLocation.events[0].locations[0].lat = 91;
  assert.throws(() => validateSnapshot(badLocation), /坐标越界/);
  const duplicate = snapshot(); duplicate.events.push(structuredClone(duplicate.events[0]));
  assert.throws(() => validateSnapshot(duplicate), /ID 重复/);
  const dangling = snapshot(); dangling.events[0].sourceId = 'missing';
  assert.throws(() => validateSnapshot(dangling), /不存在的信源/);
  const duplicateSource = snapshot(); duplicateSource.sources.push(structuredClone(duplicateSource.sources[0]));
  assert.throws(() => validateSnapshot(duplicateSource), /信源 ID 不能重复/);
});

test('rejects inconsistent source counts and invalid attempt timestamps', () => {
  const wrongCount = snapshot(); wrongCount.sources[0].count = 2;
  assert.throws(() => validateSnapshot(wrongCount), /数量与事件不一致/);
  const badAttempt = snapshot(); badAttempt.sources[0].attemptedAt = 'not a date';
  assert.throws(() => validateSnapshot(badAttempt), /尝试时间无效/);
});

test('matches security and earth boards cleanly across themes and tags', async () => {
  const { matchesBoard } = await import('../src/domain.ts');
  assert.equal(matchesBoard({ theme: 'security', tags: undefined }, 'security'), true);
  assert.equal(matchesBoard({ theme: 'ai', tags: ['security'] }, 'security'), true);
  assert.equal(matchesBoard({ theme: 'ai', tags: ['Security'] }, 'security'), true);
  assert.equal(matchesBoard({ theme: 'ai', tags: ['cybersecurity'] }, 'security'), false);
  assert.equal(matchesBoard({ theme: 'ai', tags: undefined }, 'security'), false);
  assert.equal(matchesBoard({ theme: 'earth', tags: undefined }, 'earth'), true);
  assert.equal(matchesBoard({ theme: 'economy', tags: undefined }, 'earth'), false);
  assert.equal(matchesBoard({ theme: 'earth', tags: undefined }, 'all'), true);
});

test('validates optional SecurityMetadata and rejects malformed fields or unknown keys', () => {
  const valid = snapshot();
  valid.events[0].theme = 'security';
  valid.events[0].security = {
    type: 'vulnerability',
    identifiers: ['CVE-2026-12345'],
    severity: 'critical',
    affectedProducts: ['ExampleOS'],
    exploitedInWild: true,
    evidenceLevel: 'official',
  };
  assert.doesNotThrow(() => validateSnapshot(valid));

  for (const bad of [
    null,
    [],
    { type: 'invalid', evidenceLevel: 'official' },
    { type: 'advisory', evidenceLevel: 'rumor' },
    { type: 'advisory', evidenceLevel: 'official', severity: 'extreme' },
    { type: 'advisory', evidenceLevel: 'official', exploitedInWild: 'yes' },
    { type: 'advisory', evidenceLevel: 'official', identifiers: Array(13).fill('CVE-2026-0001') },
    { type: 'advisory', evidenceLevel: 'official', unknownField: true },
  ]) {
    const next = snapshot();
    next.events[0].security = bad;
    assert.throws(() => validateSnapshot(next), /安全元数据/);
  }
});

test('validates optional EmbodiedMetadata and rejects malformed fields or unknown keys', () => {
  const valid = snapshot();
  valid.events[0].theme = 'ai';
  valid.events[0].embodied = {
    track: 'robot-model',
    organizations: ['MIT', 'Stanford'],
    platform: 'Humanoid',
    modality: ['vision', 'action'],
    evidenceLevel: 'paper',
  };
  assert.doesNotThrow(() => validateSnapshot(valid));

  for (const bad of [
    null,
    [],
    { track: 'invalid', evidenceLevel: 'paper' },
    { track: 'manipulation', evidenceLevel: 'rumor' },
    { track: 'hardware', evidenceLevel: 'official', organizations: Array(9).fill('Lab') },
    { track: 'hardware', evidenceLevel: 'official', unknownField: true },
  ]) {
    const next = snapshot();
    next.events[0].embodied = bad;
    assert.throws(() => validateSnapshot(next), /具身智能元数据/);
  }
});

test('accepts the expanded feed catalog and still rejects oversized snapshots', () => {
  const next = snapshot();
  const [sample] = next.sources;
  next.sources.push(...Array.from({ length: 51 }, (_, i) => ({
    ...sample, id: `source-${i}`, count: 0,
  })));
  assert.equal(validateSnapshot(next).sources.length, 52);
  next.sources.push({ ...sample, id: 'overflow', count: 0 });
  assert.throws(() => validateSnapshot(next), /最多支持 52 个信源/);
});

test('schema v1 accepts optional and partial translations for all five locales', () => {
  const next = snapshot();
  assert.equal(validateSnapshot(next).events[0].i18n, undefined);
  next.events[0].i18n = {
    'zh-CN': { title: '中文', facts: ['事实'] },
    en: { summary: 'English summary from structured facts', summaryMode: 'metadata' },
    ja: { title: '日本語' },
    es: {},
    de: { title: 'a'.repeat(400), summary: 'b'.repeat(500), facts: Array(6).fill('c'.repeat(240)) },
  };
  assert.deepEqual(validateSnapshot(next).events[0].i18n, next.events[0].i18n);
});

test('rejects unsupported locale keys and malformed localized content', () => {
  const next = snapshot();
  for (const i18n of [
    null, [], new Date(), 'en', { fr: {} }, { constructor: {} }, JSON.parse('{"__proto__":{}}'),
    { en: null }, { en: [] }, { en: new Date() }, { en: 'title' },
    { en: { title: 1 } }, { en: { title: 'x'.repeat(401) } },
    { en: { summary: null } }, { en: { summary: 'x'.repeat(501) } },
    { en: { summary: 'English summary', summaryMode: 'source' } },
    { en: { facts: 'fact' } }, { en: { facts: [false] } }, { en: { facts: Array(1) } },
    { en: { facts: ['x'.repeat(241)] } }, { en: { facts: Array(7).fill('x') } },
    { en: { location: 'Berlin' } },
  ]) {
    next.events[0].i18n = i18n;
    assert.throws(() => validateSnapshot(next), /多语言内容/);
  }
});
