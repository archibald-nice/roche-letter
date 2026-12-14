import test from 'node:test';
import assert from 'node:assert/strict';
import {
  effectivePixelRatio,
  InteractionFrameBudget,
  SceneFrameBudget,
  FULL_DPR_CAP,
  FULL_PIXEL_BUDGET,
  LIGHT_DPR_CAP,
  LIGHT_PIXEL_BUDGET,
  MIN_PIXEL_RATIO,
} from '../src/scene/renderBudget.ts';

test('effectivePixelRatio caps large HiDPI displays to pixel budget', () => {
  const fullRatio = effectivePixelRatio(2560, 1440, 2, 'full');
  assert.equal(fullRatio, 1);
  assert.equal(Math.round(2560 * fullRatio) * Math.round(1440 * fullRatio), FULL_PIXEL_BUDGET);

  const lightRatio = effectivePixelRatio(2560, 1440, 2, 'light');
  assert.equal(lightRatio, 0.75);
  assert.equal(Math.round(2560 * lightRatio) * Math.round(1440 * lightRatio), LIGHT_PIXEL_BUDGET);
});

test('effectivePixelRatio preserves sharp DPR caps on compact and mobile viewports', () => {
  assert.equal(effectivePixelRatio(1280, 720, 2, 'full'), FULL_DPR_CAP);
  assert.equal(effectivePixelRatio(1280, 720, 2, 'light'), LIGHT_DPR_CAP);

  const laptopFull = effectivePixelRatio(1440, 900, 2, 'full');
  assert.ok(laptopFull <= FULL_DPR_CAP);
  assert.ok(Math.abs(laptopFull - Math.sqrt(FULL_PIXEL_BUDGET / (1440 * 900))) < 1e-12);
  assert.equal(effectivePixelRatio(1440, 900, 2, 'light'), LIGHT_DPR_CAP);

  assert.equal(effectivePixelRatio(375, 667, 3, 'full'), FULL_DPR_CAP);
  assert.equal(effectivePixelRatio(375, 667, 3, 'light'), LIGHT_DPR_CAP);
});

test('effectivePixelRatio never upscales above devicePixelRatio and respects min floor', () => {
  assert.equal(effectivePixelRatio(1920, 1080, 1, 'full'), 1);
  assert.equal(effectivePixelRatio(3840, 2160, 1, 'full'), MIN_PIXEL_RATIO);
});

test('effectivePixelRatio handles invalid or tiny inputs safely', () => {
  for (const badDpr of [0, -2, Number.NaN]) {
    const ratio = effectivePixelRatio(1920, 1080, badDpr, 'full');
    assert.ok(Number.isFinite(ratio));
    assert.ok(ratio > 0 && ratio <= 1);
  }

  assert.equal(effectivePixelRatio(1280, 720, 0.5, 'full'), 0.5);

  for (const [w, h] of [[0, 0], [-100, 500], [Number.NaN, Number.NaN]]) {
    const ratio = effectivePixelRatio(w, h, 2, 'full');
    assert.ok(Number.isFinite(ratio));
    assert.equal(ratio, FULL_DPR_CAP);
  }
});

test('sustained slow interaction downgrades, but ordinary frames and pauses do not', () => {
  const budget = new InteractionFrameBudget();
  for (let i = 0; i < 90; i++) assert.equal(budget.sample(17, true), false);
  budget.reset();
  for (let i = 0; i < 30; i++) assert.equal(budget.sample(50, false), false);
  for (let i = 0; i < 12; i++) assert.equal(budget.sample(50, true), false);
  assert.equal(budget.sample(900, true), false);
  for (let i = 0; i < 19; i++) assert.equal(budget.sample(50, true), false);
  assert.equal(budget.sample(50, true), true);
});

test('SceneFrameBudget detects sustained slow intro after warmup without false triggers', () => {
  const budget = new SceneFrameBudget();
  for (let i = 1; i <= 10; i++) {
    assert.equal(budget.sampleIntro(60, i * 40), false);
  }
  for (let i = 0; i < 18; i++) {
    assert.equal(budget.sampleIntro(55, 600 + i * 55), false);
  }
  assert.equal(budget.sampleIntro(55, 600 + 18 * 55), true);

  budget.reset();
  for (let i = 0; i < 60; i++) {
    assert.equal(budget.sampleIntro(17, 600 + i * 17), false);
  }
});

test('SceneFrameBudget detects sustained slow ambient spin while ignoring normal 30fps and wakeups', () => {
  const budget = new SceneFrameBudget();
  for (let i = 0; i < 120; i++) {
    assert.equal(budget.sampleAmbient(35, 1000 + i * 35), false);
  }
  budget.reset();
  for (let i = 0; i < 10; i++) {
    assert.equal(budget.sampleAmbient(70, i * 70), false);
  }
  assert.equal(budget.sampleAmbient(450, 2000), false);
  for (let i = 0; i < 42; i++) {
    assert.equal(budget.sampleAmbient(70, 1200 + i * 70), false);
  }
  assert.equal(budget.sampleAmbient(70, 4140), true);
});
