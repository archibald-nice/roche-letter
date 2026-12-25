import type { ContentLanguageMode, NewsEvent } from './domain.ts';
import { eventSummary, eventTitle, kindLabel, messages, placeEvidence, placeLabel, providerLabel, themeLabel } from './i18n.ts';
import type { Locale } from './i18n.ts';
import { loadVersioned, saveVersioned } from './storage/storage.ts';
import type { StorageLike, StorageSchema } from './storage/storage.ts';

export type ReadingFilter = 'all' | 'new' | 'unread' | 'read' | 'starred';

export interface ReadingState {
  readIds: string[];
  starredIds: string[];
}

export const READING_STORAGE_KEY = 'atlas-reading-state-v1';
const readLimit = 2000;
const starLimit = 1000;

function recent(ids: readonly string[], limit: number): string[] {
  return [...new Set(ids)].slice(0, limit);
}

export function markRead(state: ReadingState, id: string): ReadingState {
  return { ...state, readIds: recent([id, ...state.readIds], readLimit) };
}

export function markUnread(state: ReadingState, id: string): ReadingState {
  return { ...state, readIds: recent(state.readIds.filter(value => value !== id), readLimit) };
}

export function toggleStarred(state: ReadingState, id: string): ReadingState {
  const ids = state.starredIds.includes(id) ? state.starredIds.filter(value => value !== id) : [id, ...state.starredIds];
  return { ...state, starredIds: recent(ids, starLimit) };
}

function loadIds(value: unknown, limit: number): string[] {
  return Array.isArray(value) && value.every(id => typeof id === 'string') ? recent(value, limit) : [];
}

function validateReadingState(value: unknown): ReadingState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { readIds: [], starredIds: [] };
  const stored = value as Partial<ReadingState>;
  return { readIds: loadIds(stored.readIds, readLimit), starredIds: loadIds(stored.starredIds, starLimit) };
}

const readingStorageSchema: StorageSchema<ReadingState> = {
  key: READING_STORAGE_KEY,
  version: 1,
  maxBytes: 512 * 1024,
  fallback: () => ({ readIds: [], starredIds: [] }),
  validate: validateReadingState,
  trimForQuota: state => {
    if (state.readIds.length > 0) {
      return { ...state, readIds: state.readIds.slice(0, Math.floor(state.readIds.length / 2)) };
    }
    return null;
  },
};

export function loadReadingState(storage?: StorageLike | null): ReadingState {
  return loadVersioned(readingStorageSchema, storage);
}

export function saveReadingState(state: ReadingState, storage?: StorageLike | null): void {
  saveVersioned(readingStorageSchema, state, storage);
}

function markdownText(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim().replace(/[\\`*_\[\]<>]/g, '\\$&');
}

export function formatMarkdownBrief(events: readonly NewsEvent[], options: { title: string; generatedAt: string; locale: Locale; scopeNote?: string; contentLang?: ContentLanguageMode }): string {
  const { title, generatedAt, locale, scopeNote, contentLang = 'original' } = options;
  const t = messages[locale];
  const lines = [`# ${markdownText(title)}`, '', `- ${t.brief.snapshot} · ${generatedAt}`, `- ${t.brief.count(events.length)}`];
  if (scopeNote?.trim()) lines.push(`- ${markdownText(scopeNote)}`);
  for (const event of events) {
    const primaryTitle = eventTitle(event, locale, contentLang);
    lines.push('', `## ${markdownText(primaryTitle)}`, '');
    if (primaryTitle !== event.titleOriginal.trim() && event.titleOriginal.trim()) {
      lines.push(`- ${t.reader.originalTitleLabel} · ${markdownText(event.titleOriginal)}`);
    } else if (primaryTitle !== event.title.trim() && event.title.trim()) {
      lines.push(`- ${t.reader.editorialTitleLabel} · ${markdownText(event.title)}`);
    }
    lines.push(`- ${t.reader.published} · ${event.publishedAt}`);
    if (event.occurredAt) lines.push(`- ${t.reader.occurred} · ${event.occurredAt}`);
    lines.push(`- ${themeLabel(event.theme, locale)} / ${markdownText(kindLabel(event.kind, locale))}`);
    lines.push(`- ${t.reader.sources}`);
    for (const source of event.sources) {
      const url = source.url.replace(/[()<>\s\\]/g, char => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`);
      lines.push(`  - [${markdownText(providerLabel(source.name, locale))}](${url})`);
    }
    lines.push(`- ${t.reader.relationHeading}`);
    if (!event.locations.length) lines.push(`  - *${t.footer.global}*`);
    for (const place of event.locations) {
      lines.push(`  - ${markdownText(placeLabel(place.label, locale))} · ${t.reader.relations[place.relation]} (${place.relation}) · ${formatCoordinates(place.lat, place.lon)} · ${markdownText(placeEvidence(place.evidence, locale))}`);
    }
    const summary = eventSummary(event, locale, contentLang);
    if (summary.text.trim()) {
      if (summary.localized || summary.mode === 'ai') lines.push('', `*${t.reader.summaryLabels.ai}*`);
      lines.push('', markdownText(summary.text));
    }
  }
  return `${lines.join('\n')}\n`;
}

export function formatCoordinates(lat: number, lon: number): string {
  return `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'} / ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;
}
