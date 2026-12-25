import type { Board, Layout, ThemeId } from './domain.ts';
import type { ReadingFilter } from './readingState.ts';

export const techTracks = ['releases', 'research', 'embodied', 'other'] as const;
export type TechTrack = typeof techTracks[number];
export type Period = 'day' | 'week' | 'all';

export interface UrlViewState {
  board?: Board;
  track?: TechTrack;
  layout?: Layout;
  period?: Period;
  theme?: ThemeId;
  region?: string;
  area?: boolean;
  tag?: string;
  view?: ReadingFilter;
  event?: string;
}

function token(value: string | null): string | undefined {
  return value && value === value.trim() && !/[\x00-\x1f\x7f\uFFFD]/u.test(value) ? value : undefined;
}

export function parseUrlHash(hash: string): UrlViewState {
  const fields = hash.replace(/^#\??/, '').split('&').filter(field => {
    try { decodeURIComponent(field); return true; } catch { return false; }
  });
  const params = new URLSearchParams(fields.join('&'));
  const choice = <T extends string>(key: string, allowed: readonly T[]) => allowed.find(value => value === params.get(key));
  const state: UrlViewState = {};
  const board = choice('board', ['all', 'finance', 'tech', 'security', 'earth'] as const);
  const track = board === 'tech' ? choice('track', techTracks) : undefined;
  const layout = choice('layout', ['globe', 'themes'] as const);
  const period = choice('period', ['day', 'week', 'all'] as const);
  const theme = choice('theme', ['earth', 'economy', 'ai', 'space', 'security'] as const);
  const region = token(params.get('region'));
  const tag = token(params.get('tag'));
  const view = choice('view', ['all', 'new', 'unread', 'read', 'starred'] as const);
  const event = token(params.get('event'));
  if (board) state.board = board;
  if (track) state.track = track;
  if (layout) state.layout = layout;
  if (period) state.period = period;
  if (theme) state.theme = theme;
  if (region && /^[A-Za-z0-9_-]+$/.test(region)) {
    state.region = region;
    if (params.get('area') === '1') state.area = true;
  }
  if (tag && tag.length <= 40) state.tag = tag;
  if (view) state.view = view;
  if (event) state.event = event;
  return state;
}

export function serializeUrlHash(state: UrlViewState): string {
  const params = new URLSearchParams();
  if (state.board && state.board !== 'all') params.set('board', state.board);
  if (state.board === 'tech' && state.track && state.track !== 'releases') params.set('track', state.track);
  if (state.layout && state.layout !== 'globe') params.set('layout', state.layout);
  if (state.period && state.period !== 'week') params.set('period', state.period);
  if (state.theme) params.set('theme', state.theme);
  if (state.region) {
    params.set('region', state.region);
    if (state.area) params.set('area', '1');
  }
  if (state.tag) params.set('tag', state.tag);
  if (state.view && state.view !== 'all') params.set('view', state.view);
  if (state.event) params.set('event', state.event);
  return params.size ? `#${params}` : '';
}

export function buildShareUrl(baseHref: string, state: UrlViewState): string {
  return baseHref.split('#', 1)[0] + serializeUrlHash(state);
}

export function readLocationHash(): string {
  return typeof window === 'undefined' ? '' : window.location.hash;
}

export function writeLocationHash(serialized: string): void {
  if (typeof window === 'undefined') return;
  const { hash, href } = window.location;
  if (hash === serialized && (serialized || !href.endsWith('#'))) return;
  try {
    window.history.replaceState(window.history.state, '', serialized || href.split('#', 1)[0]);
  } catch {
    // A fragment change also works in contexts that restrict history.replaceState.
    try { window.location.hash = serialized; } catch { /* Keep the view usable. */ }
  }
}
