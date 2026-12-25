import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSnapshot } from '../src/domain.ts';
import {
  createEmptySnapshot,
  mergeArrivalState,
  mergeLetterState,
  mergeReadingState,
} from '../src/selfhostClient.ts';

test('createEmptySnapshot passes validateSnapshot', () => {
  const snap = createEmptySnapshot();
  const checked = validateSnapshot(snap);
  assert.deepEqual(checked.sources, []);
  assert.deepEqual(checked.events, []);
});

test('selfhost client state merge helpers preserve union semantics', () => {
  const reading = mergeReadingState(
    { readIds: ['local-1', 'shared'], starredIds: ['star-local'] },
    { readIds: ['remote-1', 'shared'], starredIds: ['star-remote'] },
  );
  assert.deepEqual(reading.readIds, ['remote-1', 'shared', 'local-1']);
  assert.deepEqual(reading.starredIds, ['star-remote', 'star-local']);

  const arrival = mergeArrivalState(
    { seenIds: ['a'], lastClearedAt: '2026-12-25T10:00:00Z' },
    { seenIds: ['b', 'a'], lastClearedAt: '2026-12-25T09:00:00Z' },
  );
  assert.deepEqual(arrival.seenIds, ['b', 'a']);
  assert.equal(arrival.lastClearedAt, '2026-12-25T10:00:00Z');

  const letter = mergeLetterState(
    { enabled: true, interests: ['ai'], muted: ['m1'], discovered: ['d1'], watches: [], letters: [] },
    { enabled: false, interests: ['space'], muted: ['m2'], discovered: ['d2'], watches: [], letters: [] },
  );
  assert.equal(letter.enabled, true);
  assert.deepEqual(letter.interests, ['space', 'ai']);
  assert.deepEqual(letter.muted, ['m2', 'm1']);
  assert.deepEqual(letter.discovered, ['d2', 'd1']);
});
