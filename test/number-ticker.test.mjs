import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { transformSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const tickerUrl = new URL('../src/NumberTicker.tsx', import.meta.url);
const hook = registerHooks({
  load(url, context, nextLoad) {
    if (url !== tickerUrl.href) return nextLoad(url, context);
    const { code } = transformSync(readFileSync(tickerUrl, 'utf8'), { loader: 'tsx', jsx: 'automatic' });
    return { format: 'module', source: code, shortCircuit: true };
  },
});
const { NumberTicker, interpolateTickerValue } = await import(tickerUrl.href).finally(() => hook.deregister());

test('ticker uses rounded ease-out cubic in both directions', () => {
  for (const [from, to, quarter, midpoint] of [[12, 249, 149, 219], [249, 12, 112, 42]]) {
    assert.deepEqual(interpolateTickerValue(from, to, -1, 240), { value: from, done: false });
    assert.deepEqual(interpolateTickerValue(from, to, 0, 240), { value: from, done: false });
    assert.deepEqual(interpolateTickerValue(from, to, 60, 240), { value: quarter, done: false });
    assert.deepEqual(interpolateTickerValue(from, to, 120, 240), { value: midpoint, done: false });
    assert.deepEqual(interpolateTickerValue(from, to, 240, 240), { value: to, done: true });
    assert.deepEqual(interpolateTickerValue(from, to, 300, 240), { value: to, done: true });
  }
  assert.deepEqual(interpolateTickerValue(12, 249, 180, 360), { value: 219, done: false });
  assert.deepEqual(interpolateTickerValue(12, 249, 360, 360), { value: 249, done: true });
});

test('ticker safely completes with invalid timing or endpoints', () => {
  for (const duration of [0, -20, NaN, Infinity]) {
    assert.deepEqual(interpolateTickerValue(12, 249, 0, duration), { value: 249, done: true });
  }
  for (const elapsed of [NaN, Infinity, -Infinity]) {
    assert.deepEqual(interpolateTickerValue(249, 12, elapsed, 240), { value: 12, done: true });
  }
  assert.deepEqual(interpolateTickerValue(Infinity, 12, 0, 240), { value: 12, done: true });
  assert.deepEqual(interpolateTickerValue(12, NaN, 0, 240), { value: 12, done: true });
  assert.deepEqual(interpolateTickerValue(NaN, Infinity, 0, 240), { value: 0, done: true });
});

test('first render shows the target immediately, padding only to the requested minimum', () => {
  const cases = [...Array.from({ length: 10 }, (_, value) => [value, `0${value}`]), [10, '10'], [249, '249']];
  for (const [value, digits] of cases) {
    const html = renderToStaticMarkup(createElement(NumberTicker, { value, minDigits: 2, widthDigits: 3, reducedMotion: false }));
    assert.ok(html.includes('style="inline-size:3ch"'));
    assert.ok(html.includes(`<span class="number-ticker-target">${digits}</span>`));
    assert.ok(html.includes(`<span aria-hidden="true">${digits}</span>`));
  }
});
