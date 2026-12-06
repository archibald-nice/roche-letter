import assert from 'node:assert/strict';
import test from 'node:test';
import { deepinReleaseRecords, parseEngineeringChangelog } from '../scripts/regional-tech.mjs';

const definition = {
  releaseProject: 'Example Engineering',
  releaseBaseUrl: 'https://example.org/releases/tag/',
};

function expectRelease(version, publishedAt) {
  return {
    key: version,
    title: `Example Engineering ${version}`,
    url: `https://example.org/releases/tag/${version}`,
    publishedAt,
  };
}

test('extracts version and date without copying changelog text or inventing a time', () => {
  const markdown = [
    '## 🌈 1.17.1 `2026-12-01` ', '', 'A non-redistributed changelog paragraph.',
    '## 6.7.2', '', '`2026-11-23`', '', 'Another changelog paragraph.',
    '## 2.0.0-rc.1', '', '`2024-02-29`',
  ].join('\r\n');
  assert.deepEqual(parseEngineeringChangelog(markdown, definition), [
    expectRelease('1.17.1', '2026-12-01'),
    expectRelease('6.7.2', '2026-11-23'),
    expectRelease('2.0.0-rc.1', '2024-02-29'),
  ]);
});

test('does not accept an undated, impossible, or non-version changelog heading', () => {
  const markdown = [
    '## 1.0.0', '### Changes', '', '`2026-09-10`',
    '## 1.1.0 `2026-02-29`', '## Release schedule', '', '`2026-04-01`',
    '## 1.2.0', '', '`2026-04-02`',
  ].join('\n');
  assert.deepEqual(parseEngineeringChangelog(markdown, definition), [expectRelease('1.2.0', '2026-04-02')]);
});

test('deepin ignores news prose and keeps stable and preview release records distinct', () => {
  const stable = { url: 'https://www.deepin.org/en/deepin-25-release/', publishedAt: '2025-06-26T02:55:06.000Z' };
  const beta = { url: 'https://www.deepin.org/en/deepin-25-beta-release/', publishedAt: '2025-05-21T09:51:27.000Z' };
  const records = deepinReleaseRecords([
    { ...stable, title: 'deepin 25 Release Note', summary: 'Do not retain this.' },
    { ...beta, title: 'deepin 25 Beta Release Note' },
    { ...beta, title: 'deepin 25 Preview at the next conference' },
  ]);
  assert.deepEqual(records, [
    { ...stable, key: '25', title: 'deepin 25' },
    { ...beta, key: '25-beta', title: 'deepin 25 Beta' },
  ]);
});
