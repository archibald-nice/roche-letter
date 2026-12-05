import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';

const project = fileURLToPath(new URL('../', import.meta.url));

test('invalid content cannot replace the last usable offline build', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'atlas-build-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const dir of ['scripts', 'src/data', 'dist']) await mkdir(path.join(root, dir), { recursive: true });
  for (const file of ['scripts/build.mjs', 'src/domain.ts', 'src/data/snapshot.json']) await cp(path.join(project, file), path.join(root, file));
  await symlink(path.join(project, 'node_modules'), path.join(root, 'node_modules'), 'dir');
  const destination = path.join(root, 'dist/index.html');
  const validBuild = '<!doctype html><title>Existing usable build</title>';
  await writeFile(destination, validBuild);
  const snapshotPath = path.join(root, 'src/data/snapshot.json');
  const snapshot = JSON.parse(await readFile(snapshotPath, 'utf8'));
  snapshot.events[0].sources[0].url = 'javascript:unsafe()';
  await writeFile(snapshotPath, JSON.stringify(snapshot));
  const result = await new Promise(resolve => {
    execFile(process.execPath, [path.join(root, 'scripts/build.mjs')], { timeout: 15_000 }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr }));
  });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /HTTPS/);
  assert.equal(await readFile(destination, 'utf8'), validBuild);
});

test('offline build includes social share cards and zero-white-flash boot shell', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'atlas-share-build-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const outputHtml = path.join(dir, 'index.html');
  const result = await new Promise(resolve => {
    execFile(
      process.execPath,
      [
        path.join(project, 'scripts/build.mjs'),
        '--snapshot',
        path.join(project, 'src/data/snapshot.json'),
        '--output',
        outputHtml,
      ],
      { cwd: project, timeout: 30_000 },
      (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr }),
    );
  });
  assert.equal(result.code, 0, result.stderr);
  const html = await readFile(outputHtml, 'utf8');

  // WeChat/QQ 1:1 square card precedes wide og-cover.png card.
  const squareOgIdx = html.indexOf('<meta property="og:image" content="https://archibald-nice.github.io/atlas-dispatch/share-square.jpg">');
  const coverOgIdx = html.indexOf('<meta property="og:image" content="https://archibald-nice.github.io/atlas-dispatch/og-cover.png">');
  assert.ok(squareOgIdx > 0, 'Missing 1:1 square og:image meta');
  assert.ok(coverOgIdx > squareOgIdx, 'Square og:image must appear before wide og-cover.png');
  assert.match(html, /<meta property="og:image:width" content="512">/);
  assert.match(html, /<meta property="og:image:height" content="512">/);
  assert.match(html, /<meta property="og:image:width" content="1440">/);
  assert.match(html, /<meta property="og:image:height" content="860">/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(html, /<meta name="twitter:image" content="https:\/\/archibald-nice\.github\.io\/atlas-dispatch\/og-cover\.png">/);
  assert.match(html, /<meta itemprop="image" content="https:\/\/archibald-nice\.github\.io\/atlas-dispatch\/share-square\.jpg">/);
  assert.match(html, /<link rel="image_src" type="image\/jpeg" href="https:\/\/archibald-nice\.github\.io\/atlas-dispatch\/share-square\.jpg">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/archibald-nice\.github\.io\/atlas-dispatch\/">/);
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /WeixinJSBridge/);

  // Zero-white-flash boot shell and strict offline body guarantee.
  assert.match(html, /<html[^>]+style="background:#0b1518/);
  assert.match(html, /<body[^>]+style="[^"]*background:#0b1518/);
  assert.match(html, /<div id="root"><div class="atlas-boot"/);
  const bodyHtml = html.slice(html.indexOf('<body'));
  assert.doesNotMatch(bodyHtml, /<img\b[^>]+src=["'](?:https?:)?\//i, 'Body must not emit external or root-relative <img> requests in offline HTML');
});
