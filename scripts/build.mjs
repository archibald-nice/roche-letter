import { build } from 'esbuild';
import { constants } from 'node:fs';
import { access, copyFile, readFile, mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { validateSnapshot } from '../src/domain.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
if (args.length && (args.length !== 4 || args[0] !== '--snapshot' || !args[1] || args[2] !== '--output' || !args[3])) {
  throw new Error('用法：node scripts/build.mjs [--snapshot <文件> --output <文件>]');
}
const defaultSnapshot = path.join(root, 'src/data/snapshot.json');
const boundariesAsset = path.join(root, 'assets/country-boundaries.json');
const landPointsAsset = path.join(root, 'assets/land-points.json');
const snapshot = await readFile(args[1] ?? defaultSnapshot, 'utf8');
validateSnapshot(JSON.parse(snapshot));
const destination = path.resolve(args[3] ?? path.join(root, 'dist/index.html'));
const rawWaitlistUrl = (process.env.ATLAS_WAITLIST_URL ?? '').trim();
const waitlistUrl = rawWaitlistUrl.startsWith('https://') ? rawWaitlistUrl : '';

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
    'process.env.ATLAS_WAITLIST_URL': JSON.stringify(waitlistUrl),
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
const SITE_URL = 'https://archibald-nice.github.io/atlas-dispatch/';
const SHARE_SQUARE_URL = `${SITE_URL}share-square.jpg`;
const SHARE_COVER_URL = `${SITE_URL}og-cover.png`;
const SHARE_TITLE = 'Atlas Dispatch · 环讯 Atlas';
const SHARE_DESCRIPTION = 'A local-first 3D WebGL2 globe for open news and syndication feeds — evidence-based geolocation, BYO-Feeds (RSS, GeoRSS, JSON Feed, GeoJSON, OPML), zero backend, single-file offline HTML.';
const SHARE_ALT = 'Atlas Dispatch 3D particle globe and evidence-pinned dispatches';
const BOOT_CSS = '.atlas-boot{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:radial-gradient(ellipse at 54% 44%,#142a2b 0,transparent 58%),#0b1518;color:#eeeae1;font-family:Inter,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;text-align:center;user-select:none}.atlas-boot-ring{width:54px;height:54px;display:grid;place-items:center;animation:atlas-pulse 2.2s ease-in-out infinite}.atlas-boot-title{font-size:15px;letter-spacing:.2em;font-weight:500}.atlas-boot-sub{font:10px/1.4 "SFMono-Regular",Consolas,monospace;letter-spacing:.22em;color:#92a39e;text-transform:uppercase}@keyframes atlas-pulse{0%,100%{opacity:.78;transform:scale(1)}50%{opacity:1;transform:scale(1.04)}}@media(prefers-reduced-motion:reduce){.atlas-boot-ring{animation:none}}';
const BOOT_MARKUP = '<div class="atlas-boot" role="status" aria-label="Loading Atlas Dispatch"><div class="atlas-boot-ring" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 64 64" fill="none"><rect x="2" y="2" width="60" height="60" rx="14" fill="#0b1518" stroke="#203840" stroke-width="1.5"/><circle cx="32" cy="32" r="21" stroke="#c8dfe4" stroke-width="2.1"/><ellipse cx="32" cy="32" rx="10.5" ry="21" stroke="#7ea8b3" stroke-width="1.8" transform="rotate(35 32 32)"/><path d="M11 35c13.5-12 27-12 42-6" stroke="#c8dfe4" stroke-width="1.9" stroke-linecap="round"/><circle cx="45.5" cy="16.5" r="7.5" fill="#e6bc8a" opacity=".26"/><circle cx="45.5" cy="16.5" r="4.5" fill="#e6bc8a" stroke="#0b1518" stroke-width="2.2"/></svg></div><div class="atlas-boot-title">环讯 Atlas</div><div class="atlas-boot-sub">ATLAS DISPATCH · INITIALIZING GLOBE</div></div>';
const WEIXIN_SHARE_SCRIPT = '(function(){function bind(){if(typeof window.WeixinJSBridge==="undefined")return;var title=document.title;var desc=(document.querySelector(\'meta[property="og:description"]\')||{}).content||"";var img=(document.querySelector(\'link[rel="image_src"]\')||{}).href||"";var link=window.location.href.split("#")[0];function payload(){return{appid:"",img_url:img,img_width:"512",img_height:"512",link:link,desc:desc,title:title}}window.WeixinJSBridge.on("menu:share:appmessage",function(){window.WeixinJSBridge.invoke("sendAppMessage",payload())});window.WeixinJSBridge.on("menu:share:timeline",function(){window.WeixinJSBridge.invoke("shareTimeline",payload())})}if(typeof window.WeixinJSBridge!=="undefined"){bind()}else if(document.addEventListener){document.addEventListener("WeixinJSBridgeReady",bind,false)}})();';
const html = `<!doctype html>
<html lang="zh-CN" style="background:#0b1518;color:#eeeae1"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0b1518"><meta name="color-scheme" content="dark"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="Atlas Dispatch"><link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}"><link rel="canonical" href="${SITE_URL}"><link rel="image_src" type="image/jpeg" href="${SHARE_SQUARE_URL}"><title>${SHARE_TITLE}</title><meta name="description" content="${SHARE_DESCRIPTION}"><meta itemprop="name" content="${SHARE_TITLE}"><meta itemprop="description" content="${SHARE_DESCRIPTION}"><meta itemprop="image" content="${SHARE_SQUARE_URL}"><meta property="og:type" content="website"><meta property="og:site_name" content="Atlas Dispatch"><meta property="og:url" content="${SITE_URL}"><meta property="og:title" content="${SHARE_TITLE}"><meta property="og:description" content="${SHARE_DESCRIPTION}"><meta property="og:image" content="${SHARE_SQUARE_URL}"><meta property="og:image:secure_url" content="${SHARE_SQUARE_URL}"><meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="512"><meta property="og:image:height" content="512"><meta property="og:image:alt" content="${SHARE_ALT}"><meta property="og:image" content="${SHARE_COVER_URL}"><meta property="og:image:secure_url" content="${SHARE_COVER_URL}"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1440"><meta property="og:image:height" content="860"><meta property="og:image:alt" content="${SHARE_ALT}"><meta property="og:locale" content="en_US"><meta property="og:locale:alternate" content="zh_CN"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:url" content="${SITE_URL}"><meta name="twitter:title" content="${SHARE_TITLE}"><meta name="twitter:description" content="${SHARE_DESCRIPTION}"><meta name="twitter:image" content="${SHARE_COVER_URL}"><meta name="twitter:image:alt" content="${SHARE_ALT}"><style>${BOOT_CSS}</style><style>${css}</style></head><body style="margin:0;background:#0b1518;color:#eeeae1"><div id="root">${BOOT_MARKUP}</div><script>${WEIXIN_SHARE_SCRIPT}</script><script>/*! ${licenses} */\n${script}</script></body></html>`;
await mkdir(path.dirname(destination), { recursive: true });
const temporary = path.join(path.dirname(destination), `.index.${randomUUID()}.tmp`);
try {
  await writeFile(temporary, html, { flag: 'wx' });
  await rename(temporary, destination);
} catch (error) {
  await unlink(temporary).catch(() => {});
  throw error;
}
if (args.length === 0) {
  const staticAssets = [
    [path.join(root, 'llms.txt'), 'llms.txt'],
    [path.join(root, 'docs/images/share-square.jpg'), 'share-square.jpg'],
    [path.join(root, 'docs/images/hero-globe.png'), 'og-cover.png'],
  ];
  for (const [source, name] of staticAssets) {
    const exists = await access(source, constants.F_OK).then(() => true, () => false);
    if (exists) await copyFile(source, path.join(path.dirname(destination), name));
  }
}
console.log(`Built ${path.relative(root, destination)} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KiB). Open directly; no server required.`);
