import { resolveAndParseFeed } from '../companion.mjs';
import {
  enrichSnapshot,
  isLlmEnabled,
  parseLlmMode,
  parseLocalesOption,
  parseSkipSourcesOption,
  parseThinkingMode,
} from '../enrich-llm.mjs';

const MAX_CONCURRENCY = 4;

function clampInt(value, fallback, min, max) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

async function runWithConcurrency(items, concurrency, worker) {
  let cursor = 0;
  const results = new Array(items.length);
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

export function createSelfhostScheduler({
  db,
  resolveFeed = resolveAndParseFeed,
  enrichSnapshotFn = enrichSnapshot,
  env = process.env,
  logger = console,
  clock = Date.now,
} = {}) {
  const inFlight = new Set();
  let timer = null;
  let ticking = false;

  async function maybeEnrichNewItems(newIds) {
    if (!newIds.length) return 0;
    const enabled = isLlmEnabled(env.LLM_ENABLED);
    const apiKey = (env.LLM_API_KEY || '').trim();
    if (!enabled || !apiKey) return 0;

    const events = db.getItemsByIds(newIds);
    if (!events.length) return 0;
    const neededSourceIds = new Set(events.map(event => event.sourceId));
    const counts = new Map();
    for (const event of events) counts.set(event.sourceId, (counts.get(event.sourceId) ?? 0) + 1);
    const sources = db.listSources()
      .filter(src => neededSourceIds.has(src.id))
      .map(src => ({
        id: src.id,
        name: src.name,
        url: src.url,
        policyUrl: src.config?.policyUrl || src.url,
        rights: src.config?.rights || `自托管订阅信源 (${src.url})`,
        status: src.status === 'error' ? 'error' : 'ok',
        fetchedAt: src.lastFetchedAt || src.createdAt,
        count: counts.get(src.id) ?? 0,
        error: src.status === 'error' ? (src.lastError || '刷新失败') : null,
      }));
    const llmMode = parseLlmMode(env.LLM_MODE);
    const maxTokensDefault = llmMode === 'translate' ? 1400 : 600;
    const result = await enrichSnapshotFn({
      snapshot: {
        schemaVersion: 1,
        generatedAt: new Date(clock()).toISOString(),
        sources,
        events,
      },
      cache: null,
      apiKey,
      baseUrl: (env.LLM_BASE_URL || 'https://api.openai.com/v1').trim() || 'https://api.openai.com/v1',
      model: (env.LLM_MODEL || 'gpt-4o-mini').trim() || 'gpt-4o-mini',
      mode: llmMode,
      maxItems: clampInt(env.LLM_MAX_ITEMS, 25, 1, 100),
      concurrency: clampInt(env.LLM_CONCURRENCY, 3, 1, 6),
      timeoutMs: clampInt(env.LLM_TIMEOUT_MS, 25_000, 1_000, 120_000),
      maxTokens: clampInt(env.LLM_MAX_TOKENS, maxTokensDefault, 0, 8192),
      thinkingMode: parseThinkingMode(env.LLM_THINKING),
      locales: parseLocalesOption(env.LLM_LOCALES, llmMode),
      skipSources: parseSkipSourcesOption(env.LLM_SKIP_SOURCES),
      failCooldownHours: clampInt(env.LLM_FAIL_COOLDOWN_HOURS, 24, 0, 168),
    });
    if (result?.stats?.enriched > 0 && Array.isArray(result.snapshot?.events)) {
      const enrichedAt = new Date(clock()).toISOString();
      const changedEvents = result.snapshot.events.filter(ev => ev.i18n || ev.summaryMode === 'ai');
      return db.applyEnrichedEvents(changedEvents, enrichedAt);
    }
    return 0;
  }

  async function refreshSources({ sourceId, trigger = 'manual' } = {}) {
    const startedAt = new Date(clock()).toISOString();
    const now = clock();
    const allSources = db.listSources();
    let targets;
    if (sourceId) {
      targets = allSources.filter(src => src.id === sourceId && src.enabled);
    } else if (trigger === 'schedule') {
      targets = allSources.filter(src => {
        if (!src.enabled || !src.refreshMinutes || src.refreshMinutes <= 0) return false;
        const lastAttempt = src.lastAttemptedAt ? Date.parse(src.lastAttemptedAt) : 0;
        if (!Number.isFinite(lastAttempt) || lastAttempt <= 0) return true;
        return now - lastAttempt >= src.refreshMinutes * 60_000;
      });
    } else {
      targets = allSources.filter(src => src.enabled);
    }

    targets = targets.filter(src => !inFlight.has(src.id));
    if (!targets.length) {
      return { okCount: 0, failCount: 0, newItems: 0, enrichedItems: 0, attemptedAt: startedAt, skipped: true };
    }

    for (const src of targets) inFlight.add(src.id);
    let okCount = 0;
    let failCount = 0;
    const newIds = [];
    const summary = [];

    try {
      await runWithConcurrency(targets, MAX_CONCURRENCY, async src => {
        const attemptAt = new Date(clock()).toISOString();
        try {
          const result = await resolveFeed({
            id: src.id,
            name: src.name,
            url: src.url,
            format: src.config?.format || 'auto',
            theme: src.config?.theme || 'earth',
            tags: src.config?.tags || [],
            tag: src.config?.tag || '',
            maxEvents: src.config?.maxEvents || 15,
            publisherLocation: src.config?.publisherLocation,
          });
          if (!db.getSource(src.id)) {
            summary.push({ id: src.id, status: 'deleted' });
            return;
          }
          const fetchedAt = typeof result?.source?.fetchedAt === 'string' && Number.isFinite(Date.parse(result.source.fetchedAt))
            ? result.source.fetchedAt
            : attemptAt;
          const upserted = db.upsertItems(src.id, result.events, fetchedAt, result.source);
          okCount++;
          newIds.push(...upserted.newIds);
          summary.push({ id: src.id, status: 'ok', count: upserted.total, newCount: upserted.newIds.length });
        } catch (error) {
          failCount++;
          const message = error instanceof Error ? error.message : String(error);
          if (db.getSource(src.id)) {
            db.recordSourceError(src.id, attemptAt, message);
          }
          summary.push({ id: src.id, status: 'error', error: message.slice(0, 200) });
        }
      });
    } finally {
      for (const src of targets) inFlight.delete(src.id);
    }

    let enrichedItems = 0;
    if (newIds.length > 0) {
      try {
        enrichedItems = await maybeEnrichNewItems(newIds);
      } catch (error) {
        logger.warn?.(`[selfhost] LLM 增量增强失败，已保留原始条目：${error instanceof Error ? error.message : String(error)}`);
      }
    }

    const finishedAt = new Date(clock()).toISOString();
    db.recordRefreshRun({
      trigger,
      startedAt,
      finishedAt,
      okCount,
      failCount,
      newItems: newIds.length,
      enrichedItems,
      summary,
    });
    return { okCount, failCount, newItems: newIds.length, enrichedItems, attemptedAt: finishedAt, summary };
  }

  function start(tickSec = 30) {
    if (timer) return;
    const intervalMs = Math.max(5, Number(tickSec) || 30) * 1000;
    timer = setInterval(() => {
      if (ticking) return;
      ticking = true;
      void refreshSources({ trigger: 'schedule' })
        .catch(error => logger.warn?.(`[selfhost] 定时刷新异常：${error instanceof Error ? error.message : String(error)}`))
        .finally(() => { ticking = false; });
    }, intervalMs);
    timer.unref?.();
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return { refreshSources, start, stop };
}
