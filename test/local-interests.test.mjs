import test from 'node:test';
import assert from 'node:assert/strict';
import { inferInterests } from '../scripts/local-interests.mjs';

test('local interest extraction rejects URL input and accepts only bounded topic strings', async () => {
  const request = async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    assert.equal(options.redirect, 'error');
    assert.deepEqual(JSON.parse(JSON.parse(options.body).messages[1].content), ['Space research']);
    return Response.json({ message: { content: JSON.stringify({ topics: ['Space', 'Space', '卫星', 42, 'https://example.org'] }) } });
  };
  assert.deepEqual(await inferInterests(['Space research'], 'local', request), ['Space', '卫星']);
  await assert.rejects(inferInterests(['https://example.org'], 'local', request), /Invalid local/);
  await assert.rejects(inferInterests(['Space'], '', request), /Invalid local/);
});
