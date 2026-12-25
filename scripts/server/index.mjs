import { createHash } from 'node:crypto';
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';
import {
  CompanionError,
  discoverPublicText,
  resolveAndParseFeed,
  validateCompanionPayload,
} from '../companion.mjs';
import { inferInterests } from '../local-interests.mjs';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  COOKIE_NAME,
  createLoginRateLimiter,
  createSessionToken,
  deriveSessionSigningKey,
  getClientIp,
  inspectSessionToken,
  isAllowedOrigin,
  isSecureRequest,
  parseAllowedOrigins,
  parseCookies,
  resolveAuthCredentials,
  verifyCredentials,
} from './auth.mjs';
import { openRocheDb } from './db.mjs';
import { renderLoginPage } from './loginPage.mjs';
import { createSelfhostScheduler } from './scheduler.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const MAX_JSON_BODY = 2 * 1024 * 1024;
const SELFHOST_META_TAG = '<meta name="roche-mode" content="selfhost">';

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req, maxBytes = MAX_JSON_BODY) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      throw new CompanionError('too-large', '请求体过大。', 413);
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function negotiateEncoding(acceptEncoding = '') {
  const value = String(acceptEncoding || '').toLowerCase();
  if (/\bbr\b/.test(value)) return 'br';
  if (/\bgzip\b/.test(value)) return 'gzip';
  return 'identity';
}

export function etagMatches(ifNoneMatch, etag) {
  if (typeof ifNoneMatch !== 'string' || !ifNoneMatch.trim()) return false;
  const trimmed = ifNoneMatch.trim();
  if (trimmed === '*') return true;
  const normalize = token => token.trim().replace(/^W\//i, '');
  const target = normalize(etag);
  return trimmed.split(',').some(part => normalize(part) === target);
}

function compressBuffer(raw, encoding) {
  if (encoding === 'br') {
    return brotliCompressSync(raw, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 } });
  }
  if (encoding === 'gzip') {
    return gzipSync(raw, { level: 6 });
  }
  return raw;
}

export function injectSelfhostMeta(html) {
  const idx = html.search(/<\/head>/i);
  if (idx === -1) {
    return /<meta\s+name=["']roche-mode["']/i.test(html) ? html : `${SELFHOST_META_TAG}${html}`;
  }
  const head = html.slice(0, idx);
  if (/<meta\s+name=["']roche-mode["']/i.test(head)) return html;
  return `${head}${SELFHOST_META_TAG}${html.slice(idx)}`;
}

function isLoopbackHost(host) {
  return ['127.0.0.1', '::1', 'localhost'].includes(String(host || '').toLowerCase());
}

export function createSelfhostServer(options = {}) {
  const host = options.host ?? process.env.HOST ?? '0.0.0.0';
  const port = options.port ?? Number(process.env.PORT || 5174);
  const env = options.env ?? process.env;
  const logger = options.logger ?? console;
  const dataDir = options.dataDir ?? env.ROCHE_DATA_DIR ?? '/data';
  const dbPath = options.dbPath ?? (dataDir === ':memory:' ? ':memory:' : path.join(dataDir, 'roche.db'));
  const distHtmlPath = options.distHtmlPath ?? path.join(root, 'dist/index.html');
  const clock = options.clock ?? Date.now;
  const credentials = resolveAuthCredentials({
    username: options.username !== undefined ? options.username : env.ROCHE_USERNAME,
    password: options.password !== undefined ? options.password : env.ROCHE_PASSWORD,
  });
  const allowedOrigins = options.allowedOrigins instanceof Set
    ? options.allowedOrigins
    : parseAllowedOrigins(options.allowedOrigins ?? env.ROCHE_ALLOWED_ORIGINS ?? '');
  const bootstrapCatalog = options.bootstrapCatalog ?? env.ROCHE_BOOTSTRAP_CATALOG ?? '';
  const refreshTickSec = options.refreshTickSec ?? Number(env.ROCHE_REFRESH_TICK_SEC || 30);

  const db = openRocheDb(dbPath);
  const authRequired = credentials.enabled;
  const signingKey = authRequired ? deriveSessionSigningKey(db.ensureInternalSecret('_auth_secret'), credentials) : '';
  const rateLimiter = createLoginRateLimiter({ clock });

  if (bootstrapCatalog) {
    try {
      const imported = db.bootstrapCatalogIfEmpty(bootstrapCatalog);
      if (imported > 0) {
        logger.log?.(`[selfhost] 已从 ${bootstrapCatalog} 初始化导入 ${imported} 个信源。`);
      }
    } catch (error) {
      logger.warn?.(`[selfhost] 无法读取初始化信源目录 ${bootstrapCatalog}：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const resolveFeed = options.resolveFeed ?? resolveAndParseFeed;
  const scheduler = createSelfhostScheduler({
    db,
    resolveFeed,
    enrichSnapshotFn: options.enrichSnapshotFn,
    env,
    logger,
  });

  let cachedAsset = null;
  let cachedMtimeMs = -1;

  async function loadHtmlAsset() {
    const info = await stat(distHtmlPath);
    if (!cachedAsset || info.mtimeMs !== cachedMtimeMs) {
      const injected = injectSelfhostMeta(await readFile(distHtmlPath, 'utf8'));
      const raw = Buffer.from(injected, 'utf8');
      const baseHash = createHash('sha256').update(raw).digest('hex').slice(0, 24);
      cachedAsset = {
        baseHash,
        raw,
        br: brotliCompressSync(raw, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 } }),
        gzip: gzipSync(raw, { level: 6 }),
      };
      cachedMtimeMs = info.mtimeMs;
    }
    return cachedAsset;
  }

  function evaluateSession(req) {
    if (!authRequired) return { authenticated: true, shouldRefresh: false };
    const cookies = parseCookies(req.headers.cookie);
    const result = inspectSessionToken(cookies[COOKIE_NAME], signingKey, clock());
    return { authenticated: result.valid, shouldRefresh: result.shouldRefresh };
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;
      const method = (req.method || 'GET').toUpperCase();
      const session = evaluateSession(req);
      if (session.authenticated && session.shouldRefresh && pathname !== '/api/auth/login' && pathname !== '/api/auth/logout') {
        const refreshedToken = createSessionToken(signingKey, clock());
        res.setHeader('set-cookie', buildSessionCookie(refreshedToken, { secure: isSecureRequest(req) }));
      }

      if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        const encoding = negotiateEncoding(req.headers['accept-encoding']);
        if (authRequired && !session.authenticated) {
          const rawLogin = Buffer.from(renderLoginPage(req.headers['accept-language']), 'utf8');
          const body = encoding === 'identity' ? rawLogin : compressBuffer(rawLogin, encoding);
          const headers = {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store, private',
            vary: 'Accept-Encoding, Accept-Language, Cookie',
            'x-frame-options': 'DENY',
            'x-content-type-options': 'nosniff',
            'content-length': String(body.byteLength),
          };
          if (encoding !== 'identity') headers['content-encoding'] = encoding;
          res.writeHead(200, headers);
          return res.end(body);
        }
        const asset = await loadHtmlAsset();
        const etag = `"${asset.baseHash}-${encoding}"`;
        const baseHeaders = {
          etag,
          'cache-control': 'private, no-cache',
          vary: 'Accept-Encoding, Cookie',
          'x-content-type-options': 'nosniff',
        };
        if (etagMatches(req.headers['if-none-match'], etag)) {
          res.writeHead(304, baseHeaders);
          return res.end();
        }
        const body = encoding === 'br' ? asset.br : encoding === 'gzip' ? asset.gzip : asset.raw;
        const headers = {
          ...baseHeaders,
          'content-type': 'text/html; charset=utf-8',
          'content-length': String(body.byteLength),
        };
        if (encoding !== 'identity') headers['content-encoding'] = encoding;
        res.writeHead(200, headers);
        return res.end(body);
      }

      if (method === 'GET' && (pathname === '/api/health' || pathname === '/api/atlas-companion/health')) {
        const latestRun = db.getLatestRefreshRun();
        const sources = db.listSources();
        return sendJson(res, 200, {
          ok: true,
          mode: 'selfhost',
          version: 3,
          interests: Boolean(env.ROCHE_INTEREST_MODEL),
          authRequired,
          authenticated: session.authenticated,
          sourceCount: sources.length,
          lastRefreshedAt: latestRun?.finishedAt ?? null,
        });
      }

      if (!isAllowedOrigin(req, allowedOrigins)) {
        return sendJson(res, 403, { ok: false, code: 'forbidden-origin', error: '不允许的请求来源。' });
      }

      if (method === 'POST' && pathname === '/api/auth/login') {
        if (!authRequired) return sendJson(res, 200, { ok: true, authRequired: false });
        const ip = getClientIp(req);
        const gate = rateLimiter.check(ip);
        if (!gate.allowed) {
          return sendJson(res, 429, {
            ok: false,
            code: 'rate-limited',
            error: `尝试次数过多，请在 ${gate.retryAfterSec} 秒后重试。`,
            retryAfterSec: gate.retryAfterSec,
          }, { 'retry-after': String(gate.retryAfterSec) });
        }
        const body = await readJsonBody(req, 16 * 1024);
        if (!verifyCredentials({ username: body?.username, password: body?.password }, credentials)) {
          rateLimiter.recordFailure(ip);
          return sendJson(res, 401, { ok: false, code: 'invalid-credentials', error: '用户名或密码不正确。' });
        }
        rateLimiter.reset(ip);
        const token = createSessionToken(signingKey, clock());
        return sendJson(res, 200, { ok: true, authenticated: true }, {
          'set-cookie': buildSessionCookie(token, { secure: isSecureRequest(req) }),
        });
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        return sendJson(res, 200, { ok: true, authenticated: false }, {
          'set-cookie': buildClearSessionCookie({ secure: isSecureRequest(req) }),
        });
      }

      if (pathname.startsWith('/api/')) {
        if (!session.authenticated) {
          return sendJson(res, 401, { ok: false, code: 'auth-required', error: '需要登录后访问。' });
        }

        if (method === 'GET' && pathname === '/api/snapshot') {
          return sendJson(res, 200, db.getSnapshot());
        }

        if (method === 'GET' && pathname === '/api/sources') {
          return sendJson(res, 200, { ok: true, sources: db.listSources() });
        }

        if (method === 'POST' && pathname === '/api/sources') {
          const body = await readJsonBody(req);
          if (Array.isArray(body?.items)) {
            const saved = [];
            for (const item of body.items) {
              const cfg = item?.config ?? item;
              const initial = Array.isArray(item?.events) ? { source: item.source, events: item.events } : undefined;
              saved.push(db.upsertSource(cfg, initial));
            }
            return sendJson(res, 200, { ok: true, saved, sources: db.listSources(), snapshot: db.getSnapshot() });
          }
          const cfg = body?.config ?? body;
          const initial = Array.isArray(body?.events) ? { source: body.source, events: body.events } : undefined;
          const source = db.upsertSource(cfg, initial);
          return sendJson(res, 200, { ok: true, source, sources: db.listSources(), snapshot: db.getSnapshot() });
        }

        if (pathname.startsWith('/api/sources/')) {
          const id = decodeURIComponent(pathname.slice('/api/sources/'.length));
          if (!id || id.includes('/')) {
            return sendJson(res, 400, { ok: false, code: 'invalid-request', error: '无效的信源 ID。' });
          }
          if (method === 'PATCH') {
            const body = await readJsonBody(req);
            const updated = db.patchSource(id, body);
            if (!updated) return sendJson(res, 404, { ok: false, code: 'not-found', error: '未找到该信源。' });
            return sendJson(res, 200, { ok: true, source: updated, sources: db.listSources(), snapshot: db.getSnapshot() });
          }
          if (method === 'DELETE') {
            const removed = db.deleteSource(id);
            if (!removed) return sendJson(res, 404, { ok: false, code: 'not-found', error: '未找到该信源。' });
            return sendJson(res, 200, { ok: true, sources: db.listSources(), snapshot: db.getSnapshot() });
          }
        }

        if (method === 'POST' && pathname === '/api/refresh') {
          const body = await readJsonBody(req, 16 * 1024);
          const sourceId = typeof body?.sourceId === 'string' && body.sourceId.trim() ? body.sourceId.trim() : undefined;
          const run = await scheduler.refreshSources({ sourceId, trigger: 'manual' });
          return sendJson(res, 200, { ok: true, run, sources: db.listSources(), snapshot: db.getSnapshot() });
        }

        if (method === 'GET' && pathname === '/api/state') {
          return sendJson(res, 200, { ok: true, state: db.getPublicUserState() });
        }

        if (method === 'PUT' && pathname === '/api/state') {
          const body = await readJsonBody(req);
          const result = db.putUserState(body?.key, body?.data, body?.baseVersion);
          return sendJson(res, 200, { ok: true, ...result });
        }

        if (method === 'POST' && /^\/api\/atlas-companion\/(schedule|discover|fetch|interests)$/.test(pathname)) {
          const body = await readJsonBody(req, 64 * 1024);
          const endpoint = pathname.split('/').pop();
          validateCompanionPayload(endpoint, body);
          if (endpoint === 'schedule') {
            return sendJson(res, 200, { ok: true, changes: [] });
          }
          if (endpoint === 'interests') {
            const topics = await inferInterests(body.samples, env.ROCHE_INTEREST_MODEL);
            return sendJson(res, 200, { ok: true, topics });
          }
          if (endpoint === 'discover') {
            const result = await discoverPublicText(body.url, { includeFinalUrl: true });
            res.writeHead(200, {
              'content-type': 'text/plain; charset=utf-8',
              'cache-control': 'no-store',
              'x-atlas-final-url': result.url,
            });
            return res.end(result.text);
          }
          const result = await resolveFeed(body);
          return sendJson(res, 200, result);
        }
      }

      sendJson(res, 404, { ok: false, code: 'not-found', error: 'Not found' });
    } catch (error) {
      const code = error instanceof CompanionError
        ? error.code
        : error?.name === 'TimeoutError'
          ? 'timeout'
          : error instanceof SyntaxError
            ? 'invalid-request'
            : 'server-error';
      const status = error instanceof CompanionError
        ? error.status
        : error instanceof SyntaxError
          ? 400
          : 400;
      sendJson(res, status, { ok: false, code, error: error instanceof Error ? error.message : String(error) });
    }
  });

  async function start() {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        resolve();
      });
    });
    if (options.enableScheduler !== false) {
      scheduler.start(refreshTickSec);
    }
    const addr = server.address();
    return {
      host: typeof addr === 'object' && addr ? addr.address : host,
      port: typeof addr === 'object' && addr ? addr.port : port,
      url: `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${typeof addr === 'object' && addr ? addr.port : port}`,
    };
  }

  async function close() {
    scheduler.stop();
    await new Promise(resolve => server.close(() => resolve()));
    db.close();
  }

  return { server, db, scheduler, start, close, authRequired, authUsername: credentials.username };
}

if (import.meta.main) {
  const host = process.env.HOST ?? '0.0.0.0';
  const port = Number(process.env.PORT || 5174);
  const username = process.env.ROCHE_USERNAME || '';
  const password = process.env.ROCHE_PASSWORD || '';
  const dataDir = process.env.ROCHE_DATA_DIR || '/data';
  const app = createSelfhostServer({ host, port, dataDir, username, password });
  const info = await app.start();
  const authSummary = app.authRequired ? `enabled (user: ${app.authUsername})` : 'disabled';
  console.log(`Roche Letter selfhost listening at http://${host}:${info.port}/ (db: ${path.join(dataDir, 'roche.db')}, auth: ${authSummary})`);
  if (!app.authRequired && !isLoopbackHost(host)) {
    console.warn('[security warning] 服务绑定了非环回地址且未设置 ROCHE_PASSWORD。若暴露在局域网/公网之外，请设置 ROCHE_PASSWORD 保护订阅状态与抓取代理接口。');
  }
  const shutdown = async signal => {
    console.log(`[selfhost] 收到 ${signal}，正在安全退出…`);
    await app.close();
    process.exit(0);
  };
  process.once('SIGINT', () => { void shutdown('SIGINT'); });
  process.once('SIGTERM', () => { void shutdown('SIGTERM'); });
}
