import type { SourceStatus } from './domain.ts';
import { providerLabel } from './i18n.ts';
import type { Locale } from './i18n.ts';

export interface SourceOption {
  source: SourceStatus;
  count: number;
  latestAt: number;
}

export const QUICK_SOURCE_INITIAL = 10;
export const QUICK_SOURCE_STEP = 5;
export const QUICK_SOURCE_MAX = 30;

export function nextQuickSourceLimit(
  currentLimit: number,
  totalAvailable: number,
): { nextLimit: number; hitCap: boolean } {
  const safeTotal = Math.max(0, totalAvailable);
  const safeCurrent = Math.max(QUICK_SOURCE_INITIAL, Math.floor(currentLimit));
  if (safeCurrent >= QUICK_SOURCE_MAX) {
    return { nextLimit: QUICK_SOURCE_MAX, hitCap: true };
  }
  const nextLimit = Math.min(QUICK_SOURCE_MAX, safeTotal, safeCurrent + QUICK_SOURCE_STEP);
  return { nextLimit, hitCap: nextLimit <= safeCurrent };
}

function compareRecency(a: SourceOption, b: SourceOption): number {
  return b.latestAt - a.latestAt || b.count - a.count;
}

export function selectQuickSources(options: readonly SourceOption[], selected: ReadonlySet<string>, limit = 10): SourceOption[] {
  const chosen: SourceOption[] = [];
  const remaining: SourceOption[] = [];
  const seen = new Set<string>();
  for (const option of options) {
    const { id } = option.source;
    if (seen.has(id)) continue;
    seen.add(id);
    (selected.has(id) ? chosen : remaining).push(option);
  }

  chosen.sort(compareRecency);
  remaining.sort((a, b) => Number(b.count > 0) - Number(a.count > 0) || compareRecency(a, b));
  const slots = Math.max(0, limit - chosen.length);
  return [...chosen, ...remaining.slice(0, slots)];
}

export function filterSourceOptions(options: readonly SourceOption[], query: string, locale: Locale): SourceOption[] {
  const text = query.trim().toLocaleLowerCase();
  if (!text) return [...options];
  const tokens = text.split(/\s+/);
  return options.filter(({ source }) => {
    const fields = [
      source.id,
      source.name,
      providerLabel(source.name, 'zh-CN'),
      providerLabel(source.name, 'en'),
      providerLabel(source.name, locale),
    ].map(value => value.toLocaleLowerCase());
    return tokens.every(token => fields.some(field => field.includes(token)));
  });
}
