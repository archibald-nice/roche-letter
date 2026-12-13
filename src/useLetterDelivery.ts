import { useEffect, useMemo, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { catalog, fetchCatalogFeed } from './catalog';
import type { CatalogPreview } from './catalog';
import { canonicalizeFeedUrl } from './customFeeds';
import type { CustomFeedState } from './customFeeds';
import type { Snapshot } from './domain';
import { discoveryDue, discoverySignals, reconcileLetters } from './letters';
import type { LetterState } from './letters';

export interface LetterDelivery { preview: CatalogPreview | null; discovering: boolean }

export function useLetterDelivery(mail: LetterState, setMail: Dispatch<SetStateAction<LetterState>>, snapshot: Snapshot,
  custom: CustomFeedState, stars: ReadonlySet<string>, companion: boolean | null) {
  const [preview, setPreview] = useState<CatalogPreview | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [wake, setWake] = useState(0);
  const pool = useMemo(() => custom.events.length ? { ...snapshot, events: [...snapshot.events, ...custom.events] } : snapshot, [snapshot, custom.events]);
  const configs = custom.configs;
  useEffect(() => {
    if (mail.watches.length) setMail(current => reconcileLetters(current, pool, configs, stars, Date.now(), 'pending'));
  }, [mail.watches, mail.letters, pool, configs, stars, setMail]);

  useEffect(() => {
    setDiscovering(false);
    if (!mail.enabled || companion === null) return;
    const now = Date.now();
    const retry = () => setWake(value => value + 1);
    if (!discoveryDue(mail, now)) {
      const delay = Date.parse(mail.lastDiscoveryAt!) + 86400000 - now;
      const timer = window.setTimeout(retry, Math.min(delay + 1, 86400000));
      return () => clearTimeout(timer);
    }
    const signals = discoverySignals(mail, pool, configs, stars);
    if (!signals.length) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function deliver() {
      let result: CatalogPreview | null = null;
      if (navigator.onLine) {
        const excluded = new Set([...mail.muted, ...mail.discovered, ...mail.letters.map(item => item.event.sourceId),
          ...configs.map(item => item.id), ...pool.sources.map(item => item.id)]);
        const urls = new Set([...configs, ...pool.sources].map(item => canonicalizeFeedUrl(item.url)));
        const matches = catalog.filter(item => (item.direct || companion) && !excluded.has(item.id) && !urls.has(canonicalizeFeedUrl(item.url)))
          .map(item => ({ item, rank: signals.findIndex(term => item.theme === term || item.tags.some(tag => tag.toLowerCase() === term.toLowerCase())) }))
          .filter(match => match.rank >= 0).sort((a, b) => a.rank - b.rank);
        if (matches.length) setDiscovering(true);
        // Bound the number of public requests even when several publishers are unreachable.
        for (const { item } of matches.slice(0, 2)) {
          result = await fetchCatalogFeed(item, !!companion, signal);
          if (signal.aborted) return;
          if (result && Date.parse(result.events[0].publishedAt) <= Date.now()) break;
          result = null;
        }
      }
      if (signal.aborted) return;
      setPreview(result);
      setDiscovering(false);
      setMail(current => reconcileLetters(current, pool, configs, stars, Date.now(), result?.events[0]));
    }
    void deliver();
    window.addEventListener('online', retry);
    return () => { controller.abort(); window.removeEventListener('online', retry); };
  }, [mail, pool, configs, stars, companion, setMail, wake]);
  return { preview, discovering };
}
