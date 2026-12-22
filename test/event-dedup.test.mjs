import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRelatedEventsMap } from '../src/eventDedup.ts';

function makeEvent(overrides) {
  return {
    id: 'e1',
    sourceId: 's1',
    title: 'Sample headline',
    titleOriginal: 'Sample headline',
    summary: '',
    theme: 'security',
    kind: '安全公告',
    publishedAt: '2026-12-20T10:00:00.000Z',
    occurredAt: null,
    locations: [],
    sources: [{ name: 'Source', url: 'https://example.com', publishedAt: '2026-12-20T10:00:00.000Z' }],
    facts: [],
    summaryMode: 'metadata',
    ...overrides,
  };
}

test('buildRelatedEventsMap links distinct sources sharing CVE within 48h and ignores same-source or stale pairs', () => {
  const events = [
    makeEvent({ id: 'a', sourceId: 'cisa', title: 'CISA Advisory CVE-2026-12345', titleOriginal: 'CISA Advisory CVE-2026-12345', security: { type: 'vulnerability', identifiers: ['CVE-2026-12345'], evidenceLevel: 'official' } }),
    makeEvent({ id: 'b', sourceId: 'cert-eu', title: 'EU Alert on CVE-2026-12345', titleOriginal: 'EU Alert on CVE-2026-12345', publishedAt: '2026-12-21T08:00:00.000Z' }),
    makeEvent({ id: 'c', sourceId: 'cisa', title: 'Follow-up CVE-2026-12345', titleOriginal: 'Follow-up CVE-2026-12345', publishedAt: '2026-12-20T12:00:00.000Z' }),
    makeEvent({ id: 'd', sourceId: 'uk-ncsc', title: 'Old CVE-2026-12345 note', titleOriginal: 'Old CVE-2026-12345 note', publishedAt: '2026-12-10T10:00:00.000Z' }),
  ];
  const map = buildRelatedEventsMap(events);
  assert.deepEqual(map.get('a'), ['b']);
  assert.deepEqual(map.get('b'), ['c', 'a']);
  assert.deepEqual(map.get('c'), ['b']);
  assert.equal(map.has('d'), false);
});

test('buildRelatedEventsMap links high-Jaccard titles and caps related IDs at 4 newest', () => {
  const events = [
    makeEvent({ id: 'origin', sourceId: 's0', titleOriginal: 'Critical OpenSSL TLS handshake remote code execution flaw' }),
    ...['s1', 's2', 's3', 's4', 's5'].map((sourceId, idx) => makeEvent({
      id: `rel-${idx}`,
      sourceId,
      titleOriginal: 'Critical OpenSSL TLS handshake remote code execution advisory',
      publishedAt: `2026-12-20T${String(11 + idx).padStart(2, '0')}:00:00.000Z`,
    })),
    makeEvent({ id: 'short-1', sourceId: 'x1', titleOriginal: 'Monthly report' }),
    makeEvent({ id: 'short-2', sourceId: 'x2', titleOriginal: 'Monthly report' }),
  ];
  const map = buildRelatedEventsMap(events);
  assert.deepEqual(map.get('origin'), ['rel-4', 'rel-3', 'rel-2', 'rel-1']);
  assert.equal(map.has('short-1'), false);
});
