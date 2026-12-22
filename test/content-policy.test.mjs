import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_CATALOG_SOURCES, validateCatalogPolicy } from '../scripts/content-policy.mjs';
import SOURCES from '../scripts/sources.json' with { type: 'json' };
import PUBLIC_DEMO_SOURCES from '../presets/public-demo.sources.json' with { type: 'json' };

test('content-policy passes production sources.json and public-demo.sources.json', () => {
  const prodResult = validateCatalogPolicy(SOURCES, { maxSources: MAX_CATALOG_SOURCES, requireRedistributable: true });
  assert.deepEqual(prodResult.errors, []);
  assert.equal(prodResult.ok, true);

  const demoResult = validateCatalogPolicy(PUBLIC_DEMO_SOURCES, { maxSources: MAX_CATALOG_SOURCES, requireRedistributable: true });
  assert.deepEqual(demoResult.errors, []);
  assert.equal(demoResult.ok, true);
});

test('content-policy rejects duplicate IDs, non-HTTPS URLs, invalid themes, non-redistributable rights, and non-metadata security feeds', () => {
  const badCatalog = [
    {
      id: 'dup',
      url: 'http://example.com/feed.xml',
      policyUrl: 'https://example.com/terms',
      theme: 'security',
      format: 'feed',
      kind: '安全公告',
      rights: 'Non-commercial only. All rights reserved.',
    },
    {
      id: 'dup',
      url: 'https://example.com/other.xml',
      policyUrl: 'ftp://example.com/policy',
      theme: 'unknown',
      format: 'feed',
      rights: '',
    },
  ];
  const result = validateCatalogPolicy(badCatalog, { maxSources: 1, requireRedistributable: true });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(err => err.includes('exceeding maxSources')));
  assert.ok(result.errors.some(err => err.includes('Duplicate source id')));
  assert.ok(result.errors.some(err => err.includes('Source url must be HTTPS')));
  assert.ok(result.errors.some(err => err.includes('Source policyUrl must be HTTPS')));
  assert.ok(result.errors.some(err => err.includes('Invalid theme')));
  assert.ok(result.errors.some(err => err.includes('Missing non-empty rights')));
  assert.ok(result.errors.some(err => err.includes('non-redistributable')));
  assert.ok(result.errors.some(err => err.includes('metadataOnly: true')));
});
