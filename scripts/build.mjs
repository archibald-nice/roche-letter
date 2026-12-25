import { build } from 'esbuild';
import { constants } from 'node:fs';
import { access, copyFile, readFile, mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { validateSnapshot } from '../src/domain.ts';
import { sanitizeWaitlistEndpoint, sanitizeWeb3FormsKey } from '../src/waitlistState.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
let officialDemo = false;
let emptySnapshot = false;
let snapshotArg = null;
let outputArg = null;
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--official-demo') {
    officialDemo = true;
  } else if (arg === '--empty-snapshot') {
    emptySnapshot = true;
  } else if (arg === '--snapshot' && args[i + 1]) {
    snapshotArg = args[++i];
  } else if (arg === '--output' && args[i + 1]) {
    outputArg = args[++i];
  } else {
    throw new Error('用法：node scripts/build.mjs [--official-demo] [--empty-snapshot] [--snapshot <文件>] [--output <文件>]');
  }
}
if (emptySnapshot && snapshotArg) {
  throw new Error('--empty-snapshot 不能与 --snapshot 同时使用。');
}
const waitlistEndpoint = officialDemo ? sanitizeWaitlistEndpoint(process.env.ATLAS_WAITLIST_ENDPOINT) : '';
const web3formsKey = officialDemo ? sanitizeWeb3FormsKey(process.env.ATLAS_BUILD_WEB3FORMS_FORM) : '';
if (officialDemo && !web3formsKey && !waitlistEndpoint) {
  throw new Error('Official demo build requires a valid waitlist target.');
}
const defaultSnapshot = path.join(root, 'src/data/snapshot.json');
const boundariesAsset = path.join(root, 'assets/country-boundaries.json');
const landPointsAsset = path.join(root, 'assets/land-points.json');
const snapshot = emptySnapshot
  ? JSON.stringify({ schemaVersion: 1, generatedAt: new Date().toISOString(), sources: [], events: [] })
  : await readFile(snapshotArg ?? defaultSnapshot, 'utf8');
validateSnapshot(JSON.parse(snapshot));
const destination = path.resolve(outputArg ?? path.join(root, 'dist/index.html'));

function encodeDeltaVarint(ints) {
  const bytes = [];
  for (let i = 0; i < ints.length; i++) {
    const n = ints[i] | 0;
    let u = ((n << 1) ^ (n >> 31)) >>> 0;
    while (u >= 0x80) {
      bytes.push((u & 0x7f) | 0x80);
      u >>>= 7;
    }
    bytes.push(u);
  }
  return Buffer.from(bytes).toString('base64');
}

function packRegionsAsset(raw) {
  const scale = 10000;
  const regions = raw.regions.map(region => {
    const ints = [];
    const shapes = region.polygons.map(polygon => polygon.map(ring => {
      let lx = 0;
      let ly = 0;
      for (let i = 0; i < ring.length; i += 2) {
        const x = Math.round(ring[i] * scale);
        const y = Math.round(ring[i + 1] * scale);
        ints.push(x - lx, y - ly);
        lx = x;
        ly = y;
      }
      return ring.length / 2;
    }));
    return {
      id: region.id,
      iso: region.iso,
      en: region.en,
      zh: region.zh,
      aliases: region.aliases,
      focus: region.focus,
      shapes,
      data: encodeDeltaVarint(ints),
    };
  });
  return { packed: 1, scale, regions };
}

function packLandPointsAsset(points) {
  const scale = 100000;
  const ints = new Array(points.length);
  let lx = 0;
  let ly = 0;
  for (let i = 0; i < points.length; i += 2) {
    const x = Math.round(points[i] * scale);
    const y = Math.round(points[i + 1] * scale);
    ints[i] = x - lx;
    ints[i + 1] = y - ly;
    lx = x;
    ly = y;
  }
  return { packed: 1, scale, count: points.length, data: encodeDeltaVarint(ints) };
}

const result = await build({
  absWorkingDir: root,
  entryPoints: ['src/main.tsx'],
  bundle: true,
  format: 'iife',
  target: ['es2022'],
  minify: true,
  write: false,
  legalComments: 'eof',
  define: {
    'process.env.NODE_ENV': '"production"',
    'process.env.ATLAS_BUILD_WEB3FORMS_FORM': JSON.stringify(web3formsKey),
    'process.env.ATLAS_WAITLIST_ENDPOINT': JSON.stringify(waitlistEndpoint),
  },
  plugins: [
    {
      name: 'atlas-snapshot',
      setup(context) {
        context.onLoad({ filter: /snapshot\.json$/ }, file => file.path === defaultSnapshot
          ? { contents: snapshot, loader: 'json' }
          : undefined);
      },
    },
    {
      name: 'atlas-geo-pack',
      setup(context) {
        context.onLoad({ filter: /(?:country-boundaries|land-points)\.json$/ }, async file => {
          if (file.path === boundariesAsset) {
            const raw = JSON.parse(await readFile(file.path, 'utf8'));
            return { contents: JSON.stringify(packRegionsAsset(raw)), loader: 'json' };
          }
          if (file.path === landPointsAsset) {
            const raw = JSON.parse(await readFile(file.path, 'utf8'));
            return { contents: JSON.stringify(packLandPointsAsset(raw)), loader: 'json' };
          }
          return undefined;
        });
      },
    },
  ],
  outfile: 'app.js',
});
const script = result.outputFiles.find(file => file.path.endsWith('.js')).text.replace(/<\/script/gi, '<\\/script');
const css = await readFile(path.join(root, 'src/styles.css'), 'utf8');
const licenses = (await Promise.all(['react', 'react-dom', 'scheduler', 'three'].map(async name =>
  `${name}\n${await readFile(path.join(root, 'node_modules', name, 'LICENSE'), 'utf8')}`
))).join('\n\n').replaceAll('*/', '* /').replace(/<\/script/gi, '<\\/script');
const FAVICON_DATA_URI = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64' fill='none'%3E%3Crect x='2' y='2' width='60' height='60' rx='14' fill='%230b1518' stroke='%23203840' stroke-width='1.5'/%3E%3Ccircle cx='32' cy='32' r='21' stroke='%23c8dfe4' stroke-width='2.1'/%3E%3Cellipse cx='32' cy='32' rx='10.5' ry='21' stroke='%237ea8b3' stroke-width='1.8' transform='rotate(35 32 32)'/%3E%3Cpath d='M11 35c13.5-12 27-12 42-6' stroke='%23c8dfe4' stroke-width='1.9' stroke-linecap='round'/%3E%3Ccircle cx='45.5' cy='16.5' r='7.5' fill='%23e6bc8a' opacity='.26'/%3E%3Ccircle cx='45.5' cy='16.5' r='4.5' fill='%23e6bc8a' stroke='%230b1518' stroke-width='2.2'/%3E%3C/svg%3E";
const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0b1518"><meta name="color-scheme" content="dark"><link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}"><title>Roche Letter · 洛希来信</title><meta name="description" content="A local-first 3D WebGL2 globe for open news and syndication feeds — evidence-based geolocation, BYO-Feeds (RSS, GeoRSS, JSON Feed, GeoJSON, OPML), zero backend, single-file offline HTML."><meta property="og:type" content="website"><meta property="og:title" content="Roche Letter · Global Intelligence Globe"><meta property="og:description" content="A local-first 3D globe for your own feeds — evidence-based geo, BYO RSS/GeoJSON/OPML, zero tracking, single-file offline HTML."><meta property="og:image" content="https://archibald-nice.github.io/roche-letter/og-cover.png"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="Roche Letter · Global Intelligence Globe"><meta name="twitter:description" content="A local-first 3D globe for your own feeds — evidence-based geo, BYO RSS/GeoJSON/OPML, zero tracking, single-file offline HTML."><meta name="twitter:image" content="https://archibald-nice.github.io/roche-letter/og-cover.png"><style>${css}</style></head><body><div id="root"></div><script>/*! ${licenses} */\n${script}</script></body></html>`;
await mkdir(path.dirname(destination), { recursive: true });
const temporary = path.join(path.dirname(destination), `.index.${randomUUID()}.tmp`);
try {
  await writeFile(temporary, html, { flag: 'wx' });
  await rename(temporary, destination);
} catch (error) {
  await unlink(temporary).catch(() => {});
  throw error;
}
if (!outputArg) {
  const llmsSource = path.join(root, 'llms.txt');
  const hasLlms = await access(llmsSource, constants.F_OK).then(() => true, () => false);
  if (hasLlms) await copyFile(llmsSource, path.join(path.dirname(destination), 'llms.txt'));
}
const htmlBytes = Buffer.byteLength(html);
const jsBytes = Buffer.byteLength(script);
const cssBytes = Buffer.byteLength(css);
const snapshotBytes = Buffer.byteLength(snapshot);
const toKiB = bytes => (bytes / 1024).toFixed(0);
console.log(`Built ${path.relative(root, destination)} (${toKiB(htmlBytes)} KiB: js ${toKiB(jsBytes)} KiB, css ${toKiB(cssBytes)} KiB, snapshot ${toKiB(snapshotBytes)} KiB). Open directly; no server required.`);
const budgetWarnings = [];
if (htmlBytes > 3 * 1024 * 1024) budgetWarnings.push(`HTML ${toKiB(htmlBytes)} KiB > 3072 KiB`);
if (cssBytes > 150 * 1024) budgetWarnings.push(`CSS ${toKiB(cssBytes)} KiB > 150 KiB`);
if (snapshotBytes > 600 * 1024) budgetWarnings.push(`snapshot ${toKiB(snapshotBytes)} KiB > 600 KiB`);
if (budgetWarnings.length) {
  const message = `[budget warning] Single-file bundle budget exceeded: ${budgetWarnings.join(', ')}`;
  if (process.env.ATLAS_ENFORCE_BUDGET === '1') {
    throw new Error(message);
  }
  console.warn(message);
}
