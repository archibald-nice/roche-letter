import { canonicalizeFeedUrl, customSourceId, safeCustomEventUrl } from './customFeeds.ts';
import type { CustomSourceConfig } from './customFeeds.ts';
import { isCatalogFeed } from './discovery.ts';
import type { NewsEvent, Snapshot } from './domain.ts';
import { isLikelyRepostHeadline } from './eventDedup.ts';
import { loadVersioned, saveVersioned } from './storage/storage.ts';
import type { StorageLike, StorageSchema } from './storage/storage.ts';

export interface Letter {
  id: string;
  kind: 'discovery' | 'update';
  event: NewsEvent;
  previous?: NewsEvent;
  reason: string;
  watchId?: string;
  read: boolean;
  createdAt: string;
}

export type Watch = { id: string; sourceId: string; query: string; baseline?: NewsEvent };
export interface LetterState {
  enabled: boolean;
  modelEnabled?: boolean;
  learned?: string[];
  interests: string[];
  muted: string[];
  letters: Letter[];
  watches: Watch[];
  /** Source IDs already recommended, including letters removed from the inbox. */
  discovered: string[];
  lastDiscoveryAt?: string;
}

const STORAGE_KEY = 'roche-letters-v1';
const MAX_LETTERS = 200;
const MAX_WATCHES = 100;
const MAX_DISCOVERED = 1000;
const MAX_STORAGE = 2_000_000;
const DISCOVERY_INTERVAL = 24 * 60 * 60 * 1000;
const themes: Record<string, true> = { ai: true, space: true, earth: true, economy: true, security: true };
const normalized = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();

export function emptyLetters(): LetterState {
  return { enabled: false, interests: [], muted: [], letters: [], watches: [], discovered: [] };
}

function stringList(value: unknown, limit: number): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === 'string' && !!item.trim() && item.length <= 256))].slice(0, limit) : [];
}

function validLocalizedContent(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([locale, content]) => {
    if (!['zh-CN', 'en', 'ja', 'es', 'de'].includes(locale) || !content || typeof content !== 'object' || Array.isArray(content)) return false;
    return Object.entries(content).every(([key, item]) =>
      (key === 'title' && typeof item === 'string' && item.length <= 400) ||
      (key === 'summary' && typeof item === 'string' && item.length <= 500) ||
      (key === 'summaryMode' && item === 'metadata') ||
      (key === 'facts' && Array.isArray(item) && item.length <= 6 && item.every(fact => typeof fact === 'string' && fact.length <= 240)));
  });
}

function isEvent(value: unknown): value is NewsEvent {
  if (!value || typeof value !== 'object') return false;
  const e = value as NewsEvent;
  return typeof e.id === 'string' && !!e.id && typeof e.sourceId === 'string' && !!e.sourceId &&
    typeof e.title === 'string' && typeof e.titleOriginal === 'string' && typeof e.summary === 'string' &&
    Object.hasOwn(themes, e.theme) && typeof e.kind === 'string' && typeof e.publishedAt === 'string' &&
    Number.isFinite(Date.parse(e.publishedAt)) && (e.occurredAt === null || (typeof e.occurredAt === 'string' && Number.isFinite(Date.parse(e.occurredAt)))) &&
    Array.isArray(e.locations) && e.locations.every(p => p && typeof p.label === 'string' && typeof p.lat === 'number' && typeof p.lon === 'number' && typeof p.relation === 'string' && typeof p.precision === 'string' && typeof p.evidence === 'string') &&
    Array.isArray(e.sources) && e.sources.every(s => s && typeof s.name === 'string' && typeof s.url === 'string' && safeCustomEventUrl(s.url) && typeof s.publishedAt === 'string') &&
    Array.isArray(e.facts) && e.facts.every(f => typeof f === 'string') &&
    ['editorial', 'source', 'metadata', 'ai'].includes(e.summaryMode) &&
    (e.tags === undefined || (Array.isArray(e.tags) && e.tags.every(t => typeof t === 'string'))) &&
    (e.i18n === undefined || validLocalizedContent(e.i18n));
}

function sanitize(value: unknown): LetterState {
  const empty = emptyLetters();
  if (!value || typeof value !== 'object') return empty;
  const raw = value as Partial<LetterState>;
  const watches: Watch[] = [];
  const watchIds = new Set<string>();
  if (Array.isArray(raw.watches)) for (const w of raw.watches) {
    if (!w || typeof w.id !== 'string' || !w.id || w.id.length > 4096 || watchIds.has(w.id) || typeof w.sourceId !== 'string' || !w.sourceId || w.sourceId.length > 256 || typeof w.query !== 'string' || !w.query.trim() || w.query.length > 256 || (w.baseline !== undefined && (!isEvent(w.baseline) || w.baseline.sourceId !== w.sourceId))) continue;
    watches.push({ id: w.id, sourceId: w.sourceId, query: w.query, ...(w.baseline ? { baseline: w.baseline } : {}) });
    watchIds.add(w.id);
    if (watches.length === MAX_WATCHES) break;
  }
  const letters: Letter[] = [];
  const ids = new Set<string>();
  if (Array.isArray(raw.letters)) for (const l of raw.letters) {
    if (!l || typeof l.id !== 'string' || !l.id || l.id.length > 8192 || ids.has(l.id) || !['discovery', 'update'].includes(l.kind) || !isEvent(l.event) || (l.previous !== undefined && !isEvent(l.previous)) || typeof l.reason !== 'string' || l.reason.length > 256 || typeof l.read !== 'boolean' || typeof l.createdAt !== 'string' || !Number.isFinite(Date.parse(l.createdAt)) || (l.watchId !== undefined && typeof l.watchId !== 'string')) continue;
    letters.push(l); ids.add(l.id);
    if (letters.length === MAX_LETTERS) break;
  }
  return {
    enabled: raw.enabled === true, interests: stringList(raw.interests, 100), muted: stringList(raw.muted, 1000),
    ...(raw.modelEnabled && raw.enabled ? { modelEnabled: true, learned: stringList(raw.learned, 6) } : {}),
    letters, watches, discovered: stringList(raw.discovered, MAX_DISCOVERED),
    ...(typeof raw.lastDiscoveryAt === 'string' && Number.isFinite(Date.parse(raw.lastDiscoveryAt)) ? { lastDiscoveryAt: raw.lastDiscoveryAt } : {}),
  };
}

const letterStorageSchema: StorageSchema<LetterState> = {
  key: STORAGE_KEY,
  version: 1,
  maxBytes: MAX_STORAGE,
  fallback: emptyLetters,
  validate: sanitize,
  trimForQuota: state => {
    if (state.letters.length > 0) {
      const keep = Math.max(0, state.letters.length - Math.max(1, Math.ceil(state.letters.length * 0.25)));
      return { ...state, letters: state.letters.slice(0, keep) };
    }
    if (state.watches.length > 0) {
      return { ...state, watches: state.watches.slice(0, state.watches.length - 1) };
    }
    return null;
  },
};

export function loadLetters(storage?: StorageLike | null): LetterState {
  return loadVersioned(letterStorageSchema, storage);
}

export function saveLetters(state: LetterState, storage?: StorageLike | null): void {
  saveVersioned(letterStorageSchema, state, storage);
}

export function followEvent(state: LetterState, sourceId: string, query: string, baseline?: NewsEvent): LetterState {
  const clean = query.trim().replace(/\s+/g, ' ').slice(0, 256);
  if (!sourceId || sourceId.length > 256 || !clean || (baseline && baseline.sourceId !== sourceId) || state.watches.length >= MAX_WATCHES || state.watches.some(w => w.sourceId === sourceId && normalized(w.query) === normalized(clean))) return state;
  const id = `${encodeURIComponent(sourceId)}:${encodeURIComponent(normalized(clean))}`;
  return { ...state, watches: [...state.watches, { id, sourceId, query: clean, ...(baseline ? { baseline } : {}) }] };
}

export function stopFollowing(state: LetterState, watchId: string): LetterState {
  if (!state.watches.some(w => w.id === watchId)) return state;
  return { ...state, watches: state.watches.filter(w => w.id !== watchId) };
}

function containsTerm(text: string, term: string): boolean {
  const haystack = normalized(text), needle = normalized(term);
  if (!needle) return false;
  // Avoid matching short Latin terms inside unrelated words, e.g. AI in "said".
  if (/^[a-z0-9]+$/i.test(needle)) return haystack.split(/[^\p{L}\p{N}]+/u).includes(needle);
  return haystack.includes(needle);
}

function eventText(event: NewsEvent): string {
  return [event.title, event.titleOriginal, event.summary, ...event.facts].join(' ');
}

function matchingReason(event: NewsEvent, interests: readonly string[]): string | undefined {
  for (const interest of interests) {
    const term = normalized(interest);
    if (!term) continue;
    if (Object.hasOwn(themes, term) ? event.theme === term : (event.tags ?? []).some(tag => normalized(tag) === term) || containsTerm(eventText(event), term)) return interest;
  }
  return undefined;
}

function sameArticle(a: NewsEvent, b: NewsEvent): boolean {
  if (a.id === b.id) return true;
  const urls = new Set(a.sources.map(s => canonicalizeFeedUrl(s.url)).filter(Boolean));
  return b.sources.some(s => { const url = canonicalizeFeedUrl(s.url); return !!url && urls.has(url); });
}

export interface LetterDiff {
  publishedChanged: { before: string; after: string } | null;
  occurredChanged: { before: string | null; after: string | null } | null;
  titleChanged: { before: string; after: string } | null;
  addedFacts: string[];
}

export function summarizeLetterDiff(previous: NewsEvent, next: NewsEvent): LetterDiff {
  const beforeTitle = (previous.titleOriginal || previous.title).trim();
  const afterTitle = (next.titleOriginal || next.title).trim();
  const prevFacts = new Set(previous.facts.map(f => normalized(f)));
  const addedFacts = next.facts.filter(f => f.trim() && !prevFacts.has(normalized(f)));
  return {
    publishedChanged: previous.publishedAt !== next.publishedAt
      ? { before: previous.publishedAt, after: next.publishedAt }
      : null,
    occurredChanged: previous.occurredAt !== next.occurredAt && Boolean(previous.occurredAt || next.occurredAt)
      ? { before: previous.occurredAt, after: next.occurredAt }
      : null,
    titleChanged: normalized(beforeTitle) !== normalized(afterTitle)
      ? { before: beforeTitle, after: afterTitle }
      : null,
    addedFacts,
  };
}

const revisionWords = /\b(?:correct(?:ion|ed|s|ing)?|retract(?:ion|ed|s|ing)?|revis(?:e|ed|es|ion|ing)|postpon(?:e|ed|es|ement|ing)|delay(?:ed|s|ing)?|reschedul(?:e|ed|es|ing)|cancel(?:led|ed|s|lation|ing)?)\b|修正|订正|訂正|纠正|糾正|更正|撤回|延期|推迟|推遲|延后|延後|取消|取り消|取(?:り)?消し|遅延|中止|corregid|correcci[oó]n|rectific|retract|aplaz|retras|cancelaci[oó]n|cancelad|korrig|korrektur|zurückgezog|widerruf|verschieb|verzöger|abgesagt/iu;
function meaningful(previous: NewsEvent, next: NewsEvent, query: string): boolean {
  if (sameArticle(previous, next)) {
    if (previous.occurredAt !== next.occurredAt && !!next.occurredAt) return true;
    const before = normalized(eventText(previous)), after = normalized(eventText(next));
    return before !== after && revisionWords.test(after) && !revisionWords.test(before);
  }
  const prevTime = Date.parse(previous.publishedAt), nextTime = Date.parse(next.publishedAt);
  if (!(nextTime > prevTime) || !containsTerm(eventText(next), query)) return false;
  if (normalized(previous.titleOriginal || previous.title) === normalized(next.titleOriginal || next.title)) return false;
  // Suppress syndicated reposts with nearly identical headlines unless a date shift or explicit revision appeared.
  if (isLikelyRepostHeadline(previous, next)) {
    const dateShifted = previous.occurredAt !== next.occurredAt && Boolean(next.occurredAt);
    const hasRevision = revisionWords.test(normalized(eventText(next))) && !revisionWords.test(normalized(eventText(previous)));
    if (!dateShifted && !hasRevision) return false;
  }
  return true;
}

export function discoverySignals(state: LetterState, snapshot: Snapshot, configs: readonly CustomSourceConfig[], starredIds: ReadonlySet<string>): string[] {
  const signals = [...state.interests, ...(state.modelEnabled ? state.learned ?? [] : [])];
  for (const config of configs) if (!config.watchOnly && config.theme) signals.push(config.theme, ...(config.tags ?? []));
  for (const event of snapshot.events) if (starredIds.has(event.id)) signals.push(event.theme, ...(event.tags ?? []));
  return signals;
}

export function discoveryDue(state: LetterState, now: number): boolean {
  return Number.isFinite(now) && Math.abs(now) <= 8.64e15 && state.enabled &&
    (!state.lastDiscoveryAt || now - Date.parse(state.lastDiscoveryAt) >= DISCOVERY_INTERVAL);
}

export function reconcileLetters(state: LetterState, snapshot: Snapshot, configs: readonly CustomSourceConfig[], starredIds: ReadonlySet<string>, now: number, preview?: NewsEvent | 'pending'): LetterState {
  if (!Number.isFinite(now) || Math.abs(now) > 8.64e15) return state;
  const createdAt = new Date(now).toISOString();
  let letters = state.letters;
  let watches = state.watches;
  for (let i = 0; i < state.watches.length; i++) {
    const watch = state.watches[i];
    const events = snapshot.events.filter(event => event.sourceId === watch.sourceId);
    if (!watch.baseline) {
      const first = events.filter(event => containsTerm(eventText(event), watch.query)).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))[0];
      if (first) { if (watches === state.watches) watches = [...watches]; watches[i] = { ...watch, baseline: first }; }
      continue;
    }
    if (letters.some(letter => letter.kind === 'update' && letter.watchId === watch.id && !letter.read)) continue;
    const next = events.filter(event => meaningful(watch.baseline!, event, watch.query)).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))[0];
    if (!next) continue;
    const revision = `${next.id}\n${next.publishedAt}\n${next.occurredAt ?? ''}\n${normalized(eventText(next))}`;
    let hash = 2166136261;
    for (let n = 0; n < revision.length; n++) hash = Math.imul(hash ^ revision.charCodeAt(n), 16777619);
    const id = `update:${watch.id}:${(hash >>> 0).toString(36)}`;
    if (letters.some(letter => letter.id === id)) continue;
    const update: Letter = { id, kind: 'update', event: next, previous: watch.baseline, reason: watch.query, watchId: watch.id, read: false, createdAt };
    letters = [update, ...letters].slice(0, MAX_LETTERS);
    if (watches === state.watches) watches = [...watches];
    watches[i] = { ...watch, baseline: next };
  }
  let discovered = state.discovered ?? [];
  let lastDiscoveryAt = state.lastDiscoveryAt;
  if (preview !== 'pending' && discoveryDue(state, now)) {
    const ownIds = new Set(configs.map(config => config.id));
    const ownUrls = new Set(configs.map(config => canonicalizeFeedUrl(config.url)).filter((url): url is string => !!url));
    for (const url of ownUrls) ownIds.add(customSourceId(url));
    const available = (id: string) => !ownIds.has(id) && !state.muted.includes(id) && !discovered.includes(id)
      && !letters.some(letter => letter.kind === 'discovery' && letter.event.sourceId === id);
    const eligible = new Set(snapshot.sources.filter(source => source.status === 'ok' && available(source.id)
      && !ownUrls.has(canonicalizeFeedUrl(source.url) ?? '') && isCatalogFeed(source.url)).map(source => source.id));
    const signals = discoverySignals(state, snapshot, configs, starredIds);
    const candidates = signals.length ? snapshot.events.filter(event => eligible.has(event.sourceId) && !starredIds.has(event.id) && Date.parse(event.publishedAt) <= now).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || a.id.localeCompare(b.id)) : [];
    if (preview && isEvent(preview) && available(preview.sourceId) && !snapshot.sources.some(source => source.id === preview.sourceId)
      && !starredIds.has(preview.id) && Date.parse(preview.publishedAt) <= now && matchingReason(preview, signals)) candidates.unshift(preview);
    for (const event of candidates) {
      const reason = matchingReason(event, signals);
      if (!reason) continue;
      const discovery: Letter = { id: `discovery:${event.sourceId}:${event.id}`, kind: 'discovery', event, reason, read: false, createdAt };
      letters = [discovery, ...letters].slice(0, MAX_LETTERS);
      discovered = [event.sourceId, ...discovered.filter(id => id !== event.sourceId)].slice(0, MAX_DISCOVERED);
      lastDiscoveryAt = createdAt;
      break;
    }
  }
  return letters === state.letters && watches === state.watches && discovered === state.discovered && lastDiscoveryAt === state.lastDiscoveryAt ? state : { ...state, letters, watches, discovered, ...(lastDiscoveryAt ? { lastDiscoveryAt } : {}) };
}
