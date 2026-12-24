import http from 'node:http';
import dns from 'node:dns/promises';
import net from 'node:net';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalizeUrl, discoverFeedUrl, parseSource } from './adapters.mjs';
import { createFeedPool } from './feed-pool.mjs';
import { inferInterests } from './local-interests.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const HOST = '127.0.0.1';
const PORT = Number(process.env.ATLAS_COMPANION_PORT || 5174);
const MAX_JSON_BODY = 64 * 1024;
const MAX_FEED_BYTES = 4 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const COMPANION_TIMEOUT_MS = 15_000;
const BLOCKED_CONTENT_TYPE = /^(?:image|audio|video)\/|application\/(?:octet-stream|zip|x-msdownload|pdf|x-executable)/i;
const VALID_COMPANION_FORMATS = new Set(['auto', 'feed', 'json-feed', 'geojson', 'eonet', 'gdacs']);
const VALID_COMPANION_THEMES = new Set(['earth', 'economy', 'ai', 'space', 'security']);

export class CompanionError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'CompanionError';
    this.code = code;
    this.status = status;
  }
}

export function validateCompanionPayload(endpoint, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new CompanionError('invalid-request', '请求体必须是 JSON 对象。', 400);
  }
  if (endpoint === 'discover') {
    if (typeof body.url !== 'string' || !body.url.trim() || body.url.length > 2048) {
      throw new CompanionError('invalid-url', 'url 必须是非空字符串且不超过 2048 字符。', 400);
    }
    return body;
  }
  if (endpoint === 'interests') {
    if (!Array.isArray(body.samples) || body.samples.length === 0 || body.samples.length > 24
      || !body.samples.every(item => typeof item === 'string' && item.trim().length > 0 && item.length <= 240)) {
      throw new CompanionError('invalid-request', 'samples 必须是 1–24 条非空短文本数组。', 400);
    }
    return body;
  }
  if (endpoint === 'schedule') {
    const list = body.sources;
    if (list !== undefined && (!Array.isArray(list) || list.length > 50)) {
      throw new CompanionError('invalid-request', 'sources 必须是最多 50 项的数组。', 400);
    }
    if (Array.isArray(list)) {
      for (const item of list) {
        if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id.trim() || item.id.length > 128
          || typeof item.url !== 'string' || !item.url.trim() || item.url.length > 2048) {
          throw new CompanionError('invalid-request', 'schedule 中的每个信源必须包含有效的 id 和 url。', 400);
        }
      }
    }
    return body;
  }
  if (endpoint === 'fetch') {
    if (typeof body.url !== 'string' || !body.url.trim() || body.url.length > 2048) {
      throw new CompanionError('invalid-url', 'url 必须是非空字符串且不超过 2048 字符。', 400);
    }
    if (body.name !== undefined && (typeof body.name !== 'string' || body.name.length > 120)) {
      throw new CompanionError('invalid-request', 'name 长度不能超过 120 字符。', 400);
    }
    if (body.format !== undefined && (typeof body.format !== 'string' || !VALID_COMPANION_FORMATS.has(body.format))) {
      throw new CompanionError('unsupported-format', `不支持的订阅格式：${String(body.format)}`, 400);
    }
    if (body.theme !== undefined && (typeof body.theme !== 'string' || !VALID_COMPANION_THEMES.has(body.theme))) {
      throw new CompanionError('invalid-request', `不支持的主题分类：${String(body.theme)}`, 400);
    }
    if (body.maxEvents !== undefined && (!Number.isFinite(Number(body.maxEvents)) || Number(body.maxEvents) < 1 || Number(body.maxEvents) > 40)) {
      throw new CompanionError('invalid-request', 'maxEvents 必须在 1–40 之间。', 400);
    }
    if (body.tags !== undefined && (!Array.isArray(body.tags) || body.tags.length > 12 || !body.tags.every(t => typeof t === 'string' && t.length <= 32))) {
      throw new CompanionError('invalid-request', 'tags 最多 12 项且每项不超过 32 字符。', 400);
    }
    return body;
  }
  throw new CompanionError('invalid-request', '未知接口。', 404);
}

/**
 * Returns true if an IPv4 or IPv6 address belongs to loopback, private, link-local, or reserved ranges.
 */
export function isBlockedIp(rawIp) {
  if (typeof rawIp !== 'string') return true;
  let ip = rawIp.trim().toLowerCase();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    const bare = ip.split('%')[0];
    if (bare === '::' || bare === '::1') return true;
    if (bare.startsWith('fc') || bare.startsWith('fd')) return true;
    if (/^fe[89ab]/.test(bare)) return true;
    if (bare.startsWith('ff')) return true;
    return false;
  }
  return true;
}

/**
 * Validates that a target URL is HTTPS on default port and resolves exclusively to public IPs.
 */
export async function assertSafePublicUrl(rawUrl, lookupFn = dns.lookup) {
  const canonical = canonicalizeUrl(rawUrl);
  if (!canonical) throw new CompanionError('invalid-url', '仅支持有效的 HTTPS 地址。');
  const url = new URL(canonical);
  if (url.port && url.port !== '443') throw new CompanionError('invalid-url', '仅允许标准 HTTPS (443) 端口。');
  if (net.isIP(url.hostname)) {
    if (isBlockedIp(url.hostname)) throw new CompanionError('private-host', '禁止访问本地或内网 IP 地址。');
    return url.href;
  }
  const records = await lookupFn(url.hostname, { all: true });
  const list = Array.isArray(records) ? records : [records];
  if (!list.length || list.some(r => isBlockedIp(r?.address))) {
    throw new CompanionError('private-host', '目标域名解析到非公网 IP，已拦截。');
  }
  return url.href;
}

/**
 * Fetches a public feed safely with per-hop SSRF re-validation on redirects,
 * streaming size limits, dangerous Content-Type rejection, and XXE guardrails.
 */
export async function fetchSafePublicText(rawUrl, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const lookupFn = options.lookup ?? dns.lookup;
  const timeoutMs = options.timeoutMs ?? COMPANION_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? MAX_FEED_BYTES;
  if (options.validateUrl) options.validateUrl(rawUrl);
  let currentUrl = await assertSafePublicUrl(rawUrl, lookupFn);
  const deadline = AbortSignal.timeout(timeoutMs);

  let response;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    response = await fetchImpl(currentUrl, {
      redirect: 'manual',
      signal: deadline,
      headers: {
        'user-agent': 'RocheLetterCompanion/1.0 (+https://github.com/archibald-nice/roche-letter)',
        accept: 'application/json, application/xml;q=0.9, text/xml;q=0.8, text/html;q=0.7, */*;q=0.5',
      },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers?.get?.('location');
      if (!location) throw new CompanionError('redirect-blocked', `HTTP ${response.status} 重定向缺少目标地址。`);
      if (hop >= (options.maxRedirects ?? MAX_REDIRECTS)) throw new CompanionError('redirect-blocked', '重定向次数过多，已拦截。');
      const nextUrl = new URL(location, currentUrl).href;
      if (options.validateUrl) options.validateUrl(nextUrl);
      currentUrl = await assertSafePublicUrl(nextUrl, lookupFn);
      continue;
    }
    break;
  }

  if (!response?.ok) {
    throw new CompanionError('http', `HTTP ${response?.status ?? 502} ${response?.statusText ?? ''}`.trim());
  }
  const contentType = response.headers?.get?.('content-type') || '';
  if (BLOCKED_CONTENT_TYPE.test(contentType)) {
    throw new CompanionError('unsupported-format', `不允许的内容类型：${contentType}`);
  }

  let text = '';
  if (!response.body) {
    text = typeof response.text === 'function' ? await response.text() : '';
    if (text.length > maxBytes) throw new CompanionError('too-large', '信源响应超过 4 MiB 上限。');
  } else {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel('Response exceeded size limit').catch(() => {});
          throw new CompanionError('too-large', '信源响应超过 4 MiB 上限。');
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    text = new TextDecoder('utf-8').decode(Buffer.concat(chunks.map(chunk => Buffer.from(chunk))));
  }

  if (/<!ENTITY\b/i.test(text) || /<!DOCTYPE\s+(?!html\b)/i.test(text)) {
    throw new CompanionError('unsafe-xml', '检测到不安全的 XML 实体声明（DOCTYPE/ENTITY），已拒绝解析。');
  }
  return options.includeFinalUrl ? { text, url: currentUrl } : text;
}

/**
 * Fetches a feed (or HTML page with <link rel="alternate"> RSS/Atom/JSON Feed) and parses it via adapters.
 */
export async function resolveAndParseFeed(payload, deps = {}) {
  const lookupFn = deps.lookup ?? dns.lookup;
  const fetchFn = deps.fetchText ?? (target => fetchSafePublicText(target, { lookup: lookupFn, fetchImpl: deps.fetchImpl }));
  const safeUrl = await assertSafePublicUrl(payload?.url, lookupFn);
  const format = ['feed', 'json-feed', 'geojson', 'eonet', 'gdacs'].includes(payload?.format)
    ? payload.format
    : 'auto';

  let targetUrl = safeUrl;
  let raw = await fetchFn(targetUrl);
  let discoveredUrl = null;
  if (/^\s*<(?:!doctype|html)\b/i.test(raw)) {
    const found = discoverFeedUrl(raw, targetUrl);
    if (!found) throw new Error('该网页未声明可识别的 RSS / Atom / JSON Feed 订阅链接。');
    discoveredUrl = await assertSafePublicUrl(found, lookupFn);
    targetUrl = discoveredUrl;
    raw = await fetchFn(targetUrl);
  }

  let resolvedFormat = format;
  if (resolvedFormat === 'auto') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('{')) {
      const json = JSON.parse(trimmed);
      if (Array.isArray(json.events)) resolvedFormat = 'eonet';
      else if (Array.isArray(json.features)) resolvedFormat = 'geojson';
      else if (Array.isArray(json.items)) resolvedFormat = 'json-feed';
      else throw new Error('无法识别的 JSON 订阅结构。');
    } else if (/<gdacs:/i.test(trimmed)) {
      resolvedFormat = 'gdacs';
    } else {
      resolvedFormat = 'feed';
    }
  }

  const host = new URL(targetUrl).hostname;
  const name = (typeof payload?.name === 'string' && payload.name.trim()) || host;
  const theme = VALID_COMPANION_THEMES.has(payload?.theme) ? payload.theme : 'earth';
  const tags = [...new Set([payload?.tag, ...(Array.isArray(payload?.tags) ? payload.tags : [])]
    .filter(tag => typeof tag === 'string' && tag.trim()).map(tag => tag.trim().slice(0, 32)))].slice(0, 12);
  const pub = payload?.publisherLocation;
  const publisherLocation = pub && typeof pub.label === 'string' && pub.label.trim()
    && Number.isFinite(Number(pub.lat)) && Math.abs(Number(pub.lat)) <= 90
    && Number.isFinite(Number(pub.lon)) && Math.abs(Number(pub.lon)) <= 180
    ? {
        label: pub.label.trim(),
        lat: Number(pub.lat),
        lon: Number(pub.lon),
        evidence: `用户为 ${name} 声明的发布机构所在地；不表示事件发生地。`,
      }
    : undefined;

  const definition = {
    id: typeof payload?.id === 'string' && payload.id.trim() ? payload.id.trim().slice(0, 48) : `custom-${host}`,
    name,
    shortName: name,
    url: targetUrl,
    policyUrl: targetUrl,
    rights: `本地伴侣接入信源 (${targetUrl})。对外分发前请另行核实来源使用条款。`,
    theme,
    kind: tags[0] || '自定义信源',
    maxEvents: Math.min(40, Math.max(1, Number(payload?.maxEvents) || 15)),
    format: resolvedFormat,
    ...(tags.length ? { tags } : {}),
    ...(publisherLocation ? { publisherLocation } : {}),
  };

  const events = parseSource(raw, definition).map(event => {
    const locations = publisherLocation
      ? [...event.locations.filter(place => place.relation !== 'publisher'), { ...publisherLocation, relation: 'publisher', precision: 'city' }]
      : event.locations;
    if (event.sourceId === definition.id) return { ...event, locations };
    return {
      ...event,
      id: `${definition.id}-${event.id}`,
      sourceId: definition.id,
      theme: definition.theme,
      locations,
      sources: event.sources.map(source => ({ ...source, name })),
    };
  });
  if (!events.length) throw new CompanionError('invalid-feed', '未找到可读取的条目。');
  const now = new Date().toISOString();
  const source = {
    id: definition.id,
    name: definition.name,
    url: definition.url,
    policyUrl: definition.policyUrl,
    rights: definition.rights,
    status: 'ok',
    fetchedAt: now,
    attemptedAt: now,
    count: events.length,
    error: null,
  };
  return { ok: true, discoveredUrl, format: resolvedFormat, feedTitle: name, source, events };
}

export function validateDiscoveryUrl(raw) {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.href.length > 2048
    || net.isIP(url.hostname.replace(/^\[|\]$/g, '')) || !url.hostname.includes('.')
    || /\.(?:local|localhost|internal|lan|test|invalid)$/i.test(url.hostname)) throw new Error('不允许的发现地址。');
  for (const key of url.searchParams.keys()) {
    if (/(?:^|[_-])(token|secret|password|passwd|api[_-]?key|access[_-]?key|auth|signature|credential|session|jwt)(?:$|[_-])/i.test(key)
      || /^(?:key|code|sig)$/i.test(key)) throw new Error('不允许包含凭据的发现地址。');
  }
}

export async function discoverPublicText(raw, options = {}) {
  return fetchSafePublicText(raw, { ...options, validateUrl: validateDiscoveryUrl, maxRedirects: 3, maxBytes: 1024 * 1024, timeoutMs: 7500 });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

if (import.meta.main) {
  const pool = createFeedPool(resolveAndParseFeed);
  setInterval(pool.tick, 15_000).unref();
  const server = http.createServer(async (req, res) => {
    try {
      const origin = `http://${HOST}:${PORT}`;
      if (req.headers.host !== `${HOST}:${PORT}` || (req.method === 'POST' &&
        (req.headers.origin !== origin || !/^application\/json\b/i.test(req.headers['content-type'] ?? '')))) {
        return sendJson(res, 403, { ok: false });
      }
      const url = new URL(req.url || '/', origin);
      if (req.method === 'GET' && url.pathname === '/api/atlas-companion/health') {
        return sendJson(res, 200, { ok: true, mode: 'companion', version: 2, interests: !!process.env.ROCHE_INTEREST_MODEL });
      }
      if (req.method === 'POST' && /^\/api\/atlas-companion\/(schedule|discover|fetch|interests)$/.test(url.pathname)) {
        let size = 0;
        const chunks = [];
        for await (const chunk of req) {
          size += chunk.length;
          if (size > MAX_JSON_BODY) return sendJson(res, 413, { ok: false, error: '请求体过大。' });
          chunks.push(chunk);
        }
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const endpoint = url.pathname.split('/').pop();
        validateCompanionPayload(endpoint, body);
        if (endpoint === 'schedule') return sendJson(res, 200, { ok: true, changes: pool.sync(body) });
        if (endpoint === 'interests') {
          const topics = await inferInterests(body.samples, process.env.ROCHE_INTEREST_MODEL);
          return sendJson(res, 200, { ok: true, topics });
        }
        if (endpoint === 'discover') {
          const result = await discoverPublicText(body.url, { includeFinalUrl: true });
          res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-atlas-final-url': result.url });
          return res.end(result.text);
        }
        const result = await resolveAndParseFeed(body);
        return sendJson(res, 200, result);
      }
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        const html = await readFile(path.join(root, 'dist/index.html'), 'utf8');
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(html);
      }
      sendJson(res, 404, { ok: false, code: 'not-found', error: 'Not found' });
    } catch (error) {
      const code = error instanceof CompanionError
        ? error.code
        : error?.name === 'TimeoutError'
          ? 'timeout'
          : error instanceof SyntaxError
            ? 'invalid-request'
            : 'companion-error';
      const status = error instanceof CompanionError ? error.status : 400;
      sendJson(res, status, { ok: false, code, error: error instanceof Error ? error.message : String(error) });
    }
  });
  server.listen(PORT, HOST, () => {
    console.log(`Atlas Companion listening at http://${HOST}:${PORT}/ (local-only, Ctrl+C to stop)`);
  });
}
