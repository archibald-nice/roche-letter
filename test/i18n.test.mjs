import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTENT_LANGUAGE_MODES,
  detectBrowserLocale,
  eventFacts,
  eventSummary,
  eventTitle,
  formatLocaleDate,
  getStoredContentLang,
  kindLabel,
  LOCALE_OPTIONS,
  messages,
  resolveTargetContentLocale,
  storeContentLang,
  SUPPORTED_LOCALES,
  themeLabel,
} from '../src/i18n.ts';
import { formatMarkdownBrief } from '../src/readingState.ts';
import { regionName } from '../src/regions.ts';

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
  facts: ['Source fact'],
  sourceId: 'arxiv',
  summaryMode: 'source',
};

const localizedEvent = {
  ...sampleEvent,
  i18n: {
    'zh-CN': { title: '本地化标题', summary: '中文摘要' },
    en: { title: ' English headline ', summary: ' English brief ', facts: ['English fact'] },
    ja: { title: ' 日本語の見出し ', summary: ' 日本語の要約 ', facts: ['日本語の事実'] },
    es: { title: ' ', summary: ' ', facts: [] },
  },
};

test('all 5 supported locales expose complete dictionaries, themes, kinds, and date formatting', () => {
  assert.deepEqual(SUPPORTED_LOCALES, ['zh-CN', 'en', 'ja', 'es', 'de']);
  assert.equal(LOCALE_OPTIONS.length, 5);
  for (const locale of SUPPORTED_LOCALES) {
    const t = messages[locale];
    assert.ok(t.meta.title.length > 0);
    assert.ok(t.locale.contentLangLabel.length > 0);
    assert.ok(t.reader.translationFallback.length > 0);
    assert.deepEqual(Object.keys(t.locale.contentLangModes), CONTENT_LANGUAGE_MODES);
    assert.ok(t.chrome.boards.all.length > 0);
    assert.ok(t.marker.unlocated.length > 0);
    assert.ok(t.help.cloudAction.length > 0);
    assert.ok(t.scene.hideChrome.length > 0);
    assert.ok(t.scene.showChrome.length > 0);
    assert.ok(t.studio.selfHostSteps.every(step => !/^\d+\.\s/.test(step)), `Duplicate step prefix in ${locale}`);
    assert.equal('texture' in t.footer, false, `Removed texture note should not remain in ${locale}`);
    assert.ok(themeLabel('ai', locale).length > 0);
    assert.ok(kindLabel('地震', locale).length > 0);
    assert.ok(formatLocaleDate('2026-11-24T12:00:00Z', locale).length > 0);
  }
});

test('Source Studio explains both connection modes in plain Chinese', () => {
  assert.doesNotMatch(messages['zh-CN'].studio.companionOff, /本地伴侣/);
  assert.doesNotMatch(messages['zh-CN'].studio.companionOn, /本地伴侣/);
});

test('browser locale detection and localized region/event formatting handle zh, en, ja, es, de cleanly', () => {
  assert.equal(messages['zh-CN'].reader.sources, '直达信源');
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

  assert.equal(eventTitle(sampleEvent, 'zh-CN'), '中文标题');
  for (const locale of ['en', 'ja', 'es', 'de']) {
    assert.equal(eventTitle(sampleEvent, locale), 'Original English Title');
    const md = formatMarkdownBrief([sampleEvent], { title: messages[locale].brief.title, generatedAt: '2026-11-24T00:00:00Z', locale });
    assert.match(md, /Original English Title/);
    assert.match(md, /中文标题/);
  }
});

test('Original preserves source fields even when localized content exists', () => {
  const event = { ...localizedEvent, summary: '  Source copy\nPreserved verbatim.  ' };
  assert.equal(resolveTargetContentLocale('ja', 'original'), null);
  assert.equal(eventTitle(event, 'zh-CN', 'original'), sampleEvent.title);
  assert.equal(eventTitle(event, 'ja', 'original'), sampleEvent.titleOriginal);
  assert.deepEqual(eventSummary(event, 'ja'), { text: event.summary, mode: 'source', lang: undefined, localized: false });
  assert.deepEqual(eventFacts(event, 'ja'), { items: sampleEvent.facts });
  assert.equal(eventTitle({ ...event, title: ' ' }, 'zh-CN'), sampleEvent.titleOriginal);
});

test('Match UI and English select translated fields independently of the interface copy', () => {
  assert.equal(resolveTargetContentLocale('ja', 'native'), 'ja');
  assert.equal(resolveTargetContentLocale('ja', 'en'), 'en');
  assert.equal(eventTitle(localizedEvent, 'ja', 'native'), '日本語の見出し');
  assert.equal(eventTitle(localizedEvent, 'zh-CN', 'native'), '本地化标题');
  assert.equal(eventTitle(localizedEvent, 'ja', 'en'), 'English headline');
  assert.deepEqual(eventSummary(localizedEvent, 'ja', 'native'), { text: '日本語の要約', mode: 'ai', lang: 'ja', localized: true });
  assert.deepEqual(eventSummary(localizedEvent, 'ja', 'en'), { text: 'English brief', mode: 'ai', lang: 'en', localized: true });
  assert.deepEqual(eventFacts(localizedEvent, 'ja', 'native'), { items: ['日本語の事実'], lang: 'ja' });
  assert.deepEqual(eventFacts(localizedEvent, 'ja', 'en'), { items: ['English fact'], lang: 'en' });
  assert.deepEqual(eventFacts(localizedEvent, 'zh-CN', 'native'), { items: sampleEvent.facts });
});

test('structured translations retain metadata provenance while missing facts fall back independently', () => {
  const event = {
    ...sampleEvent,
    summary: 'Available base summary',
    summaryMode: 'metadata',
    i18n: { en: { summary: 'Structured English summary', summaryMode: 'metadata' } },
  };
  assert.deepEqual(eventSummary(event, 'ja', 'en'), {
    text: 'Structured English summary', mode: 'metadata', lang: 'en', localized: true,
  });
  assert.deepEqual(eventFacts(event, 'ja', 'en'), { items: sampleEvent.facts });
});

test('missing translations fall back field by field with the original summary attribution', () => {
  assert.equal(eventTitle(sampleEvent, 'zh-CN', 'en'), sampleEvent.titleOriginal);
  assert.equal(eventTitle(localizedEvent, 'es', 'native'), sampleEvent.titleOriginal);
  assert.equal(eventTitle(localizedEvent, 'de', 'native'), sampleEvent.titleOriginal);
  assert.deepEqual(eventSummary(localizedEvent, 'es', 'native'), { text: sampleEvent.summary, mode: 'source', lang: undefined, localized: false });
  assert.deepEqual(eventFacts(localizedEvent, 'es', 'native'), { items: sampleEvent.facts });
  for (const mode of ['editorial', 'ai']) {
    const event = { ...sampleEvent, summary: '中文简报', summaryMode: mode };
    assert.deepEqual(eventSummary(event, 'de', 'native'), { text: '中文简报', mode, lang: 'zh-CN', localized: false });
  }
});

test('Markdown briefs use the active dispatch language and retain source attribution and date precision', () => {
  const options = { title: 'Brief', generatedAt: '2026-11-24T00:00:00Z', locale: 'ja' };
  const original = formatMarkdownBrief([localizedEvent], options);
  assert.match(original, /^## Original English Title$/m);
  assert.match(original, /Source summary/);
  const native = formatMarkdownBrief([localizedEvent], { ...options, contentLang: 'native' });
  assert.match(native, /^## 日本語の見出し$/m);
  assert.match(native, /日本語の要約/);
  assert.ok(native.includes(messages.ja.reader.summaryLabels.ai));
  assert.match(native, /Original English Title/);
  assert.match(native, /2026-11-24\n/);
  assert.match(native, /https:\/\/arxiv\.org\/abs\/2611\.00001/);
  assert.doesNotMatch(native, /Source summary|English brief/);
  const en = formatMarkdownBrief([localizedEvent], { ...options, contentLang: 'en' });
  assert.match(en, /^## English headline$/m);
  assert.match(en, /English brief/);
  const fallback = formatMarkdownBrief([sampleEvent], { ...options, locale: 'zh-CN', contentLang: 'en' });
  assert.match(fallback, /^## Original English Title$/m);
  assert.match(fallback, /Source summary/);
});

test('content language storage is safe in Node and defaults to Original', () => {
  assert.equal(getStoredContentLang(), 'original');
  assert.doesNotThrow(() => storeContentLang('en'));
  assert.equal(getStoredContentLang(), 'original');
});

test('all 5 locales share identical message schema, arity, and security theme/kind labels', () => {
  function compareShape(base, candidate, path, locale) {
    assert.equal(typeof candidate, typeof base, `Type mismatch at ${locale}.${path}`);
    if (typeof base === 'string') {
      assert.ok(candidate.length > 0, `Empty string at ${locale}.${path}`);
      return;
    }
    if (typeof base === 'function') {
      assert.equal(candidate.length, base.length, `Arity mismatch at ${locale}.${path}`);
      return;
    }
    if (Array.isArray(base)) {
      assert.ok(Array.isArray(candidate), `Expected array at ${locale}.${path}`);
      assert.equal(candidate.length, base.length, `Array length mismatch at ${locale}.${path}`);
      base.forEach((item, index) => compareShape(item, candidate[index], `${path}[${index}]`, locale));
      return;
    }
    if (base && typeof base === 'object') {
      const baseKeys = Object.keys(base).sort();
      const candKeys = Object.keys(candidate).sort();
      assert.deepEqual(candKeys, baseKeys, `Key mismatch at ${locale}.${path}`);
      for (const key of baseKeys) {
        compareShape(base[key], candidate[key], path ? `${path}.${key}` : key, locale);
      }
    }
  }

  for (const locale of SUPPORTED_LOCALES) {
    assert.ok(themeLabel('security', locale).length > 0);
    assert.ok(kindLabel('安全公告', locale).length > 0);
    if (locale !== 'zh-CN') compareShape(messages['zh-CN'], messages[locale], '', locale);
  }
});
