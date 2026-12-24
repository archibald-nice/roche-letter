import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { computeSnapshotQuality, formatQualitySummary } from '../scripts/data-quality.mjs';
import { extractEmbodiedMetadata, feedItemsToEvents } from '../scripts/adapters.mjs';
import { parseOpml } from '../src/customFeeds.ts';

test('extractEmbodiedMetadata classifies tracks and explicit organizations without fabricating locations', () => {
  const def = {
    id: 'arxiv-robotics',
    name: 'arXiv · 具身智能与机器人研究',
    shortName: 'arXiv cs.RO',
    theme: 'ai',
    kind: '研究预印本',
    tags: ['embodied'],
    maxEvents: 6,
  };
  const items = [
    {
      id: 'rob-1',
      title: 'Dexterous Bimanual Manipulation Policy with Tactile Feedback',
      summary: 'Joint work from Stanford and NVIDIA on visuomotor grasping.',
      url: 'https://arxiv.org/abs/2612.00001',
      publishedAt: '2026-12-20T00:00:00Z',
      authors: ['A. Researcher'],
      categories: ['cs.RO'],
    },
    {
      id: 'rob-2',
      title: 'Sim2Real Quadruped Locomotion with World Model Control',
      summary: 'A simulation framework from ETH Zurich.',
      url: 'https://arxiv.org/abs/2612.00002',
      publishedAt: '2026-12-21T00:00:00Z',
      authors: ['B. Researcher'],
      categories: ['cs.RO'],
    },
  ];

  const events = feedItemsToEvents(items, def);
  assert.equal(events.length, 2);
  assert.equal(events[0].embodied.track, 'manipulation');
  assert.equal(events[0].embodied.evidenceLevel, 'paper');
  assert.deepEqual(events[0].embodied.organizations, ['NVIDIA', 'Stanford']);
  assert.equal(events[1].embodied.track, 'sim2real');
  assert.deepEqual(events[1].embodied.organizations, ['ETH Zurich']);
  assert.equal(extractEmbodiedMetadata({ title: 'Humanoid Robot Safety Barrier Functions', summary: '' }, def).track, 'safety');
});

test('computeSnapshotQuality summarizes sources, boards, geography, and translations accurately', async () => {
  const snapshot = JSON.parse(await readFile(new URL('../src/data/snapshot.json', import.meta.url), 'utf8'));
  const report = computeSnapshotQuality(snapshot);
  assert.equal(report.sources.total, snapshot.sources.length);
  assert.equal(report.events.total, snapshot.events.length);
  assert.equal(report.geography.locatedCount + report.geography.unlocatedCount, snapshot.events.length);
  const text = formatQualitySummary(report);
  assert.match(text, /Roche Letter Data Quality Report/);
  assert.match(text, /Geo\s*:/);
  assert.match(text, /i18n\s*:/);
});

test('starter-public.opml parses cleanly and contains only verified HTTPS redistributable feeds', async () => {
  const opml = await readFile(new URL('../presets/starter-public.opml', import.meta.url), 'utf8');
  const entries = parseOpml(opml);
  assert.ok(entries.length >= 12);
  for (const entry of entries) {
    assert.ok(entry.url.startsWith('https://'), `Expected HTTPS URL: ${entry.url}`);
    assert.ok(entry.tag.length > 0, `Expected folder tag for ${entry.name}`);
  }
});
