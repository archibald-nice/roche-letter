import { XMLParser } from 'fast-xml-parser';

const STATCAN_ATOM = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  parseTagValue: false,
  trimValues: false,
  stopNodes: ['feed.entry.summary'],
});
const DAILY_ARTICLE = /^https:\/\/(?:www\.statcan\.gc\.ca\/|www150\.statcan\.gc\.ca\/n1\/)daily-quotidien\/(\d{6})\/(dq\1[a-z]+-eng\.htm)$/;
const DAILY_RELEASE = /^(\d{4}-\d{2}-\d{2})T08:30:00-0[45]:00$/;

function textContent(nodes) {
  let text = '';
  for (const node of nodes ?? []) {
    if (typeof node['#text'] === 'string') {
      text += node['#text'];
    } else {
      for (const children of Object.values(node)) {
        if (Array.isArray(children)) text += textContent(children);
      }
    }
  }
  return text;
}

export function parseStatcanDaily(text) {
  const feed = STATCAN_ATOM.parse(text).find(node => node.feed)?.feed;
  if (!feed) throw new Error('无法识别加拿大统计局《The Daily》的 Atom 订阅结构。');
  const records = [];
  for (const { entry } of feed) {
    if (!entry) continue;
    const link = entry.find(node => node.link && (!node[':@']?.['@_rel'] || node[':@']['@_rel'] === 'alternate'));
    const article = DAILY_ARTICLE.exec(link?.[':@']?.['@_href'] ?? '');
    if (!article) continue;

    // The Daily publishes at 08:30 Eastern. Its Atom uses <updated> for that
    // timestamp; accept it only when it agrees with the dated bulletin permalink.
    const publishedAt = textContent(entry.find(node => node.updated)?.updated).trim();
    const date = DAILY_RELEASE.exec(publishedAt)?.[1];
    if (!date || date.slice(2).replaceAll('-', '') !== article[1]) continue;
    const timestamp = new Date(publishedAt);
    if (!Number.isFinite(timestamp.valueOf()) || !timestamp.toISOString().startsWith(date)) continue;

    const title = textContent(entry.find(node => node.title)?.title).replace(/\s+/g, ' ').trim();
    if (!title) continue;
    records.push({
      title,
      url: `https://www150.statcan.gc.ca/n1/daily-quotidien/${article[1]}/${article[2]}`,
      publishedAt,
      facts: [`Adapted from Statistics Canada, The Daily, ${date}. This does not constitute an endorsement by Statistics Canada of this product.`],
    });
  }
  return records;
}

const JAPAN_BULLETIN = /<p>\s*([A-Z][a-z]+(?:\s|&nbsp;)+\d{1,2},\s*\d{4})(?:\s*<img\b[^>]*>)?\s*<\/p>\s*<div class="section">\s*<a\b[^>]*\bhref="(\/english\/info\/news\/(\d{4})(\d{2})(\d{2})\.html)"/g;
const JAPAN_BULLETIN_DATE = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

export function parseJapanStatBulletin(text) {
  const records = [];
  for (const [, label, path, year, month, day] of text.matchAll(JAPAN_BULLETIN)) {
    const publishedAt = `${year}-${month}-${day}`;
    const date = Date.parse(publishedAt);
    const displayDate = label.replaceAll('&nbsp;', ' ').replace(/\s+/g, ' ');
    if (!Number.isFinite(date) || JAPAN_BULLETIN_DATE.format(date) !== displayDate) continue;
    const url = `https://www.stat.go.jp${path}`;
    records.push({
      title: `News Bulletin ${displayDate}`,
      url,
      publishedAt,
      facts: [`Source: Statistics Bureau, Ministry of Internal Affairs and Communications website (${url})`],
    });
  }
  return records;
}

const COPOM_DECISION = /^Copom (?:mantém|eleva|reduz) a taxa Selic\b/i;
const BCB_PUBLICATION = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

export function parseBcbCopom(text) {
  const { conteudo } = JSON.parse(text);
  if (!Array.isArray(conteudo)) throw new Error('无法识别巴西央行新闻稿列表。');
  const records = [];
  for (const note of conteudo) {
    const { Id, titulo, dataPublicacao } = note ?? {};
    if (!Number.isSafeInteger(Id) || Id <= 0 || typeof titulo !== 'string' || !COPOM_DECISION.test(titulo)) continue;
    if (typeof dataPublicacao !== 'string' || !BCB_PUBLICATION.test(dataPublicacao)) continue;
    records.push({
      title: titulo,
      url: `https://www.bcb.gov.br/detalhenoticia/${Id}/nota`,
      publishedAt: dataPublicacao,
    });
  }
  return records;
}
