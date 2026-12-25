import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { REFRESH_MINUTES, saveCustomState, tryFetchCustomFeed } from './customFeeds';
import type { CustomFeedState, CustomSourceConfig } from './customFeeds';
import type { NewsEvent, SourceStatus } from './domain';
import { catalogResult } from './catalog';

type Change = {
  id: string;
  attemptedAt: string;
  error?: string | null;
  result?: { source: SourceStatus; events: NewsEvent[] };
};

export type FeedRefresh = {
  syncFailed: boolean;
  refreshing: ReadonlySet<string>;
  refresh: (id: string, signal?: AbortSignal) => Promise<boolean>;
  cancel: (id: string) => void;
};

function applyRefresh(state: CustomFeedState, change: Change): CustomFeedState {
  const { id, attemptedAt } = change;
  const error = change.error || undefined;
  const existingSource = state.sources.find(item => item.id === id);
  const result = error && existingSource ? undefined : change.result;
  const config = state.configs.find(item => item.id === id);
  if (!config || Date.parse(config.lastAttemptedAt ?? '') >= Date.parse(attemptedAt)) return state;
  const accepted = result && catalogResult(config, result);
  const source = accepted?.source ?? existingSource;
  return {
    configs: state.configs.map(item => item === config ? { ...config, lastError: error, lastAttemptedAt: attemptedAt } : item),
    sources: source ? [...state.sources.filter(item => item.id !== id), error ? { ...source, status: 'error', attemptedAt, error } : source] : state.sources,
    events: accepted ? [...state.events.filter(item => item.sourceId !== id), ...accepted.events] : state.events,
  };
}

export function useFeedRefresh(
  customState: CustomFeedState,
  setCustomState: Dispatch<SetStateAction<CustomFeedState>>,
  companionAvailable: boolean | null,
  onBeforeChange: () => void,
  selfhostRefresh?: { enabled: boolean; refreshSource: (id: string) => Promise<boolean> },
): FeedRefresh {
  const [syncFailed, setSyncFailed] = useState(false);
  const [refreshing, setRefreshing] = useState<ReadonlySet<string>>(new Set());
  const latest = useRef(customState);
  latest.current = customState;
  const beforeChange = useRef(onBeforeChange);
  beforeChange.current = onBeforeChange;
  const active = useRef(new Map<string, { controller: AbortController; config: CustomSourceConfig; promise: Promise<boolean> }>());
  const mounted = useRef(false);
  const [revision, setRevision] = useState(0);

  const cancelledAt = useRef(new WeakMap<CustomSourceConfig, number>());
  const cancel = (id: string) => {
    active.current.get(id)?.controller.abort();
  };

  const refresh = (id: string, signal?: AbortSignal): Promise<boolean> => {
    if (signal?.aborted) return Promise.resolve(false);
    const existing = active.current.get(id);
    if (existing) {
      if (!signal) return existing.promise;
      const abort = () => existing.controller.abort();
      signal.addEventListener('abort', abort, { once: true });
      return existing.promise.finally(() => signal.removeEventListener('abort', abort));
    }
    const config = latest.current.configs.find(item => item.id === id);
    if (!config) return Promise.resolve(false);
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    const request = { controller, config, promise: Promise.resolve(false) };
    active.current.set(id, request);
    setRefreshing(new Set(active.current.keys()));
    setRevision(value => value + 1);
    request.promise = (async () => {
      try {
        if (selfhostRefresh?.enabled) {
          beforeChange.current();
          return await selfhostRefresh.refreshSource(id);
        }
        const result = await tryFetchCustomFeed(config, !!companionAvailable, controller.signal);
        if (controller.signal.aborted || !mounted.current || latest.current.configs.find(item => item.id === id) !== config) return false;
        if (result.ok) beforeChange.current();
        const attemptedAt = result.ok ? result.config.lastAttemptedAt ?? new Date().toISOString() : new Date().toISOString();
        setCustomState(current => {
          if (controller.signal.aborted || current.configs.find(item => item.id === id) !== config) return current;
          const next = applyRefresh(current, { id, attemptedAt, ...(result.ok ? { result } : { error: result.message }) });
          if (next !== current) saveCustomState(next);
          return next;
        });
        return result.ok;
      } finally {
        signal?.removeEventListener('abort', abort);
        if (controller.signal.aborted) cancelledAt.current.set(config, Date.now());
        if (active.current.get(id) === request) active.current.delete(id);
        if (mounted.current) {
          setRefreshing(new Set(active.current.keys()));
          setRevision(value => value + 1);
        }
      }
    })();
    return request.promise;
  };

  useEffect(() => {
    mounted.current = true;
    const wake = () => setRevision(value => value + 1);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      mounted.current = false;
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      for (const request of active.current.values()) request.controller.abort();
      active.current.clear();
    };
  }, []);

  useEffect(() => {
    for (const [id, request] of active.current) {
      if (customState.configs.find(config => config.id === id) !== request.config) request.controller.abort();
    }
    if (selfhostRefresh?.enabled) return;
    if (companionAvailable === null) return;
    let timer: number | undefined;
    if (companionAvailable) {
      if (document.visibilityState === 'hidden') return;
      const controller = new AbortController();
      const sync = async () => {
        const configs = customState.configs.filter(item => item.refreshMinutes && !active.current.has(item.id));
        try {
          const key = 'roche-schedule-profile';
          let profile = localStorage.getItem(key);
          if (!profile && !configs.length) return;
          if (!profile) {
            profile = crypto.randomUUID();
            localStorage.setItem(key, profile);
          }
          const res = await fetch('/api/atlas-companion/schedule', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
            body: JSON.stringify({ profile, configs }),
          });
          if (!res.ok) throw Error('Schedule rejected');
          const { changes } = await res.json() as { changes: Change[] };
          if (controller.signal.aborted || latest.current !== customState) return;
          setSyncFailed(false);
          const applicable = changes.filter(change => !active.current.has(change.id) && configs.some(config => config.id === change.id));
          if (applicable.length) {
            setCustomState(current => {
              const valid = applicable.filter(change => !active.current.has(change.id)
                && current.configs.find(config => config.id === change.id) === customState.configs.find(config => config.id === change.id));
              const next = valid.reduce(applyRefresh, current);
              if (next !== current) {
                beforeChange.current();
                saveCustomState(next);
              }
              return next;
            });
          }
          if (!configs.length) return;
        } catch {
          if (controller.signal.aborted) return;
          setSyncFailed(true);
        }
        timer = window.setTimeout(() => setRevision(value => value + 1), 30000);
      };
      void sync();
      return () => { controller.abort(); clearTimeout(timer); };
    }
    if (document.visibilityState === 'hidden' || !navigator.onLine) return;
    let nextDue = Infinity;
    const now = Date.now();
    for (const config of customState.configs) {
      const minutes = config.refreshMinutes ?? 0;
      if (!minutes || !REFRESH_MINUTES.some(option => option === minutes) || active.current.has(config.id)) continue;
      const previous = Date.parse(config.lastAttemptedAt ?? config.addedAt ?? '') || 0;
      const due = Math.max(previous, cancelledAt.current.get(config) ?? 0) + minutes * 60_000;
      if (due <= now) {
        if (active.current.size < 4) void refresh(config.id);
      } else nextDue = Math.min(nextDue, due);
    }
    if (Number.isFinite(nextDue)) timer = window.setTimeout(() => setRevision(value => value + 1), Math.max(0, nextDue - now));
    return () => { clearTimeout(timer); };
  }, [customState, revision, setCustomState, companionAvailable, selfhostRefresh?.enabled]);
  return { syncFailed, refreshing, refresh, cancel };
}
