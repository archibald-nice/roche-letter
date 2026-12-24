import type { GeoReference, NewsEvent, ThemeId } from '../domain.ts';

export type MarkerRelation = GeoReference['relation'] | 'global';

export interface MarkerAccumulator {
  key: string;
  label: string;
  relation: MarkerRelation;
  precision: GeoReference['precision'] | 'global';
  theme: ThemeId;
  eventIds: string[];
  latestTime: number;
  latestEvent: NewsEvent;
  lat: number;
  lon: number;
  global: boolean;
  globalSourceId?: string;
}

export interface AggregatedMarkers {
  groups: MarkerAccumulator[];
  globalGroups: MarkerAccumulator[];
  publishedTimes: Map<string, number>;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function estimateLabelWidth(text: string): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    units += text.charCodeAt(i) > 255 ? 11.5 : 6.2;
  }
  return Math.min(150, Math.ceil(units));
}

export function aggregateMarkers(
  events: readonly NewsEvent[],
  maxOrbitNodes: number,
): AggregatedMarkers {
  const accumulators = new Map<string, MarkerAccumulator>();
  const globalAccumulators = new Map<string, MarkerAccumulator>();
  const publishedTimes = new Map<string, number>();

  for (const event of events) {
    const published = Date.parse(event.publishedAt);
    const publishedTime = Number.isFinite(published) ? published : 0;
    publishedTimes.set(event.id, Math.max(publishedTime, publishedTimes.get(event.id) ?? 0));
    let eventHasLocation = false;
    for (const location of event.locations) {
      if (!Number.isFinite(location.lat) || !Number.isFinite(location.lon)) continue;
      const lat = clamp(location.lat, -90, 90);
      const lon = ((location.lon + 540) % 360) - 180;
      eventHasLocation = true;
      const key = `${location.relation}:${lat.toFixed(2)}:${lon.toFixed(2)}`;
      let group = accumulators.get(key);
      if (!group) {
        group = {
          key,
          label: location.label,
          relation: location.relation,
          precision: location.precision,
          theme: event.theme,
          eventIds: [],
          latestTime: publishedTime,
          latestEvent: event,
          lat,
          lon,
          global: false,
        };
        accumulators.set(key, group);
      }
      if (!group.eventIds.includes(event.id)) group.eventIds.push(event.id);
      if (publishedTime >= group.latestTime) {
        group.latestTime = publishedTime;
        group.latestEvent = event;
        group.theme = event.theme;
      }
    }
    if (!eventHasLocation) {
      const key = `global:${event.sourceId}:${event.theme}`;
      let group = globalAccumulators.get(key);
      if (!group) {
        group = {
          key,
          label: '',
          relation: 'global',
          precision: 'global',
          theme: event.theme,
          eventIds: [],
          latestTime: publishedTime,
          latestEvent: event,
          lat: 0,
          lon: 0,
          global: true,
          globalSourceId: event.sourceId,
        };
        globalAccumulators.set(key, group);
      }
      group.eventIds.push(event.id);
      if (publishedTime > group.latestTime || (publishedTime === group.latestTime && event.id < group.latestEvent.id)) {
        group.latestTime = publishedTime;
        group.latestEvent = event;
      }
    }
  }

  const byKey = (a: MarkerAccumulator, b: MarkerAccumulator) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  const byRecency = (a: MarkerAccumulator, b: MarkerAccumulator) => b.latestTime - a.latestTime || byKey(a, b);
  const globalGroups = [...globalAccumulators.values()];
  if (globalGroups.length > maxOrbitNodes) {
    globalGroups.sort((a, b) => b.eventIds.length - a.eventIds.length || byRecency(a, b));
    const overflow = globalGroups.splice(maxOrbitNodes - 1).sort(byRecency);
    const latest = overflow[0];
    const themeKey = `global:overflow:${latest.theme}`;
    const singleTheme = overflow.every(group => group.theme === latest.theme);
    globalGroups.push({
      ...latest,
      key: singleTheme && !globalGroups.some(group => group.key === themeKey) ? themeKey : 'global:overflow',
      globalSourceId: undefined,
      eventIds: overflow.flatMap(group => group.eventIds),
    });
  }

  const groups = [...accumulators.values(), ...globalGroups].sort(byKey);
  for (const group of groups) {
    group.eventIds.sort((a, b) => (publishedTimes.get(b) ?? 0) - (publishedTimes.get(a) ?? 0));
  }

  return { groups, globalGroups, publishedTimes };
}

export interface LabelCandidate {
  key: string;
  isGlobal: boolean;
  visible: boolean;
  eventCount: number;
  screenX: number;
  screenY: number;
  labelWidth: number;
  forced: boolean;
}

/**
 * Pure label decluttering planner: prioritizes forced (selected/hovered/focused) labels,
 * then multi-event hubs, then single-event markers up to the viewport budget.
 */
export function planLabelVisibility(
  candidates: readonly LabelCandidate[],
  viewportWidth: number,
  budget: number,
): Set<string> {
  const rects: number[] = [];
  const visibleKeys = new Set<string>();

  const tryReserve = (item: LabelCandidate, force: boolean): boolean => {
    const width = item.labelWidth + 24;
    const left = item.screenX > viewportWidth - 185 ? item.screenX - width - 10 : item.screenX + 10;
    const top = item.screenY - 12;
    const right = left + width;
    const bottom = top + 26;
    for (let i = 0; i < rects.length; i += 4) {
      const overlaps = left < rects[i + 2]
        && right > rects[i]
        && top < rects[i + 3]
        && bottom > rects[i + 1];
      if (overlaps && !force) return false;
    }
    visibleKeys.add(item.key);
    rects.push(left, top, right, bottom);
    return true;
  };

  for (const item of candidates) {
    if (item.visible && item.forced) tryReserve(item, true);
  }

  let remaining = budget;
  for (const item of candidates) {
    if (item.isGlobal || !item.visible || item.forced || item.eventCount <= 1) continue;
    if (tryReserve(item, false)) remaining -= 1;
  }
  for (const item of candidates) {
    if (item.isGlobal || !item.visible || item.forced || visibleKeys.has(item.key) || item.eventCount > 1) continue;
    if (remaining <= 0) break;
    if (tryReserve(item, false)) remaining -= 1;
  }

  return visibleKeys;
}
