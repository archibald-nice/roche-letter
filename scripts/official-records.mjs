function exactDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().startsWith(value) ? value : null;
}

// Keep macro publications, not interpretations, jointly supplied market-price series
// or unrelated releases. The generated title contains facts only.
const macroLabels = [
  [/^中国采购经理指数运行情况/, '采购经理指数（PMI）'],
  [/^居民消费价格/, '居民消费价格（CPI）'],
  [/^工业生产者出厂价格/, '工业生产者出厂价格（PPI）'],
  [/^(?:全国)?规模以上工业企业利润/, '规模以上工业企业利润'],
  [/^规模以上工业增加值/, '规模以上工业增加值'],
  [/^(?:全国)?固定资产投资基本情况/, '固定资产投资'],
  [/^(?:全国)?房地产市场基本情况/, '房地产市场'],
  [/^社会消费品零售总额/, '社会消费品零售总额'],
  [/^国民经济运行/, '国民经济运行'],
  [/^国内生产总值.*核算结果/, '国内生产总值（GDP）'],
];

function* datedLinks(html, indexUrl) {
  const origin = new URL(indexUrl).origin;
  const entries = /<a\s+([^>]+)>\s*([^<]+?)\s*<\/a>\s*(?:<\/font>\s*)?<span\b[^>]*>\s*(\d{4}-\d{2}-\d{2})\s*<\/span>/gi;
  for (const [, attrs, title, day] of html.matchAll(entries)) {
    const href = attrs.match(/(?:^|\s)href\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href || !exactDay(day)) continue;
    let url;
    try { url = new URL(href, indexUrl); } catch { continue; }
    if (url.origin === origin) yield { title, day, url };
  }
}

export function nbsStatistics(html, definition) {
  const records = [];
  for (const { title, day, url } of datedLinks(html, definition.url)) {
    const match = title.match(/^((?:\d{4}年)?(?:\d{1,2}(?:[—–-]\d{1,2})?月份?|[一二三四]季度|上半年|前三季度))\s*(.+)$/u);
    if (!match || !/^\/sj\/zxfb\/\d{6}\/t\d{8}_\d+\.html$/.test(url.pathname)) continue;
    const [, period, topic] = match;
    const label = macroLabels.find(([pattern]) => pattern.test(topic))?.[1];
    if (label) records.push({ title: `${period} · ${label}`, url: `${url.origin}${url.pathname}`, publishedAt: day });
  }
  return records;
}

export function lprAnnouncements(html, definition) {
  const records = [];
  const collection = new URL('.', definition.url);
  for (const { title, day, url } of datedLinks(html, definition.url)) {
    if (!title.includes('受权公布贷款市场报价利率（LPR）公告') || !url.pathname.startsWith(collection.pathname)
      || !/^\d+\/index\.html$/.test(url.pathname.slice(collection.pathname.length))) continue;
    records.push({ title: `${day} · 贷款市场报价利率（LPR）公告`, url: `${url.origin}${url.pathname}`, publishedAt: day });
  }
  return records;
}

export function blsMetroReleases(html, definition) {
  const { city, label, lat, lon } = definition.metro;
  const name = new RegExp(`\\b${city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  const locations = [{
    label, lat, lon, relation: 'subject', precision: 'city',
    evidence: `BLS explicitly names ${city} in this metropolitan-area release. The city reference point does not represent the publisher or the full survey area.`,
  }];
  const records = [];
  for (const [, row] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const link = /^\s*<td>\s*<a\s+href="(\/regions\/[a-z-]+\/news-release\/[a-z0-9_-]+\.htm)"[^>]*>([^<]+)<\/a>\s*<\/td>/i.exec(row);
    const date = /<td>\s*News Release\s*<\/td>\s*<td>\s*<span\s+title="(\d{4})(\d{2})(\d{2})"/i.exec(row);
    if (!link || !date || !name.test(link[2])) continue;
    const publishedAt = exactDay(`${date[1]}-${date[2]}-${date[3]}`);
    if (!publishedAt) continue;
    records.push({
      key: `${link[1]}:${publishedAt}`, title: link[2].trim(),
      url: `https://www.bls.gov${link[1]}`, publishedAt, locations,
    });
  }
  return records;
}

// US Census Bureau, 2025 National Places Gazetteer, representative city points.
// https://www.census.gov/geographies/reference-files/2025/geo/gazetter-file.html
const awardeeCities = new Map([
  ['ANN ARBOR,MI', ['Ann Arbor, MI', 42.2761, -83.7309]],
  ['ATHENS,GA', ['Athens, GA', 33.9496, -83.3701]],
  ['ATLANTA,GA', ['Atlanta, GA', 33.7629, -84.4227]],
  ['AUSTIN,TX', ['Austin, TX', 30.2986, -97.7541]],
  ['BERKELEY,CA', ['Berkeley, CA', 37.8657, -122.2987]],
  ['BINGHAMTON,NY', ['Binghamton, NY', 42.1013, -75.9094]],
  ['BLOOMINGTON,IN', ['Bloomington, IN', 39.1637, -86.5243]],
  // The Gazetteer point lies in Boston Harbor; City Hall is a city-level land reference.
  // https://en.wikipedia.org/wiki/Boston_City_Hall
  ['BOSTON,MA', ['Boston, MA', 42.36028, -71.05806]],
  ['BOULDER,CO', ['Boulder, CO', 40.0244, -105.2513]],
  ['CAMBRIDGE,MA', ['Cambridge, MA', 42.3760, -71.1187]],
  ['CHAMPAIGN,IL', ['Champaign, IL', 40.1141, -88.2746]],
  ['CHARLOTTESVILLE,VA', ['Charlottesville, VA', 38.0377, -78.4854]],
  ['COLLEGE PARK,MD', ['College Park, MD', 38.9963, -76.9356]],
  ['COLLEGE STATION,TX', ['College Station, TX', 30.5852, -96.2964]],
  ['DAHLONEGA,GA', ['Dahlonega, GA', 34.5299, -83.9796]],
  ['EL PASO,TX', ['El Paso, TX', 31.8478, -106.4311]],
  ['EVANSTON,IL', ['Evanston, IL', 42.0464, -87.6944]],
  ['GAINESVILLE,FL', ['Gainesville, FL', 29.6795, -82.3468]],
  ['ITHACA,NY', ['Ithaca, NY', 42.4439, -76.5031]],
  ['JACKSONVILLE,FL', ['Jacksonville, FL', 30.3369, -81.6616]],
  ['LOS ANGELES,CA', ['Los Angeles, CA', 34.0194, -118.4108]],
  ['MADISON,WI', ['Madison, WI', 43.0878, -89.4299]],
  ['MINNEAPOLIS,MN', ['Minneapolis, MN', 44.9633, -93.2683]],
  ['NEW HAVEN,CT', ['New Haven, CT', 41.3108, -72.9250]],
  ['NEW YORK,NY', ['New York, NY', 40.6627, -73.9387]],
  ['PHILADELPHIA,PA', ['Philadelphia, PA', 40.0094, -75.1333]],
  ['PITTSBURGH,PA', ['Pittsburgh, PA', 40.4399, -79.9757]],
  ['PRINCETON,NJ', ['Princeton, NJ', 40.3582, -74.6667]],
  ['PROVIDENCE,RI', ['Providence, RI', 41.8231, -71.4188]],
  ['RALEIGH,NC', ['Raleigh, NC', 35.8319, -78.6410]],
  ['SAINT LOUIS,MO', ['Saint Louis, MO', 38.6357, -90.2446]],
  ['SAN DIEGO,CA', ['San Diego, CA', 32.8304, -117.1209]],
  ['SANTA BARBARA,CA', ['Santa Barbara, CA', 34.4036, -119.7137]],
  ['SCOTTSDALE,AZ', ['Scottsdale, AZ', 33.6843, -111.8614]],
  ['SEATTLE,WA', ['Seattle, WA', 47.6193, -122.3515]],
  ['WEST LAFAYETTE,IN', ['West Lafayette, IN', 40.4437, -86.9236]],
]);

export function nsfAwardQuery(sourceUrl, now) {
  const start = new Date(now - 60 * 86_400_000).toISOString().slice(0, 10);
  const [year, month, day] = start.split('-');
  const url = new URL(sourceUrl);
  url.searchParams.set('dateStart', `${month}/${day}/${year}`);
  return url.href;
}

export function nsfAwards(text) {
  const awards = JSON.parse(text)?.response?.award;
  if (!Array.isArray(awards)) return [];
  const records = [];
  for (const award of awards) {
    if (typeof award?.id !== 'string' || !/^\d+$/.test(award.id) || typeof award.title !== 'string' || !award.title.trim()) continue;
    const date = typeof award.date === 'string' && award.date.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const publishedAt = date && exactDay(`${date[3]}-${date[1]}-${date[2]}`);
    if (!publishedAt) continue;
    const city = typeof award.awardeeCity === 'string' ? award.awardeeCity.trim().toUpperCase() : '';
    const state = typeof award.awardeeStateCode === 'string' ? award.awardeeStateCode.trim().toUpperCase() : '';
    const place = award.awardeeCountryCode === 'US' ? awardeeCities.get(`${city},${state}`) : undefined;
    const locations = [];
    if (place) {
      const [label, lat, lon] = place;
      locations.push({ label, lat, lon, relation: 'subject', precision: 'city', evidence: `NSF lists ${label} as the awardee city. The city reference point does not identify where the research occurred.` });
    }
    const facts = [`NSF award ${award.id} · Award date: ${publishedAt}.`];
    if (typeof award.awardeeName === 'string' && award.awardeeName.trim()) facts.push(`Awardee: ${award.awardeeName.trim()}.`);
    records.push({ key: award.id, title: award.title, url: `https://www.nsf.gov/awardsearch/show-award/?AWD_ID=${award.id}`, publishedAt, locations, facts });
  }
  return records;
}
