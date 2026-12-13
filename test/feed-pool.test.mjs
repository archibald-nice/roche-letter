import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { createFeedPool } from '../scripts/feed-pool.mjs';

test('Companion keeps refreshing after disconnect, preserves the last success and stops on removal', async () => {
  let now = Date.parse('2026-01-01T00:00:00Z');
  let calls = 0;
  const pool = createFeedPool(async config => {
    if (++calls > 1) throw Error('offline');
    return { source: { id: config.id }, events: [{ title: 'First' }] };
  }, () => now);
  const profile = 'a'.repeat(36);
  const configs = [{ id: 'a', url: 'https://example.org/feed', refreshMinutes: 120, lastAttemptedAt: new Date(now).toISOString() }];
  pool.sync({ profile, configs });
  now += 7199999;
  pool.tick();
  assert.equal(calls, 0);
  now++;
  pool.tick(); pool.tick();
  await setImmediate();
  assert.equal(calls, 1);
  now += 7200000;
  pool.tick();
  await setImmediate();
  const [change] = pool.sync({ profile, configs });
  assert.equal(change.result.events[0].title, 'First');
  assert.equal(change.error, 'offline');
  assert.deepEqual(pool.sync({ profile: 'b'.repeat(36), configs: [] }), []);
  pool.sync({ profile, configs: [] });
  now += 7200000;
  pool.tick();
  assert.equal(calls, 2);
  assert.throws(() => pool.sync({ profile, configs: [{ ...configs[0], refreshMinutes: 1 }] }), /Invalid task/);
});
