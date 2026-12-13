import { normalizeTag, safeExternalUrl } from './domain.ts';
import type { GeoReference, NewsEvent, SourceStatus, ThemeId } from './domain.ts';
import { resolveEntityLocations } from './entityResolver.ts';

export type CustomFeedFormat = 'auto' | 'feed' | 'json-feed' | 'geojson' | 'eonet';

export interface CustomPublisherLocation {
  label: string;
  lat: number;
  lon: number;
}

export interface CustomSourceConfig {
  id: string;
  name: string;
  url: string;
  format: CustomFeedFormat;
  theme: ThemeId;
  tag: string;
  tags?: string[];
  refreshMinutes?: number;
  addedAt?: string;
  watchOnly?: boolean;
  publisherLocation?: CustomPublisherLocation;
  maxEvents: number;
  lastError?: string;
  lastAttemptedAt?: string;
}

export interface CustomFeedState {
  configs: CustomSourceConfig[];
  sources: SourceStatus[];
  events: NewsEvent[];
}

export interface OpmlEntry {
  name: string;
  url: string;
  tag: string;
  tags?: string[];
}

export type FetchCustomErrorCode = 'invalid-url' | 'mixed-content' | 'timeout' | 'cors' | 'http' | 'parse' | 'companion';

export type FetchCustomResult =
  | { ok: true; source: SourceStatus; events: NewsEvent[]; config: CustomSourceConfig; discoveredUrl?: string }
  | { ok: false; corsBlocked: boolean; message: string; errorCode?: FetchCustomErrorCode };

export const CUSTOM_STORAGE_KEY = 'atlas-custom-sources-v1';
export const MAX_OPML_BYTES = 512 * 1024;
export const MAX_OPML_ENTRIES = 100;
export const MAX_CUSTOM_SOURCES = 50;
export const REFRESH_MINUTES = [0, 15, 60, 120, 360, 1440] as const;

export function customSourceId(url: string): string {
  const prefix = url.replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 24);
  const hash = Math.abs(url.split('').reduce((value, char) => (value * 31 + char.charCodeAt(0)) | 0, 7));
  return `custom-${prefix}-${hash.toString(16).slice(0, 6)}`;
}

export function normalizeTags(value: string): string[] {
  return [...new Set(value.split(/[,，]/).map(normalizeTag).filter(Boolean))].slice(0, 12);
}

function sourceTags(config: CustomSourceConfig): string[] {
  return normalizeTags([config.tag, ...(config.tags ?? [])].join(','));
}
const MAX_FETCH_BYTES = 4 * 1024 * 1024;
const TRACKING_PARAMS = new Set([
  'fbclid', 'gclid', 'dclid', 'mc_cid', 'mc_eid', '_hsenc', '_hsmi', 'igshid', 'ref_src', 'ref_url', 'cmpid',
]);

function hashId(prefix: string, basis: string): string {
  let h = 2166136261;
  for (let i = 0; i < basis.length; i++) {
    h ^= basis.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${prefix}-${(h >>> 0).toString(16).padStart(8, '0')}`;
}

export function isPrivateOrLanHost(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase().replace(/^\[(.*)\]$/, '$1');
  if (!host) return false;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.lan') || host.endsWith('.internal')) {
    return true;
  }
  if (host === '::1' || host === '::' || host.startsWith('fc') || host.startsWith('fd') || /^fe[89ab]/i.test(host)) {
    return true;
  }
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!v4) return false;
  const parts = v4.slice(1).map(Number);
  if (parts.some(n => n < 0 || n > 255)) return false;
  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export function safeCustomEventUrl(value: string): boolean {
  if (safeExternalUrl(value)) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' && !parsed.username && !parsed.password && isPrivateOrLanHost(parsed.hostname);
  } catch {
    return false;
  }
}

export function canonicalizeFeedUrl(raw: string, baseUrl?: string): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let parsed: URL;
  try {
    parsed = baseUrl ? new URL(raw.trim(), baseUrl) : new URL(raw.trim());
  } catch {
    return null;
  }
  const privateHost = isPrivateOrLanHost(parsed.hostname);
  if (parsed.protocol === 'http:' && !privateHost) parsed.protocol = 'https:';
  const allowedProtocol = parsed.protocol === 'https:' || (parsed.protocol === 'http:' && privateHost);
  if (!allowedProtocol || parsed.username || parsed.password || parsed.href.length > 2048) return null;
  parsed.hash = '';
  for (const key of [...parsed.searchParams.keys()]) {
    const lower = key.toLowerCase();
    if (TRACKING_PARAMS.has(lower) || lower.startsWith('utm_')) parsed.searchParams.delete(key);
  }
  parsed.searchParams.sort();
  return parsed.href;
}

function decodeXmlEntities(text: string): string {
  const named: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', middot: '·',
  };
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16) || 32))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10) || 32))
    .replace(/&([a-z][a-z0-9]+);/gi, (m, name) => named[name.toLowerCase()] ?? m);
}

function stripTags(raw: string): string {
  const withoutCdata = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  const decoded = decodeXmlEntities(withoutCdata);
  return decoded
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?[a-z][a-z0-9:-]*(?:\s[^<>]*)?\/?>/gi, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function clip(raw: string, limit: number): string {
  const text = stripTags(raw);
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const space = cut.lastIndexOf(' ');
  return `${(space > limit * 0.7 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function coordinateNumber(value: unknown): number {
  return typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
}

function validDateIso(raw: string): string | null {
  const clean = stripTags(raw);
  if (!clean) return null;
  const ts = Date.parse(clean);
  if (!Number.isFinite(ts)) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : new Date(ts).toISOString();
}

function readTagText(block: string, ...tagNames: string[]): string {
  for (const name of tagNames) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`<(?:[a-z0-9_-]+:)?${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-z0-9_-]+:)?${escaped}>`, 'i');
    const match = re.exec(block);
    if (match?.[1]) return match[1];
  }
  return '';
}

function readAttr(attrs: string, ...names: string[]): string {
  for (const name of names) {
    const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
    const match = re.exec(attrs);
    if (match) return decodeXmlEntities(match[1] ?? match[2] ?? '').trim();
  }
  return '';
}

function extractXmlGeo(block: string): { lat: number; lon: number } | null {
  const georss = readTagText(block, 'point');
  if (georss) {
    const parts = stripTags(georss).split(/\s+/);
    if (parts.length >= 2) {
      const lat = Number(parts[0]);
      const lon = Number(parts[1]);
      if (Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180) {
        return { lat, lon };
      }
    }
  }
  const latStr = readTagText(block, 'lat');
  const lonStr = readTagText(block, 'long', 'lon');
  if (latStr && lonStr) {
    const lat = coordinateNumber(stripTags(latStr));
    const lon = coordinateNumber(stripTags(lonStr));
    if (Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180) {
      return { lat, lon };
    }
  }
  return null;
}

function extractAtomLink(entry: string, baseUrl: string): string | null {
  const links = [...entry.matchAll(/<link\b([^>]*)\/?>/gi)];
  let fallback: string | null = null;
  for (const m of links) {
    const attrs = m[1];
    const href = canonicalizeFeedUrl(readAttr(attrs, 'href'), baseUrl);
    if (!href) continue;
    const rel = readAttr(attrs, 'rel');
    if (!rel || rel === 'alternate') return href;
    if (!fallback) fallback = href;
  }
  return fallback;
}

function publisherGeo(config: CustomSourceConfig): GeoReference[] {
  const loc = config.publisherLocation;
  if (!loc || !loc.label.trim() || !Number.isFinite(loc.lat) || Math.abs(loc.lat) > 90 || !Number.isFinite(loc.lon) || Math.abs(loc.lon) > 180) {
    return [];
  }
  return [{
    lat: loc.lat,
    lon: loc.lon,
    label: loc.label.trim(),
    relation: 'publisher',
    precision: 'city',
    evidence: `User-declared publisher location for ${config.name || config.url}; denotes the publisher only, not the event location.`,
  }];
}

function makeSourceStatus(config: CustomSourceConfig, name: string, count: number): SourceStatus {
  const now = new Date().toISOString();
  return {
    id: config.id,
    name,
    url: config.url,
    policyUrl: config.url,
    rights: `Custom user-added feed (${config.url}). Verify original publisher terms before public redistribution.`,
    status: 'ok',
    fetchedAt: now,
    attemptedAt: now,
    count,
    error: null,
  };
}

/**
 * Parses RSS 2.0 / Atom 1.0 / RSS 1.0 (RDF) / GeoRSS / JSON Feed 1.1 / Point GeoJSON / NASA EONET v3.
 * Works identically in browser and Node.js without external dependencies.
 */
export function parseBrowserFeed(
  text: string,
  config: CustomSourceConfig,
  contentType = '',
): { feedTitle: string; detectedFormat: CustomFeedFormat; sourceStatus: SourceStatus; events: NewsEvent[] } {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('Feed response is empty.');
  const allTags = sourceTags(config);
  const tags = allTags.length ? allTags : undefined;
  const pubLoc = publisherGeo(config);
  const maxEvents = Math.min(40, Math.max(1, config.maxEvents || 15));
  const looksJson = config.format === 'json-feed' || config.format === 'geojson' || config.format === 'eonet'
    || /json/i.test(contentType) || trimmed.startsWith('{');

  if (looksJson) {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      if (config.format !== 'auto') throw new Error('Response is not valid JSON.');
      data = {};
    }
    if (Array.isArray(data.events)) {
      const feedTitle = config.name.trim() || (typeof data.title === 'string' && data.title.trim()) || new URL(config.url).hostname;
      const events: NewsEvent[] = [];
      for (const raw of data.events as Array<Record<string, unknown>>) {
        const title = clip(String(raw.title ?? ''), 400);
        if (!title) continue;
        const geos = Array.isArray(raw.geometry) ? (raw.geometry as Array<Record<string, unknown>>) : [];
        const pt = [...geos].reverse().find(g => g.type === 'Point' && Array.isArray(g.coordinates) && g.coordinates.length >= 2);
        if (!pt) continue;
        const coords = pt.coordinates as number[];
        const lon = coordinateNumber(coords[0]);
        const lat = coordinateNumber(coords[1]);
        const publishedAt = validDateIso(String(pt.date ?? ''));
        if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180 || !publishedAt) continue;
        const srcList = Array.isArray(raw.sources) ? (raw.sources as Array<Record<string, unknown>>) : [];
        const url = canonicalizeFeedUrl(String(srcList[0]?.url ?? raw.link ?? config.url)) ?? config.url;
        if (!safeCustomEventUrl(url)) continue;
        const summary = clip(String(raw.description ?? ''), 700);
        const event: NewsEvent = {
          id: hashId(config.id, `${raw.id ?? url}`),
          title,
          titleOriginal: title,
          summary,
          theme: config.theme,
          kind: 'Natural event',
          publishedAt,
          occurredAt: publishedAt,
          locations: [{
            lat, lon, label: title, relation: 'event', precision: 'point',
            evidence: `Structured event coordinates (${lat.toFixed(4)}, ${lon.toFixed(4)}) from EONET feed.`,
          }, ...pubLoc],
          sources: [{ name: feedTitle, url, publishedAt }],
          facts: [`Source: ${feedTitle}`, `Observed: ${publishedAt}`],
          sourceId: config.id,
          summaryMode: summary ? 'source' : 'metadata',
          ...(tags ? { tags } : {}),
        };
        events.push(event);
        if (events.length >= maxEvents) break;
      }
      if (!events.length) throw new Error('No valid Point events found in EONET JSON.');
      return { feedTitle, detectedFormat: 'eonet', sourceStatus: makeSourceStatus(config, feedTitle, events.length), events };
    }

    if (Array.isArray(data.features)) {
      const feedTitle = config.name.trim() || new URL(config.url).hostname;
      const events: NewsEvent[] = [];
      for (const feat of data.features as Array<Record<string, unknown>>) {
        const props = (feat.properties ?? {}) as Record<string, unknown>;
        const geo = (feat.geometry ?? {}) as Record<string, unknown>;
        if (geo.type !== 'Point' || !Array.isArray(geo.coordinates) || geo.coordinates.length < 2) continue;
        const lon = coordinateNumber(geo.coordinates[0]);
        const lat = coordinateNumber(geo.coordinates[1]);
        const title = clip(String(props.title ?? props.name ?? ''), 400);
        const rawTime = props.time;
        const publishedAt = validDateIso(typeof rawTime === 'number' ? new Date(rawTime).toISOString() : String(props.publishedAt ?? props.date ?? rawTime ?? ''));
        const url = canonicalizeFeedUrl(String(props.url ?? props.link ?? ''), config.url) ?? config.url;
        if (!title || !publishedAt || !safeCustomEventUrl(url) || !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) continue;
        const place = stripTags(String(props.place ?? '')) || title;
        const summary = clip(String(props.summary ?? props.description ?? ''), 700);
        events.push({
          id: hashId(config.id, `${feat.id ?? url}`),
          title,
          titleOriginal: title,
          summary: summary === title ? '' : summary,
          theme: config.theme,
          kind: 'GeoJSON point',
          publishedAt,
          occurredAt: publishedAt,
          locations: [{
            lat, lon, label: place, relation: 'event', precision: 'point',
            evidence: `GeoJSON coordinates (${lat.toFixed(4)}, ${lon.toFixed(4)}) supplied by the source.`,
          }, ...pubLoc],
          sources: [{ name: feedTitle, url, publishedAt }],
          facts: [`Place: ${place}`, `Source: ${feedTitle} (${publishedAt})`],
          sourceId: config.id,
          summaryMode: summary && summary !== title ? 'source' : 'metadata',
          ...(tags ? { tags } : {}),
        });
        if (events.length >= maxEvents) break;
      }
      if (!events.length) throw new Error('No valid Point features found in GeoJSON.');
      return { feedTitle, detectedFormat: 'geojson', sourceStatus: makeSourceStatus(config, feedTitle, events.length), events };
    }

    if (Array.isArray(data.items)) {
      const feedTitle = config.name.trim() || (typeof data.title === 'string' && stripTags(data.title)) || new URL(config.url).hostname;
      const events: NewsEvent[] = [];
      for (const item of data.items as Array<Record<string, unknown>>) {
        const url = canonicalizeFeedUrl(String(item.url ?? item.external_url ?? ''), config.url);
        const title = clip(String(item.title ?? item.content_text ?? item.summary ?? ''), 400);
        const publishedAt = validDateIso(String(item.date_published ?? item.date_modified ?? ''));
        if (!url || !title || !publishedAt || !safeCustomEventUrl(url)) continue;
        const summary = clip(String(item.summary ?? item.content_text ?? item.content_html ?? ''), 700);
        const rawGeo = item._geo as Record<string, unknown> | undefined;
        const lat = coordinateNumber(rawGeo?.lat ?? rawGeo?.latitude);
        const lon = coordinateNumber(rawGeo?.lon ?? rawGeo?.lng ?? rawGeo?.longitude);
        const baseLocations: GeoReference[] = Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180
          ? [{ lat, lon, label: title, relation: 'event', precision: 'point', evidence: `JSON Feed _geo coordinates (${lat.toFixed(4)}, ${lon.toFixed(4)}).` }, ...pubLoc]
          : pubLoc;
        const cleanSummary = summary === title ? '' : summary;
        const locations = baseLocations.length === 0
          ? resolveEntityLocations(title, cleanSummary)
          : baseLocations;
        events.push({
          id: hashId(config.id, `${item.id ?? url}`),
          title,
          titleOriginal: title,
          summary: cleanSummary,
          theme: config.theme,
          kind: 'JSON Feed',
          publishedAt,
          occurredAt: null,
          locations,
          sources: [{ name: feedTitle, url, publishedAt }],
          facts: [`Source: ${feedTitle}`, `Published: ${publishedAt}`],
          sourceId: config.id,
          summaryMode: summary && summary !== title ? 'source' : 'metadata',
          ...(tags ? { tags } : {}),
        });
        if (events.length >= maxEvents) break;
      }
      if (!events.length) throw new Error('No valid entries found in JSON Feed.');
      return { feedTitle, detectedFormat: 'json-feed', sourceStatus: makeSourceStatus(config, feedTitle, events.length), events };
    }
  }

  // XML path: Atom 1.0 (<entry>) or RSS 2.0 / 1.0 (<item>)
  const isAtom = /<feed\b/i.test(trimmed) && /<entry\b/i.test(trimmed);
  const blocks = [...trimmed.matchAll(isAtom ? /<entry\b[\s\S]*?<\/entry>/gi : /<item\b[\s\S]*?<\/item>/gi)].map(m => m[0]);
  if (!blocks.length) throw new Error('Could not recognize RSS, Atom, GeoJSON, or JSON Feed items.');
  const channelHeader = trimmed.slice(0, trimmed.search(isAtom ? /<entry\b/i : /<item\b/i));
  const rawFeedTitle = stripTags(readTagText(channelHeader, 'title'));
  const feedTitle = config.name.trim() || rawFeedTitle || new URL(config.url).hostname;
  const events: NewsEvent[] = [];
  const seen = new Set<string>();

  for (const block of blocks) {
    const title = clip(readTagText(block, 'title'), 400);
    const url = isAtom
      ? extractAtomLink(block, config.url)
      : canonicalizeFeedUrl(stripTags(readTagText(block, 'link', 'guid')), config.url);
    const publishedAt = validDateIso(readTagText(block, 'published', 'pubDate', 'date', 'updated'));
    if (!title || !url || !publishedAt || !safeCustomEventUrl(url)) continue;
    const guid = stripTags(readTagText(block, 'id', 'guid')) || url;
    const id = hashId(config.id, guid);
    if (seen.has(id) || seen.has(url)) continue;
    seen.add(id);
    seen.add(url);

    let summary = clip(readTagText(block, 'summary', 'description', 'content', 'encoded'), 700);
    if (summary === title) summary = '';
    const geo = extractXmlGeo(block);
    const baseLocations: GeoReference[] = geo
      ? [{ lat: geo.lat, lon: geo.lon, label: title, relation: 'event', precision: 'point', evidence: `GeoRSS coordinates (${geo.lat.toFixed(4)}, ${geo.lon.toFixed(4)}) from feed item.` }, ...pubLoc]
      : pubLoc;
    const locations = baseLocations.length === 0
      ? resolveEntityLocations(title, summary)
      : baseLocations;
    events.push({
      id,
      title,
      titleOriginal: title,
      summary,
      theme: config.theme,
      kind: isAtom ? 'Atom feed' : 'RSS feed',
      publishedAt,
      occurredAt: null,
      locations,
      sources: [{ name: feedTitle, url, publishedAt }],
      facts: [summary ? `Summary: ${clip(summary, 280)}` : `Title: ${title}`, `Source: ${feedTitle} (${publishedAt})`],
      sourceId: config.id,
      summaryMode: summary ? 'source' : 'metadata',
      ...(tags ? { tags } : {}),
    });
    if (events.length >= maxEvents) break;
  }

  if (!events.length) throw new Error('Feed reachable, but no items contained title, HTTPS link, and valid date.');
  events.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return { feedTitle, detectedFormat: 'feed', sourceStatus: makeSourceStatus(config, feedTitle, events.length), events };
}

export function validateOpmlInput(xml: string): { ok: true } | { ok: false; code: 'too-large' | 'unsafe-xml' } {
  if (typeof xml !== 'string') return { ok: true };
  if (xml.length > MAX_OPML_BYTES) return { ok: false, code: 'too-large' };
  if (/<!(?:DOCTYPE|ENTITY)\b/i.test(xml)) return { ok: false, code: 'unsafe-xml' };
  return { ok: true };
}

/**
 * Parses an OPML 1.0/2.0 subscription list, turning nested folder titles into board tags.
 */
export function parseOpml(xml: string): OpmlEntry[] {
  if (typeof xml !== 'string') return [];
  const check = validateOpmlInput(xml);
  if (!check.ok) {
    throw new Error(check.code === 'too-large' ? 'OPML exceeds 512 KB limit.' : 'OPML contains disallowed DOCTYPE or ENTITY declarations.');
  }
  if (!/<opml\b/i.test(xml)) return [];
  const entries: OpmlEntry[] = [];
  const seen = new Set<string>();
  const folderStack: string[] = [];
  const tokenRe = /<(\/?)outline\b([^>]*?)(\/?)>/gi;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(xml)) !== null) {
    const [, closing, attrs, selfClosing] = match;
    if (closing) {
      folderStack.pop();
      continue;
    }
    const xmlUrl = canonicalizeFeedUrl(readAttr(attrs, 'xmlUrl', 'xmlurl'));
    const label = readAttr(attrs, 'title', 'text');
    if (xmlUrl && !seen.has(xmlUrl)) {
      seen.add(xmlUrl);
      const tags = normalizeTags(readAttr(attrs, 'category') || folderStack[folderStack.length - 1] || '');
      entries.push({ name: label || new URL(xmlUrl).hostname, url: xmlUrl, tag: tags[0] || '', ...(tags.length > 1 ? { tags } : {}) });
      if (entries.length >= MAX_OPML_ENTRIES) break;
    }
    if (!selfClosing) {
      folderStack.push(xmlUrl ? folderStack[folderStack.length - 1] ?? '' : label);
    }
  }
  return entries;
}

export function exportOpml(sources: readonly SourceStatus[], customConfigs: readonly CustomSourceConfig[]): string {
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const cfg of customConfigs) {
    if (seen.has(cfg.url)) continue;
    seen.add(cfg.url);
    const tags = sourceTags(cfg);
    lines.push(`      <outline type="rss" text="${esc(cfg.name || cfg.url)}" title="${esc(cfg.name || cfg.url)}" xmlUrl="${esc(cfg.url)}"${tags.length ? ` category="${esc(tags.join(','))}"` : ''} />`);
  }
  for (const src of sources) {
    if (seen.has(src.url)) continue;
    seen.add(src.url);
    lines.push(`      <outline type="rss" text="${esc(src.name)}" title="${esc(src.name)}" xmlUrl="${esc(src.url)}" />`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><title>Roche Letter Feeds</title></head>\n  <body>\n    <outline text="Roche Feeds" title="Roche Feeds">\n${lines.join('\n')}\n    </outline>\n  </body>\n</opml>\n`;
}

export function configToCatalogEntry(config: CustomSourceConfig): Record<string, unknown> {
  const entry: Record<string, unknown> = {
    id: config.id,
    name: config.name || config.url,
    shortName: config.name || new URL(config.url).hostname,
    url: config.url,
    policyUrl: config.url,
    rights: 'Custom user-configured source. Verify publisher usage conditions before public redistribution.',
    theme: config.theme,
    kind: config.tag || '自定义信源',
    maxEvents: config.maxEvents || 15,
    format: config.format === 'auto' ? 'feed' : config.format,
  };
  const tags = sourceTags(config);
  if (tags.length) entry.tags = tags;
  if (config.refreshMinutes) entry.refreshMinutes = config.refreshMinutes;
  if (config.watchOnly) entry.watchOnly = true;
  if (config.publisherLocation) {
    entry.publisherLocation = {
      ...config.publisherLocation,
      evidence: `Publisher location declared by user for ${config.name || config.url}; denotes the publisher only.`,
    };
  }
  return entry;
}

export function exportSourcesCatalog(sources: readonly SourceStatus[], customConfigs: readonly CustomSourceConfig[]): string {
  const seen = new Set<string>();
  const catalog: Array<Record<string, unknown>> = [];
  for (const src of sources) {
    if (customConfigs.some(c => c.id === src.id)) continue;
    seen.add(src.id);
    catalog.push({
      id: src.id,
      name: src.name,
      shortName: src.name,
      url: src.url,
      policyUrl: src.policyUrl,
      rights: src.rights,
      theme: 'earth',
      kind: '官方来源',
      maxEvents: Math.max(6, src.count || 8),
      format: src.id === 'usgs' ? 'geojson' : src.id === 'eonet' ? 'eonet' : src.id === 'gdacs' ? 'gdacs' : src.id === 'gemma' ? 'gemma-releases' : 'feed',
    });
  }
  for (const cfg of customConfigs) {
    if (seen.has(cfg.id)) continue;
    seen.add(cfg.id);
    catalog.push(configToCatalogEntry(cfg));
  }
  return `${JSON.stringify(catalog, null, 2)}\n`;
}

export async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (!items.length) return [];
  const cap = Math.max(1, Math.min(limit, items.length));
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: cap }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

const feedRequests = new Map<string, Promise<void>>();

export async function tryFetchCustomFeed(
  config: CustomSourceConfig,
  companionAvailable: boolean,
  signal?: AbortSignal,
  options?: { timeoutMs?: number },
): Promise<FetchCustomResult> {
  const prior = feedRequests.get(config.id);
  let release!: () => void;
  const done = new Promise<void>(resolve => { release = resolve; });
  const turn = prior ? prior.then(() => done) : done;
  feedRequests.set(config.id, turn);
  try {
    if (prior) await prior;
    if (signal?.aborted) return { ok: false, corsBlocked: false, message: 'Request aborted.' };
    return await fetchCustomFeed(config, companionAvailable, signal, options);
  } finally {
    release();
    if (feedRequests.get(config.id) === turn) feedRequests.delete(config.id);
  }
}

async function fetchCustomFeed(
  config: CustomSourceConfig,
  companionAvailable: boolean,
  signal?: AbortSignal,
  options?: { timeoutMs?: number },
): Promise<FetchCustomResult> {
  const cleanUrl = canonicalizeFeedUrl(config.url);
  if (!cleanUrl) return { ok: false, corsBlocked: false, errorCode: 'invalid-url', message: 'URL must use HTTPS or a private LAN HTTP address.' };
  const isLanHttp = cleanUrl.startsWith('http://') && isPrivateOrLanHost(new URL(cleanUrl).hostname);
  const timeoutMs = options?.timeoutMs ?? (isLanHttp ? 4_000 : 8_000);
  const normalized: CustomSourceConfig = { ...config, url: cleanUrl, lastError: undefined };

  const requestSignal = (timeout: number) => {
    const deadline = AbortSignal.timeout(timeout);
    return signal ? AbortSignal.any([signal, deadline]) : deadline;
  };

  if (companionAvailable) {
    try {
      const res = await fetch('/api/atlas-companion/fetch', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(normalized),
        signal: requestSignal(25_000),
      });
      const data = await res.json() as { ok?: boolean; error?: string; source?: SourceStatus; events?: NewsEvent[]; discoveredUrl?: string };
      if (!res.ok || !data.ok || !data.source || !Array.isArray(data.events)) {
        return { ok: false, corsBlocked: false, errorCode: 'companion', message: data.error || `Companion HTTP ${res.status}` };
      }
      const tags = sourceTags(normalized);
      return {
        ok: true,
        source: data.source,
        events: data.events.map(event => ({ ...event, tags: tags.length ? tags : undefined })),
        config: { ...normalized, name: data.source.name, url: data.discoveredUrl || normalized.url, lastError: undefined, lastAttemptedAt: new Date().toISOString() },
        discoveredUrl: data.discoveredUrl,
      };
    } catch (error) {
      return { ok: false, corsBlocked: false, errorCode: 'companion', message: error instanceof Error ? error.message : 'Companion fetch failed.' };
    }
  }

  let phase: 'fetch' | 'parse' = 'fetch';
  try {
    const res = await fetch(cleanUrl, {
      redirect: 'follow',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: requestSignal(timeoutMs),
      headers: { accept: 'application/rss+xml, application/atom+xml, application/feed+json, application/json, application/xml, text/xml;q=0.8' },
    });
    if (!res.ok) return { ok: false, corsBlocked: false, errorCode: 'http', message: `HTTP ${res.status}` };
    const text = await res.text();
    if (text.length > MAX_FETCH_BYTES) return { ok: false, corsBlocked: false, errorCode: 'http', message: 'Feed exceeds 4 MiB limit.' };
    phase = 'parse';
    const parsed = parseBrowserFeed(text, normalized, res.headers.get('content-type') || '');
    return {
      ok: true,
      source: parsed.sourceStatus,
      events: parsed.events,
      config: { ...normalized, name: normalized.name || parsed.feedTitle, format: parsed.detectedFormat, lastError: undefined, lastAttemptedAt: new Date().toISOString() },
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (phase === 'parse') return { ok: false, corsBlocked: false, errorCode: 'parse', message: msg };
    const isTimeout = !signal?.aborted && ((error instanceof DOMException && error.name === 'TimeoutError') || /timed? ?out|abort/i.test(msg));
    if (isTimeout) return { ok: false, corsBlocked: false, errorCode: 'timeout', message: msg || 'Connection timed out.' };
    const mixedContent = isLanHttp && typeof location !== 'undefined' && location.protocol === 'https:';
    if (mixedContent) {
      return { ok: false, corsBlocked: true, errorCode: 'mixed-content', message: msg || 'Mixed content blocked by HTTPS origin.' };
    }
    const corsBlocked = error instanceof TypeError || /cors|failed to fetch|networkerror/i.test(msg);
    return { ok: false, corsBlocked, errorCode: corsBlocked ? 'cors' : 'http', message: msg };
  }
}

export function loadCustomState(): CustomFeedState {
  try {
    if (typeof window === 'undefined') return { configs: [], sources: [], events: [] };
    const raw = window.localStorage.getItem(CUSTOM_STORAGE_KEY);
    if (!raw) return { configs: [], sources: [], events: [] };
    const parsed = JSON.parse(raw) as Partial<CustomFeedState>;
    if (!Array.isArray(parsed.configs) || !Array.isArray(parsed.sources) || !Array.isArray(parsed.events)) {
      return { configs: [], sources: [], events: [] };
    }
    return { configs: parsed.configs, sources: parsed.sources, events: parsed.events };
  } catch {
    return { configs: [], sources: [], events: [] };
  }
}

export function saveCustomState(state: CustomFeedState): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota/storage errors in restricted contexts.
  }
}

export function clearCustomSource(state: CustomFeedState, id: string): CustomFeedState {
  return {
    configs: state.configs.filter(c => c.id !== id),
    sources: state.sources.filter(s => s.id !== id),
    events: state.events.filter(e => e.sourceId !== id),
  };
}

export function updateCustomSourceMetadata(state: CustomFeedState, updated: CustomSourceConfig): CustomFeedState {
  const { id, name, url, theme, tag } = updated;
  if (!state.configs.some(config => config.id === id)) return state;
  const publisher = publisherGeo(updated);
  const tags = sourceTags(updated);
  return {
    configs: state.configs.map(config => config.id === id ? updated : config),
    sources: state.sources.map(source => source.id === id ? {
      ...source, name: name || source.name, url,
    } : source),
    events: state.events.map(event => event.sourceId === id ? {
      ...event,
      theme,
      kind: tag || event.kind,
      tags: tags.length ? tags : undefined,
      sources: name ? event.sources.map(source => ({ ...source, name })) : event.sources,
      locations: [...event.locations.filter(place => place.relation !== 'publisher'), ...publisher],
    } : event),
  };
}
