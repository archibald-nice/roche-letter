import { canonicalizeFeedUrl, isPrivateOrLanHost, parseBrowserFeed } from './customFeeds.ts';
import type { CustomFeedFormat } from './customFeeds.ts';
import { normalizeTag } from './domain.ts';
import type { NewsEvent, Snapshot, SourceStatus, ThemeId } from './domain.ts';

export type Candidate = { url: string; name: string; theme: ThemeId; tags: string[]; reason: 'direct' | 'declared' | 'article' | 'domain' | 'related'; sample?: NewsEvent; format: CustomFeedFormat };
type Issue = 'invalid' | 'unavailable' | 'empty' | 'restricted' | 'redirect' | 'network';
const MAX_BYTES = 1024 * 1024;
const SECRET = /(?:^|[_-])(token|secret|password|passwd|api[_-]?key|access[_-]?key|auth|signature|credential|session|jwt)(?:$|[_-])/i;

function publicUrl(raw: string, base?: string): string | null {
  let url: URL;
  try { url = new URL(raw.trim(), base); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.href.length > 2048 || isPrivateOrLanHost(url.hostname)
    || !url.hostname.includes('.') || /^(?:\d|\[)/.test(url.hostname) || /\.(?:local|localhost|internal|lan|test|invalid)$/i.test(url.hostname)) return null;
  for (const key of url.searchParams.keys()) if (SECRET.test(key) || /^(?:key|code|sig)$/i.test(key)) return null;
  return canonicalizeFeedUrl(url.href);
}

function knownFormat(url: string): CustomFeedFormat | null {
  const u = new URL(url);
  if (/\.geojson$/i.test(u.pathname)) return 'geojson';
  if (u.hostname === 'eonet.gsfc.nasa.gov' && /^\/api\/v\d+\/events\/?$/.test(u.pathname)) return 'eonet';
  if (u.hostname === 'export.arxiv.org' && u.pathname === '/api/query') return 'feed';
  if (/(?:^|\/)(?:rss|atom|feeds?)(?:[/.?_-]|$)/i.test(u.pathname) || /\.(?:rss|atom|xml)$/i.test(u.pathname)) return 'feed';
  for (const [key, value] of u.searchParams) {
    if (/(?:^|[_-])(?:format|type|resource_id|output)(?:$|[_-])/i.test(key) && /^(?:rss|atom|feed)$/i.test(value)) return 'feed';
  }
  return null;
}

export function isCatalogFeed(raw: string): boolean {
  const url = publicUrl(raw);
  return !!url && !!knownFormat(url);
}

function host(url: string): string { return new URL(url).hostname.replace(/^www\./, ''); }
function tagsFor(event?: NewsEvent): string[] {
  return [...new Set((event?.tags || []).map(normalizeTag).filter(Boolean))].slice(0, 5);
}
function makeCandidate(source: SourceStatus, event: NewsEvent | undefined, reason: Candidate['reason']): Candidate | null {
  const url = publicUrl(source.url);
  const format = url && knownFormat(url);
  if (!url || !format) return null;
  const sample = event && event.sources.every(item => publicUrl(item.url)) ? event : undefined;
  return { url, name: source.name, theme: event?.theme || 'earth', tags: tagsFor(event), reason, ...(sample ? { sample } : {}), format };
}

export function localCandidates(raw: string, snapshot: Snapshot): Candidate[] {
  const input = publicUrl(raw);
  if (!input) return [];
  const matches: Candidate[] = [];
  const selectedEvents: NewsEvent[] = [];
  const bySource = new Map<string, NewsEvent[]>();
  for (const event of snapshot.events) {
    const group = bySource.get(event.sourceId);
    if (group) group.push(event);
    else bySource.set(event.sourceId, [event]);
  }
  for (const source of snapshot.sources) {
    const sourceUrl = publicUrl(source.url);
    if (!sourceUrl) continue;
    const events = bySource.get(source.id) ?? [];
    const article = events.find(event => event.sources.some(item => item.url === input || publicUrl(item.url) === input));
    const exact = sourceUrl === input;
    if (!article && !exact && host(sourceUrl) !== host(input)) continue;
    const sample = article || events[0];
    const candidate = makeCandidate(source, sample, article ? 'article' : exact ? 'direct' : 'domain');
    if (candidate) { matches.push(candidate); if (sample) selectedEvents.push(sample); }
  }
  const rank = { article: 0, direct: 1, domain: 2, declared: 3, related: 4 };
  matches.sort((a, b) => rank[a.reason] - rank[b.reason]);
  const topics = new Set(selectedEvents.flatMap(tagsFor).map(tag => tag.toLowerCase()));
  if (selectedEvents.length && matches.length < 3) {
    for (const source of snapshot.sources) {
      const event = bySource.get(source.id)?.find(item => topics.size
        ? tagsFor(item).some(tag => topics.has(tag.toLowerCase()))
        : selectedEvents.some(selected => selected.theme === item.theme));
      if (!event) continue;
      const candidate = makeCandidate(source, event, 'related');
      if (candidate) matches.push(candidate);
    }
  }
  return dedupe(matches);
}
function dedupe(items: Candidate[]): Candidate[] {
  const seen = new Set<string>();
  return items.filter(item => !seen.has(item.url) && !!seen.add(item.url)).slice(0, 3);
}

function declaredFeeds(html: string, base: string): Candidate[] {
  const result: Candidate[] = [];
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const attrs: Record<string, string> = {};
    for (const a of match[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) attrs[a[1].toLowerCase()] = (a[2] ?? a[3] ?? a[4]).replace(/&amp;/gi, '&');
    if (!/(?:^|\s)alternate(?:\s|$)/i.test(attrs.rel || '') || !/^(?:application\/(?:rss\+xml|atom\+xml|feed\+json))(?:\s*;|$)/i.test(attrs.type || '')) continue;
    if (!attrs.href?.trim()) continue;
    const url = publicUrl(attrs.href, base);
    if (!url) continue;
    result.push({ url, name: (attrs.title || host(url)).slice(0, 120), theme: 'earth', tags: [], reason: 'declared', format: /feed\+json/i.test(attrs.type) ? 'json-feed' : 'feed' });
  }
  return dedupe(result);
}

async function fetchText(url: string, companion: boolean, signal: AbortSignal): Promise<{ text: string; url: string }> {
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
  let current = url;
  let response: Response;
  try {
    for (let hop = 0; ; hop++) {
      response = companion
        ? await fetch('/api/atlas-companion/discover', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }), signal: requestSignal })
        : await fetch(current, { redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer', signal: requestSignal, headers: { accept: 'text/html, application/rss+xml, application/atom+xml, application/feed+json, application/json, application/xml, text/xml' } });
      if (companion || response.status < 300 || response.status >= 400) break;
      if (hop >= 3) throw new Error('redirect');
      const location = response.headers.get('location');
      const next = location && publicUrl(location, current);
      if (!next) throw new Error('redirect');
      current = next;
    }
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (requestSignal.aborted || (typeof navigator !== 'undefined' && navigator.onLine === false)) throw new Error('network');
    if (!companion && error instanceof TypeError) throw new Error('restricted');
    throw error;
  }
  if (response.type === 'opaqueredirect') throw new Error('redirect');
  if (response.type === 'opaque') throw new Error('restricted');
  if (!response.ok) throw new Error('unavailable');
  const finalUrl = companion ? publicUrl(response.headers.get('x-atlas-final-url') || url) : publicUrl(response.url || current);
  if (!finalUrl) throw new Error('redirect');
  const length = Number(response.headers.get('content-length'));
  if (length > MAX_BYTES) throw new Error('too large');
  if (!response.body) throw new Error('empty response');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new Error('too large'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const decoder = new TextDecoder();
  const text = chunks.map(chunk => decoder.decode(chunk, { stream: true })).join('') + decoder.decode();
  return { text, url: finalUrl };
}

export async function discoverSources(raw: string, snapshot: Snapshot, companion: boolean, signal: AbortSignal): Promise<{ candidates: Candidate[]; issue?: Issue }> {
  if (signal.aborted) throw signal.reason;
  const url = publicUrl(raw);
  if (!url) return { candidates: [], issue: 'invalid' };
  const local = localCandidates(url, snapshot);
  if (local.length) return { candidates: local };
  try {
    const fetched = await fetchText(url, companion, signal);
    const { text } = fetched;
    const finalUrl = fetched.url;
    if (signal.aborted) throw signal.reason;
    const declared = declaredFeeds(text, finalUrl);
    if (declared.length) return { candidates: declared };
    const trimmed = text.trim();
    const isXmlFeed = /^(?:<\?xml[^>]*>\s*)?<(?:rss|feed|rdf:RDF)\b/i.test(trimmed);
    let jsonFormat: CustomFeedFormat | null = null;
    if (trimmed.startsWith('{')) {
      try {
        const json = JSON.parse(trimmed);
        if (typeof json.version === 'string' && /^https?:\/\/jsonfeed.org\/version\//.test(json.version) && Array.isArray(json.items)) jsonFormat = 'json-feed';
        else if (json.type === 'FeatureCollection' && Array.isArray(json.features)) jsonFormat = 'geojson';
        else if (Array.isArray(json.events) && json.title && json.description && json.link) jsonFormat = 'eonet';
      } catch { /* not a JSON feed */ }
    }
    if (!isXmlFeed && !jsonFormat) return { candidates: [], issue: 'empty' };
    const format = jsonFormat || 'feed';
    const parsed = parseBrowserFeed(text, { id: 'discovery', name: '', url: finalUrl, format, theme: 'earth', tag: '', maxEvents: 1 });
    const sample = parsed.events[0];
    return { candidates: [{ url: finalUrl, name: parsed.feedTitle || host(finalUrl), theme: 'earth', tags: [], reason: 'direct', format, ...(sample && sample.sources.every(item => publicUrl(item.url)) ? { sample } : {}) }] };
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    const issue = error instanceof Error && (error.message === 'restricted' || error.message === 'redirect' || error.message === 'network') ? error.message : 'unavailable';
    return { candidates: [], issue };
  }
}
