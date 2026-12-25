import type { ArrivalState } from './arrivalState.ts';
import type { CustomSourceConfig } from './customFeeds.ts';
import type { Snapshot } from './domain.ts';
import { validateSnapshot } from './domain.ts';
import type { Letter, LetterState, Watch } from './letters.ts';
import type { ReadingState } from './readingState.ts';

export class AuthRequiredError extends Error {
  constructor(message = 'Authentication required') {
    super(message);
    this.name = 'AuthRequiredError';
  }
}

export interface SelfhostHealth {
  ok: boolean;
  mode: string;
  version: number;
  interests: boolean;
  authRequired: boolean;
  authenticated: boolean;
  sourceCount: number;
  lastRefreshedAt: string | null;
}

export interface ServerSourceRow {
  id: string;
  name: string;
  url: string;
  config: CustomSourceConfig;
  enabled: boolean;
  refreshMinutes: number;
  status: 'idle' | 'ok' | 'error';
  lastFetchedAt: string | null;
  lastAttemptedAt: string | null;
  lastError: string | null;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ServerStateEntry<T = unknown> {
  version: number;
  data: T;
  updatedAt: string;
}

export interface ServerUserState {
  reading?: ServerStateEntry<ReadingState>;
  arrivals?: ServerStateEntry<ArrivalState>;
  letters?: ServerStateEntry<LetterState>;
  prefs?: ServerStateEntry<Record<string, unknown>>;
}

export function isSelfhostDocument(): boolean {
  if (typeof document === 'undefined') return false;
  return document.querySelector('meta[name="roche-mode"]')?.getAttribute('content') === 'selfhost';
}

export function createEmptySnapshot(): Snapshot {
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    sources: [],
    events: [],
  };
}

function recentUnique(ids: readonly string[], limit: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (typeof id !== 'string' || !id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}

export function mergeReadingState(local: ReadingState, remote: ReadingState): ReadingState {
  return {
    readIds: recentUnique([...(remote.readIds ?? []), ...(local.readIds ?? [])], 2000),
    starredIds: recentUnique([...(remote.starredIds ?? []), ...(local.starredIds ?? [])], 1000),
  };
}

export function mergeArrivalState(local: ArrivalState, remote: ArrivalState): ArrivalState {
  const seenIds = recentUnique([...(remote.seenIds ?? []), ...(local.seenIds ?? [])], 3000);
  const localTime = local.lastClearedAt && Number.isFinite(Date.parse(local.lastClearedAt)) ? local.lastClearedAt : undefined;
  const remoteTime = remote.lastClearedAt && Number.isFinite(Date.parse(remote.lastClearedAt)) ? remote.lastClearedAt : undefined;
  const lastClearedAt = localTime && remoteTime
    ? (Date.parse(remoteTime) >= Date.parse(localTime) ? remoteTime : localTime)
    : (remoteTime ?? localTime);
  return lastClearedAt ? { seenIds, lastClearedAt } : { seenIds };
}

export function mergeLetterState(local: LetterState, remote: LetterState): LetterState {
  const watchMap = new Map<string, Watch>();
  for (const w of local.watches ?? []) watchMap.set(w.id, w);
  for (const w of remote.watches ?? []) watchMap.set(w.id, w);

  const letterMap = new Map<string, Letter>();
  for (const l of local.letters ?? []) letterMap.set(l.id, l);
  for (const l of remote.letters ?? []) {
    const prev = letterMap.get(l.id);
    letterMap.set(l.id, prev ? { ...l, read: Boolean(prev.read || l.read) } : l);
  }
  const letters = [...letterMap.values()]
    .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
    .slice(0, 200);

  return {
    ...local,
    ...remote,
    enabled: Boolean(local.enabled || remote.enabled),
    interests: recentUnique([...(remote.interests ?? []), ...(local.interests ?? [])], 100),
    muted: recentUnique([...(remote.muted ?? []), ...(local.muted ?? [])], 1000),
    discovered: recentUnique([...(remote.discovered ?? []), ...(local.discovered ?? [])], 1000),
    watches: [...watchMap.values()].slice(0, 100),
    letters,
  };
}

export function serverRowsToCustomConfigs(rows: readonly ServerSourceRow[]): CustomSourceConfig[] {
  return rows.map(row => ({
    ...row.config,
    id: row.id,
    name: row.name,
    url: row.url,
    refreshMinutes: row.refreshMinutes,
    ...(row.lastAttemptedAt ? { lastAttemptedAt: row.lastAttemptedAt } : {}),
    ...(row.lastError ? { lastError: row.lastError } : {}),
  }));
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body !== undefined && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers,
  });
  if (response.status === 401) {
    const body = await response.json().catch(() => null) as { code?: string; error?: string } | null;
    if (body?.code === 'auth-required') {
      throw new AuthRequiredError(body.error || 'Authentication required');
    }
    throw new Error(body?.error || 'Unauthorized');
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { code?: string; error?: string } | null;
    const err = new Error(body?.error || `HTTP ${response.status}`) as Error & { status?: number; code?: string };
    err.status = response.status;
    err.code = body?.code;
    throw err;
  }
  return response.json() as Promise<T>;
}

export async function fetchSelfhostHealth(signal?: AbortSignal): Promise<SelfhostHealth> {
  return requestJson<SelfhostHealth>('/api/health', { signal });
}

export async function loginSelfhost(username: string, password: string): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export async function logoutSelfhost(): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}

export async function fetchSelfhostSnapshot(signal?: AbortSignal): Promise<Snapshot> {
  const data = await requestJson<unknown>('/api/snapshot', { signal });
  return validateSnapshot(data);
}

export async function fetchSelfhostSources(signal?: AbortSignal): Promise<ServerSourceRow[]> {
  const data = await requestJson<{ ok: boolean; sources: ServerSourceRow[] }>('/api/sources', { signal });
  return Array.isArray(data.sources) ? data.sources : [];
}

export async function upsertSelfhostSource(payload: {
  config: CustomSourceConfig;
  source?: Snapshot['sources'][number];
  events?: Snapshot['events'];
}): Promise<{ sources: ServerSourceRow[]; snapshot: Snapshot }> {
  const data = await requestJson<{ ok: boolean; sources: ServerSourceRow[]; snapshot: Snapshot }>('/api/sources', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { sources: data.sources, snapshot: validateSnapshot(data.snapshot) };
}

export async function patchSelfhostSource(
  id: string,
  patch: Partial<{ enabled: boolean; refreshMinutes: number; config: Partial<CustomSourceConfig> }>,
): Promise<{ sources: ServerSourceRow[]; snapshot: Snapshot }> {
  const data = await requestJson<{ ok: boolean; sources: ServerSourceRow[]; snapshot: Snapshot }>(
    `/api/sources/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(patch) },
  );
  return { sources: data.sources, snapshot: validateSnapshot(data.snapshot) };
}

export async function deleteSelfhostSource(id: string): Promise<{ sources: ServerSourceRow[]; snapshot: Snapshot }> {
  const data = await requestJson<{ ok: boolean; sources: ServerSourceRow[]; snapshot: Snapshot }>(
    `/api/sources/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
  return { sources: data.sources, snapshot: validateSnapshot(data.snapshot) };
}

export async function triggerSelfhostRefresh(sourceId?: string): Promise<{
  ok: boolean;
  run: { okCount: number; failCount: number; newItems: number; enrichedItems: number };
  sources: ServerSourceRow[];
  snapshot: Snapshot;
}> {
  const data = await requestJson<{
    ok: boolean;
    run: { okCount: number; failCount: number; newItems: number; enrichedItems: number };
    sources: ServerSourceRow[];
    snapshot: Snapshot;
  }>('/api/refresh', {
    method: 'POST',
    body: JSON.stringify(sourceId ? { sourceId } : {}),
  });
  return { ...data, snapshot: validateSnapshot(data.snapshot) };
}

export async function fetchSelfhostState(signal?: AbortSignal): Promise<ServerUserState> {
  const data = await requestJson<{ ok: boolean; state: ServerUserState }>('/api/state', { signal });
  return data.state ?? {};
}

export async function putSelfhostState<T>(
  key: 'reading' | 'arrivals' | 'letters' | 'prefs',
  baseVersion: number | undefined,
  value: T,
): Promise<{ version: number; data: T; merged: boolean; updatedAt: string }> {
  return requestJson<{ ok: boolean; version: number; data: T; merged: boolean; updatedAt: string }>('/api/state', {
    method: 'PUT',
    body: JSON.stringify({ key, baseVersion, data: value }),
  });
}
