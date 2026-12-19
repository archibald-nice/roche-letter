import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../scripts/waitlist-worker.mjs';
import { SUPPORTED_LOCALES } from '../src/domain.ts';
import { distributeOrbitAngles, globalOrbitPoint, stableUnit, TAU } from '../src/scene/geometry.ts';
import { WAITLIST_COPY } from '../src/waitlistCopy.ts';
import {
  clearWaitlistRecord,
  isValidWaitlistEmail,
  loadWaitlistRecord,
  sanitizeWaitlistEndpoint,
  sanitizeWeb3FormsKey,
  saveWaitlistRecord,
  submitWaitlist,
  WAITLIST_STORAGE_KEY,
} from '../src/waitlistState.ts';

function assertCircularSpacing(result, gap) {
  const sorted = [...result.values()].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i++) {
    const angle = sorted[i];
    assert.ok(angle >= 0 && angle < TAU, `out-of-range angle: ${angle}`);
    const next = i + 1 === sorted.length ? sorted[0] + TAU : sorted[i + 1];
    assert.ok(next - angle >= gap - 1e-12, `gap ${next - angle} is below ${gap}`);
  }
}

test('globalOrbitPoint stays strictly outside the Earth sphere on the equatorial plane', () => {
  for (let i = 0; i < 36; i++) {
    const [x, y, z] = globalOrbitPoint((i / 36) * TAU);
    assert.equal(y, 0, `orbit point ${i} should lie on equatorial plane`);
    assert.ok(Math.hypot(x, y, z) >= 1.25, `orbit point ${i} too close to Earth sphere`);
  }
});

test('orbit distribution is empty for no keys and uses the seeded angle for a singleton', () => {
  assert.deepEqual(distributeOrbitAngles([]), new Map());
  const key = 'global:nasa:space';
  assert.equal(distributeOrbitAngles([key]).get(key), stableUnit(key, 23) * TAU);
});

for (const count of [1, 4, 14, 24]) {
  test(`orbit distribution has deterministic circular spacing for ${count} key(s)`, () => {
    const keys = Array.from({ length: count }, (_, i) => `global:source-${i}:earth`);
    const result = distributeOrbitAngles(keys);
    assert.equal(result.size, count);
    assert.deepEqual([...result], [...distributeOrbitAngles(keys.slice().reverse())]);
    assertCircularSpacing(result, Math.min(0.22, TAU / count * 0.82));
  });
}

test('orbit distribution repairs a cluster across the zero-angle seam', () => {
  const seeds = Array.from({ length: 250 }, (_, i) => `global:source-${i}:space`)
    .sort((a, b) => stableUnit(a, 23) - stableUnit(b, 23));
  const keys = [...seeds.slice(-5), ...seeds.slice(0, 5)];
  assert.ok((1 - stableUnit(keys[4], 23) + stableUnit(keys[5], 23)) * TAU < 0.22);
  assertCircularSpacing(distributeOrbitAngles(keys), 0.22);
});

test('waitlist email accepts common mailbox syntax and rejects malformed addresses', () => {
  for (const email of [' name+orbit@example.com ', 'a.b@news.example.co.uk', "o'neil@example.com"]) {
    assert.equal(isValidWaitlistEmail(email), true, email);
  }
  for (const email of ['', 'name', '@example.com', 'a@@example.com', 'a b@example.com', 'a@localhost',
    'a@example..com', 'a@-example.com', '.a@example.com', 'a..b@example.com', `${'a'.repeat(65)}@example.com`]) {
    assert.equal(isValidWaitlistEmail(email), false, email);
  }
});

test('waitlist endpoint requires an absolute HTTPS URL without credentials', () => {
  const endpoint = 'https://orbit.example.com:8443/waitlist?lang=en';
  assert.equal(sanitizeWaitlistEndpoint(`  ${endpoint}\n`), endpoint);
  for (const value of [undefined, '', 'http://example.com', '/waitlist', '//example.com', 'https://',
    'https:///example.com', 'https://name:secret@example.com', 'https://@example.com', 'https://bad host/path',
    'https://example.com\\login', 'https://example.com:bogus', 'javascript:alert(1)']) {
    assert.equal(sanitizeWaitlistEndpoint(value), '', value);
  }
});

test('Web3Forms sends only the address and public form key, and requires a provider receipt', async t => {
  const accessKey = sanitizeWeb3FormsKey(' 12345678-0000-4000-8000-000000000000 ');
  assert.equal(accessKey, '12345678-0000-4000-8000-000000000000');
  assert.equal(sanitizeWeb3FormsKey('re_not-a-web3forms-key'), '');
  const send = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true }));
  const target = { kind: 'web3forms', accessKey };
  assert.equal(await submitWaitlist(target, 'first@example.com', 'zh-CN'), true);
  const [url, init] = send.mock.calls[0].arguments;
  assert.equal(url, 'https://api.web3forms.com/submit');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Accept, 'application/json');
  assert.equal(init.redirect, 'error');
  assert.deepEqual(JSON.parse(init.body), { access_key: accessKey, email: 'first@example.com' });
  for (const response of [
    Response.json({ success: false }),
    Response.json({ success: true }, { status: 429 }),
    Response.json({ ok: true }),
  ]) {
    send.mock.mockImplementationOnce(async () => response);
    assert.equal(await submitWaitlist(target, 'first@example.com', 'zh-CN'), false);
  }
  send.mock.mockImplementationOnce(async () => new Response('<html>not a receipt</html>'));
  await assert.rejects(submitWaitlist(target, 'first@example.com', 'zh-CN'), SyntaxError);
});

test('waitlist storage is safe with no browser globals', () => {
  assert.equal(typeof window, 'undefined');
  assert.equal(loadWaitlistRecord(), null);
  const record = saveWaitlistRecord('  first@example.com ');
  assert.equal(record.email, 'first@example.com');
  assert.equal(new Date(record.submittedAt).toISOString(), record.submittedAt);
  assert.doesNotThrow(clearWaitlistRecord);
  assert.equal(loadWaitlistRecord(), null);
});

test('waitlist storage persists, validates, and clears the local record', t => {
  const data = new Map();
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });
  t.after(() => { delete globalThis.window; });

  const record = saveWaitlistRecord('first@example.com');
  assert.deepEqual(loadWaitlistRecord(), record);
  assert.ok(data.has(WAITLIST_STORAGE_KEY));
  clearWaitlistRecord();
  assert.equal(loadWaitlistRecord(), null);
  for (const corrupt of ['{broken', '{}', '{"email":"x@y.com","submittedAt":"yesterday"}']) {
    data.set(WAITLIST_STORAGE_KEY, corrupt);
    assert.equal(loadWaitlistRecord(), null);
  }

  Object.defineProperty(globalThis.window, 'localStorage', { get() { throw new Error('Storage blocked'); } });
  assert.equal(loadWaitlistRecord(), null);
  assert.equal(saveWaitlistRecord('first@example.com').email, 'first@example.com');
  assert.doesNotThrow(clearWaitlistRecord);
});

test('waitlist copy covers every required field in all five locales', () => {
  const fields = [
    'triggerAria', 'triggerTip', 'telegraph', 'welcomeTip', 'dismissTip', 'receipt', 'title', 'subtitle',
    'emailLabel', 'emailPlaceholder', 'submit', 'submitting', 'privacyNote', 'alreadyJoined', 'changeEmail', 'invalidEmail',
    'web3formsNotice', 'errorPrefix', 'closeAria',
  ];
  assert.deepEqual(Object.keys(WAITLIST_COPY).sort(), [...SUPPORTED_LOCALES].sort());
  for (const locale of SUPPORTED_LOCALES) {
    for (const field of fields) {
      assert.equal(typeof WAITLIST_COPY[locale][field], 'string', `${locale}.${field}`);
      assert.ok(WAITLIST_COPY[locale][field].trim(), `${locale}.${field}`);
    }
  }
  assert.equal(WAITLIST_COPY['zh-CN'].telegraph, '来自外太空的邀请… 滋滋滋');
  assert.equal(WAITLIST_COPY['zh-CN'].receipt, '哔哔哔… 已收到');
  assert.equal(WAITLIST_COPY.en.telegraph, 'Transmission from outer orbit… bzzzt');
  assert.equal(WAITLIST_COPY.en.receipt, 'Beep beep… Signal received');
});

const workerUrl = 'https://worker.example/waitlist';
const siteOrigin = 'https://roche.example';
const workerEnv = { ALLOWED_ORIGINS: `${siteOrigin}, https://another.example`, RESEND_API_KEY: 'test-key', RESEND_FROM: 'waitlist@example.com' };

function postWaitlist(body, origin = siteOrigin) {
  return new Request(workerUrl, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('client accepts the existing Worker receipt without a Web3Forms key', async t => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, workerUrl);
    return worker.fetch(postWaitlist(JSON.parse(init.body)), {
      ...workerEnv,
      WAITLIST_KV: { get: () => 'already-on-waitlist' },
    });
  });
  assert.equal(await submitWaitlist({ kind: 'worker', endpoint: workerUrl }, 'first@example.com', 'en'), true);
});

test('waitlist Worker allows exact origins and rejects invalid submissions without a provider call', async t => {
  const send = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected fetch'); });
  const preflight = await worker.fetch(new Request(workerUrl, {
    method: 'OPTIONS',
    headers: { Origin: siteOrigin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
  }), workerEnv);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), siteOrigin);
  assert.equal(preflight.headers.get('Access-Control-Allow-Headers'), 'Content-Type');
  const valid = { email: 'first@example.com', locale: 'en', source: 'roche-letter' };
  for (const origin of [`${siteOrigin}.invalid`, 'null', '*']) {
    const result = await worker.fetch(postWaitlist(valid, origin), workerEnv);
    assert.equal(result.status, 403);
    assert.equal(result.headers.get('Access-Control-Allow-Origin'), null);
  }
  for (const body of [{ ...valid, email: 'bad' }, { ...valid, locale: 'xx' }, { ...valid, source: 'other' }]) {
    assert.equal((await worker.fetch(postWaitlist(body), workerEnv)).status, 400);
  }
  assert.equal((await worker.fetch(postWaitlist({ ...valid, extra: 'x'.repeat(1024) }), workerEnv)).status, 413);
  assert.equal(send.mock.callCount(), 0);
});

test('waitlist Worker writes successful sign-ups to KV, deduplicates repeats, and retries failed sends', async t => {
  const kv = new Map();
  const env = { ...workerEnv, WAITLIST_KV: { get: key => kv.get(key), put: (key, value) => kv.set(key, value) } };
  const send = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 200 }));
  send.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
  const valid = { email: 'first@EXAMPLE.com ', locale: 'de', source: 'roche-letter' };
  assert.equal((await worker.fetch(postWaitlist(valid), env)).status, 502);
  assert.equal(kv.size, 0);
  assert.equal((await worker.fetch(postWaitlist(valid), env)).status, 200);
  assert.equal((await worker.fetch(postWaitlist({ ...valid, email: 'first@example.com' }), env)).status, 200);
  assert.equal(send.mock.callCount(), 2);
  assert.equal(kv.size, 1);
  const [url, options] = send.mock.calls[1].arguments;
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(options.method, 'POST');
  assert.equal(options.headers.Authorization, 'Bearer test-key');
  assert.equal(options.headers['Idempotency-Key'], send.mock.calls[0].arguments[1].headers['Idempotency-Key']);
  assert.deepEqual(JSON.parse(options.body).to, ['first@example.com']);
  const saved = JSON.parse(kv.values().next().value);
  assert.equal(saved.email, 'first@example.com');
  assert.equal(saved.locale, 'de');
  assert.ok(Number.isFinite(Date.parse(saved.submittedAt)));
});
