import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateMarkers, estimateLabelWidth, planLabelVisibility } from '../src/scene/markerLayout.ts';

function makeEvent(id, overrides = {}) {
  return {
    id,
    title: `Event ${id}`,
    titleOriginal: `Event ${id}`,
    summary: '',
    theme: 'ai',
    kind: '官方发布',
    publishedAt: '2026-12-20T10:00:00Z',
    occurredAt: null,
    locations: [],
    sources: [{ name: 'Test', url: 'https://example.com/' + id, publishedAt: '2026-12-20T10:00:00Z' }],
    facts: [],
    sourceId: 'src-a',
    summaryMode: 'metadata',
    ...overrides,
  };
}

test('aggregateMarkers merges co-located events by relation and sorts newest first', () => {
  const older = makeEvent('e1', {
    publishedAt: '2026-12-19T08:00:00Z',
    locations: [{ lat: 37.7749, lon: -122.4194, label: 'San Francisco', relation: 'event', precision: 'city', evidence: 'test' }],
  });
  const newer = makeEvent('e2', {
    publishedAt: '2026-12-20T09:00:00Z',
    theme: 'security',
    locations: [{ lat: 37.7749, lon: -122.4194, label: 'San Francisco', relation: 'event', precision: 'city', evidence: 'test' }],
  });
  const publisher = makeEvent('e3', {
    publishedAt: '2026-12-20T12:00:00Z',
    locations: [{ lat: 37.7749, lon: -122.4194, label: 'San Francisco', relation: 'publisher', precision: 'city', evidence: 'test' }],
  });

  const { groups, globalGroups } = aggregateMarkers([older, newer, publisher], 14);
  assert.equal(globalGroups.length, 0);
  assert.equal(groups.length, 2);
  const eventGroup = groups.find(g => g.relation === 'event');
  assert.ok(eventGroup);
  assert.deepEqual(eventGroup.eventIds, ['e2', 'e1']);
  assert.equal(eventGroup.theme, 'security');
});

test('aggregateMarkers folds excess unlocated groups into an overflow node respecting maxOrbitNodes', () => {
  const events = Array.from({ length: 6 }, (_, i) => makeEvent(`g-${i}`, {
    sourceId: `src-${i}`,
    publishedAt: `2026-12-${String(10 + i).padStart(2, '0')}T00:00:00Z`,
  }));
  const { globalGroups } = aggregateMarkers(events, 4);
  assert.equal(globalGroups.length, 4);
  const totalIds = globalGroups.reduce((sum, g) => sum + g.eventIds.length, 0);
  assert.equal(totalIds, 6);
  assert.ok(globalGroups.some(g => g.key.startsWith('global:overflow')));
});

test('planLabelVisibility prioritizes forced labels, multi-event hubs, and avoids collisions', () => {
  const chosen = planLabelVisibility([
    { key: 'forced', isGlobal: false, visible: true, eventCount: 1, screenX: 400, screenY: 300, labelWidth: 80, forced: true },
    { key: 'collide', isGlobal: false, visible: true, eventCount: 5, screenX: 410, screenY: 302, labelWidth: 80, forced: false },
    { key: 'hub', isGlobal: false, visible: true, eventCount: 3, screenX: 700, screenY: 450, labelWidth: 60, forced: false },
    { key: 'single', isGlobal: false, visible: true, eventCount: 1, screenX: 700, screenY: 520, labelWidth: 60, forced: false },
    { key: 'over-budget', isGlobal: false, visible: true, eventCount: 1, screenX: 700, screenY: 580, labelWidth: 60, forced: false },
  ], 1440, 2);

  assert.equal(chosen.has('forced'), true);
  assert.equal(chosen.has('collide'), false);
  assert.equal(chosen.has('hub'), true);
  assert.equal(chosen.has('single'), true);
  assert.equal(chosen.has('over-budget'), false);
  assert.ok(estimateLabelWidth('东京') > estimateLabelWidth('US'));
});
