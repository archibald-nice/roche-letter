import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanText, clipText, decodeEntities } from '../src/feed-core/text.ts';
import { parseDateValue } from '../src/feed-core/dates.ts';
import { canonicalizeFeedUrl, canonicalizeUrl, isPrivateOrLanHost } from '../src/feed-core/url.ts';

test('feed-core/text decodes entities, strips scripts/HTML, and clips on word boundaries', () => {
  assert.equal(decodeEntities('A &amp; B &ndash; C &#x26; &#39;ok&#39;'), "A & B – C & 'ok'");
  assert.equal(cleanText('<![CDATA[<p>Hello <b>world</b><script>alert(1)</script></p>]]>'), 'Hello world');
  assert.equal(cleanText({ '#text': 'Value &euro;10' }), 'Value €10');
  assert.equal(cleanText(null), '');
  assert.equal(clipText('alpha beta gamma delta', 14), 'alpha beta…');
  assert.equal(clipText('alpha beta gamma delta', 15), 'alpha beta gamm…');
  assert.equal(clipText('short text', 40), 'short text');
});

test('feed-core/dates normalizes European timezone abbreviations and preserves date-only strings', () => {
  assert.equal(parseDateValue('2026-12-20'), '2026-12-20');
  assert.equal(parseDateValue('Fri, 18 Dec 2026 12:00:00 CET'), '2026-12-18T11:00:00.000Z');
  assert.equal(parseDateValue('Thu, 16 Jul 2026 12:00:00 CEST'), '2026-07-16T10:00:00.000Z');
  assert.equal(parseDateValue('Mon, 16 Nov 2026 10:00:00 BST'), '2026-11-16T09:00:00.000Z');
  assert.equal(parseDateValue('not a date'), null);
});

test('feed-core/url enforces HTTPS for public canonicalizeUrl and allows LAN HTTP for feeds', () => {
  assert.equal(isPrivateOrLanHost('localhost'), true);
  assert.equal(isPrivateOrLanHost('192.168.1.10'), true);
  assert.equal(isPrivateOrLanHost('127.0.0.1'), true);
  assert.equal(isPrivateOrLanHost('example.com'), false);

  assert.equal(
    canonicalizeUrl('http://example.com/item?utm_source=rss&b=2&fbclid=xyz&a=1#frag'),
    'https://example.com/item?a=1&b=2',
  );
  assert.equal(canonicalizeUrl('https://user:pass@example.com/feed'), null);
  assert.equal(canonicalizeUrl('javascript:alert(1)'), null);

  assert.equal(canonicalizeFeedUrl('http://192.168.1.5:8080/rss.xml?utm_campaign=x'), 'http://192.168.1.5:8080/rss.xml');
  assert.equal(canonicalizeFeedUrl('http://example.com/rss.xml'), 'https://example.com/rss.xml');
});
