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

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--software-gl') {
      softwareGl = true;
    } else if (arg === '--file') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('Missing path after --file. Usage: node scripts/verify-ui.mjs [--file <path>] [--software-gl]');
      }
      filePath = path.resolve(value);
      i += 1;
    } else if (arg === '-h' || arg === '--help') {
      console.log('Usage: node scripts/verify-ui.mjs [--file <path>] [--software-gl]');
      process.exit(0);
    } else {
      throw new Error(`Unknown flag: ${arg}. Usage: node scripts/verify-ui.mjs [--file <path>] [--software-gl]`);
    }
  }

  return { filePath, softwareGl };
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
      browser: await chromium.launch({ headless: true }),
      glMode: softwareGl ? 'software' : 'default',
    };
  }

  try {
    const browser = await chromium.launch({
      headless: true,
      args: ['--use-gl=angle', '--use-angle=metal'],
    });
    return { browser, glMode: 'metal' };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`[verify:ui] Metal launch unavailable (${reason}); retrying with default headless GL args.`);
    return {
      browser: await chromium.launch({ headless: true }),
      glMode: 'default-fallback',
    };
  }
}

async function createOfflineContext(browser, options, errors, blockedRequests) {
  const context = await browser.newContext({
    ...options,
    // Halts AtlasScene's continuous rAF loop after initial WebGL2 frame render.
    reducedMotion: 'reduce',
  });
  context.setDefaultTimeout(5000);
  context.setDefaultNavigationTimeout(8000);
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

async function verifyGlobeDrag(page) {
  const markerPositions = () => page.evaluate(async () => {
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    return [...document.querySelectorAll('.atlas-marker')].map(marker => marker.style.transform);
  });
  const canvas = page.locator('canvas[data-ready="true"]');
  const { mouse } = page;
  const initial = await markerPositions();
  await mouse.move(620, 260);
  await mouse.down();
  await mouse.move(720, 260);
  const dragged = await markerPositions();
  assert.notDeepEqual(dragged, initial, 'Dragging should rotate the globe');

  // Simulate the canvas missing both notifications that normally end a drag.
  await page.evaluate(() => {
    for (const type of ['pointerup', 'lostpointercapture']) {
      window.addEventListener(type, event => event.stopPropagation(), { capture: true, once: true });
    }
  });
  await mouse.up();
  await mouse.move(820, 260);
  assert.deepEqual(await markerPositions(), dragged, 'Hover after a missed release must not rotate the globe');

  await mouse.down();
  // Release capture during this move; Chromium delivers lostpointercapture before the next move.
  await canvas.evaluate(element => {
    element.addEventListener('pointermove', event => element.releasePointerCapture(event.pointerId), { once: true });
  });
  await mouse.move(720, 260);
  const beforeCaptureLoss = await markerPositions();
  assert.notDeepEqual(beforeCaptureLoss, dragged, 'The next drag should rotate without a reload');
  await mouse.move(620, 260);
  assert.deepEqual(await markerPositions(), beforeCaptureLoss, 'Losing pointer capture must end the drag even with the button held');
  await mouse.up();
}

async function run() {
  const startedAt = Date.now();
  const { filePath, softwareGl } = parseArgs(process.argv.slice(2));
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
    await verifyGlobeDrag(page);

    // Interactive bottom theme legend
    const themeBtns = page.locator('.theme-legend button');
    assert.equal(await themeBtns.count(), 4, 'Expected 4 theme legend buttons');
    await themeBtns.first().click();
    assert.equal(await themeBtns.first().getAttribute('aria-pressed'), 'true');
    assert.match(await page.evaluate(() => location.hash), /theme=/);
    await themeBtns.first().click();
    assert.equal(await themeBtns.first().getAttribute('aria-pressed'), 'false');

    // Open first article -> Reader opens, marked read, press 's' -> star toggles
    await page.locator('.event-row').first().click();
    await page.waitForSelector('.reader');
    const firstTitle = (await page.locator('#reader-title').textContent())?.trim();
    assert.ok(firstTitle, 'Reader title should be non-empty');
    assert.match(await page.evaluate(() => location.hash), /event=/);

    await page.keyboard.press('s');
    await page.locator('.reader-toolbar button[aria-pressed="true"]').first().waitFor();

    // Locked reading: theme filter & layout switch keep Reader open
    await themeBtns.nth(2).click();
    assert.equal(await page.locator('.reader').count(), 1, 'Reader must stay open when toggling theme filter');
    await page.locator('.layout-toggle button').nth(1).click();
    assert.equal(await page.locator('.reader').count(), 1, 'Reader must stay open when switching layout');
    await themeBtns.nth(2).click();
    await page.locator('.layout-toggle button').nth(0).click();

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
    assert.equal(await readingPills.count(), 3, 'Expected All / Unread / Starred pills');
    await readingPills.nth(2).click();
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
    const multiEventMarker = page.locator('.atlas-marker[data-count]:not([data-count="0"], [data-count="1"]):visible').first();
    await multiEventMarker.click();
    assert.equal(await page.locator('.reader').count(), 0, 'Picking a multi-event marker should close Reader');
    const placeRail = page.locator('.dispatch-rail.is-open');
    await placeRail.waitFor();
    const returnLink = placeRail.locator('.return-link');
    await returnLink.waitFor();
    assert.ok((await placeRail.locator('.event-row').count()) > 1, 'Place rail should list multiple dispatches');
    await returnLink.click();
    assert.equal(await returnLink.count(), 0, 'Returning should clear the place group');

    // Source Studio: 6 built-in presets, plus offline metadata edit & Refresh All on seeded custom source
    await page.locator('.add-source-trigger').click();
    await page.waitForSelector('.modal--studio');
    assert.equal(await page.locator('.studio-presets button').count(), 6, 'Expected 6 built-in presets');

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
    await page2.locator('.add-source-trigger').click();
    await page2.waitForSelector('.studio-custom-list li');
    assert.equal(await page2.locator('.studio-custom-list header button').count(), 1, 'Expected Refresh All button');
    await page2.locator('.studio-item-actions button').first().click();
    await page2.locator('.studio-form input[type="text"]').first().fill('QA Feed Renamed');
    await page2.locator('.studio-form .studio-actions button').nth(1).click();
    assert.equal((await page2.locator('.studio-custom-list li strong').first().textContent())?.trim(), 'QA Feed Renamed');
    assert.equal(await page2.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'Desktop 1440x900 horizontal overflow');
    await page2.keyboard.press('Escape');
    for (const loc of ['ja', 'es', 'de']) {
      await page2.locator('.locale-select .atlas-select-trigger').click();
      await page2.locator(`.locale-select [role="option"][data-value="${loc}"]`).click();
      assert.equal(await page2.evaluate(() => document.documentElement.lang), loc, `Desktop should switch lang to ${loc}`);
      assert.equal(await page2.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, `Desktop 1440x900 horizontal overflow in ${loc}`);
    }
    await desktop.context.close();

    // 2. Narrow 390x844 offline QA
    const mobile = await createOfflineContext(
      browser,
      { viewport: { width: 390, height: 844 }, locale: 'en-US' },
      errors,
      blockedRequests,
    );
    const mobilePage = await mobile.openPage('mobile');
    await mobilePage.goto(`${targetUrl}#theme=earth`, { waitUntil: 'domcontentloaded' });
    await mobilePage.waitForSelector('.rail-toggle');
    await mobilePage.waitForSelector('canvas[data-ready="true"]');
    assert.equal(await mobilePage.locator('.gpu-notice').count(), 0, 'Mobile WebGL2 scene should initialize cleanly');
    if ((await mobilePage.locator('.rail-dock').getAttribute('data-open')) !== 'true') {
      await mobilePage.locator('.rail-toggle').click();
    }
    await mobilePage.waitForSelector('.theme-filter-chip');
    assert.equal(await mobilePage.locator('.theme-filter-chip').isVisible(), true, 'Mobile theme filter chip must be visible');
    await mobilePage.locator('.theme-filter-chip').click();
    assert.equal(await mobilePage.locator('.theme-filter-chip').count(), 0, 'Clicking mobile theme chip should clear theme filter');
    assert.equal(await mobilePage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'Mobile 390x844 horizontal overflow');
    for (const loc of ['ja', 'es', 'de']) {
      await mobilePage.locator('.locale-select .atlas-select-trigger').click();
      await mobilePage.locator(`.locale-select [role="option"][data-value="${loc}"]`).click();
      assert.equal(await mobilePage.evaluate(() => document.documentElement.lang), loc, `Mobile should switch lang to ${loc}`);
      assert.equal(await mobilePage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, `Mobile 390x844 horizontal overflow in ${loc}`);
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
    await smallPage.locator('.rail-toggle').click();
    assert.equal(await smallPage.locator('.rail-dock').getAttribute('data-open'), 'true', 'Clicking .rail-toggle on small iPhone should open drawer');
    await smallIphone.context.close();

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
