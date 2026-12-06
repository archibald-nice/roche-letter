// The Hangzhou URL is the public GET used by its statistics index; it returns the list as data.html.
const HANGZHOU_INDEX = 'https://tjj.hangzhou.gov.cn/api-gateway/jpaas-publish-server/front/page/build/unit?parseType=bulidstatic&webId=3148&tplSetId=rFyaTxeaOqPZC5g5yj16X&pageType=column&tagId=%E5%88%97%E8%A1%A8&editType=null&pageId=1229279240';
const municipalIndexes = new Map([
  ['https://tjj.sz.gov.cn/zwgk/zfxxgkml/tjsj/tjfx/index.html', {
    // Use a documented inland city reference: the coastal point falls outside the simplified mainland polygon.
    city: '深圳', lat: 22.61194, lon: 114.02389,
    pointReference: '龙华区深圳北站作为城市代表点（https://en.wikipedia.org/wiki/Shenzhen_North_railway_station）',
    articlePath: /^\/zwgk\/zfxxgkml\/tjsj\/tjfx\/content\/post_\d+\.html$/,
  }],
  ['https://tjj.gz.gov.cn/stats_newtjyw/sjjd/', {
    city: '广州', lat: 23.11667, lon: 113.25000, geoNamesId: 1809858,
    articlePath: /^\/stats_newtjyw\/sjjd\/content\/post_\d+\.html$/,
  }],
  ['https://tjj.wuhan.gov.cn/zfxxgk/fdzdgknr/tjsj/', {
    city: '武汉', lat: 30.58333, lon: 114.26667, geoNamesId: 1791247,
    articlePath: /^\/zfxxgk\/fdzdgknr\/tjsj\/\d{6}\/t\d{8}_\d+\.shtml$/,
  }],
  [HANGZHOU_INDEX, {
    city: '杭州', lat: 30.29365, lon: 120.16142, geoNamesId: 1808926,
    articlePath: /^\/col\/col1229279240\/art\/\d{4}\/art_[\da-f]{32}\.html$/,
  }],
]);

const LINK_DATE_INSIDE = /^\s*<a\s+([^>]+)>\s*<p class="article-title">\s*([^<]+?)\s*<\/p>\s*<p class="article-time">\s*(?<day>\d{4}-\d{2}-\d{2})\s*<\/p>\s*<\/a>\s*$/i;
const LINK_DATE_AFTER = /<a\s+([^>]+)>\s*([^<]+?)\s*<\/a>\s*(?:<\/div>\s*)?<(span|div)(?: class="(?:bt_time|time)"[^>]*)?>\s*(?<day>\d{4}-\d{2}-\d{2})\s*<\/\3>\s*$/i;
const HREF = /(?:^|\s)href\s*=\s*(?:"([^"]+)"|'([^']+)')/i;
const PERIOD = '1[-—–](?:[2-9]|1[0-2])月|一季度|上半年|前三季度';

export function parseCityStatistics(text, definition) {
  const source = municipalIndexes.get(definition.url);
  if (!source) return [];
  const { city, lat, lon, geoNamesId, articlePath } = source;
  const pointReference = source.pointReference ?? `GeoNames 城市代表点（https://www.geonames.org/${geoNamesId}）`;
  const index = new URL(definition.url);
  const html = definition.url === HANGZHOU_INDEX ? JSON.parse(text).data?.html : text;
  if (typeof html !== 'string') return [];
  const rowPattern = city === '深圳' ? LINK_DATE_INSIDE : LINK_DATE_AFTER;
  const originalTopic = city === '武汉' ? '国民经济主要指标' : '经济运行情况';
  const topic = city === '武汉' ? '主要经济指标' : '经济运行简报';
  const bulletin = new RegExp(`^(\\d{4}年)(${PERIOD})?${city}市?${originalTopic}$`);
  const records = [];

  // Only pair title and listed publication day from the same complete list row.
  for (const [, row] of html.matchAll(/<li\b[^>]*>((?:(?!<\/?li\b)[\s\S])*)<\/li>/gi)) {
    const entry = rowPattern.exec(row);
    if (!entry) continue;
    const [, attrs, label] = entry;
    const publishedAt = entry.groups.day;
    const coveredPeriod = bulletin.exec(label.trim());
    if (!coveredPeriod) continue;
    const day = new Date(publishedAt);
    if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== publishedAt) continue;

    const href = HREF.exec(attrs);
    if (!href) continue;
    const article = URL.parse(href[1] ?? href[2], index);
    if (!article || article.host !== index.host || article.username || article.password ||
        !articlePath.test(article.pathname) || article.search || article.hash) continue;
    // Guangzhou still lists some http links to articles on the same HTTPS site.
    if (article.protocol === 'http:' && city === '广州') article.protocol = 'https:';
    if (article.origin !== index.origin) continue;

    const [, year, period = ''] = coveredPeriod;
    records.push({
      title: `${city}市${topic}｜${year}${period.replace(/[-–]/, '—')}`,
      url: article.href,
      publishedAt,
      locations: [{
        label: `${city}市`, lat, lon, relation: 'subject', precision: 'city',
        evidence: `统计范围为${city}市；地图使用${pointReference}，不是发布现场。`,
      }],
      facts: [
        `来源：${city}市统计局网站`,
        city === '深圳' ? '发布日期取自官方列表。仅供非商业展示。' : '发布日期取自官方列表。',
      ],
    });
  }
  return records;
}
