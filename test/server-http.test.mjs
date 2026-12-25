import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createSelfhostServer } from '../scripts/server/index.mjs';

function makeEvent(id, sourceId, publishedAt = '2026-12-25T08:00:00Z') {
  return {
    id,
    sourceId,
    title: `Event ${id}`,
    titleOriginal: `Event ${id}`,
    summary: `Summary ${id}`,
    summaryMode: 'source',
    theme: 'earth',
    kind: 'news',
    publishedAt,
    occurredAt: null,
    locations: [],
    facts: [],
    sources: [{ name: 'Mock Feed', url: `https://example.org/${id}`, publishedAt }],
  };
}

test('selfhost HTTP server supports auth, empty DB, CRUD, refresh failure retention, SSRF guard, and persistence across restart', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'roche-http-test-'));
  const htmlPath = path.join(dir, 'index.html');
  const originalHtml = '<!doctype html><html><head><title>Roche</title></head><body><script>document.querySelector(\'meta[name="roche-mode"]\')</script></body></html>';
  writeFileSync(htmlPath, originalHtml);
  const dbPath = path.join(dir, 'roche.db');

  let failNextRefresh = false;
  const mockResolveFeed = async payload => {
    if (failNextRefresh) throw new Error('upstream 502');
    return {
      ok: true,
      source: {
        id: payload.id,
        name: payload.name,
        url: payload.url,
        policyUrl: payload.url,
        rights: 'Mock feed',
        status: 'ok',
        fetchedAt: '2026-12-25T12:00:00Z',
        attemptedAt: '2026-12-25T12:00:00Z',
        count: 1,
        error: null,
      },
      events: [makeEvent('mock-1', payload.id)],
    };
  };

  let nowMs = Date.parse('2026-12-25T10:00:00Z');
  let app = createSelfhostServer({
    host: '127.0.0.1',
    port: 0,
    dbPath,
    distHtmlPath: htmlPath,
    username: 'archie',
    password: 'secret-passphrase',
    allowedOrigins: 'https://trusted.example',
    enableScheduler: false,
    resolveFeed: mockResolveFeed,
    clock: () => nowMs,
    logger: { log() {}, warn() {} },
  });
  let info = await app.start();
  let cookie = '';

  try {
    // HTML injection does not mutate file on disk.
    const htmlRes = await fetch(`${info.url}/`);
    assert.equal(htmlRes.status, 200);
    const htmlBody = await htmlRes.text();
    assert.match(htmlBody, /<meta name="roche-mode" content="selfhost">/);
    assert.equal(readFileSync(htmlPath, 'utf8'), originalHtml);

    // Health exposes authRequired=true and authenticated=false.
    const health0 = await (await fetch(`${info.url}/api/health`)).json();
    assert.equal(health0.mode, 'selfhost');
    assert.equal(health0.authRequired, true);
    assert.equal(health0.authenticated, false);
    assert.equal(health0.sourceCount, 0);

    // Protected endpoints return 401 when logged out.
    assert.equal((await fetch(`${info.url}/api/snapshot`)).status, 401);
    assert.equal((await fetch(`${info.url}/api/state`)).status, 401);

    // Cross-origin mutating request rejected with 403.
    const badOrigin = await fetch(`${info.url}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ password: 'secret-passphrase' }),
    });
    assert.equal(badOrigin.status, 403);

    // Allowed custom origin rejects wrong username or wrong password.
    const badUser = await fetch(`${info.url}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://trusted.example' },
      body: JSON.stringify({ username: 'admin', password: 'secret-passphrase' }),
    });
    assert.equal(badUser.status, 401);

    const badLogin = await fetch(`${info.url}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://trusted.example' },
      body: JSON.stringify({ username: 'archie', password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    const loginRes = await fetch(`${info.url}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://trusted.example' },
      body: JSON.stringify({ username: 'archie', password: 'secret-passphrase' }),
    });
    assert.equal(loginRes.status, 200);
    cookie = loginRes.headers.get('set-cookie').split(';')[0];
    assert.match(cookie, /^roche_session=/);

    // Within 24h: valid session does not re-issue cookie.
    nowMs += 12 * 60 * 60 * 1000;
    const within24h = await fetch(`${info.url}/api/health`, { headers: { cookie } });
    assert.equal(within24h.headers.get('set-cookie'), null);

    // After 24h: sliding expiration re-issues a fresh 30-day cookie automatically.
    nowMs += 13 * 60 * 60 * 1000; // total +25h since login
    const after24h = await fetch(`${info.url}/api/health`, { headers: { cookie } });
    const refreshedSetCookie = after24h.headers.get('set-cookie');
    assert.ok(refreshedSetCookie && refreshedSetCookie.includes('HttpOnly') && refreshedSetCookie.includes('SameSite=Lax'));
    const refreshedCookie = refreshedSetCookie.split(';')[0];
    assert.notEqual(refreshedCookie, cookie);

    // At +30.5d from initial login: original cookie expired, refreshed cookie still valid!
    const savedNow = nowMs;
    nowMs = Date.parse('2026-12-25T10:00:00Z') + 30.5 * 24 * 60 * 60 * 1000;
    assert.equal((await fetch(`${info.url}/api/snapshot`, { headers: { cookie } })).status, 401);
    assert.equal((await fetch(`${info.url}/api/snapshot`, { headers: { cookie: refreshedCookie } })).status, 200);
    nowMs = savedNow;
    cookie = refreshedCookie;

    // Empty snapshot on first boot.
    const snap0 = await (await fetch(`${info.url}/api/snapshot`, { headers: { cookie } })).json();
    assert.deepEqual(snap0.sources, []);
    assert.deepEqual(snap0.events, []);

    // Add source and refresh.
    const addRes = await fetch(`${info.url}/api/sources`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ config: { id: 'mock-src', name: 'Mock', url: 'https://example.org/rss.xml', theme: 'earth' } }),
    });
    assert.equal(addRes.status, 200);

    const refreshOk = await (await fetch(`${info.url}/api/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({}),
    })).json();
    assert.equal(refreshOk.run.okCount, 1);
    assert.equal(refreshOk.snapshot.events.length, 1);

    // Refresh failure retains previous item.
    failNextRefresh = true;
    const refreshErr = await (await fetch(`${info.url}/api/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ sourceId: 'mock-src' }),
    })).json();
    assert.equal(refreshErr.run.failCount, 1);
    assert.equal(refreshErr.snapshot.sources[0].status, 'error');
    assert.equal(refreshErr.snapshot.events.length, 1);

    // Sync user state.
    const putState = await (await fetch(`${info.url}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ key: 'reading', data: { readIds: ['mock-1'], starredIds: ['mock-1'] } }),
    })).json();
    assert.equal(putState.version, 1);

    // Restart server on the same SQLite DB with same credentials; session cookie + data must persist.
    await app.close();
    app = createSelfhostServer({
      host: '127.0.0.1',
      port: 0,
      dbPath,
      distHtmlPath: htmlPath,
      username: 'archie',
      password: 'secret-passphrase',
      enableScheduler: false,
      resolveFeed: mockResolveFeed,
      clock: () => nowMs,
      logger: { log() {}, warn() {} },
    });
    info = await app.start();

    const healthAfter = await (await fetch(`${info.url}/api/health`, { headers: { cookie } })).json();
    assert.equal(healthAfter.authenticated, true);
    assert.equal(healthAfter.sourceCount, 1);

    const stateAfter = await (await fetch(`${info.url}/api/state`, { headers: { cookie } })).json();
    assert.deepEqual(stateAfter.state.reading.data.readIds, ['mock-1']);

    // Changing ROCHE_PASSWORD immediately invalidates all prior sessions on restart.
    await app.close();
    app = createSelfhostServer({
      host: '127.0.0.1',
      port: 0,
      dbPath,
      distHtmlPath: htmlPath,
      username: 'archie',
      password: 'new-rotated-password',
      enableScheduler: false,
      resolveFeed: mockResolveFeed,
      clock: () => nowMs,
      logger: { log() {}, warn() {} },
    });
    info = await app.start();
    const healthAfterRotate = await (await fetch(`${info.url}/api/health`, { headers: { cookie } })).json();
    assert.equal(healthAfterRotate.authenticated, false);
    assert.equal((await fetch(`${info.url}/api/snapshot`, { headers: { cookie } })).status, 401);

    // Logout clears session.
    const logoutRes = await fetch(`${info.url}/api/auth/logout`, { method: 'POST', headers: { cookie } });
    assert.equal(logoutRes.status, 200);
    assert.match(logoutRes.headers.get('set-cookie'), /Max-Age=0/);
  } finally {
    await app.close().catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
});

test('selfhost companion fetch endpoint still enforces SSRF block for private IPs', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'roche-ssrf-test-'));
  const htmlPath = path.join(dir, 'index.html');
  writeFileSync(htmlPath, '<!doctype html><html><head></head><body></body></html>');
  const app = createSelfhostServer({
    host: '127.0.0.1',
    port: 0,
    dbPath: ':memory:',
    distHtmlPath: htmlPath,
    enableScheduler: false,
    logger: { log() {}, warn() {} },
  });
  const info = await app.start();
  try {
    const res = await fetch(`${info.url}/api/atlas-companion/fetch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: 'https://127.0.0.1/feed.xml' }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.code, 'private-host');
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
