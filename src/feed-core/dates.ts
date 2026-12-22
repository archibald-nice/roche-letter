import { cleanText } from './text.ts';

const TZ_OFFSETS: Record<string, string> = {
  CET: '+0100',
  CEST: '+0200',
  WET: '+0000',
  WEST: '+0100',
  EET: '+0200',
  EEST: '+0300',
  BST: '+0100',
};

export function parseDateValue(value: unknown): string | null {
  const text = cleanText(value);
  if (!text) return null;
  const normalized = text.replace(/\b(CET|CEST|WET|WEST|EET|EEST|BST)$/i, tz => TZ_OFFSETS[tz.toUpperCase()] ?? tz);
  const timestamp = Date.parse(normalized);
  if (!Number.isFinite(timestamp)) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : new Date(timestamp).toISOString();
}
