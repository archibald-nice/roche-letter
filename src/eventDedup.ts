import type { NewsEvent } from './domain.ts';

const WINDOW_MS = 48 * 3600 * 1000;
const JACCARD_THRESHOLD = 0.72;
const MAX_RELATED = 4;

const ID_RE = /\b(?:CVE-\d{4}-\d{4,7}|DSA-\d{4,6}(?:-\d+)?|GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4})\b/gi;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'after', 'before',
  'about', 'under', 'will', 'new', 'how', 'are', 'has', 'have', 'was', 'were', 'not', 'but',
  'its', 'their', 'our', 'via', 'all', 'more', 'than', 'when', 'what', 'why', 'who',
]);

function extractIdentifiers(event: NewsEvent): Set<string> {
  const ids = new Set<string>();
  for (const id of event.security?.identifiers ?? []) {
    const normalized = id.trim().toUpperCase();
    if (normalized) ids.add(normalized);
  }
  const hay = `${event.title} ${event.titleOriginal}`;
  let match: RegExpExecArray | null;
  ID_RE.lastIndex = 0;
  while ((match = ID_RE.exec(hay)) !== null) {
    ids.add(match[0].toUpperCase());
  }
  return ids;
}

export function titleTokens(event: Pick<NewsEvent, 'title' | 'titleOriginal'>): Set<string> {
  const source = (event.titleOriginal || event.title || '').toLowerCase();
  const tokens = source
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
    .split(/\s+/)
    .filter(token => token.length >= 2 && !STOP_WORDS.has(token));
  return new Set(tokens);
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size < 3 || b.size < 3) return 0;
  let intersection = 0;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  for (const token of smaller) {
    if (larger.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Returns true when two distinct articles share highly overlapping headline tokens
 * (typical of syndicated reposts or minor prefix/suffix edits without real updates).
 */
export function isLikelyRepostHeadline(
  a: Pick<NewsEvent, 'title' | 'titleOriginal'>,
  b: Pick<NewsEvent, 'title' | 'titleOriginal'>,
  threshold = JACCARD_THRESHOLD,
): boolean {
  const ta = titleTokens(a);
  const tb = titleTokens(b);
  return jaccardSimilarity(ta, tb) >= threshold;
}

function shareIdentifier(a: Set<string>, b: Set<string>): boolean {
  if (a.size === 0 || b.size === 0) return false;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  for (const id of smaller) {
    if (larger.has(id)) return true;
  }
  return false;
}

/**
 * Non-destructive cross-source story grouping.
 * Links events from distinct sources within 48h that share an explicit
 * security identifier (CVE/DSA/GHSA) or have title token Jaccard >= 0.72.
 */
export function buildRelatedEventsMap(events: readonly NewsEvent[]): ReadonlyMap<string, string[]> {
  const indexed = events.map(event => ({
    id: event.id,
    sourceId: event.sourceId,
    ts: Date.parse(event.publishedAt),
    ids: extractIdentifiers(event),
    tokens: titleTokens(event),
  }));

  const related = new Map<string, Array<{ id: string; ts: number }>>();
  const link = (a: { id: string; ts: number }, b: { id: string; ts: number }) => {
    let listA = related.get(a.id);
    if (!listA) { listA = []; related.set(a.id, listA); }
    listA.push({ id: b.id, ts: b.ts });
  };

  for (let i = 0; i < indexed.length; i += 1) {
    const a = indexed[i];
    if (!Number.isFinite(a.ts)) continue;
    for (let j = i + 1; j < indexed.length; j += 1) {
      const b = indexed[j];
      if (!Number.isFinite(b.ts)) continue;
      if (a.sourceId === b.sourceId) continue;
      if (Math.abs(a.ts - b.ts) > WINDOW_MS) continue;
      if (shareIdentifier(a.ids, b.ids) || jaccardSimilarity(a.tokens, b.tokens) >= JACCARD_THRESHOLD) {
        link(a, b);
        link(b, a);
      }
    }
  }

  const result = new Map<string, string[]>();
  for (const [eventId, items] of related) {
    items.sort((x, y) => y.ts - x.ts);
    result.set(eventId, items.slice(0, MAX_RELATED).map(item => item.id));
  }
  return result;
}
