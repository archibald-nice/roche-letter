import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { REFRESH_MINUTES, saveCustomState, tryFetchCustomFeed } from './customFeeds';
import type { CustomFeedState, CustomSourceConfig } from './customFeeds';
import type { NewsEvent, SourceStatus } from './domain';

type Change = {
  id: string;
  attemptedAt: string;
  error?: string;
  result?: { source: SourceStatus; events: NewsEvent[] };
};

function applyRefresh(state: CustomFeedState, change: Change): CustomFeedState {
  const { id, error, attemptedAt, result } = change;
  const config = state.configs.find(item => item.id === id);
  if (!config) return state;
  const source = result?.source ?? state.sources.find(item => item.id === id);
  const next: CustomFeedState = {
    configs: state.configs.map(item => item === config ? { ...config, lastError: error, lastAttemptedAt: attemptedAt } : item),
    sources: source ? [...state.sources.filter(item => item.id !== id), error ? { ...source, status: 'error', attemptedAt, error } : source] : state.sources,
    events: result ? [...state.events.filter(item => item.sourceId !== id), ...result.events] : state.events,
  };
  return next;
}

export function useFeedRefresh(
  customState: CustomFeedState,
  setCustomState: Dispatch<SetStateAction<CustomFeedState>>,
  companionAvailable: boolean | null,
  onBeforeChange: () => void,
): boolean {
  const [syncFailed, setSyncFailed] = useState(false);
  const latest = useRef(customState);
  latest.current = customState;
  const beforeChange = useRef(onBeforeChange);
  beforeChange.current = onBeforeChange;
  const active = useRef(new Map<string, { controller: AbortController; config: CustomSourceConfig }>());
  const mounted = useRef(false);
  const [revision, setRevision] = useState(0);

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
    if (companionAvailable === null) return;
    let timer: number | undefined;
    if (companionAvailable) {
      const controller = new AbortController();
      const sync = async () => {
        const configs = customState.configs.filter(item => item.refreshMinutes);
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
          if (changes.length) {
            beforeChange.current();
            const next = changes.reduce(applyRefresh, customState);
            saveCustomState(next);
            setCustomState(next);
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
    const start = (config: CustomSourceConfig) => {
      const controller = new AbortController();
      active.current.set(config.id, { controller, config });
      void tryFetchCustomFeed(config, false, controller.signal).then(result => {
        if (controller.signal.aborted || !mounted.current) return;
        if (latest.current.configs.find(item => item.id === config.id) !== config) return;
        if (result.ok) beforeChange.current();
        const attemptedAt = result.ok ? result.config.lastAttemptedAt ?? new Date().toISOString() : new Date().toISOString();
        setCustomState(current => {
          if (current.configs.find(item => item.id === config.id) !== config) return current;
          const next = applyRefresh(current, { id: config.id, attemptedAt, ...(result.ok ? { result } : { error: result.message }) });
          saveCustomState(next);
          return next;
        });
      }).finally(() => {
        if (active.current.get(config.id)?.controller === controller) active.current.delete(config.id);
        if (mounted.current) setRevision(value => value + 1);
      });
    };
    let nextDue = Infinity;
    const now = Date.now();
    for (const config of customState.configs) {
      const minutes = config.refreshMinutes ?? 0;
      if (!minutes || !REFRESH_MINUTES.some(option => option === minutes) || active.current.has(config.id)) continue;
      const previous = Date.parse(config.lastAttemptedAt ?? config.addedAt ?? '') || 0;
      const due = previous + minutes * 60_000;
      if (due <= now) {
        if (active.current.size < 4) start(config);
      }
      else nextDue = Math.min(nextDue, due);
    }
    if (Number.isFinite(nextDue)) timer = window.setTimeout(() => setRevision(value => value + 1), Math.max(0, nextDue - now));
    return () => { clearTimeout(timer); };
  }, [customState, revision, setCustomState, companionAvailable]);
  return syncFailed;
}
