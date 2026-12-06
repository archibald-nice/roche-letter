import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBcbCopom, parseJapanStatBulletin, parseStatcanDaily } from '../scripts/global-feeds.mjs';

const feed = entries => `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom">${entries}</feed>`;
const entry = (href, timestamp) => `<entry>
  <title type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml">Labour &amp; productivity, <span class="refper">third quarter 2026</span></div></title>
  <link rel="self" href="https://www150.statcan.gc.ca/n1/rss/dai-quo/36-eng.atom" />
  <link href="${href}" />
  ${timestamp ? `<updated>${timestamp}</updated>` : ''}
  <summary>Body text is not redistributed.</summary>
</entry>`;

test('The Daily preserves the XHTML title order, release timestamp and bulletin attribution', () => {
  const rawUrl = 'https://www.statcan.gc.ca/daily-quotidien/261203/dq261203b-eng.htm';
  assert.deepEqual(parseStatcanDaily(feed(entry(rawUrl, '2026-12-03T08:30:00-05:00'))), [{
    title: 'Labour & productivity, third quarter 2026',
    url: 'https://www150.statcan.gc.ca/n1/daily-quotidien/261203/dq261203b-eng.htm',
    publishedAt: '2026-12-03T08:30:00-05:00',
    facts: ['Adapted from Statistics Canada, The Daily, 2026-12-03. This does not constitute an endorsement by Statistics Canada of this product.'],
  }]);
});

test('The Daily skips non-bulletin links and timestamps that cannot represent the release', () => {
  const rawUrl = 'https://www.statcan.gc.ca/daily-quotidien/261016/dq261016a-eng.htm';
  const validSummer = '2026-10-16T08:30:00-04:00';
  const xml = feed([
    entry(rawUrl, '2026-10-17T08:30:00-04:00'),
    entry(rawUrl, '2026-10-16T14:32:00-04:00'),
    entry(rawUrl),
    entry('https://www.statcan.gc.ca/cgi-bin/IPS/display?cat_num=36280001', validSummer),
    entry('https://example.test/daily-quotidien/261016/dq261016a-eng.htm', validSummer),
    entry('https://www.statcan.gc.ca/daily-quotidien/260230/dq260230a-eng.htm', '2026-02-30T08:30:00-05:00'),
    entry(rawUrl, validSummer),
  ].join(''));
  assert.deepEqual(parseStatcanDaily(xml).map(({ publishedAt }) => publishedAt), [validSummer]);
});

test('Japan Statistics Bureau lists dated issues, not the dates of their underlying reports', () => {
  const html = `<p>November 30, 2026<img alt="New" src="/english/img/new.gif"></p>
    <div class="section"><a international="" href="/english/info/news/20261130.html">
      Census results were released September 29, 2026<br>Seminar held October 27–28</a></div>
    <p>July&nbsp;24, 2026</p><div class="section"><a href="/english/info/news/20260724.html">
      Technical cooperation projects</a></div>
    <p>October 23, 2026</p><div class="section"><a href="/english/info/news/20261022.html">
      Issue link with a date inconsistent with the heading</a></div>
    <p>September 1, 2026</p><div class="section"><a href="/english/info/news/archives.html">
      Archives</a></div>`;
  const records = parseJapanStatBulletin(html);
  assert.deepEqual(records.map(({ title, publishedAt }) => [title, publishedAt]), [
    ['News Bulletin November 30, 2026', '2026-11-30'],
    ['News Bulletin July 24, 2026', '2026-07-24'],
  ]);
  assert.equal(records[0].url, 'https://www.stat.go.jp/english/info/news/20261130.html');
});

test('BCB publishes Copom rate decisions without minutes or observation dates', () => {
  const title = 'Copom mantém a taxa Selic em 13,75% a.a.';
  const dataPublicacao = '2026-11-04T21:31:35Z';
  const records = parseBcbCopom(JSON.stringify({ conteudo: [
    { Id: 21312, titulo: 'BC divulga Ata da 282ª reunião do Copom', dataPublicacao: '2026-11-10T11:01:06Z' },
    { Id: 21309, titulo: title, dataPublicacao },
    { Id: 21261, titulo: 'Copom reduz a taxa Selic para 13,75% a.a.', data: '2026-09-16' },
    { Id: 21215, titulo: 'Taxa Selic acumulada no mês', dataPublicacao },
  ] }));
  assert.deepEqual(records, [{ title, url: 'https://www.bcb.gov.br/detalhenoticia/21309/nota', publishedAt: dataPublicacao }]);
});
