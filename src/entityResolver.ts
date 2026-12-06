import type { GeoReference } from './domain.ts';
import { ENTITY_GEO } from './entityGeo.ts';
import type { EntityAlias, EntityGeoEntry } from './entityGeo.ts';

interface CompiledMatcher {
  entry: EntityGeoEntry;
  regex: RegExp;
}

const CJK_CHAR_RE = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compileAlias(alias: string | EntityAlias, entry: EntityGeoEntry): CompiledMatcher {
  const text = typeof alias === 'string' ? alias : alias.text;
  const caseSensitive = typeof alias === 'string' ? false : Boolean(alias.caseSensitive);
  const flags = caseSensitive ? '' : 'i';
  const escaped = escapeRegex(text);

  if (CJK_CHAR_RE.test(text)) {
    return {
      entry,
      regex: new RegExp(escaped, flags),
    };
  }

  return {
    entry,
    regex: new RegExp(`(?<![A-Za-z0-9_])${escaped}(?![A-Za-z0-9_])`, flags),
  };
}

const COMPILED_MATCHERS: readonly CompiledMatcher[] = ENTITY_GEO.flatMap(entry =>
  entry.aliases.map(alias => compileAlias(alias, entry)),
);

/**
 * Resolves explicit named entities in unlocated headlines/summaries to their
 * verified headquarters cities (`relation: 'subject'`, `precision: 'city'`).
 * Never infers event sites or synthesizes street-level coordinates.
 */
export function resolveEntityLocations(title: string, summary = '', maxLocations = 2): GeoReference[] {
  const cleanTitle = (title || '').trim();
  const cleanSummary = (summary || '').trim().slice(0, 800);
  if (!cleanTitle && !cleanSummary) return [];

  const hits: Array<{ entry: EntityGeoEntry; tier: number; index: number; end: number }> = [];

  for (const matcher of COMPILED_MATCHERS) {
    if (cleanTitle) {
      const m = matcher.regex.exec(cleanTitle);
      if (m) {
        hits.push({ entry: matcher.entry, tier: 0, index: m.index, end: m.index + m[0].length });
        continue;
      }
    }
    if (cleanSummary) {
      const m = matcher.regex.exec(cleanSummary);
      if (m) {
        hits.push({ entry: matcher.entry, tier: 1, index: m.index, end: m.index + m[0].length });
      }
    }
  }

  // Earlier occurrences first; when two aliases overlap at the same position, prefer the longer phrase.
  hits.sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : a.index !== b.index ? a.index - b.index : b.end - a.end));

  const seenCities = new Set<string>();
  const seenEntities = new Set<string>();
  const acceptedSpans: Array<{ tier: number; index: number; end: number }> = [];
  const locations: GeoReference[] = [];

  for (const hit of hits) {
    const overlapsExisting = acceptedSpans.some(
      span => span.tier === hit.tier && hit.index < span.end && hit.end > span.index,
    );
    if (overlapsExisting) continue;
    acceptedSpans.push({ tier: hit.tier, index: hit.index, end: hit.end });

    const { entry } = hit;
    if (seenEntities.has(entry.id)) continue;
    const cityKey = `${entry.lat.toFixed(2)}:${entry.lon.toFixed(2)}`;
    if (seenCities.has(cityKey)) continue;
    seenEntities.add(entry.id);
    seenCities.add(cityKey);

    locations.push({
      lat: entry.lat,
      lon: entry.lon,
      label: entry.cityZh,
      relation: 'subject',
      precision: 'city',
      evidence: `标题或摘要明确提及「${entry.name}」；坐标为其公开总部所在城市（${entry.cityZh}），仅表示关联主体所在地，并非事件发生地。`,
    });

    if (locations.length >= maxLocations) break;
  }

  return locations;
}
