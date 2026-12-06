import assert from 'node:assert/strict';
import test from 'node:test';
import {
  QUICK_SOURCE_INITIAL,
  QUICK_SOURCE_MAX,
  filterSourceOptions,
  nextQuickSourceLimit,
  selectQuickSources,
} from '../src/sourceFilter.ts';

function option(id, count, latestAt, name = id) {
  const source = Object.freeze({
    id, name, count,
    url: `https://example.org/${id}`,
    policyUrl: 'https://example.org/policy',
    rights: 'public', status: 'ok', fetchedAt: '2026-11-20', error: null,
  });
  return Object.freeze({ source, count, latestAt });
}

const ids = options => options.map(({ source }) => source.id);

test('quick sources default to ten and rank available dispatches by recency, count, and original order', () => {
  const options = Object.freeze([
    option('empty-older', 0, 90),
    option('tie-first', 3, 40),
    option('busy-old', 25, 20),
    option('fresh', 1, 70),
    option('empty-newest', 0, 100),
    option('same-date-busier', 6, 40),
    option('tie-second', 3, 40),
    option('same-date-fewer', 2, 40),
    option('older', 2, 22),
    option('oldest', 1, 1),
    option('middle', 1, 35),
    option('empty-undated', 0, 0),
  ]);

  assert.deepEqual(ids(selectQuickSources(options, new Set())), [
    'fresh', 'same-date-busier', 'tie-first', 'tie-second', 'same-date-fewer',
    'middle', 'older', 'busy-old', 'oldest', 'empty-newest',
  ]);
  assert.deepEqual(ids(options), [
    'empty-older', 'tie-first', 'busy-old', 'fresh', 'empty-newest', 'same-date-busier',
    'tie-second', 'same-date-fewer', 'older', 'oldest', 'middle', 'empty-undated',
  ]);
  assert.deepEqual(selectQuickSources(options, new Set(), -1), []);
  assert.deepEqual(selectQuickSources([], new Set(['fresh'])), []);
});

test('selected sources keep their slots, including zero-count sources and selections over the limit', () => {
  const options = Object.freeze([
    option('tie-first', 4, 3),
    option('outside-window', 0, 0),
    option('available', 20, 15),
    option('same-date-fewer', 1, 3),
    option('tie-second', 4, 3),
    option('recent-selection', 0, 6),
    option('outside-window', 0, 0),
  ]);
  const selected = new Set(['outside-window', 'tie-second', 'same-date-fewer', 'recent-selection', 'tie-first']);
  const selectedOrder = ['recent-selection', 'tie-first', 'tie-second', 'same-date-fewer', 'outside-window'];
  assert.deepEqual(ids(selectQuickSources(options, selected, 6)), [...selectedOrder, 'available']);
  assert.deepEqual(ids(selectQuickSources(options, selected, 2)), selectedOrder);
  assert.deepEqual(ids(selectQuickSources(options, selected, 0)), selectedOrder);
  assert.deepEqual([...selected], ['outside-window', 'tie-second', 'same-date-fewer', 'recent-selection', 'tie-first']);

  const full = Array.from({ length: 12 }, (_, i) => option(`source-${i}`, 1, i));
  assert.deepEqual(ids(selectQuickSources(full, new Set(ids(full)))), ids([...full].reverse()));
});

test('source search matches IDs, raw names, and Chinese and English labels across locale boundaries', () => {
  const options = Object.freeze([
    option('quakes-week', 4, 5, 'USGS'),
    option('ca-accounts', 1, 4, '加拿大统计局 · 经济账户'),
    option('nsf-computing', 3, 2, 'U.S. National Science Foundation · Computing Awards'),
    option('arxiv-ai', 7, 1, 'arXiv 研究元数据'),
    option('custom-paper', 3, 2, 'Économie et données'),
  ]);
  assert.deepEqual(ids(filterSourceOptions(options, '  QUAKES-WEEK  ', 'zh-CN')), ['quakes-week']);
  assert.deepEqual(ids(filterSourceOptions(options, 'sTaTiStIcS accounts', 'ja')), ['ca-accounts']);
  assert.deepEqual(ids(filterSourceOptions(options, '美国国家科学基金会', 'es')), ['nsf-computing']);
  assert.deepEqual(ids(filterSourceOptions(options, 'ÉCONOMIE', 'de')), ['custom-paper']);
  assert.deepEqual(ids(filterSourceOptions(options, '  RESEARCH\t arxiv-ai\n元数据  ', 'en')), ['arxiv-ai']);
  assert.deepEqual(filterSourceOptions(options, 'USGS accounts', 'en'), []);
  assert.deepEqual(ids(filterSourceOptions(options, 'a', 'en')), ['quakes-week', 'ca-accounts', 'nsf-computing', 'arxiv-ai', 'custom-paper']);

  const unfiltered = filterSourceOptions(options, ' \t\n ', 'zh-CN');
  assert.notEqual(unfiltered, options);
  assert.deepEqual(unfiltered, options);
  unfiltered.reverse();
  assert.deepEqual(ids(options), ['quakes-week', 'ca-accounts', 'nsf-computing', 'arxiv-ai', 'custom-paper']);
});

test('progressive quick source limits step by +5 up to 30 and flag the Roche cap', () => {
  assert.equal(QUICK_SOURCE_INITIAL, 10);
  assert.equal(QUICK_SOURCE_MAX, 30);
  assert.deepEqual(nextQuickSourceLimit(10, 40), { nextLimit: 15, hitCap: false });
  assert.deepEqual(nextQuickSourceLimit(15, 40), { nextLimit: 20, hitCap: false });
  assert.deepEqual(nextQuickSourceLimit(20, 40), { nextLimit: 25, hitCap: false });
  assert.deepEqual(nextQuickSourceLimit(25, 40), { nextLimit: 30, hitCap: false });
  assert.deepEqual(nextQuickSourceLimit(30, 40), { nextLimit: 30, hitCap: true });
  assert.deepEqual(nextQuickSourceLimit(10, 12), { nextLimit: 12, hitCap: false });
  assert.deepEqual(nextQuickSourceLimit(12, 12), { nextLimit: 12, hitCap: true });
});
