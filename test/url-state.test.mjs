import assert from 'node:assert/strict';
import test from 'node:test';
import { buildShareUrl, parseUrlHash, readLocationHash, serializeUrlHash, writeLocationHash } from '../src/urlState.ts';

test('URL state round-trips in deterministic order with an encoded custom tag and event ID', () => {
  const state = {
    board: 'tech', track: 'research', layout: 'themes', period: 'day',
    theme: 'ai', region: 'usa', area: true, tag: '研究 & AI', view: 'starred', event: 'feed:item+2',
  };
  const expected = '#board=tech&track=research&layout=themes&period=day&theme=ai&region=usa&area=1&tag=%E7%A0%94%E7%A9%B6+%26+AI&view=starred&event=feed%3Aitem%2B2';
  assert.equal(serializeUrlHash(state), expected);
  assert.deepEqual(parseUrlHash(expected), state);
  assert.deepEqual(parseUrlHash('#?' + expected.slice(1)), state);
});

test('URL state omits defaults, inactive track and area, and empty tokens', () => {
  assert.equal(serializeUrlHash({ board: 'all', track: 'other', layout: 'globe', period: 'week', view: 'all', area: true, event: '', tag: '' }), '');
  assert.equal(serializeUrlHash({ board: 'tech', track: 'releases', region: 'JP', area: false }), '#board=tech&region=JP');
  assert.deepEqual(parseUrlHash('#track=research&area=1'), {});
  assert.deepEqual(parseUrlHash('#board=tech&track=embodied'), { board: 'tech', track: 'embodied' });
  assert.equal(serializeUrlHash({ board: 'tech', track: 'embodied' }), '#board=tech&track=embodied');
  assert.deepEqual(parseUrlHash('#board=finance&track=other&region=JP&area=true'), { board: 'finance', region: 'JP' });
});

test('URL state ignores invalid enums, malformed encoding, empty values, and unknown keys', () => {
  const hash = '#board=TECH&track=other&layout=flat&period=month&theme=toString&region=+&area=1&tag=%00&view=archived&event=%ZZ&unknown=1';
  assert.deepEqual(parseUrlHash(hash), {});
  assert.deepEqual(parseUrlHash('#region=bad/region&event=%C3&tag=AI&view=unread'), { tag: 'AI', view: 'unread' });
  assert.deepEqual(parseUrlHash('#view=read'), { view: 'read' });
  assert.equal(serializeUrlHash({ view: 'read' }), '#view=read');
  assert.deepEqual(parseUrlHash('#view=new'), { view: 'new' });
  assert.equal(serializeUrlHash({ view: 'new' }), '#view=new');
});

test('security board and theme round-trip in the share URL', () => {
  const state = { board: 'security', period: 'day', theme: 'security' };
  assert.equal(serializeUrlHash(state), '#board=security&period=day&theme=security');
  assert.deepEqual(parseUrlHash('#board=security&period=day&theme=security'), state);
});

test('share URLs retain the base path and query and replace an existing fragment', () => {
  assert.equal(buildShareUrl('file:///tmp/Atlas%20Dispatch.html#layout=themes', { event: 'one' }), 'file:///tmp/Atlas%20Dispatch.html#event=one');
  assert.equal(buildShareUrl('https://example.org/atlas?mode=offline#old', {}), 'https://example.org/atlas?mode=offline');
  assert.equal(readLocationHash(), '');
  assert.doesNotThrow(() => writeLocationHash('#event=one'));
});
