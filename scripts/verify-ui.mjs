import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);

function parseArgs(argv) {
  let filePath = path.join(root, 'dist/index.html');
  let softwareGl = process.env.ATLAS_VERIFY_SOFTWARE_GL === '1';
  let officialDemo = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--official-demo') {
      officialDemo = true;
    } else if (arg === '--software-gl') {
      softwareGl = true;
    } else if (arg === '--file') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('Missing path after --file.');
      }
      filePath = path.resolve(value);
      i += 1;
    } else if (arg === '-h' || arg === '--help') {
      console.log('Usage: node scripts/verify-ui.mjs [--file <path>] [--official-demo] [--software-gl]');
      process.exit(0);
    } else {
      throw new Error(`Unknown flag: ${arg}. Usage: node scripts/verify-ui.mjs [--file <path>] [--software-gl]`);
    }
  }

  return { filePath, softwareGl, officialDemo };
}

function loadPlaywright() {
  const candidates = [];

  for (const name of ['playwright', 'playwright-core']) {
    candidates.push(() => require(name));
  }

  try {
    const globalRoot = execFileSync('npm', ['root', '-g'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (globalRoot) {
      for (const name of ['playwright', 'playwright-core']) {
        candidates.push(() => require(path.join(globalRoot, name)));
      }
    }
  } catch {
    // Global npm root lookup is optional.
  }

  try {
    const binPath = execFileSync('which', ['playwright'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (binPath) {
      const realBin = fs.realpathSync(binPath);
      candidates.push(() => require(path.dirname(realBin)));
    }
  } catch {
    // PATH lookup is optional.
  }

  for (const loader of candidates) {
    try {
      const mod = loader();
      if (mod?.chromium) return mod;
    } catch {
      // Try next resolution candidate.
    }
  }

  throw new Error(
    'Playwright was not found locally or globally. Install it once with: npm i -g playwright && npx playwright install chromium',
  );
}

async function launchChromium(chromium, softwareGl) {
  const useMetal = process.platform === 'darwin' && !softwareGl;
  if (!useMetal) {
    return {
      browser: await chromium.launch({ headless: true, timeout: 5000 }),
      glMode: softwareGl ? 'software' : 'default',
    };
  }

  const browser = await chromium.launch({
    headless: true,
    timeout: 5000,
    ignoreDefaultArgs: ['--enable-unsafe-swiftshader'],
    args: ['--use-gl=angle', '--use-angle=metal'],
  });
  return { browser, glMode: 'metal' };
}

async function createOfflineContext(browser, options, errors, blockedRequests) {
  const context = await browser.newContext({
    ...options,
    // Keep the QA browser quiet by default; the render-budget case explicitly enables motion.
    reducedMotion: 'reduce',
  });
  context.setDefaultTimeout(5000);
  context.setDefaultNavigationTimeout(5000);
  await context.route(/^https?:\/\//i, route => {
    blockedRequests.push(route.request().url());
    return route.abort();
  });
  return {
    context,
    async openPage(label) {
      const page = await context.newPage();
      page.on('pageerror', err => errors.push(`${label} pageerror: ${err.message}`));
      page.on('console', msg => {
        if (msg.type() === 'error') errors.push(`${label} console.error: ${msg.text()}`);
      });
      return page;
    },
  };
}

async function findCanvasPoint(page, x, y) {
  const point = await page.evaluate(({ x, y }) => {
    for (const dx of [0, -40, 40, -80, 80]) {
      for (let dy = 0; dy <= 140; dy += 10) {
        if (document.elementFromPoint(x + dx, y + dy)?.matches('canvas[data-ready="true"]')) {
          return { x: x + dx, y: y + dy };
        }
      }
    }
    return null;
  }, { x, y });
  assert.ok(point, 'Expected exposed canvas near the center of the viewport');
  return point;
}

async function verifySceneControlsLayout(page, placement = 'top') {
  const result = await page.locator('.scene-effects').evaluate(group => {
    const frame = group.getBoundingClientRect();
    const topbar = document.querySelector('.topbar').getBoundingClientRect();
    const board = document.querySelector('.board-cluster').getBoundingClientRect();
    const noOverlap = [...document.querySelectorAll('.reader,.dispatch-rail.is-open,.onboarding-pill,.rail-toggle,.waitlist-satellite--floating,.waitlist-satellite--scene')]
      .filter(el => getComputedStyle(el).visibility !== 'hidden')
      .every(el => {
        const rect = el.getBoundingClientRect();
        return frame.top >= rect.bottom || frame.bottom <= rect.top || frame.left >= rect.right || frame.right <= rect.left;
      });
    const reset = document.querySelector('.bottom-interface .scene-reset').getBoundingClientRect();
    const layout = document.querySelector('.layout-toggle').getBoundingClientRect();
    const buttons = [...group.querySelectorAll('button')].map(button => {
      const { left, right, width, height } = button.getBoundingClientRect();
      return {
        name: button.getAttribute('aria-label'),
        fits: left >= 0 && right <= window.innerWidth && width >= 36 && height >= 36,
        iconOnly: !button.textContent.trim() && !!button.querySelector('.atlas-icon'),
      };
    });
    return {
      buttons,
      upperRight: frame.top >= Math.max(topbar.bottom, board.bottom) && frame.right > innerWidth / 2 && frame.bottom <= innerHeight / 2,
      lowerRight: frame.left >= layout.right && frame.right <= reset.left && frame.top > innerHeight / 2 && frame.bottom <= innerHeight,
      noOverlap,
      resetAtBottom: reset.top > innerHeight / 2,
    };
  });
  assert.ok((placement === 'top' ? result.upperRight : result.lowerRight) && result.noOverlap && result.resetAtBottom, JSON.stringify(result));
  assert.equal(result.buttons.length, 4);
  for (const button of result.buttons) assert.ok(button.name && button.fits && button.iconOnly, JSON.stringify(button));
}

async function verifyRenderBudget(browser, targetUrl, errors, blockedRequests) {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const session = await createOfflineContext(browser, { viewport, locale: 'en' }, errors, blockedRequests);
    const page = await session.openPage(`render-budget-${viewport.width}`);
    await page.addInitScript(() => {
      const diagnostics = window.__renderQa = { draws: 0, slow: false };
      for (const method of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        const draw = WebGL2RenderingContext.prototype[method];
        WebGL2RenderingContext.prototype[method] = function (...args) {
          diagnostics.draws++;
          return Reflect.apply(draw, this, args);
        };
      }
      // Simulate a sustained slow display cadence without CPU throttling or GPU stress.
      const raf = window.requestAnimationFrame.bind(window);
      const cancel = window.cancelAnimationFrame.bind(window);
      const delayed = new Map();
      let id = -1;
      window.requestAnimationFrame = callback => {
        if (!diagnostics.slow) return raf(callback);
        const key = id--;
        const start = performance.now();
        const step = now => {
          if (now - start < 45) delayed.set(key, raf(step));
          else {
            delayed.delete(key);
            callback(now);
          }
        };
        delayed.set(key, raf(step));
        return key;
      };
      window.cancelAnimationFrame = key => {
        if (key >= 0) cancel(key);
        else {
          cancel(delayed.get(key));
          delayed.delete(key);
        }
      };
    });
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    const canvas = page.locator('canvas[data-ready=true]');
    await canvas.waitFor();
    assert.equal(await canvas.getAttribute('data-quality'), 'full', 'Fresh visits must start in full quality');
    const pulse = page.getByRole('button', { name: 'Pulse', exact: true });
    const quality = page.getByRole('button', { name: 'Full quality', exact: true });
    const motion = page.getByRole('button', { name: 'Scene motion', exact: true });
    const spin = page.getByRole('button', { name: 'Globe spin', exact: true });
    const pressed = () => Promise.all([pulse, quality, motion, spin].map(button => button.getAttribute('aria-pressed')));
    const waitUntilIdle = () => page.waitForSelector('canvas[data-rendering]', { state: 'detached' });
    assert.deepEqual(await pressed(), ['true', 'true', 'false', 'false'], 'System reduced motion must not lower image quality or start spin');
    assert.equal(await page.locator('.view-caption').count(), 0, 'The fixed view caption must not render');
    const captureIdle = () => page.evaluate(async () => {
      const before = window.__renderQa.draws;
      await new Promise(resolve => setTimeout(resolve, 350));
      return window.__renderQa.draws - before;
    });
    if (viewport.width === 1440) {
      await pulse.hover();
      await page.getByRole('tooltip').waitFor();
      assert.match(await page.getByRole('tooltip').textContent(), /^Disable Pulse/);
    }
    await pulse.click();
    assert.deepEqual(await pressed(), ['false', 'false', 'false', 'false']);
    await page.waitForSelector('canvas[data-quality=light]', { state: 'attached' });
    await waitUntilIdle();
    assert.equal(await captureIdle(), 0, 'Turning Pulse off should stop idle draws');
    await pulse.click();
    assert.deepEqual(await pressed(), ['true', 'true', 'true', 'true']);
    await page.waitForSelector('canvas[data-quality=full]', { state: 'attached' });
    const markerTransforms = () => [...document.querySelectorAll('.atlas-marker')].map(marker => marker.style.transform);
    const initial = await page.evaluate(markerTransforms);
    await page.waitForFunction(positions => [...document.querySelectorAll('.atlas-marker')]
      .some((marker, index) => positions[index] && marker.style.transform !== positions[index]), initial);
    assert.ok(await captureIdle() > 0, 'Ambient spin should redraw the globe');
    await spin.click();
    assert.deepEqual(await pressed(), ['true', 'true', 'true', 'false']);
    await motion.click();
    assert.deepEqual(await pressed(), ['true', 'true', 'false', 'false']);
    await spin.click();
    assert.deepEqual(await pressed(), ['true', 'true', 'true', 'true'], 'Explicitly enabling spin must also re-enable motion');
    await spin.click();
    assert.deepEqual(await pressed(), ['true', 'true', 'true', 'false']);
    await waitUntilIdle();
    const idleDraws = await captureIdle();
    assert.equal(idleDraws, 0, `Idle ${viewport.width}px full-quality globe should not submit WebGL draws`);
    const before = await page.evaluate(() => window.__renderQa.draws);
    const point = await findCanvasPoint(page, Math.round(viewport.width * 0.46), Math.round(viewport.height * 0.42));
    await page.mouse.move(point.x, point.y);
    await page.mouse.wheel(0, -55);
    await page.waitForFunction(count => window.__renderQa.draws > count, before);
    await page.waitForSelector('canvas[data-rendering]', { state: 'detached' });
    const driveSlowInteraction = () => canvas.evaluate(async el => {
      window.__renderQa.slow = true;
      try {
        for (let n = 0; n < 28; n++) {
          el.dispatchEvent(new WheelEvent('wheel', { deltaY: n % 2 ? -18 : 18, cancelable: true }));
          await new Promise(resolve => setTimeout(resolve, 60));
        }
      } finally {
        window.__renderQa.slow = false;
      }
    });
    await driveSlowInteraction();
    const notice = page.locator('.render-quality-notice');
    await notice.waitFor();
    assert.equal(await canvas.getAttribute('data-quality'), 'light');
    assert.equal(await notice.getByRole('button', { name: 'Restore full quality' }).count(), 0, 'Bubble must not include restore button');
    const closeBtn = notice.locator('.pulse-bubble-close');
    const closeBox = await closeBtn.boundingBox();
    assert.ok(closeBox && closeBox.width >= 36 && closeBox.height >= 36 && closeBox.x >= 0 && closeBox.x + closeBox.width <= viewport.width);
    const bubbleLayout = await page.evaluate(() => {
      const bubble = document.querySelector('.render-quality-notice');
      const pulseEl = document.querySelector('.scene-pulse');
      if (!bubble || !pulseEl) return null;
      const b = bubble.getBoundingClientRect();
      const p = pulseEl.getBoundingClientRect();
      const blockers = [...document.querySelectorAll('.topbar,.scene-effects,.waitlist-satellite,.bottom-interface,.rail-dock[data-open=true] .dispatch-rail,.onboarding-pill')]
        .filter(el => getComputedStyle(el).visibility !== 'hidden')
        .map(el => el.getBoundingClientRect());
      const noOverlap = blockers.every(r => b.right <= r.left + 0.5 || b.left >= r.right - 0.5 || b.bottom <= r.top + 0.5 || b.top >= r.bottom - 0.5);
      const hasCrtKeyframe = [...document.styleSheets].some(sheet => {
        try {
          return [...sheet.cssRules].some(rule => rule.name === 'pulse-bubble-crt-off');
        } catch {
          return false;
        }
      });
      return {
        inBounds: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight,
        leftOfPulse: b.right <= p.left && Math.abs((b.top + b.height / 2) - (p.top + p.height / 2)) <= 8,
        abovePulse: b.bottom <= p.top,
        noOverlap,
        hasCrtKeyframe,
      };
    });
    assert.ok(bubbleLayout && bubbleLayout.inBounds && bubbleLayout.noOverlap && bubbleLayout.hasCrtKeyframe, JSON.stringify(bubbleLayout));
    assert.ok(viewport.width === 1440 ? bubbleLayout.leftOfPulse : bubbleLayout.abovePulse, JSON.stringify(bubbleLayout));
    await closeBtn.click();
    await notice.waitFor({ state: 'detached' });
    assert.equal(await canvas.getAttribute('data-quality'), 'light');
    await quality.click();
    await page.waitForSelector('canvas[data-quality=full]', { state: 'attached' });
    await driveSlowInteraction();
    assert.equal(await canvas.getAttribute('data-quality'), 'full', 'Restoring full quality must prevent repeated automatic downgrades');
    assert.equal(await notice.count(), 0);
    await quality.click();
    await page.waitForSelector('canvas[data-quality=light]', { state: 'attached' });
    assert.deepEqual(await pressed(), ['true', 'false', 'true', 'false']);
    await quality.click();
    await page.waitForSelector('canvas[data-quality=full]', { state: 'attached' });
    assert.deepEqual(await pressed(), ['true', 'true', 'true', 'false']);
    await spin.click();
    assert.equal(await spin.getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('j');
    const reader = page.locator('.reader');
    await reader.waitFor();
    await page.waitForSelector('canvas[data-rendering]', { state: 'detached' });
    const readingDraws = await captureIdle();
    assert.equal(readingDraws, 0);
    assert.equal(await reader.isVisible(), true);
    await page.keyboard.press('Escape');
    await reader.waitFor({ state: 'detached' });
    await page.waitForSelector('canvas[data-rendering="true"]', { state: 'attached' });
    if (viewport.width === 1440) {
      await page.locator('.sources-trigger').click();
      await page.locator('.modal--sources').waitFor({ state: 'visible' });
      await waitUntilIdle();
      assert.equal(await captureIdle(), 0, 'Modal dialog should pause background WebGL draws');
      await page.keyboard.press('Escape');
      await page.locator('.modal--sources').waitFor({ state: 'detached' });
      await page.waitForSelector('canvas[data-rendering="true"]', { state: 'attached' });

      await page.locator('.lang-hub-trigger').click();
      await page.locator('.lang-hub-popover').waitFor({ state: 'visible' });
      await page.waitForTimeout(150);
      assert.equal(await canvas.getAttribute('data-rendering'), 'true', 'Small popovers must not freeze the visible globe');
      await page.keyboard.press('Escape');
      await page.locator('.lang-hub-popover').waitFor({ state: 'detached' });

      const holdPoint = await findCanvasPoint(page, Math.round(viewport.width * 0.46), Math.round(viewport.height * 0.42));
      await page.mouse.move(holdPoint.x, holdPoint.y);
      await page.mouse.down();
      await page.waitForTimeout(350);
      assert.equal(await canvas.getAttribute('data-rendering'), 'true', 'Holding pointer still on globe must not stop render loop');
      await page.mouse.up();

      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const pulseWhileSpinning = await page.locator('.scene-pulse-ring').evaluate(el => {
        const s = getComputedStyle(el, '::before');
        return { name: s.animationName, state: s.animationPlayState };
      });
      assert.equal(pulseWhileSpinning.name, 'scene-pulse-flow');
      assert.equal(pulseWhileSpinning.state, 'running');
      await page.locator('.sources-trigger').click();
      await page.locator('.modal--sources').waitFor({ state: 'visible' });
      await waitUntilIdle();
      const pulseWhenPaused = await page.locator('.scene-pulse-ring').evaluate(
        el => getComputedStyle(el, '::before').animationPlayState,
      );
      assert.equal(pulseWhenPaused, 'paused', 'Pulse ring CSS animation must pause when rendering stops');
      await page.keyboard.press('Escape');
      await page.locator('.modal--sources').waitFor({ state: 'detached' });
    } else {
      await page.locator('.rail-toggle').click();
      await page.locator('.dispatch-rail.is-open').waitFor({ state: 'visible' });
      await waitUntilIdle();
      assert.equal(await captureIdle(), 0, 'Expanded mobile rail should pause occluded WebGL draws');
      await page.locator('.rail-toggle').click();
      await page.waitForSelector('canvas[data-rendering="true"]', { state: 'attached' });
    }
    console.log(`[verify:ui] ${viewport.width}×${viewport.height} full quality: ${idleDraws} idle / ${readingDraws} reading WebGL draw calls per 350ms`);
    await session.context.close();
  }
}

async function verifyGlobeDrag(page) {
  const markerPositions = () => page.evaluate(async () => {
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    return [...document.querySelectorAll('.atlas-marker')].map(marker => marker.style.transform);
  });
  const canvas = page.locator('canvas[data-ready="true"]');
  const { mouse } = page;
  const initial = await markerPositions();
  const start = await findCanvasPoint(page, 620, 260);
  await mouse.move(start.x, start.y);
  await mouse.down();
  await mouse.move(start.x + 100, start.y);
  const dragged = await markerPositions();
  assert.notDeepEqual(dragged, initial, 'Dragging should rotate the globe');

  // Simulate the canvas missing both notifications that normally end a drag.
  await page.evaluate(() => {
    for (const type of ['pointerup', 'lostpointercapture']) {
      window.addEventListener(type, event => event.stopPropagation(), { capture: true, once: true });
    }
  });
  await mouse.up();
  const restart = await findCanvasPoint(page, 820, 260);
  await mouse.move(restart.x, restart.y);
  assert.deepEqual(await markerPositions(), dragged, 'Hover after a missed release must not rotate the globe');

  await mouse.down();
  // Release capture during this move; Chromium delivers lostpointercapture before the next move.
  await canvas.evaluate(element => {
    element.addEventListener('pointermove', event => element.releasePointerCapture(event.pointerId), { once: true });
  });
  await mouse.move(restart.x - 100, restart.y);
  const beforeCaptureLoss = await markerPositions();
  assert.notDeepEqual(beforeCaptureLoss, dragged, 'The next drag should rotate without a reload');
  await mouse.move(restart.x - 200, restart.y);
  assert.deepEqual(await markerPositions(), beforeCaptureLoss, 'Losing pointer capture must end the drag even with the button held');
  await mouse.up();
}

async function verifySourceAnchor(trigger, dropdown) {
  const triggerBox = await trigger.boundingBox();
  const dropdownBox = await dropdown.boundingBox();
  assert.ok(triggerBox && dropdownBox, 'Source trigger and dropdown should both be visible');
  assert.equal(dropdownBox.x, triggerBox.x, 'Source dropdown should align with its trigger');
  assert.ok(Math.abs(dropdownBox.y - (triggerBox.y + triggerBox.height + 6)) < 1, 'Source dropdown should open directly below its trigger');
  return dropdownBox;
}

async function verifyDesktopSourceFilter(page) {
  const scope = page.locator('.source-scope--desktop');
  const quick = scope.locator('.source-scope-quick');
  const quickPills = quick.locator('button[data-quick-source]');
  const quickCount = await quickPills.count();
  assert.ok(quickCount >= 5 && quickCount <= 10, `Expected 5–10 quick source pills, got ${quickCount}`);
  const quickBox = await quick.boundingBox();
  const heroBox = await page.locator('.hero-copy').boundingBox();
  assert.ok(quickBox && heroBox && quickBox.y + quickBox.height <= heroBox.y, 'Quick source pills should fit above the desktop hero');
  assert.equal(await quick.evaluate(group => group.scrollHeight <= group.clientHeight), true, 'Desktop quick pills should fit without clipping at 1440×900');

  const moreBtn = quick.locator('button[data-source-more="true"]');
  if (await moreBtn.count()) {
    for (let step = 0; step < 6; step++) {
      if (await page.locator('.modal--roche-limit').count()) break;
      await moreBtn.click();
      const box = await quick.boundingBox();
      const hBox = await page.locator('.hero-copy').boundingBox();
      assert.ok(box && hBox && box.y + box.height <= hBox.y - 10, 'Expanded quick pills must never collide with hero-copy');
    }
    const rocheModal = page.locator('.modal--roche-limit');
    await rocheModal.waitFor();
    assert.match(await rocheModal.locator('.roche-limit-callout').textContent(), /洛希注意力极限|Roche Attention Limit/);
    await rocheModal.locator('.primary-button').click();
    assert.equal(await rocheModal.count(), 0, 'Confirming search action should close the Roche Limit modal');
    assert.equal(await scope.locator('.source-scope-body').getAttribute('data-open'), 'true', 'Roche Limit action should open the searchable dropdown');
    await page.keyboard.press('Escape');
    assert.equal(await scope.locator('.source-scope-body').getAttribute('data-open'), 'false');
    // Collapse back to initial Top 10 via second Load More click or reset check if expanded > 10.
    const currentQuick = await quickPills.count();
    assert.ok(currentQuick >= 10 && currentQuick <= 30, `Quick pills must respect <=30 cap, got ${currentQuick}`);
    await page.locator('.board-nav button').nth(1).click();
    await page.locator('.board-nav button').first().click();
  }

  const trigger = scope.locator('.source-scope-trigger');
  const allLabel = await trigger.textContent();
  const firstPill = quickPills.first();
  await firstPill.click();
  assert.equal(await firstPill.getAttribute('aria-pressed'), 'true');
  assert.match(await trigger.textContent(), /1/, 'The trigger should show one selected source');
  await firstPill.click();
  assert.equal(await firstPill.getAttribute('aria-pressed'), 'false');
  assert.equal(await trigger.textContent(), allLabel);

  const dropdown = scope.locator('.source-scope-body');
  const search = dropdown.locator('input[type="search"]');
  const options = dropdown.locator('.source-scope-options button');
  const all = dropdown.locator('.source-scope-all');
  await trigger.click();
  await verifySourceAnchor(trigger, dropdown);
  await page.waitForFunction(() => document.activeElement?.matches('.source-scope--desktop input[type="search"]'));
  assert.equal(await search.evaluate(el => getComputedStyle(el).outlineStyle), 'none', 'Search input must not draw an inner rectangular outline when focused');
  const fullCount = await options.count();
  await page.keyboard.type('USGS');
  const filteredCount = await options.count();
  assert.ok(filteredCount > 0 && filteredCount < fullCount, 'Typing in source search should narrow the option list');
  assert.equal(await all.isVisible(), false, 'The All sources row should be hidden during search');
  assert.equal(await trigger.textContent(), allLabel, 'Typing should leave the source selection alone');
  await search.dispatchEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true });
  assert.equal(await search.inputValue(), 'USGS', 'Escape during IME composition should leave the search query in place');

  await options.first().click();
  const selectedId = await options.first().getAttribute('data-source-id');
  assert.equal(await options.first().getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('Escape');
  assert.equal(await search.inputValue(), '');
  assert.equal(await dropdown.getAttribute('data-open'), 'true');
  assert.equal(await search.evaluate(input => input === document.activeElement), true);
  assert.equal(await dropdown.locator(`[data-source-id="${selectedId}"]`).getAttribute('aria-pressed'), 'true', 'Clearing search should keep the selected source');
  await page.keyboard.press('Escape');
  assert.equal(await dropdown.getAttribute('data-open'), 'false');
  assert.equal(await trigger.evaluate(button => button === document.activeElement), true);
  const selectedPill = quick.locator(`[data-quick-source="${selectedId}"]`);
  assert.equal(await selectedPill.getAttribute('aria-pressed'), 'true');

  await trigger.click();
  const quickIds = await quickPills.evaluateAll(buttons => buttons.map(button => button.dataset.quickSource));
  const optionIds = await options.evaluateAll(buttons => buttons.map(button => button.dataset.sourceId));
  const otherId = optionIds.find(id => !quickIds.includes(id)) ?? optionIds.find(id => id !== selectedId);
  assert.ok(otherId, 'Expected a second source to select');
  await search.fill(otherId);
  await dropdown.locator(`[data-source-id="${otherId}"]`).click();
  const outside = await findCanvasPoint(page, 720, 320);
  await page.mouse.click(outside.x, outside.y);
  assert.equal(await dropdown.getAttribute('data-open'), 'false', 'A canvas click should dismiss the dropdown');
  const promoted = quick.locator(`[data-quick-source="${otherId}"]`);
  assert.equal(await promoted.getAttribute('aria-pressed'), 'true', 'A selected source outside the initial top ten should get a quick pill');
  assert.equal(await quick.locator('button[aria-pressed="true"]').count(), 2, 'Searching for another source should keep the earlier selection');
  await promoted.click();
  assert.equal(await selectedPill.getAttribute('aria-pressed'), 'true', 'A quick pill should deselect only its own source');

  await trigger.click();
  await search.fill('no-matching-source-000');
  assert.equal(await dropdown.locator('.source-scope-empty').isVisible(), true);
  await dropdown.locator('.source-scope-status-reset').click();
  assert.equal(await trigger.textContent(), allLabel);
  assert.equal(await search.inputValue(), 'no-matching-source-000', 'Resetting selection should keep the search query');
  await dropdown.locator('.source-scope-search button').click();
  assert.equal(await search.inputValue(), '');
  await search.fill('USGS');
  await page.locator('.board-nav button').nth(1).click();
  await trigger.click();
  assert.equal(await search.inputValue(), '', 'Changing boards should clear source search');
  await page.locator('.board-nav button').first().click();

  await page.setViewportSize({ width: 1440, height: 760 });
  await verifySceneControlsLayout(page);
  const compactBox = await quick.boundingBox();
  const compactHeroBox = await page.locator('.hero-copy').boundingBox();
  assert.ok(compactBox && compactHeroBox && compactBox.height <= 74 && compactBox.y + compactBox.height <= compactHeroBox.y, 'Compact desktop pills should fit above the hero');
  assert.equal(await quick.evaluate(group => {
    const bottom = group.getBoundingClientRect().bottom;
    return [...group.children].every(pill => {
      const rect = pill.getBoundingClientRect();
      return rect.bottom <= bottom || rect.top >= bottom;
    });
  }), true, 'Compact desktop should show complete rows of pills');
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function verifyTopbarNoOverlap(page, label) {
  const issues = await page.evaluate(() => {
    const vw = window.innerWidth;
    const selectors = [
      '.brand',
      '.region-anchor-trigger',
      '.board-nav button',
      '.topbar-tools > *',
    ];
    const rects = [];
    for (const selector of selectors) {
      for (const el of document.querySelectorAll(selector)) {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        rects.push({
          desc: el.getAttribute('aria-label') || el.textContent?.trim() || el.className,
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
        });
      }
    }
    const problems = [];
    const anchor = document.querySelector('.region-anchor-trigger');
    const button = anchor.getBoundingClientRect();
    const pin = anchor.querySelector('svg').getBoundingClientRect();
    const label = anchor.querySelector('.region-anchor-label').getBoundingClientRect();
    const dx = (pin.left + (label.width ? label.right : pin.right) - button.left - button.right) / 2;
    const dy = (pin.top + pin.bottom - button.top - button.bottom) / 2;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) problems.push(`country anchor content offset: ${dx}, ${dy}`);
    if (button.width < 36 || button.height < 36) problems.push(`country anchor too small: ${button.width}×${button.height}`);
    for (const item of rects) {
      if (item.left < -1 || item.right > vw + 1) {
        problems.push(`out-of-bounds(${item.desc}: [${item.left.toFixed(1)}, ${item.right.toFixed(1)}] vs ${vw})`);
      }
    }
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        if (a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1) {
          problems.push(`overlap(${a.desc} <-> ${b.desc})`);
        }
      }
    }
    return problems;
  });
  assert.deepEqual(issues, [], `Topbar layout issues in ${label}: ${issues.join('; ')}`);
}

async function openStudio(page) {
  await page.locator('.observe-trigger').click();
  assert.equal(await page.locator('.observatory nav button').count(), 4);
  await page.locator('[data-tab=manage]').click();
  await page.waitForSelector('.studio-shell');
  assert.equal(await page.locator('dialog[open]').count(), 1);
}

async function verifyCatalogDelivery(browser, targetUrl, errors, blockedRequests) {
  const session = await createOfflineContext(browser, { viewport: { width: 375, height: 667 }, locale: 'en', hasTouch: true }, errors, blockedRequests);
  const page = await session.openPage('catalog-delivery');
  const catalog = JSON.parse(await fsp.readFile(path.join(root, 'presets/discoverable-catalog.json'), 'utf8'));
  const entry = catalog.find(item => item.theme === 'space' && item.direct);
  const edition = JSON.parse(await fsp.readFile(path.join(root, 'src/data/snapshot.json'), 'utf8'));
  const published = new Date(Date.parse(edition.generatedAt) + 10 * 86400000);
  await page.clock.setFixedTime(published);
  let requests = 0;
  await page.route(entry.url, async route => {
    requests++;
    assert.equal(route.request().headers().referer, undefined);
    assert.equal(route.request().headers().cookie, undefined);
    const body = '<rss version="2.0"><channel><item><title>Catalog QA</title><link>https://example.org/sky</link><pubDate>' + published.toUTCString() + '</pubDate><description>Excluded content</description></item></channel></rss>';
    await route.fulfill({ headers: { 'access-control-allow-origin': '*', 'content-type': 'application/rss+xml' }, body });
  });
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
  await page.locator('canvas[data-ready=true]').waitFor();
  const markers = page.locator('.atlas-marker');
  const initialCount = await markers.count();
  await page.locator('.observe-trigger').tap();
  await page.locator('[data-tab=inbox]').tap();
  assert.equal(requests, 0);
  await page.locator('.observe-check input').check();
  await page.locator('[data-topic=space]').tap();
  await page.locator('.letter-row').filter({ hasText: 'Catalog QA' }).tap();
  assert.equal(await markers.count(), initialCount);
  assert.doesNotMatch(await page.locator('.open-letter').innerText(), /Excluded content/);
  await page.locator('.letter-actions .observe-primary').tap();
  await page.locator('.observe-saved').waitFor();
  await page.waitForFunction(n => document.querySelectorAll('.atlas-marker').length === n + 1, initialCount);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('atlas-custom-sources-v1')));
  assert.equal(saved.configs[0].url, entry.url);
  assert.equal(saved.events[0].sourceId, saved.configs[0].id);
  assert.equal(saved.events[0].locations.length, 0);
  assert.equal(saved.events[0].summary, '');
  await page.locator('.observe-open').tap();
  assert.equal(await page.locator('.reader .source-link').getAttribute('href'), 'https://example.org/sky');
  await session.context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.observe-trigger').tap();
  await page.locator('[data-tab=inbox]').tap();
  await page.locator('.letter-row').filter({ hasText: 'Catalog QA' }).tap();
  assert.equal(await page.locator('.letter-evidence a').getAttribute('href'), 'https://example.org/sky');
  assert.equal(requests, 1);
  await session.context.close();
}

async function verifyFeedChecks(browser, targetUrl, errors, blockedRequests) {
  const session = await createOfflineContext(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'en' }, errors, blockedRequests);
  const page = await session.openPage('feed-checks');
  const url = 'https://example.org/observatory.xml';
  let body = '<html><head></head><body>Page without a feed</body></html>';
  let release;
  let hold;
  await page.route(url, async route => {
    if (hold) await hold;
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body });
  });
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
  await page.locator('.observe-trigger').tap();
  const input = page.locator('.observe-input input');
  const find = page.locator('.observe-input button');
  await input.fill('not a URL');
  await find.tap();
  assert.match(await page.locator('.observatory [role=alert]').textContent(), /HTTPS/);
  await input.fill(url);
  await find.tap();
  await page.getByText(/No supported feed/).waitFor();
  await page.locator('.observe-manual').tap();
  const feed = (title, day) => '<rss version="2.0"><channel><title>Orbit</title><item><title>' + title + '</title><link>https://example.org/' + day + '</link><pubDate>2026-01-0' + day + 'T03:20:00Z</pubDate></item></channel></rss>';
  body = feed('Orbit first', 1);
  await page.locator('.studio-form input[type=url]').fill(url);
  await page.locator('.studio-form button[type=submit]').tap();
  await page.locator('.studio-custom-list li').waitFor();
  await page.locator('[data-tab=find]').tap();
  await find.tap();
  await page.locator('.observe-settings .observe-check input').last().check();
  await page.locator('.observe-query').fill('Orbit');
  await page.locator('.observe-settings button.observe-primary').tap();
  await page.locator('.observe-saved').waitFor();
  await page.locator('[data-tab=follow]').tap();
  const check = page.locator('.observe-refresh');
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('atlas-custom-sources-v1')));
  const prior = await stored();
  hold = new Promise(resolve => { release = resolve; });
  const request = page.waitForRequest(url);
  await check.tap();
  await request;
  await page.getByText('Checking…', { exact: true }).waitFor();
  await check.tap();
  await page.getByText('Check now', { exact: true }).waitFor();
  release(); hold = undefined;
  assert.deepEqual(await stored(), prior, 'Cancellation must not record a check or erase the previous edition');
  body = '<rss><channel></channel></rss>';
  await check.tap();
  await page.locator('.watch-status').filter({ hasText: 'Check failed' }).waitFor();
  const failed = await stored();
  assert.ok(failed.configs[0].lastError && failed.configs[0].lastAttemptedAt);
  assert.deepEqual(failed.events, prior.events);
  body = feed('Orbit second', 2);
  await check.tap();
  await page.locator('.observe-watch .letter-evidence h3').filter({ hasText: 'Orbit second' }).waitFor();
  assert.equal((await stored()).configs[0].lastError, undefined);
  await page.locator('[data-tab=inbox]').tap();
  await page.locator('.letter-group[data-kind=update] .letter-row').tap();
  assert.doesNotMatch(await page.locator('.open-letter').innerText(), /T\d\d:\d\d:.*Z/);
  await page.locator('.observe-open').tap();
  assert.equal(await page.locator('#reader-title').textContent(), 'Orbit second');
  assert.equal(await page.locator('.reader .source-link').getAttribute('href'), 'https://example.org/2');
  await session.context.close();
}

async function verifyGroupedLetters(browser, targetUrl, errors, blockedRequests, viewport) {
  const session = await createOfflineContext(browser, { viewport, locale: 'en', hasTouch: true, isMobile: viewport.width < 760 }, errors, blockedRequests);
  const page = await session.openPage('grouped-letters');
  await page.addInitScript(() => {
    const url = 'https://example.org/orbit.xml';
    const publishedAt = '2026-01-01';
    const source = { id: 'custom-orbit', name: 'Orbit', url, policyUrl: url, rights: 'test', status: 'ok', fetchedAt: publishedAt, count: 3, error: null };
    const events = ['Normal', 'Discovery', 'Update'].map(title => ({
      id: 'custom-orbit-' + title, sourceId: source.id, title, titleOriginal: title, summary: 'Original', summaryMode: 'source',
      i18n: { en: { summary: 'Local summary', facts: ['Local fact'] } },
      theme: 'earth', kind: 'news', tags: ['orbit-qa'], publishedAt, occurredAt: '2026-01-01T12:32:00.000Z', facts: [],
      locations: [{ label: 'Orbit QA', lat: 14, lon: 68, relation: 'event', precision: 'point', evidence: 'Fixture' }],
      sources: [{ name: 'Orbit', url: 'https://example.org/' + title, publishedAt }],
    }));
    const configs = [{ id: source.id, url, name: source.name, theme: 'earth', tag: 'orbit-qa', format: 'feed', maxEvents: 15 }];
    localStorage.setItem('atlas-content-lang-v1', 'native');
    localStorage.setItem('atlas-custom-sources-v1', JSON.stringify({ configs, sources: [source], events }));
    const letters = events.slice(1).map(event => ({ id: event.id, kind: event.title.toLowerCase(), event, reason: 'earth', read: false, createdAt: publishedAt }));
    localStorage.setItem('roche-letters-v1', JSON.stringify({ letters }));
  });
  await page.goto(targetUrl + '#period=all&tag=orbit-qa', { waitUntil: 'domcontentloaded' });
  const marker = page.locator('.atlas-marker[data-letter=update][data-count="3"]');
  await marker.waitFor();
  const tooltip = await marker.getAttribute('data-tooltip');
  for (const name of [tooltip, await marker.getAttribute('aria-label')]) {
    assert.match(name, /Orbit QA/);
    assert.match(name, /3/);
    assert.match(name, /tracking update/i);
  }
  assert.equal(await page.locator('.observe-trigger b').textContent(), '!');
  if (viewport.width > 760) {
    await marker.hover();
    await page.locator('.orbital-preview .orbital-card').first().waitFor();
    assert.equal(await page.locator('.orbital-preview .orbital-card').count(), 3);
    assert.equal(await page.getByRole('tooltip').count(), 0);
    await marker.click();
    assert.equal(await page.locator('.orbital-preview').count(), 0);
  } else await marker.tap();
  const rail = page.locator('.dispatch-rail.is-open');
  await rail.locator('.return-link').waitFor();
  assert.equal(await rail.locator('.event-row').count(), 3);
  assert.equal(await rail.locator('.group-letter').count(), 2);
  assert.equal(await page.locator('.modal--observe').count(), 0);
  if (viewport.width > 760) {
    // Cross-state reversibility: eventGroup rail must not lock out orbital hover preview.
    await page.mouse.move(10, 10);
    await marker.hover();
    await page.locator('.orbital-preview .orbital-card').first().waitFor({ timeout: 2500 });
    assert.equal(await page.locator('.orbital-preview .orbital-card').count(), 3, 'Orbital preview must keep working while eventGroup rail is open');
    await page.mouse.move(10, 10);
    await page.waitForFunction(() => !document.querySelector('.orbital-preview'), { timeout: 2500 });
  }
  await rail.locator('.event-row').filter({ hasText: 'Normal' }).tap();
  assert.equal(await page.locator('#reader-title').textContent(), 'Normal');
  await page.keyboard.press('Escape');
  await rail.locator('.group-letter[data-letter=update]').tap();
  const opened = page.locator('.open-letter');
  await opened.waitFor();
  assert.equal(await opened.locator('.reader-summary[lang=en]').textContent(), 'Local summary');
  assert.equal(await opened.locator('.fact-list li').textContent(), 'Local fact');
  assert.equal(await opened.locator('time').first().textContent(), '2026-01-01');
  assert.doesNotMatch(await opened.innerText(), /T\d\d:\d\d:.*Z/);
  await page.locator('.observe-trigger[data-letter=discovery]').waitFor();
  assert.notEqual(await page.locator('.observe-trigger b').textContent(), '!');
  await page.waitForSelector('.atlas-marker[data-letter=discovery]', { state: 'attached' });
  await opened.locator('.observe-open').tap();
  assert.equal(await page.locator('.modal--observe').count(), 0);
  assert.equal(await page.locator('#reader-title').textContent(), 'Update');
  assert.equal(await page.locator('.reader .source-link').getAttribute('href'), 'https://example.org/Update');
  assert.match(await page.locator('.reader .geo-card').textContent(), /Orbit QA/);
  assert.match(page.url(), /tag=orbit-qa/);
  await session.context.close();
}

async function verifyModalNoOverflow(page, label) {
  const result = await page.evaluate(() => {
    const modal = document.querySelector('.modal');
    if (!modal) return { missing: true, issues: [] };
    const mRect = modal.getBoundingClientRect();
    const issues = [];
    if (modal.scrollWidth > modal.clientWidth + 1) {
      issues.push(`modal scrollWidth=${modal.scrollWidth} > clientWidth=${modal.clientWidth}`);
    }
    if (document.documentElement.scrollWidth > window.innerWidth) {
      issues.push(`doc scrollWidth=${document.documentElement.scrollWidth} > innerWidth=${window.innerWidth}`);
    }
    for (const el of modal.querySelectorAll('button, input, textarea, select, .studio-custom-list li, .observe-check, .studio-checkbox, .studio-opml-preview label, .observatory a')) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (modal.matches('.modal--observe') && !el.matches('input[type=checkbox],li') && (rect.width < 36 || rect.height < 36)) {
        issues.push('small target ' + el.outerHTML.slice(0, 75) + ': ' + rect.width + '×' + rect.height);
      }
      if (rect.left < mRect.left - 1 || rect.right > mRect.right + 1) {
        const name = el.getAttribute('aria-label') || el.textContent?.trim() || el.tagName;
        issues.push(`child-overflow(${name.slice(0, 32)}: [${rect.left.toFixed(1)}, ${rect.right.toFixed(1)}] vs [${mRect.left.toFixed(1)}, ${mRect.right.toFixed(1)}])`);
      }
    }
    return { missing: false, issues };
  });
  assert.equal(result.missing, false, `Expected modal to be open for ${label}`);
  assert.deepEqual(result.issues, [], `Modal overflow in ${label}: ${result.issues.join('; ')}`);
}

async function run() {
  const startedAt = Date.now();
  const { filePath, softwareGl, officialDemo } = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing target HTML (${filePath}). Run npm run build first.`);
  }

  const targetUrl = pathToFileURL(filePath).href;
  const { chromium } = loadPlaywright();
  const { browser, glMode } = await launchChromium(chromium, softwareGl);

  let closing = false;
  const shutdown = async code => {
    if (closing) return;
    closing = true;
    await browser.close().catch(() => {});
    process.exit(code);
  };
  const onSigInt = () => void shutdown(130);
  const onSigTerm = () => void shutdown(143);
  process.once('SIGINT', onSigInt);
  process.once('SIGTERM', onSigTerm);

  const errors = [];
  const blockedRequests = [];

  try {
    // 1. Desktop 1440x900 offline QA
    const desktop = await createOfflineContext(
      browser,
      { viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: 'zh-CN' },
      errors,
      blockedRequests,
    );
    const page = await desktop.openPage('desktop');

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.event-row');
    await page.waitForSelector('canvas[data-ready="true"]');
    assert.equal(await page.locator('.gpu-notice').count(), 0, 'WebGL2 scene should initialize cleanly without .gpu-notice');
    const canvasBox = await page.locator('canvas[data-ready="true"]').boundingBox();
    assert.ok(canvasBox && canvasBox.width > 100 && canvasBox.height > 100, 'WebGL2 canvas should render with non-zero size under reduced motion');
    assert.equal(await page.evaluate(() => document.getAnimations().filter(anim => anim.playState === 'running').length), 0, 'Reduced motion should keep zero running CSS animations at rest');
    assert.equal(await page.locator('.texture-note').count(), 0, 'Removed .texture-note should not render on desktop');
    assert.equal(await page.locator('.chrome-bookmark').count(), 1, 'Desktop should offer an edge bookmark');
    await verifyTopbarNoOverlap(page, 'desktop-zh-CN');
    assert.equal(await page.locator('.waitlist-link').count(), 0, 'Old topbar .waitlist-link should be replaced by WaitlistSatellite');

    // Desktop centered RegionAnchor orb ("锚定国家") straddling topbar divider while clear below board-nav
    const orbTrigger = page.locator('.region-anchor--divider .region-anchor-trigger');
    const orbBox = await orbTrigger.boundingBox();
    const topbarBox = await page.locator('.topbar').boundingBox();
    const boardNavBox = await page.locator('.board-nav').boundingBox();
    const anchorOnboardingBox = await page.locator('.onboarding-pill').boundingBox();
    assert.ok(orbBox && topbarBox && boardNavBox, 'Desktop divider anchor orb, topbar, and board-nav must be measurable');
    assert.ok(Math.abs((orbBox.x + orbBox.width / 2) - 720) < 40, 'Desktop country anchor orb should be horizontally centered');
    assert.ok(Math.abs((orbBox.y + orbBox.height / 2) - (topbarBox.y + topbarBox.height)) <= 4, 'Desktop country anchor orb should straddle topbar bottom divider');
    assert.ok(orbBox.y >= boardNavBox.y + boardNavBox.height + 8, `Desktop country anchor orb must stay clear below board-nav (orb.y=${orbBox.y}, nav.bottom=${boardNavBox.y + boardNavBox.height})`);
    assert.ok(Math.abs(orbBox.width - orbBox.height) <= 2, 'Desktop country anchor orb should be compact circular at rest');
    if (anchorOnboardingBox) {
      const noOnboardingOverlap = orbBox.x + orbBox.width <= anchorOnboardingBox.x || anchorOnboardingBox.x + anchorOnboardingBox.width <= orbBox.x
        || orbBox.y + orbBox.height <= anchorOnboardingBox.y || anchorOnboardingBox.y + anchorOnboardingBox.height <= orbBox.y;
      assert.ok(noOnboardingOverlap, 'Desktop anchor orb must not overlap onboarding pill');
    }
    assert.equal((await orbTrigger.locator('.region-anchor-label').textContent())?.trim(), '锚定国家');
    await orbTrigger.hover();
    const expandedBox = await orbTrigger.boundingBox();
    assert.ok(expandedBox && expandedBox.width > orbBox.width + 20, 'Hovering anchor orb should expand to show label');
    assert.ok(expandedBox.y >= boardNavBox.y + boardNavBox.height + 6, 'Expanded anchor orb must remain clear below board-nav');
    await verifyTopbarNoOverlap(page, 'desktop-anchor-expanded');
    await orbTrigger.click();
    await page.waitForSelector('.region-anchor--divider .region-anchor-panel');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.region-anchor--divider .region-anchor-panel').count(), 0, 'Escape should close desktop region anchor panel');
    assert.equal(await page.locator('.topbar-tools .waitlist-satellite-trigger').count(), 0, 'Desktop waitlist satellite should be outside .topbar-tools');
    assert.equal(await page.locator('.scene-controls .waitlist-satellite--scene .waitlist-satellite-trigger .atlas-icon--satellite').count(), Number(officialDemo), 'Only the official demo shows a desktop satellite beside .scene-effects');
    assert.equal(await page.locator('.lang-hub-trigger .atlas-icon--translateZh').count(), 1, 'LanguageHub trigger should render animated Chinese translate SVG');
    assert.equal(await orbTrigger.locator('.atlas-icon--pin').count(), 1, 'RegionAnchor trigger should render animated pin SVG');

    const langHubTrigger = page.locator('.lang-hub-trigger');
    await langHubTrigger.waitFor();
    await langHubTrigger.click();
    const langHubPopover = page.locator('.lang-hub-popover');
    await langHubPopover.waitFor();
    assert.equal(await langHubPopover.locator('.lang-hub-col').count(), 2, 'Expected 2-column LanguageHub popover');
    const langRadios = langHubPopover.locator('[role="radio"]');
    assert.equal(await langRadios.count(), 3, 'Expected 3 dispatch language radios inside LanguageHub');
    await langRadios.nth(1).click();
    assert.equal(await langRadios.nth(1).getAttribute('aria-checked'), 'true');
    await langRadios.nth(2).click();
    assert.equal(await langRadios.nth(2).getAttribute('aria-checked'), 'true');
    await langRadios.nth(0).click();
    assert.equal(await langRadios.nth(0).getAttribute('aria-checked'), 'true');
    await page.keyboard.press('Escape');
    assert.equal(await langHubPopover.count(), 0, 'Escape should close LanguageHub popover');

    assert.equal(await page.locator('.topbar-tools .snapshot-badge').count(), 0, 'Snapshot badge should move out of .topbar-tools');
    assert.equal(await page.locator('.footnote .snapshot-badge').count(), 1, 'Snapshot badge should render in .footnote');
    const observe = page.locator('.observe-trigger');
    await observe.click();
    if (officialDemo) {
      await page.waitForSelector('.observatory-demo-gate');
      assert.equal(await page.locator('.observatory form, .observatory input, .observatory select, .studio-form').count(), 0, 'Official demo Observatory must disable interactive forms');
      assert.equal(await page.locator('.observatory-demo-repo a[href="https://github.com/archibald-nice/roche-letter"]').count(), 1);
      await verifyModalNoOverflow(page, 'desktop-observatory-demo');
      await page.locator('.observatory-demo-gate .observe-primary').click();
      await page.waitForSelector('.waitlist-form input[type=email]');
      assert.equal(await page.locator('.modal--observe').count(), 0, 'Observatory waitlist button should close Observatory and open waitlist');
      await page.keyboard.press('Escape');
    } else {
      await page.locator('.observe-input input').fill('https://localhost/private');
      await page.locator('.observe-input button').click();
      await page.locator('.observatory [role=alert]').waitFor();
      await page.keyboard.press('Escape');
    }

    const globalNodesCount = Number(await page.locator('canvas[data-ready="true"]').getAttribute('data-global-nodes'));
    if (globalNodesCount >= 2) {
      const globalSpread = await page.evaluate(async () => {
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
        const xs = new Set();
        const ys = new Set();
        let diamonds = 0;
        let aimed = 0;
        for (const el of document.querySelectorAll('.atlas-marker[data-relation="global"]')) {
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
          if (el.querySelector('svg.orbit-diamond')) diamonds++;
          if (el.style.getPropertyValue('--orbit-aim')) aimed++;
          xs.add(Math.round(rect.left / 12));
          ys.add(Math.round(rect.top / 12));
        }
        return { spread: xs.size + ys.size, diamonds, aimed };
      });
      assert.ok(globalSpread.spread >= 2, 'Global orbital nodes should spread around the 360° orbit');
      assert.ok(globalSpread.diamonds >= 1 && globalSpread.aimed === globalSpread.diamonds, 'Visible global orbital nodes should render aimed SVG diamonds');
    }

    const satelliteTrigger = page.locator('.scene-controls .waitlist-satellite--scene .waitlist-satellite-trigger');
    assert.equal(await page.locator('.waitlist-satellite-trigger').count(), Number(officialDemo));
    if (officialDemo) {
      const satMetrics = await satelliteTrigger.evaluate(el => {
        const rect = el.getBoundingClientRect();
        const effects = document.querySelector('.scene-effects')?.getBoundingClientRect();
        return {
          width: rect.width,
          height: rect.height,
          x: rect.x,
          y: rect.y,
          borderRadius: getComputedStyle(el).borderRadius,
          gap: effects ? effects.x - (rect.x + rect.width) : null,
          yCenterDelta: effects ? Math.abs((rect.y + rect.height / 2) - (effects.y + effects.height / 2)) : null,
        };
      });
      assert.ok(satMetrics.width >= 44 && satMetrics.height >= 44 && Math.abs(satMetrics.width - satMetrics.height) <= 1, `Desktop Waitlist satellite trigger must be >= 44px square circle: ${JSON.stringify(satMetrics)}`);
      assert.equal(satMetrics.borderRadius, '50%', 'Desktop Waitlist satellite trigger must be circular');
      assert.ok(satMetrics.gap !== null && satMetrics.gap >= 8 && satMetrics.gap <= 20, `Desktop Waitlist satellite should sit cleanly left of .scene-effects: ${JSON.stringify(satMetrics)}`);
      assert.ok(satMetrics.yCenterDelta !== null && satMetrics.yCenterDelta <= 2, `Desktop Waitlist satellite should vertically align with .scene-effects: ${JSON.stringify(satMetrics)}`);
    }

    // Non-blocking onboarding micro-pill renders and dismisses cleanly.
    const onboarding = page.locator('.onboarding-pill');
    await onboarding.waitFor();
    const onboardingBox = await onboarding.boundingBox();
    const anchorOrbBox = await orbTrigger.boundingBox();
    assert.ok(onboardingBox && anchorOrbBox, 'Desktop onboarding pill and anchor orb should have bounding boxes');
    assert.ok(
      Math.abs((onboardingBox.x + onboardingBox.width / 2) - (anchorOrbBox.x + anchorOrbBox.width / 2)) <= 6,
      'Desktop onboarding pill should be horizontally centered under the anchor orb',
    );
    assert.ok(
      onboardingBox.y >= anchorOrbBox.y + anchorOrbBox.height + 6,
      'Desktop onboarding pill should sit clear below the anchor orb without overlapping it',
    );
    const guideBookmark = page.locator('.chrome-bookmark');
    await guideBookmark.click();
    assert.deepEqual(await onboarding.evaluate(el => {
      const style = getComputedStyle(el);
      return { inert: el.inert, opacity: style.opacity, translate: style.translate, scale: style.scale };
    }), { inert: true, opacity: '0', translate: 'none', scale: 'none' }, 'Reduced motion should hide the guide without moving it');
    await guideBookmark.click();
    assert.equal(await onboarding.evaluate(el => el.inert), false, 'Restoring chrome should restore access to the guide');
    await onboarding.locator('.onboarding-action').click();
    const guide = page.locator('.modal--onboarding');
    await guide.waitFor();
    const guideStep = guide.locator('.onboarding-guide-step');
    assert.match(await guideStep.textContent(), /1\s*\/\s*4/);
    await guide.locator('.onboarding-guide-next').click();
    assert.match(await guideStep.textContent(), /2\s*\/\s*4/);
    await guide.locator('.onboarding-guide-back').click();
    assert.match(await guideStep.textContent(), /1\s*\/\s*4/);
    await guide.locator('.onboarding-guide-skip').click();
    await guide.waitFor({ state: 'hidden' });
    assert.equal(await onboarding.count(), 0, 'Skipping the guide should clear the prompt');
    await page.waitForFunction(() => document.activeElement?.matches('.help-trigger'));
    await page.locator('.help-trigger').click();
    await page.locator('.help-actions button').click();
    await guide.waitFor();
    for (let step = 1; step <= 4; step += 1) {
      assert.match(await guideStep.textContent(), new RegExp(`${step}\\s*/\\s*4`));
      await guide.locator('.onboarding-guide-next').click();
    }
    await guide.waitFor({ state: 'hidden' });

    const immersionPage = await desktop.openPage('desktop-immersion');
    await immersionPage.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    await immersionPage.waitForSelector('canvas[data-ready="true"]');
    const desktopBookmark = immersionPage.locator('.chrome-bookmark');
    await desktopBookmark.focus();
    await immersionPage.keyboard.press('Space');
    assert.equal(await immersionPage.locator('.app').getAttribute('data-chrome'), 'hidden', 'Desktop bookmark supports keyboard immersion');
    assert.equal(await immersionPage.locator('.topbar').evaluate(el => el.inert), true, 'Invisible chrome must not be keyboard-focusable');
    await immersionPage.keyboard.press('Space');
    assert.equal(await immersionPage.locator('.app').getAttribute('data-chrome'), 'visible');
    const desktopPt = await findCanvasPoint(immersionPage, 720, 460);
    await immersionPage.mouse.move(desktopPt.x, desktopPt.y);
    for (let i = 0; i < 5; i += 1) await immersionPage.mouse.wheel(0, -120);
    assert.equal(await immersionPage.locator('.app').getAttribute('data-chrome'), 'hidden', 'Deep desktop zoom should fade the chrome');
    await desktopBookmark.click();
    assert.equal(await immersionPage.locator('.app').getAttribute('data-chrome'), 'visible', 'Desktop bookmark should restore the controls at the current zoom');
    await immersionPage.close();

    // Polar axis lock toggle via projected pole handle.
    const poleHandle = page.locator('.polar-axis-handle:visible').first();
    if (await poleHandle.count()) {
      assert.equal(await page.locator('canvas[data-ready="true"]').getAttribute('data-axis-locked'), 'false');
      await poleHandle.click();
      assert.equal(await page.locator('canvas[data-ready="true"]').getAttribute('data-axis-locked'), 'true', 'Clicking polar axis handle should lock the rotation axis');
      await poleHandle.click();
      assert.equal(await page.locator('canvas[data-ready="true"]').getAttribute('data-axis-locked'), 'false', 'Clicking polar axis handle again should unlock the axis');
    }

    await verifyGlobeDrag(page);
    await verifyDesktopSourceFilter(page);

    // Wave 2 & v0.3.3: Command palette (Ctrl+K / Cmd+K) -> jump to Embodied track & back
    await page.keyboard.press('Control+k');
    await page.waitForSelector('.modal--command');
    assert.ok(await page.locator('.modal--command .command-item').count() > 0, 'Command palette should list items');
    await page.locator('.modal--command input').fill('embodied');
    await page.locator('.modal--command .command-item').first().click();
    await page.waitForFunction(() => !document.querySelector('.modal--command'));
    assert.equal(await page.locator('.app').getAttribute('data-board'), 'tech', 'Command palette embodied action should switch to Tech board');
    assert.ok(await page.locator('.event-row').count() > 0, 'Embodied track should display curated robotics dispatches');
    await page.locator('.event-row').first().click();
    await page.waitForSelector('.reader');
    assert.equal(await page.locator('.reader .embodied-meta-bar').count(), 1, 'Embodied dispatch should display embodied metadata badges');
    await page.keyboard.press('Escape');
    await page.locator('.reader').waitFor({ state: 'detached' });
    await page.locator('.board-nav button').first().click();
    await page.waitForFunction(() => document.querySelector('.app')?.getAttribute('data-board') === 'all');

    // Wave 2: Orbital hover preview on a visible desktop marker
    const previewMarker = await page.evaluate(() => {
      const markers = [...document.querySelectorAll('.atlas-marker')];
      for (const el of markers) {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && rect.left > 40 && rect.right < window.innerWidth - 380 && rect.top > 120 && rect.bottom < window.innerHeight - 140) {
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }
      }
      return null;
    });
    if (previewMarker) {
      await page.mouse.move(previewMarker.x, previewMarker.y);
      await page.waitForSelector('.orbital-preview .orbital-card', { timeout: 2500 });
      const cardCount = await page.locator('.orbital-preview .orbital-card').count();
      assert.ok(cardCount >= 1 && cardCount <= 3, `Expected 1..3 orbital preview cards, got ${cardCount}`);
      await page.mouse.move(10, 10);
      await page.waitForFunction(() => !document.querySelector('.orbital-preview'), { timeout: 2500 });
    }

    // Interactive bottom theme legend + clear-all-filters chip
    const themeBtns = page.locator('.theme-legend button');
    assert.equal(await themeBtns.count(), 5, 'Expected 5 theme legend buttons');
    await themeBtns.first().click();
    assert.equal(await themeBtns.first().getAttribute('aria-pressed'), 'true');
    assert.match(await page.evaluate(() => location.hash), /theme=/);
    await page.locator('.clear-filters-chip').waitFor();
    await page.locator('.clear-filters-chip').click();
    assert.equal(await themeBtns.first().getAttribute('aria-pressed'), 'false', 'Clear-all-filters chip should reset active theme filter');
    await themeBtns.first().click();
    assert.equal(await themeBtns.first().getAttribute('aria-pressed'), 'true');
    await themeBtns.first().click();
    assert.equal(await themeBtns.first().getAttribute('aria-pressed'), 'false');

    // Open first article -> Reader opens, marked read, press 's' -> star toggles
    await page.locator('.event-row').first().click();
    await page.waitForSelector('.reader');
    const firstTitle = (await page.locator('#reader-title').textContent())?.trim();
    assert.ok(firstTitle, 'Reader title should be non-empty');
    assert.match(await page.evaluate(() => location.hash), /event=/);
    assert.equal(await page.locator('.reader .source-link--primary').isVisible(), true, 'Reader primary source CTA should be visible above the fold');
    assert.equal(await page.locator('.reader .reader-drawer').count(), 2, 'Reader should render 2 collapsed details drawers');
    assert.equal(await page.locator('.reader .reader-drawer[open]').count(), 0, 'Reader drawers should start collapsed');
    assert.ok(await page.locator('.reader .geo-card').count() >= 1, 'Reader geo-card should remain attached inside drawer');
    if (await page.locator('.reader .reader-step-next').isEnabled()) {
      await page.locator('.reader .reader-step-next').click();
      await page.waitForFunction(prev => document.querySelector('#reader-title')?.textContent?.trim() !== prev, firstTitle);
      await page.locator('.reader .reader-step-prev').click();
      await page.waitForFunction(expected => document.querySelector('#reader-title')?.textContent?.trim() === expected, firstTitle);
    }
    if (!officialDemo) {
      const followBtn = page.locator('.reader .reader-follow-btn');
      await followBtn.waitFor();
      await followBtn.click();
      assert.equal(await followBtn.getAttribute('aria-pressed'), 'true', 'Clicking Follow updates in Reader should immediately track the event');
      // Second click opens Observatory -> Follow tab with built-in source metadata
      await followBtn.click();
      await page.waitForSelector('.modal--observe .observe-watch');
      await page.locator('.modal--observe .observe-stop').first().click();
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.modal--observe'));
    }

    // Cross-state reversibility: Reader open on the right must not lock out globe marker hover previews.
    await page.waitForSelector('canvas[data-rendering]', { state: 'detached' });
    const readerPreviewMarker = await page.evaluate(() => {
      const markers = [...document.querySelectorAll('.atlas-marker')];
      for (const el of markers) {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const rect = el.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        if (rect.width <= 0 || rect.height <= 0 || rect.left <= 40 || rect.right >= window.innerWidth - 470 || rect.top <= 120 || rect.bottom >= window.innerHeight - 140) continue;
        const hit = document.elementFromPoint(x, y);
        if (hit && el.contains(hit)) return { x, y };
      }
      return null;
    });
    assert.ok(readerPreviewMarker, 'Expected at least one visible marker clear of the open desktop Reader');
    await page.mouse.move(readerPreviewMarker.x, readerPreviewMarker.y);
    await page.locator('.orbital-preview .orbital-card').first().waitFor({ timeout: 2500 });
    const readerHoverCount = await page.locator('.orbital-preview .orbital-card').count();
    assert.ok(readerHoverCount >= 1 && readerHoverCount <= 3, `Expected 1..3 orbital preview cards while Reader is open, got ${readerHoverCount}`);
    await page.locator('.orbital-preview .orbital-card').first().click();
    await page.waitForFunction(() => !document.querySelector('.orbital-preview'), { timeout: 2500 });
    assert.equal(await page.locator('.reader').count(), 1, 'Clicking a preview card while Reader is open should switch articles seamlessly');
    // Close Reader to expose the dispatch rail, then return to the first dispatch for subsequent assertions.
    await page.mouse.move(10, 10);
    await page.keyboard.press('Escape');
    await page.locator('.reader').waitFor({ state: 'detached' });
    await page.locator('.event-row').first().click();
    await page.waitForFunction(expected => document.querySelector('#reader-title')?.textContent?.trim() === expected, firstTitle);

    await page.keyboard.press('s');
    const starred = page.locator('.reader-toolbar button[aria-pressed="true"]');
    await starred.first().waitFor();

    const sourceScope = page.locator('.source-scope--desktop');
    const sourceTrigger = sourceScope.locator('.source-scope-trigger');
    const sourceDropdown = sourceScope.locator('.source-scope-body');
    await sourceTrigger.click();
    await sourceDropdown.locator('.source-scope-options button').first().click();
    for (const key of ['/', 'j', 'k', 's']) await page.keyboard.press(key);
    assert.equal(await page.locator('.search-panel').count(), 0, 'Source options should suppress the global search shortcut');
    assert.equal(await starred.count(), 1, 'Source options should suppress the global star shortcut');
    assert.equal((await page.locator('#reader-title').textContent())?.trim(), firstTitle, 'Filtering sources and typing shortcuts in the dropdown must preserve the open article');
    await page.keyboard.press('Escape');
    assert.equal(await sourceDropdown.getAttribute('data-open'), 'false');
    assert.equal(await page.locator('.reader').count(), 1, 'Escape inside the source dropdown must leave Reader open');
    await sourceScope.locator('.source-scope-reset').click();
    await sourceTrigger.click();
    await page.waitForFunction(() => document.activeElement?.matches('.source-scope--desktop input[type="search"]'));
    await page.locator('.brand').focus();
    await page.keyboard.press('Escape');
    assert.equal(await sourceDropdown.getAttribute('data-open'), 'false', 'Escape should dismiss the dropdown after focus moves away');
    assert.equal(await page.locator('.reader').count(), 1, 'Moving focus out of the dropdown should not let Escape dismiss Reader');

    // Locked reading: theme filter, layout switch & board switch keep Reader open
    await themeBtns.nth(2).click();
    assert.equal(await page.locator('.reader').count(), 1, 'Reader must stay open when toggling theme filter');
    await themeBtns.nth(2).click();
    await page.locator('.layout-toggle button').nth(1).click();
    assert.equal(await page.locator('.reader').count(), 1, 'Reader must stay open when switching layout');
    await page.locator('.layout-toggle button').nth(0).click();
    await page.locator('.board-nav button').nth(1).click();
    assert.equal(await page.locator('.reader').count(), 1, 'Reader must stay open when switching to Finance board');
    assert.equal((await page.locator('#reader-title').textContent())?.trim(), firstTitle);
    await page.locator('.board-nav button').nth(2).click();
    assert.equal(await page.locator('.reader').count(), 1, 'Reader must stay open when switching to Tech board');
    assert.equal((await page.locator('#reader-title').textContent())?.trim(), firstTitle);
    await page.locator('.board-nav button').first().click();

    // j / k keyboard stepping
    await page.keyboard.press('j');
    const secondTitle = (await page.locator('#reader-title').textContent())?.trim();
    assert.notEqual(secondTitle, firstTitle, 'Pressing j should step to next dispatch');
    await page.keyboard.press('k');
    assert.equal((await page.locator('#reader-title').textContent())?.trim(), firstTitle, 'Pressing k should step back');

    // Esc closes Reader -> verify read/star state, filter Starred, export Markdown brief
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.reader').count(), 0, 'Escape should close Reader');
    assert.ok((await page.locator('.event-row.is-read').count()) >= 2, 'Read rows should carry .is-read');
    assert.equal(await page.locator('.event-row .event-star').count(), 1, 'Starred row should render star indicator');

    const readingPills = page.locator('.reading-filter-bar > div button');
    assert.equal(await readingPills.count(), 4, 'Expected All / Unread / Read / Starred pills');
    await readingPills.nth(2).click();
    assert.match(await page.evaluate(() => location.hash), /view=read/);
    assert.ok((await page.locator('.event-row').count()) >= 1, 'Read filter should show read dispatches');
    await readingPills.nth(3).click();
    assert.equal(await page.locator('.event-row').count(), 1, 'Starred filter should show 1 starred dispatch');
    assert.match(await page.evaluate(() => location.hash), /view=starred/);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.reading-filter-bar .reading-export').click(),
    ]);
    const downloadPath = await download.path();
    assert.ok(downloadPath, 'Markdown brief download path should exist');
    const md = await fsp.readFile(downloadPath, 'utf8');
    assert.match(md, /^# /);
    assert.match(md, /https:\/\//);

    // Mark unread inside Reader without dismissing Reader
    await page.locator('.event-row').first().click();
    await page.waitForSelector('.reader');
    const markUnreadBtn = page.locator('.reader-toolbar button').nth(1);
    await markUnreadBtn.click();
    assert.equal(await page.locator('.reader').count(), 1, 'Mark unread must keep Reader open');
    assert.equal(await markUnreadBtn.isDisabled(), true, 'Mark unread button disables after marking unread');
    await page.keyboard.press('Escape');
    await readingPills.nth(0).click();

    // Clicking a multi-event globe marker replaces the open Reader with its dispatch list.
    await page.locator('.event-row').first().click();
    await page.waitForSelector('.reader');
    await page.evaluate(async () => {
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    });
    const multiEventMarker = page.locator('.atlas-marker:not(.is-global)[data-count]:not([data-count="0"], [data-count="1"]):visible').first();
    await multiEventMarker.click();
    assert.equal(await page.locator('.reader').count(), 0, 'Picking a multi-event marker should close Reader');
    const placeRail = page.locator('.dispatch-rail.is-open');
    await placeRail.waitFor();
    const returnLink = placeRail.locator('.return-link');
    await returnLink.waitFor();
    assert.ok((await placeRail.locator('.event-row').count()) > 1, 'Place rail should list multiple dispatches');
    await returnLink.click();
    assert.equal(await returnLink.count(), 0, 'Returning should clear the place group');

    // Sources & Help modal smoke checks
    await page.locator('.sources-trigger').click();
    await page.waitForSelector('.modal--sources');
    assert.equal(await page.locator('.modal--sources dl.data-edition > div').count(), 4, 'Expected 4 summary metrics in Sources modal (including auto-refresh cadence)');
    await verifyModalNoOverflow(page, 'desktop-sources');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.modal').count(), 0, 'Escape should close Sources modal');

    await page.locator('.help-trigger').click();
    await page.waitForSelector('.modal');
    assert.equal(await page.locator('.cloud-waitlist-card').count(), 0, 'Help modal should no longer render Waitlist card');
    await verifyModalNoOverflow(page, 'desktop-help');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.modal').count(), 0, 'Escape should close Help modal');

    if (officialDemo) {
      await satelliteTrigger.click();
      await page.waitForSelector('.waitlist-popover');
      const popMetrics = await page.locator('.waitlist-popover').evaluate(el => {
        const pop = el.getBoundingClientRect();
        const effects = document.querySelector('.scene-effects')?.getBoundingClientRect();
        const overlapsEffects = effects ? !(pop.right <= effects.left + 0.5 || pop.left >= effects.right - 0.5 || pop.bottom <= effects.top + 0.5 || pop.top >= effects.bottom - 0.5) : false;
        return {
          inBounds: pop.left >= 0 && pop.right <= innerWidth && pop.top >= 0 && pop.bottom <= innerHeight,
          overlapsEffects,
        };
      });
      assert.ok(popMetrics.inBounds && !popMetrics.overlapsEffects, `Desktop waitlist popover must fit viewport and not overlap .scene-effects: ${JSON.stringify(popMetrics)}`);
      const waitlistForm = page.locator('.waitlist-form');
      assert.equal(await page.locator('.waitlist-popover a').count(), 0, 'Waitlist must not send users to an external form');
      const field = await waitlistForm.locator('input[type=email]').boundingBox();
      const send = await waitlistForm.locator('button[type=submit]').boundingBox();
      assert.ok(field && send && Math.abs(field.y - send.y) <= 2 && field.x + field.width <= send.x + 1,
        'Waitlist input and send button should fit on a single row');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.waitlist-popover').count(), 0, 'Escape should close Waitlist popover');

      // Seed waitlist receipt state -> reopen -> verify receipt -> clear.
      await page.evaluate(() => {
        localStorage.setItem('roche-waitlist-submitted-v1', JSON.stringify({ email: 'orbit@example.com', submittedAt: '2026-12-08T00:00:00Z' }));
      });
      const pageWaitlist = await desktop.openPage('desktop-waitlist');
      await pageWaitlist.goto(targetUrl, { waitUntil: 'domcontentloaded' });
      await pageWaitlist.locator('.waitlist-satellite-trigger').click();
      await pageWaitlist.waitForSelector('.waitlist-receipt');
      assert.match(await pageWaitlist.locator('.waitlist-receipt').textContent(), /哔哔哔|Beep beep/);
      await pageWaitlist.locator('.waitlist-change-email').click();
      await pageWaitlist.waitForSelector('.waitlist-form input[type="email"]');
      await pageWaitlist.keyboard.press('Escape');
      await pageWaitlist.close();
    }

    // Source Studio: 6 built-in presets, persistent right-side deck & invariant width across all 3 tabs
    if (!officialDemo) {
      await openStudio(page);
      assert.equal(await page.locator('.studio-main-card').count(), 1, 'Expected Source Studio main card');
      assert.equal(await page.locator('.studio-side-card').count(), 1, 'Expected independent right-side custom list card');
      assert.equal(await page.locator('.studio-tabs button').count(), 3, 'Expected 3 studio tabs');
      assert.equal(await page.locator('.studio-presets button').count(), 6, 'Expected 6 built-in presets');
      const studioWidths = [];
      for (let tabIdx = 0; tabIdx < 3; tabIdx += 1) {
        await page.locator('.studio-tabs button').nth(tabIdx).click();
        assert.equal(await page.locator('.studio-side-card').count(), 1, `Right-side deck should remain visible on studio tab ${tabIdx}`);
        const box = await page.locator('.studio-main-card').boundingBox();
        assert.ok(box, `Studio main card measurable on tab ${tabIdx}`);
        studioWidths.push(box.width);
      }
      assert.ok(Math.max(...studioWidths) - Math.min(...studioWidths) <= 1, `Source Studio main width drifted across tabs: ${studioWidths.join(', ')}`);
      const studioWaitlist = page.locator('.studio-cloud-card button');
      assert.equal(await studioWaitlist.count(), 0, 'Standard build must not show the Source Studio waitlist');
      await page.locator('.studio-tabs button').nth(0).click();
      await verifyModalNoOverflow(page, 'desktop-studio');
    }

    await page.evaluate(() => {
      localStorage.setItem('atlas-custom-sources-v1', JSON.stringify({
        configs: [{ id: 'custom-qa', name: 'QA Feed', url: 'https://example.org/qa.xml', format: 'feed', theme: 'ai', tag: 'qa-tag', maxEvents: 10 }],
        sources: [{ id: 'custom-qa', name: 'QA Feed', url: 'https://example.org/qa.xml', policyUrl: 'https://example.org/qa.xml', rights: 'test', status: 'ok', fetchedAt: '2026-11-25T00:00:00Z', count: 1, error: null }],
        events: [{ id: 'custom-qa-1', title: 'QA Event', titleOriginal: 'QA Event', summary: 'Summary', theme: 'ai', kind: 'qa-tag', publishedAt: '2026-11-25', occurredAt: null, locations: [], sources: [{ name: 'QA Feed', url: 'https://example.org/qa/1', publishedAt: '2026-11-25' }], facts: [], sourceId: 'custom-qa', summaryMode: 'source', tags: ['qa-tag'] }],
      }));
    });

    const page2 = await desktop.openPage('desktop-hash');
    await page2.goto(`${targetUrl}#board=tech&layout=themes`, { waitUntil: 'domcontentloaded' });
    await page2.waitForSelector('.app[data-board="tech"][data-layout="themes"]');
    await page2.waitForSelector('canvas[data-ready="true"]');
    if (!officialDemo) {
      await openStudio(page2);
      await page2.waitForSelector('.studio-custom-list li');
      assert.equal(await page2.locator('.studio-custom-list header button').count(), 1, 'Expected Refresh All button');
      await page2.locator('.studio-item-actions button').first().click();
      await page2.locator('.studio-form input[type="text"]').first().fill('QA Feed Renamed');
      await page2.locator('.studio-checkbox input').check();
      await page2.locator('.studio-row--3 input[type=text]').fill('QA publisher');
      await page2.locator('.studio-row--3 input[type=number]').first().fill('12.3');
      await page2.locator('.studio-row--3 input[type=number]').last().fill('45.6');
      await page2.locator('.studio-form .studio-actions button').nth(1).click();
      assert.equal((await page2.locator('.studio-custom-list li strong').first().textContent())?.trim(), 'QA Feed Renamed');
      const savedFeeds = () => page2.evaluate(() => JSON.parse(localStorage.getItem('atlas-custom-sources-v1')));
      const publisher = (await savedFeeds()).events[0].locations.find(loc => loc.relation === 'publisher');
      assert.deepEqual([publisher.label, publisher.lat, publisher.lon], ['QA publisher', 12.3, 45.6]);
      await page2.locator('#studio-tab-opml').click();
      await page2.locator('.studio-textarea').fill('<opml version="2.0"><body><outline text="Orbit OPML" xmlUrl="https://example.org/orbit.xml"/></body></opml>');
      await page2.locator('#studio-panel-opml .studio-actions button').last().click();
      await page2.locator('.studio-opml-preview input').first().check();
      await page2.locator('.studio-opml-preview .subtle-button').click();
      const imported = page2.locator('.studio-custom-list li').filter({ hasText: 'Orbit OPML' });
      await imported.waitFor();
      await page2.locator('#studio-tab-export').click();
      for (const [index, filename] of ['sources.json', 'atlas-feeds.opml'].entries()) {
        const download = page2.waitForEvent('download');
        await page2.locator('#studio-panel-export .studio-actions button').nth(index).click();
        const file = await download;
        assert.equal(file.suggestedFilename(), filename);
        assert.match(await fsp.readFile(await file.path(), 'utf8'), /example.org\/orbit.xml/);
      }
      await imported.locator('.studio-item-actions button').last().click();
      assert.equal((await savedFeeds()).configs.length, 1);
    }
    assert.equal(await page2.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'Desktop 1440x900 horizontal overflow');
    await verifySceneControlsLayout(page2);
    if (!officialDemo) await page2.keyboard.press('Escape');
    for (const loc of ['en', 'ja', 'es', 'de']) {
      await page2.locator('.lang-hub-trigger').click();
      await page2.locator(`.lang-hub-popover [role="option"][data-value="${loc}"]`).click();
      await page2.keyboard.press('Escape');
      assert.equal(await page2.evaluate(() => document.documentElement.lang), loc, `Desktop should switch lang to ${loc}`);
      assert.equal(await page2.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, `Desktop 1440x900 horizontal overflow in ${loc}`);
      await verifyTopbarNoOverlap(page2, `desktop-${loc}`);
      await verifySceneControlsLayout(page2);
    }
    await page2.locator('.tag-filter-bar button').filter({ hasText: '#qa-tag' }).click();
    assert.equal(await page2.locator('.tag-filter-bar button[aria-pressed=true]').textContent(), '#qa-tag');
    await page2.locator('.tag-filter-bar button').first().click();
    await desktop.context.close();

    // 2. Narrow 390x844 offline QA
    const mobile = await createOfflineContext(
      browser,
      { viewport: { width: 390, height: 844 }, locale: 'en-US', hasTouch: true, isMobile: true },
      errors,
      blockedRequests,
    );
    const mobilePage = await mobile.openPage('mobile');
    await mobilePage.goto(`${targetUrl}#theme=earth`, { waitUntil: 'domcontentloaded' });
    await mobilePage.waitForSelector('.rail-toggle');
    await mobilePage.waitForSelector('canvas[data-ready="true"]');
    assert.equal(await mobilePage.locator('.gpu-notice').count(), 0, 'Mobile WebGL2 scene should initialize cleanly');
    assert.equal(await mobilePage.locator('.region-anchor--divider').count(), 0, 'Desktop divider anchor must not render on mobile');
    assert.equal(await mobilePage.locator('.board-cluster .region-anchor').count(), 1, 'Mobile region anchor must stay inside .board-cluster');
    const mobileLangTrigger = mobilePage.locator('.lang-hub-trigger');
    const mobileLangBox = await mobileLangTrigger.boundingBox();
    assert.ok(mobileLangBox && mobileLangBox.width >= 32 && mobileLangBox.height >= 32, 'Mobile LanguageHub trigger should be >= 32px');
    await mobileLangTrigger.click();
    const mobileLangPop = mobilePage.locator('.lang-hub-popover');
    await mobileLangPop.waitFor();
    const mobileLangPopBox = await mobileLangPop.boundingBox();
    assert.ok(mobileLangPopBox && mobileLangPopBox.x >= 0 && mobileLangPopBox.x + mobileLangPopBox.width <= 390, 'Mobile LanguageHub popover must fit cleanly inside 390px');
    await mobileLangPop.locator('[role="radio"]').nth(1).click();
    assert.equal(await mobileLangPop.locator('[role="radio"]').nth(1).getAttribute('aria-checked'), 'true');
    await mobileLangPop.locator('[role="radio"]').nth(0).click();
    await mobilePage.keyboard.press('Escape');
    assert.equal(await mobileLangPop.count(), 0, 'Escape should close mobile LanguageHub popover');
    await verifyTopbarNoOverlap(mobilePage, 'mobile-en');
    if ((await mobilePage.locator('.rail-dock').getAttribute('data-open')) !== 'true') {
      await mobilePage.locator('.rail-toggle').click();
    }
    await mobilePage.waitForSelector('.theme-filter-chip');
    assert.equal(await mobilePage.locator('.theme-filter-chip').isVisible(), true, 'Mobile theme filter chip must be visible');
    await mobilePage.locator('.theme-filter-chip').click();
    assert.equal(await mobilePage.locator('.theme-filter-chip').count(), 0, 'Clicking mobile theme chip should clear theme filter');
    const railScope = mobilePage.locator('.source-scope--rail');
    const railTrigger = railScope.locator('.source-scope-trigger');
    const railDropdown = railScope.locator('.source-scope-body');
    const railSearch = railDropdown.locator('input[type="search"]');
    await railTrigger.click();
    const railBox = await verifySourceAnchor(railTrigger, railDropdown);
    assert.ok(railBox.x >= 0 && railBox.x + railBox.width <= 390, 'Mobile source dropdown should fit within the viewport');
    await mobilePage.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await railSearch.evaluate(input => input === document.activeElement), false, 'Source search should avoid opening the touch keyboard automatically');
    await railSearch.fill('USGS');
    assert.ok(await railDropdown.locator('.source-scope-options button').count(), 'Mobile source search should find USGS');
    await mobilePage.keyboard.press('Escape');
    assert.equal(await railSearch.inputValue(), '', 'First Escape in mobile source search should clear query');
    await mobilePage.keyboard.press('Escape');
    assert.equal(await railDropdown.getAttribute('data-open'), 'false', 'Second Escape should close mobile source dropdown');
    assert.equal(await railTrigger.evaluate(button => button === document.activeElement), true, 'Escape should return focus to mobile source trigger');
    assert.equal(await mobilePage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'Mobile 390x844 horizontal overflow');
    await verifySceneControlsLayout(mobilePage, 'bottom');

    // Mobile Reader scroll reachability + compact reading typography
    const mobileListTitleFont = await mobilePage.locator('.dispatch-list .event-title').first().evaluate(el => Number.parseFloat(getComputedStyle(el).fontSize));
    assert.ok(mobileListTitleFont <= 13, `Mobile event list title should be <= 13px, got ${mobileListTitleFont}`);
    await mobilePage.locator('.dispatch-list .event-row').first().click();
    await mobilePage.waitForSelector('.reader');
    const mobileReaderFonts = await mobilePage.evaluate(() => ({
      title: Number.parseFloat(getComputedStyle(document.querySelector('#reader-title')).fontSize),
      summary: Number.parseFloat(getComputedStyle(document.querySelector('.reader-summary')).fontSize),
    }));
    assert.ok(mobileReaderFonts.title <= 18, `Mobile Reader title should be <= 18px, got ${mobileReaderFonts.title}`);
    assert.ok(mobileReaderFonts.summary <= 12.5, `Mobile Reader summary should be <= 12.5px, got ${mobileReaderFonts.summary}`);
    assert.ok((await mobilePage.locator('#reader-title').textContent())?.trim(), 'Mobile Reader title should be non-empty');
    assert.ok(await mobilePage.locator('.reader-summary').count(), 'Mobile Reader should display summary');
    assert.ok(await mobilePage.locator('.geo-card').count(), 'Mobile Reader should display geo card');
    assert.ok(await mobilePage.locator('.source-link').count(), 'Mobile Reader should display source links');
    const mobileReaderReachable = await mobilePage.evaluate(() => {
      const scroller = document.querySelector('.reader-scroll');
      const lastSource = [...document.querySelectorAll('.reader .source-link')].pop();
      const footnote = document.querySelector('.reader-footnote');
      if (!scroller || !lastSource || !footnote) return false;
      scroller.scrollTop = scroller.scrollHeight;
      const sRect = scroller.getBoundingClientRect();
      const srcRect = lastSource.getBoundingClientRect();
      const footRect = footnote.getBoundingClientRect();
      return srcRect.bottom <= sRect.bottom + 2 && footRect.bottom <= sRect.bottom + 2;
    });
    assert.equal(mobileReaderReachable, true, 'Mobile Reader summary, source links and footnote should be reachable by scrolling');
    assert.equal(await mobilePage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'Mobile Reader must not cause horizontal overflow');
    await mobilePage.locator('.reader-toolbar .icon-button').last().click();
    assert.equal(await mobilePage.locator('.reader').count(), 0, 'Close button should dismiss mobile Reader');

    // Mobile Sprint 3.1.1: gesture isolation, fixed search bar, marker 6px drag proxy, immersive bookmark & double-tap reset
    if ((await mobilePage.locator('.rail-dock').getAttribute('data-open')) === 'true') {
      await mobilePage.locator('.rail-toggle').click();
      assert.equal(await mobilePage.locator('.rail-dock').getAttribute('data-open'), 'false');
    }
    const mobileGestureCss = await mobilePage.evaluate(() => {
      const htmlStyle = getComputedStyle(document.documentElement);
      const appStyle = getComputedStyle(document.querySelector('.app'));
      const topbarStyle = getComputedStyle(document.querySelector('.topbar'));
      const bottomStyle = getComputedStyle(document.querySelector('.bottom-interface'));
      const marker = [...document.querySelectorAll('.atlas-marker')].find(el => getComputedStyle(el).display !== 'none');
      return {
        htmlOverscroll: htmlStyle.overscrollBehavior,
        appOverscroll: appStyle.overscrollBehavior,
        topbarTouch: topbarStyle.touchAction,
        bottomTouch: bottomStyle.touchAction,
        markerTouch: marker ? getComputedStyle(marker).touchAction : null,
      };
    });
    assert.equal(mobileGestureCss.htmlOverscroll, 'none', 'html overscroll-behavior must block pull-to-refresh');
    assert.equal(mobileGestureCss.appOverscroll, 'none', '.app overscroll-behavior must block pull-to-refresh');
    assert.equal(mobileGestureCss.topbarTouch, 'none', 'Mobile topbar must isolate touch-action');
    assert.equal(mobileGestureCss.bottomTouch, 'none', 'Mobile bottom-interface must isolate touch-action');
    assert.equal(mobileGestureCss.markerTouch, 'none', 'Mobile .atlas-marker must set touch-action: none');

    // Mobile search bar fixed layout + 16px input + no rail collision
    await mobilePage.locator('.search-toggle').click();
    const mobileSearch = mobilePage.locator('.search-panel');
    await mobileSearch.waitFor();
    const searchInitMetrics = await mobileSearch.evaluate(panel => {
      const input = panel.querySelector('input');
      const rect = panel.getBoundingClientRect();
      return {
        position: getComputedStyle(panel).position,
        left: rect.left,
        right: rect.right,
        fontSize: input ? Number.parseFloat(getComputedStyle(input).fontSize) : 0,
      };
    });
    assert.equal(searchInitMetrics.position, 'fixed', 'Mobile search bar should use fixed positioning');
    assert.ok(searchInitMetrics.left >= 0 && searchInitMetrics.right <= 390, 'Mobile search bar must fit inside 390px');
    assert.ok(searchInitMetrics.fontSize >= 16, `Mobile search input must be >= 16px to prevent iOS Safari auto-zoom, got ${searchInitMetrics.fontSize}`);
    await mobileSearch.locator('input').fill('USGS');
    const searchRect = await mobileSearch.boundingBox();
    const clearRect = await mobileSearch.locator('.clear-filter').boundingBox();
    const closeRect = await mobileSearch.locator('.icon-button').boundingBox();
    const railDockRect = await mobilePage.locator('.rail-dock').boundingBox();
    assert.ok(searchRect && clearRect && closeRect && railDockRect, 'Search controls and rail dock should be measurable');
    assert.ok(clearRect.height >= 36 && closeRect.height >= 36, 'Mobile search action buttons must meet >= 36px tap targets');
    assert.ok(clearRect.x + clearRect.width <= closeRect.x + 1 && closeRect.x + closeRect.width <= 390, 'Mobile search clear and close buttons must sit cleanly in row order');
    assert.ok(searchRect.y + searchRect.height <= railDockRect.y + 1, 'Fixed mobile search bar must not collide with opened rail dock');
    await mobileSearch.locator('.clear-filter').click();
    assert.equal(await mobileSearch.locator('input').inputValue(), '', 'Clear button should clear mobile search query');
    await mobileSearch.locator('.icon-button').click();
    assert.equal(await mobileSearch.count(), 0, 'Close button should dismiss mobile search bar');
    if ((await mobilePage.locator('.rail-dock').getAttribute('data-open')) === 'true') {
      await mobilePage.locator('.rail-toggle').click();
    }

    // 6px drag proxy on visible .atlas-marker rotates globe without triggering click
    const markerDragCheck = await mobilePage.evaluate(() => {
      for (const el of document.querySelectorAll('.atlas-marker')) {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        if (cx > 20 && cx < 350 && cy > 120 && cy < 620) {
          return { x: cx, y: cy };
        }
      }
      return null;
    });
    assert.ok(markerDragCheck, 'Expected a visible .atlas-marker in the mobile scene area');
    const beforeMarkerDrag = await mobilePage.evaluate(async () => {
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      return [...document.querySelectorAll('.atlas-marker')].map(marker => marker.style.transform);
    });
    await mobilePage.mouse.move(markerDragCheck.x, markerDragCheck.y);
    await mobilePage.mouse.down();
    await mobilePage.mouse.move(markerDragCheck.x + 60, markerDragCheck.y + 40, { steps: 6 });
    await mobilePage.mouse.up();
    const afterMarkerDrag = await mobilePage.evaluate(async () => {
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      return [...document.querySelectorAll('.atlas-marker')].map(marker => marker.style.transform);
    });
    assert.notDeepEqual(afterMarkerDrag, beforeMarkerDrag, 'Dragging starting on a marker past 6px should rotate the globe');
    assert.equal(await mobilePage.locator('.reader').count(), 0, 'Dragging from a marker must not open Reader');

    // Edge Bookmark Tab + Zoom-triggered immersive fade + Double-tap globe reset
    const bookmark = mobilePage.locator('.chrome-bookmark');
    await bookmark.waitFor();
    const bookmarkBox = await bookmark.boundingBox();
    assert.ok(bookmarkBox && bookmarkBox.width >= 36 && bookmarkBox.height >= 36 && bookmarkBox.x + bookmarkBox.width <= 390, 'Edge bookmark tap target must be >= 36px inside 390px viewport');
    assert.equal(await mobilePage.locator('.app').getAttribute('data-chrome'), 'visible');
    await bookmark.click();
    assert.equal(await mobilePage.locator('.app').getAttribute('data-chrome'), 'hidden', 'Clicking bookmark should hide mobile chrome');
    assert.equal(await mobilePage.locator('.scene-effects').evaluate(group => group.inert), true);
    await bookmark.click();
    assert.equal(await mobilePage.locator('.app').getAttribute('data-chrome'), 'visible', 'Clicking bookmark again should restore mobile chrome');

    const canvasPt = await findCanvasPoint(mobilePage, 195, 360);
    await mobilePage.mouse.move(canvasPt.x, canvasPt.y);
    for (let i = 0; i < 5; i += 1) {
      await mobilePage.mouse.wheel(0, -120);
    }
    const zoomedValue = Number(await mobilePage.locator('canvas[data-ready="true"]').getAttribute('data-zoom'));
    assert.ok(zoomedValue <= 0.86, `Expected wheel zoom-in <= 0.86, got ${zoomedValue}`);
    assert.equal(await mobilePage.locator('.app').getAttribute('data-chrome'), 'hidden', 'Zooming past 1.2x should auto-hide mobile chrome');
    await bookmark.click();
    assert.equal(await mobilePage.locator('.app').getAttribute('data-chrome'), 'visible', 'Bookmark should restore chrome while zoomed in');
    await bookmark.click();
    assert.equal(await mobilePage.locator('.app').getAttribute('data-chrome'), 'hidden', 'Bookmark should re-hide chrome while zoomed in');
    const resetPt = await findCanvasPoint(mobilePage, 195, 360);
    await mobilePage.mouse.dblclick(resetPt.x, resetPt.y);
    const resetZoomValue = Number(await mobilePage.locator('canvas[data-ready="true"]').getAttribute('data-zoom'));
    assert.equal(resetZoomValue, 1, 'Double-clicking/tapping the globe should reset zoom to 1');
    assert.equal(await mobilePage.locator('.app').getAttribute('data-chrome'), 'visible', 'Double-tap globe reset should restore mobile chrome');

    // Mobile WaitlistSatellite tap target + popover no-overflow (remains floating on mobile)
    assert.equal(await mobilePage.locator('.topbar .waitlist-satellite-trigger').count(), 0, 'Mobile waitlist satellite should stay outside .topbar');
    const mobileSat = mobilePage.locator('.waitlist-satellite--floating .waitlist-satellite-trigger');
    assert.equal(await mobilePage.locator('.waitlist-satellite-trigger').count(), Number(officialDemo), 'Only the official demo shows a mobile satellite');
    if (officialDemo) {
      const mobileSatBox = await mobileSat.boundingBox();
      assert.ok(mobileSatBox && mobileSatBox.width >= 36 && mobileSatBox.height >= 36 && mobileSatBox.x + mobileSatBox.width <= 390, 'Mobile waitlist satellite must fit cleanly inside 390px');
      await mobileSat.click();
      const mobilePopover = mobilePage.locator('.waitlist-popover');
      await mobilePopover.waitFor();
      const mobilePopBox = await mobilePopover.boundingBox();
      assert.ok(mobilePopBox && mobilePopBox.x >= 0 && mobilePopBox.x + mobilePopBox.width <= 390, 'Mobile waitlist popover must fit cleanly inside 390px');
      assert.equal(await mobilePopover.locator('a').count(), 0, 'Mobile waitlist must not send users to an external form');
      await mobilePage.keyboard.press('Escape');
      assert.equal(await mobilePopover.count(), 0, 'Escape should close mobile waitlist popover');
    }

    for (const loc of ['zh-CN', 'ja', 'es', 'de']) {
      await mobilePage.locator('.lang-hub-trigger').click();
      await mobilePage.locator(`.lang-hub-popover [role="option"][data-value="${loc}"]`).click();
      await mobilePage.keyboard.press('Escape');
      assert.equal(await mobilePage.evaluate(() => document.documentElement.lang), loc, `Mobile should switch lang to ${loc}`);
      assert.equal(await mobilePage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, `Mobile 390x844 horizontal overflow in ${loc}`);
      await verifyTopbarNoOverlap(mobilePage, `mobile-${loc}`);
      await verifySceneControlsLayout(mobilePage, 'bottom');
    }

    // Mobile 390x844 Source Studio tabs & long URL wrapping
    const mobileStudioPage = await mobile.openPage('mobile-studio');
    await mobileStudioPage.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    await mobileStudioPage.evaluate(() => {
      localStorage.setItem('atlas-custom-sources-v1', JSON.stringify({
        configs: [{
          id: 'custom-mobile-long',
          name: 'https://feeds.example.org/very/long/path/with/many/segments/for/responsive/wrapping/verification/atom-feed.xml',
          url: 'https://feeds.example.org/very/long/path/with/many/segments/for/responsive/wrapping/verification/atom-feed.xml',
          format: 'feed',
          theme: 'ai',
          tag: 'mobile-qa',
          maxEvents: 10,
          lastError: 'Connection timed out while checking the feed.',
        }],
        sources: [],
        events: [],
      }));
    });
    await mobileStudioPage.reload({ waitUntil: 'domcontentloaded' });
    if (officialDemo) {
      await mobileStudioPage.locator('.observe-trigger').click();
      await mobileStudioPage.waitForSelector('.observatory-demo-gate');
      const mobileHeadingFont = await mobileStudioPage.locator('.modal--observe .modal-heading h2').evaluate(el => Number.parseFloat(getComputedStyle(el).fontSize));
      assert.ok(mobileHeadingFont <= 18, `Mobile modal heading should stay compact <= 18px, got ${mobileHeadingFont}`);
      assert.equal(await mobileStudioPage.locator('.observatory form, .observatory input, .observatory select, .studio-form').count(), 0, 'Official demo mobile Observatory must disable interactive forms');
      await verifyModalNoOverflow(mobileStudioPage, 'mobile-observatory-demo');
      await mobileStudioPage.keyboard.press('Escape');
      assert.equal(await mobileStudioPage.locator('.modal--observe').count(), 0, 'Escape should close mobile demo Observatory');
    } else {
      await openStudio(mobileStudioPage);
      const mobileHeadingFont = await mobileStudioPage.locator('.modal--observe .modal-heading h2').evaluate(el => Number.parseFloat(getComputedStyle(el).fontSize));
      assert.ok(mobileHeadingFont <= 18, `Mobile modal heading should stay compact <= 18px, got ${mobileHeadingFont}`);
      assert.equal((await mobileStudioPage.locator('.studio-error-badge').first().textContent())?.trim(), '!', 'Failed custom source should render red ! badge');
      await mobileStudioPage.locator('.studio-form input[type="url"]').fill('https://feeds.example.org/another/extremely/long/feed/endpoint/with/query?token=abcdef1234567890');
      await mobileStudioPage.locator('.studio-checkbox input[type="checkbox"]').check();
      for (let tabIdx = 0; tabIdx < 3; tabIdx += 1) {
        await mobileStudioPage.locator('.studio-tabs button').nth(tabIdx).click();
        await verifyModalNoOverflow(mobileStudioPage, `mobile-studio-tab-${tabIdx}`);
      }
      assert.equal(await mobileStudioPage.locator('.studio-cloud-card button').count(), 0, 'Standard build must not show the mobile Source Studio waitlist');
      assert.equal(await mobileStudioPage.locator('.studio-dev-details').getAttribute('open'), null, 'Developer self-host details should start collapsed');
      await mobileStudioPage.keyboard.press('Escape');
      assert.equal(await mobileStudioPage.locator('.modal--observe').count(), 0, 'Escape should close mobile Source Studio');
    }
    await mobile.context.close();

    // 3. Small iPhone 375x667 offline QA (unobstructed globe + drawer toggle)
    const smallIphone = await createOfflineContext(
      browser,
      { viewport: { width: 375, height: 667 }, locale: 'zh-CN' },
      errors,
      blockedRequests,
    );
    const smallPage = await smallIphone.openPage('small-iphone');
    await smallPage.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    await smallPage.waitForSelector('.rail-toggle');
    await smallPage.waitForSelector('canvas[data-ready="true"]');
    assert.equal(await smallPage.locator('.gpu-notice').count(), 0, 'Small iPhone WebGL2 scene should initialize cleanly');
    assert.equal(await smallPage.locator('.rail-dock').getAttribute('data-open'), 'false', 'Small iPhone drawer should start collapsed');
    assert.equal(await smallPage.locator('.edition').isVisible(), false, 'Small iPhone should hide redundant .edition overlay');
    assert.equal(await smallPage.locator('.hero-copy h1').isVisible(), false, 'Small iPhone should hide large .hero-copy headline');
    assert.equal(await smallPage.locator('.scope-stats').isVisible(), true, 'Small iPhone should keep compact .scope-stats visible');
    assert.equal(await smallPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'Small iPhone 375x667 horizontal overflow');
    assert.equal(await smallPage.evaluate(() => document.documentElement.scrollHeight > window.innerHeight), false, 'Small iPhone 375x667 vertical overflow');
    await verifyTopbarNoOverlap(smallPage, 'small-iphone-zh-CN');
    await verifySceneControlsLayout(smallPage, 'bottom');
    const smallSat = smallPage.locator('.waitlist-satellite-trigger');
    assert.equal(await smallSat.count(), Number(officialDemo), 'Only the official demo shows a small-screen satellite');
    if (officialDemo) {
      const smallSatBox = await smallSat.boundingBox();
      assert.ok(smallSatBox && smallSatBox.width >= 36 && smallSatBox.height >= 36 && smallSatBox.x + smallSatBox.width <= 375, 'Small iPhone waitlist satellite should fit inside 375px');
    }
    const smallBookmarkBox = await smallPage.locator('.chrome-bookmark').boundingBox();
    assert.ok(smallBookmarkBox && smallBookmarkBox.width >= 36 && smallBookmarkBox.height >= 36 && smallBookmarkBox.x + smallBookmarkBox.width <= 375, 'Small iPhone edge bookmark should fit cleanly inside 375px');
    await smallPage.locator('.search-toggle').click();
    const smallSearchBox = await smallPage.locator('.search-panel').boundingBox();
    assert.ok(smallSearchBox && smallSearchBox.x >= 0 && smallSearchBox.x + smallSearchBox.width <= 375, 'Small iPhone fixed search bar should fit inside 375px');
    assert.equal(await smallPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'Small iPhone search bar must not cause horizontal overflow');
    await smallPage.locator('.search-panel > .icon-button').click();
    await smallPage.locator('.rail-toggle').click();
    assert.equal(await smallPage.locator('.rail-dock').getAttribute('data-open'), 'true', 'Clicking .rail-toggle on small iPhone should open drawer');
    await smallIphone.context.close();

    const handheld = await createOfflineContext(browser, {
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, locale: 'zh-CN',
    }, errors, blockedRequests);
    const landscapePage = await handheld.openPage('landscape-phone');
    await landscapePage.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    await landscapePage.locator('.rail-toggle').tap();
    await landscapePage.locator('.event-row').first().tap();
    const landscapeReader = landscapePage.locator('.reader');
    const readingTitle = await landscapeReader.locator('h2').textContent();
    await landscapePage.setViewportSize({ width: 844, height: 390 });
    for (const [width, height] of [[844, 390], [667, 375]]) {
      await landscapePage.setViewportSize({ width, height });
      await landscapePage.waitForFunction(({ width, height }) => {
        const canvas = document.querySelector('canvas');
        return canvas?.dataset.width === String(width) && canvas.dataset.height === String(height);
      }, { width, height });
      assert.equal(await landscapeReader.locator('h2').textContent(), readingTitle, 'Rotation must preserve the open article');
      const box = await landscapeReader.boundingBox();
      assert.ok(box && box.x > 0 && box.x + box.width <= width && box.y > 0 && box.y + box.height <= height && box.height >= 140,
        `Landscape reader must remain usable at ${width}×${height}`);
      await verifySceneControlsLayout(landscapePage, 'bottom');
      const pt = await findCanvasPoint(landscapePage, 185, 200);
      await landscapePage.mouse.move(pt.x, pt.y);
      await landscapePage.mouse.wheel(0, -180);
      assert.equal(await landscapePage.locator('.app').getAttribute('data-chrome'), 'visible', 'Zoom must not hide controls while reading');
    }
    await landscapeReader.locator('.reader-actions > button').last().tap();
    for (const locale of ['zh-CN', 'en', 'ja', 'es', 'de']) {
      await landscapePage.locator('.lang-hub-trigger').tap();
      await landscapePage.locator(`.lang-hub [role="option"][data-value="${locale}"]`).tap();
      await landscapePage.keyboard.press('Escape');
      await verifyTopbarNoOverlap(landscapePage, `landscape-${locale}`);
      assert.equal(await landscapePage.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await landscapePage.locator('.help-trigger').tap();
      await landscapePage.locator('.help-actions button').tap();
      const wideGuide = landscapePage.locator('.modal--onboarding');
      await verifyModalNoOverflow(landscapePage, `landscape-guide-${locale}`);
      await wideGuide.locator('.onboarding-guide-skip').tap();
    }
    const landscapeControl = await landscapePage.locator('.search-toggle').boundingBox();
    assert.ok(landscapeControl && landscapeControl.width >= 36 && landscapeControl.height >= 36);
    await landscapePage.locator('.search-toggle').tap();
    await landscapePage.locator('.search-panel input').fill('atlas');
    await landscapePage.locator('.search-panel > .icon-button').tap();
    await handheld.context.close();

    const tablet = await createOfflineContext(browser, {
      viewport: { width: 1024, height: 768 }, hasTouch: true, locale: 'en',
    }, errors, blockedRequests);
    const tabletPage = await tablet.openPage('tablet');
    await tabletPage.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    const tabletBookmark = tabletPage.locator('.chrome-bookmark');
    await tabletBookmark.tap();
    assert.equal(await tabletPage.locator('.app').getAttribute('data-chrome'), 'hidden');
    await tabletBookmark.tap();
    assert.equal(await tabletPage.locator('.app').getAttribute('data-chrome'), 'visible');
    await tabletPage.waitForSelector('canvas[data-ready="true"]');
    const pinchA = await findCanvasPoint(tabletPage, 380, 400);
    const pinchB = await findCanvasPoint(tabletPage, 540, 400);
    const touch = await tablet.context.newCDPSession(tabletPage);
    const touchPoints = [{ ...pinchA, id: 1 }, { ...pinchB, id: 2 }];
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ ...touchPoints[0], x: pinchA.x - 56 }, { ...touchPoints[1], x: pinchB.x + 56 }],
    });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await tabletPage.waitForSelector('.app[data-chrome=hidden]', { state: 'attached' });
    await tabletBookmark.tap();
    assert.equal(await tabletPage.locator('.app').getAttribute('data-chrome'), 'visible', 'Pad bookmark should restore chrome after a two-finger zoom');
    await tablet.context.close();

    const about = await createOfflineContext(browser, {
      viewport: { width: 1440, height: 900 }, locale: 'en',
    }, errors, blockedRequests);
    const aboutPage = await about.openPage('about');
    await aboutPage.goto(`${pathToFileURL(path.join(root, 'public/about/index.html')).href}?lang=en`);
    const heading = aboutPage.locator('main h1');
    const english = await heading.textContent();
    assert.ok(english?.trim(), 'About must explain the project in its initial locale');
    assert.equal(await aboutPage.locator('header a[href="../"]').count(), 2, 'About must link back to the existing globe route');
    await aboutPage.setViewportSize({ width: 390, height: 844 });
    for (const lang of ['zh-CN', 'ja', 'es', 'de']) {
      await aboutPage.locator(`[data-lang="${lang}"]`).click();
      assert.equal(await aboutPage.locator('html').getAttribute('lang'), lang);
      assert.notEqual(await heading.textContent(), english);
      assert.equal(await aboutPage.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    }
    await about.context.close();

    const observatory = await createOfflineContext(browser, { viewport: { width: 1440, height: 900 }, locale: 'en', hasTouch: true }, errors, blockedRequests);
    await observatory.context.setOffline(true);
    const sky = await observatory.openPage('observatory');
    await sky.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    if (officialDemo) {
      for (const [width, height] of [[1440, 900], [390, 844], [375, 667]]) {
        await sky.setViewportSize({ width, height });
        for (const locale of ['en', 'zh-CN', 'ja', 'es', 'de']) {
          await sky.locator('.lang-hub-trigger').tap();
          await sky.locator(`.lang-hub-popover [role="option"][data-value="${locale}"]`).tap();
          await sky.keyboard.press('Escape');
          await verifyTopbarNoOverlap(sky, `${width}-${locale}`);
          const box = await sky.locator('.observe-trigger').boundingBox();
          assert.ok(box && box.width >= 36 && box.height >= 36 && box.y >= 0 && box.x + box.width <= width);
          await sky.locator('.observe-trigger').tap();
          await sky.waitForSelector('.observatory-demo-gate');
          assert.equal(await sky.locator('.observatory form, .observatory input, .observatory select, .studio-form').count(), 0);
          await verifyModalNoOverflow(sky, `observatory-demo-${width}-${locale}`);
          await sky.keyboard.press('Escape');
          assert.equal(await sky.locator('.modal--observe').count(), 0);
        }
      }
      await observatory.context.close();
    } else {
      for (const [width, height] of [[1440, 900], [390, 844], [375, 667]]) {
        await sky.setViewportSize({ width, height });
        for (const locale of ['en', 'zh-CN', 'ja', 'es', 'de']) {
          await sky.locator('.lang-hub-trigger').tap();
          await sky.locator(`.lang-hub-popover [role="option"][data-value="${locale}"]`).tap();
          await sky.keyboard.press('Escape');
          await verifyTopbarNoOverlap(sky, `${width}-${locale}`);
          const box = await sky.locator('.observe-trigger').boundingBox();
          assert.ok(box && box.width >= 36 && box.height >= 36 && box.y >= 0 && box.x + box.width <= width);
          await sky.locator('.observe-trigger').tap();
          assert.equal(await sky.locator('.observe-example').count(), 2);
          await sky.locator('.observe-example').nth(locale === 'ja' ? 1 : 0).tap();
          await sky.locator('.observe-input button').tap();
          await sky.locator('.observe-results button[aria-pressed=true]').waitFor();
          await verifyModalNoOverflow(sky, `observatory-${width}-${locale}`);
          assert.equal(await sky.locator('.modal--observe').evaluate(el => getComputedStyle(el).touchAction), 'pan-y');
          await sky.locator('.observe-manual').tap();
          await sky.waitForSelector('.studio-form');
          await verifyModalNoOverflow(sky, 'manage-' + width + '-' + locale);
          await sky.locator('[data-tab=follow]').tap();
          await sky.locator('.observatory .observe-primary').tap();
          await sky.locator('.observe-input').waitFor();
          await sky.keyboard.press('Escape');
        }
      }
      await sky.locator('.observe-trigger').tap();
      await sky.locator('.observe-example').first().tap();
      await sky.locator('.observe-input button').tap();
      await sky.locator('.observe-tags input').fill('field, oceans');
      await sky.locator('.observe-settings .atlas-select-trigger').last().tap();
      await sky.locator('.observe-settings .atlas-select-option[data-value="120"]').tap();
      await sky.locator('.observe-settings .observe-check input').last().check();
      await sky.locator('.observe-query').fill('Pacific');
      await sky.locator('.observe-settings button.observe-primary').tap();
      await sky.locator('.observe-saved .observe-open').tap();
      await sky.locator('.reader .source-link').first().waitFor();
      await sky.keyboard.press('Escape');
      await sky.locator('.observe-trigger').tap();
      await sky.locator('[data-tab=follow]').tap();
      assert.equal(await sky.locator('.observe-watch strong').textContent(), 'Pacific');
      await sky.locator('.observe-watch .observe-stop').tap();
      await sky.locator('[data-tab=inbox]').tap();
      await sky.locator('.observe-check input').check();
      await sky.locator('.letter-row').first().tap();
      await sky.locator('.open-letter .letter-evidence a').first().waitFor();
      await sky.locator('.letter-actions .observe-primary').tap();
      await sky.locator('.observe-settings button.observe-primary').tap();
      await sky.locator('.observe-saved').waitFor();
      await sky.reload({ waitUntil: 'domcontentloaded' });
      await sky.locator('.rail-toggle').tap();
      await sky.locator('.tag-filter-bar button').filter({ hasText: '#oceans' }).tap();
      assert.ok(await sky.locator('.event-row').count() > 0);
      await observatory.context.close();
      for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
        await verifyGroupedLetters(browser, targetUrl, errors, blockedRequests, viewport);
      }
      await verifyFeedChecks(browser, targetUrl, errors, blockedRequests);
      await verifyCatalogDelivery(browser, targetUrl, errors, blockedRequests);
    }

    if (!officialDemo) await verifyRenderBudget(browser, targetUrl, errors, blockedRequests);

    assert.deepEqual(blockedRequests, [], `Expected zero external network requests, got: ${blockedRequests.join(', ')}`);
    assert.deepEqual(errors, [], `Expected zero browser errors, got: ${errors.join('; ')}`);

    const elapsedMs = Date.now() - startedAt;
    console.log(`[verify:ui] PASS (gl=${glMode}, reducedMotion=reduce, elapsed=${elapsedMs}ms)`);
  } finally {
    process.removeListener('SIGINT', onSigInt);
    process.removeListener('SIGTERM', onSigTerm);
    if (!closing) await browser.close().catch(() => {});
  }
}

run().catch(error => {
  console.error(`[verify:ui] FAIL: ${error instanceof Error ? error.stack || error.message : String(error)}`);
  process.exitCode = 1;
});
