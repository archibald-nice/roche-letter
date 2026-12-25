import { loadVersioned, saveVersioned } from './storage/storage.ts';
import type { StorageLike, StorageSchema } from './storage/storage.ts';

export interface ArrivalState {
  seenIds: string[];
  lastClearedAt?: string;
}

export const ARRIVAL_STORAGE_KEY = 'roche-arrivals-v1';
const SEEN_LIMIT = 3000;

function recentUnique(ids: readonly string[], limit: number): string[] {
  return [...new Set(ids.filter(id => typeof id === 'string' && id.length > 0 && id.length <= 256))].slice(0, limit);
}

function validateArrivalState(raw: unknown): ArrivalState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { seenIds: [] };
  const stored = raw as Partial<ArrivalState>;
  const seenIds = Array.isArray(stored.seenIds) ? recentUnique(stored.seenIds, SEEN_LIMIT) : [];
  const lastClearedAt = typeof stored.lastClearedAt === 'string' && Number.isFinite(Date.parse(stored.lastClearedAt))
    ? stored.lastClearedAt
    : undefined;
  return lastClearedAt ? { seenIds, lastClearedAt } : { seenIds };
}

const arrivalStorageSchema: StorageSchema<ArrivalState> = {
  key: ARRIVAL_STORAGE_KEY,
  version: 1,
  maxBytes: 512 * 1024,
  fallback: () => ({ seenIds: [] }),
  validate: validateArrivalState,
  trimForQuota: state => {
    if (state.seenIds.length > 0) {
      return { ...state, seenIds: state.seenIds.slice(0, Math.floor(state.seenIds.length / 2)) };
    }
    return null;
  },
};

export function loadArrivalState(storage?: StorageLike | null): ArrivalState {
  return loadVersioned(arrivalStorageSchema, storage);
}

export function saveArrivalState(state: ArrivalState, storage?: StorageLike | null): void {
  saveVersioned(arrivalStorageSchema, state, storage);
}

export function markEventSeen(state: ArrivalState, id: string): ArrivalState {
  if (!id || state.seenIds[0] === id) return state;
  return { ...state, seenIds: recentUnique([id, ...state.seenIds], SEEN_LIMIT) };
}

export function markSeenBatch(
  state: ArrivalState,
  ids: readonly string[],
  clearedAt: string = new Date().toISOString(),
): ArrivalState {
  const valid = recentUnique(ids, SEEN_LIMIT);
  if (!valid.length) return state;
  return {
    seenIds: recentUnique([...valid, ...state.seenIds], SEEN_LIMIT),
    lastClearedAt: clearedAt,
  };
}

export function isNewArrival(
  id: string,
  seenIds: ReadonlySet<string>,
  readIds: ReadonlySet<string>,
): boolean {
  return !seenIds.has(id) && !readIds.has(id);
}
