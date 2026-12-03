import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectBrowserLocale,
  eventTitle,
  formatLocaleDate,
  kindLabel,
  LOCALE_OPTIONS,
  messages,
  SUPPORTED_LOCALES,
  themeLabel,
} from '../src/i18n.ts';
import { formatMarkdownBrief } from '../src/readingState.ts';
import { regionName } from '../src/regions.ts';

test('all 5 supported locales expose complete dictionaries, themes, kinds, and date formatting', () => {
  assert.deepEqual(SUPPORTED_LOCALES, ['zh-CN', 'en', 'ja', 'es', 'de']);
  assert.equal(LOCALE_OPTIONS.length, 5);
  for (const locale of SUPPORTED_LOCALES) {
    const t = messages[locale];
    assert.ok(t.meta.title.length > 0);
    assert.ok(t.chrome.boards.all.length > 0);
    assert.ok(t.marker.unlocated.length > 0);
    assert.ok(t.help.cloudAction.length > 0);
    assert.ok(themeLabel('ai', locale).length > 0);
    assert.ok(kindLabel('地震', locale).length > 0);
    assert.ok(formatLocaleDate('2026-11-24T12:00:00Z', locale).length > 0);
  }
});

test('browser locale detection and localized region/event formatting handle zh, en, ja, es, de cleanly', () => {
  assert.equal(detectBrowserLocale('ja-JP'), 'ja');
  assert.equal(detectBrowserLocale('es-419'), 'es');
  assert.equal(detectBrowserLocale('de-AT'), 'de');
  assert.equal(detectBrowserLocale('zh-Hans-CN'), 'zh-CN');
  assert.equal(detectBrowserLocale('fr-FR'), 'en');

  const sampleRegion = { id: 'DE', iso: 'DE', en: 'Germany', zh: '德国', aliases: [], focus: [51, 10], polygons: [] };
  assert.equal(regionName(sampleRegion, 'zh-CN'), '德国');
  assert.equal(regionName(sampleRegion, 'en'), 'Germany');
  assert.ok(regionName(sampleRegion, 'ja').length > 0);
  assert.ok(regionName(sampleRegion, 'es').length > 0);
  assert.ok(regionName(sampleRegion, 'de').length > 0);

  const sampleEvent = {
    id: 'ev-1',
    title: '中文标题',
    titleOriginal: 'Original English Title',
    summary: 'Source summary',
    theme: 'ai',
    kind: '研究预印本',
    publishedAt: '2026-11-24',
    occurredAt: null,
    locations: [],
    sources: [{ name: 'arXiv', url: 'https://arxiv.org/abs/2611.00001', publishedAt: '2026-11-24' }],
    facts: [],
    sourceId: 'arxiv',
    summaryMode: 'source',
  };
  assert.equal(eventTitle(sampleEvent, 'zh-CN'), '中文标题');
  for (const locale of ['en', 'ja', 'es', 'de']) {
    assert.equal(eventTitle(sampleEvent, locale), 'Original English Title');
    const md = formatMarkdownBrief([sampleEvent], { title: messages[locale].brief.title, generatedAt: '2026-11-24T00:00:00Z', locale });
    assert.match(md, /Original English Title/);
    assert.match(md, /中文标题/);
  }
});
