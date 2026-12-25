import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const COOKIE_NAME = 'roche_session';
export const DEFAULT_USERNAME = 'admin';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SLIDING_REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 10;

function sha256(value) {
  return createHash('sha256').update(String(value), 'utf8').digest();
}

export function resolveAuthCredentials({ username = '', password = '' } = {}) {
  const pwd = typeof password === 'string' ? password : '';
  if (!pwd) return { enabled: false, username: '', password: '' };
  const user = typeof username === 'string' && username.trim() ? username.trim() : DEFAULT_USERNAME;
  return { enabled: true, username: user, password: pwd };
}

export function verifyPassword(input, expected) {
  if (typeof input !== 'string' || typeof expected !== 'string' || !expected) return false;
  return timingSafeEqual(sha256(input), sha256(expected));
}

export function verifyCredentials(candidate, expected) {
  if (!expected?.enabled || !expected.password || !expected.username) return false;
  const userInput = typeof candidate?.username === 'string' ? candidate.username.trim() : '';
  const passInput = typeof candidate?.password === 'string' ? candidate.password : '';
  const userOk = timingSafeEqual(sha256(userInput), sha256(expected.username));
  const passOk = timingSafeEqual(sha256(passInput), sha256(expected.password));
  return Boolean(userOk && passOk);
}

export function deriveSessionSigningKey(dbSecret, credentials) {
  if (!dbSecret || !credentials?.enabled) return '';
  const credHash = sha256(`${credentials.username}\0${credentials.password}`);
  return createHmac('sha256', dbSecret).update(credHash).digest('hex');
}

function signPayload(payloadB64, secret) {
  return createHmac('sha256', secret).update(payloadB64, 'utf8').digest('base64url');
}

export function createSessionToken(secret, now = Date.now()) {
  const payload = { iat: now, exp: now + SESSION_TTL_MS };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signPayload(payloadB64, secret);
  return `${payloadB64}.${signature}`;
}

export function inspectSessionToken(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || typeof secret !== 'string' || !secret) {
    return { valid: false, shouldRefresh: false };
  }
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false, shouldRefresh: false };
  const [payloadB64, signature] = parts;
  if (!payloadB64 || !signature) return { valid: false, shouldRefresh: false };
  const expected = signPayload(payloadB64, secret);
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, shouldRefresh: false };
  }
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (typeof payload?.exp !== 'number' || payload.exp <= now) {
      return { valid: false, shouldRefresh: false };
    }
    const iat = typeof payload.iat === 'number' ? payload.iat : 0;
    const shouldRefresh = iat > 0 && (now - iat) >= SLIDING_REFRESH_AFTER_MS;
    return { valid: true, shouldRefresh, iat, exp: payload.exp };
  } catch {
    return { valid: false, shouldRefresh: false };
  }
}

export function verifySessionToken(token, secret, now = Date.now()) {
  return inspectSessionToken(token, secret, now).valid;
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function isSecureRequest(req) {
  if (req?.socket?.encrypted) return true;
  const forwarded = req?.headers?.['x-forwarded-proto'];
  if (typeof forwarded === 'string') {
    const first = forwarded.split(',')[0].trim().toLowerCase();
    return first === 'https';
  }
  return false;
}

export function buildSessionCookie(token, { secure = false } = {}) {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

export function buildClearSessionCookie({ secure = false } = {}) {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}

export function parseAllowedOrigins(raw) {
  const set = new Set();
  if (typeof raw !== 'string') return set;
  for (const item of raw.split(',')) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    try {
      set.add(new URL(trimmed).origin);
    } catch {
      // Ignore malformed origins.
    }
  }
  return set;
}

export function isAllowedOrigin(req, allowedOrigins = new Set()) {
  const method = (req?.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  const originHeader = req?.headers?.origin;
  if (typeof originHeader !== 'string' || !originHeader) {
    const fetchSite = String(req?.headers?.['sec-fetch-site'] || '').toLowerCase();
    return fetchSite !== 'cross-site';
  }
  let normalizedOrigin;
  try {
    normalizedOrigin = new URL(originHeader).origin;
  } catch {
    return false;
  }
  if (allowedOrigins instanceof Set && allowedOrigins.has(normalizedOrigin)) return true;
  const forwardedHost = typeof req.headers['x-forwarded-host'] === 'string'
    ? req.headers['x-forwarded-host'].split(',')[0].trim()
    : '';
  const host = forwardedHost || req.headers.host;
  if (typeof host === 'string' && host) {
    const proto = isSecureRequest(req) ? 'https' : 'http';
    if (normalizedOrigin === `${proto}://${host}`) return true;
    // Also tolerate http/https mismatch behind local proxies when host matches exactly.
    if (normalizedOrigin === `http://${host}` || normalizedOrigin === `https://${host}`) return true;
  }
  return false;
}

export function getClientIp(req) {
  const forwarded = req?.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req?.socket?.remoteAddress || 'unknown';
}

export function createLoginRateLimiter({
  maxAttempts = RATE_MAX_ATTEMPTS,
  windowMs = RATE_WINDOW_MS,
  clock = Date.now,
} = {}) {
  const buckets = new Map();

  function prune(now) {
    for (const [ip, entry] of buckets) {
      if (now >= entry.resetAt) buckets.delete(ip);
    }
  }

  return {
    check(ip) {
      const now = clock();
      prune(now);
      const entry = buckets.get(ip);
      if (!entry || entry.count < maxAttempts) {
        return { allowed: true, retryAfterSec: 0 };
      }
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
    },
    recordFailure(ip) {
      const now = clock();
      prune(now);
      const existing = buckets.get(ip);
      if (!existing || now >= existing.resetAt) {
        buckets.set(ip, { count: 1, resetAt: now + windowMs });
      } else {
        existing.count += 1;
      }
    },
    reset(ip) {
      buckets.delete(ip);
    },
  };
}
