import entries from '../presets/discoverable-catalog.json' with { type: 'json' };
import { customSourceId, tryFetchCustomFeed } from './customFeeds.ts';
import type { CustomFeedFormat, CustomSourceConfig } from './customFeeds.ts';
import type { NewsEvent, SourceStatus, ThemeId } from './domain.ts';

export interface CatalogEntry {
  id: string;
  name: string;
  url: string;
  theme: ThemeId;
  format: CustomFeedFormat;
  tags: string[];
  direct: boolean;
  policyUrl: string;
  rights: string;
}

export type CatalogPreview = { config: CustomSourceConfig; source: SourceStatus; events: NewsEvent[] };

function catalogMetadata(event: NewsEvent, entry: CatalogEntry, sourceId: string): NewsEvent {
  // PyPI's release title is only a version number, not the name of a new model.
  const title = entry.url.startsWith('https://pypi.org/rss/project/') ? entry.name + ' ' + event.title : event.title;
  return {
    ...event, sourceId, title, titleOriginal: title,
    summary: '',
    summaryMode: 'metadata',
    i18n: undefined,
    facts: [],
  };
}

export const catalog: CatalogEntry[] = entries.map(entry => ({
  ...entry,
  id: customSourceId(entry.url),
  theme: entry.theme as ThemeId,
  format: entry.format as CustomFeedFormat,
}));

// Apply the same attribution and metadata boundary to preview, manual and scheduled refreshes.
export function catalogResult(config: CustomSourceConfig, result: { source: SourceStatus; events: NewsEvent[] }) {
  const entry = catalog.find(item => item.url === config.url);
  if (!entry) return result;
  const events = result.events.map(event => catalogMetadata(event, entry, config.id));
  return {
    source: { ...result.source, id: config.id, url: entry.url, policyUrl: entry.policyUrl, rights: entry.rights },
    events: events.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)),
  };
}

export async function fetchCatalogFeed(entry: CatalogEntry, companion: boolean, signal: AbortSignal): Promise<CatalogPreview | null> {
  if (signal.aborted || (!companion && !entry.direct)) return null;
  const id = entry.id;
  const config: CustomSourceConfig = {
    id,
    name: entry.name,
    url: entry.url,
    theme: entry.theme,
    format: entry.format,
    tag: entry.tags[0] ?? '',
    tags: entry.tags,
    refreshMinutes: 120,
    maxEvents: 15,
  };
  const result = await tryFetchCustomFeed(config, companion, signal);
  if (!result.ok || signal.aborted || !result.events.length) return null;
  const preview = catalogResult(config, result);
  return { ...preview, config: { ...result.config, id, url: entry.url } };
}
