import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateSnapshot } from '../src/domain.ts';
import { resolveEntityLocations } from '../src/entityResolver.ts';

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';
const DEFAULT_MAX_ITEMS = 24;
const DEFAULT_CONCURRENCY = 3;
const DEFAULT_TIMEOUT_MS = 25_000;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 2000;

const CJK_RE = /[\u3400-\u9fff]/;

const SYSTEM_PROMPT = [
  'You are a careful bilingual news-briefing editor for a verifiable public dispatch board.',
  'Summarize strictly from the provided fields (`title`, `titleOriginal`, `summary`, `sourceName`, `kind`, `publishedAt`, `facts`).',
  'NEVER invent numbers, causes, quotes, dates, changelog details, or locations absent from the input.',
  'If the input only provides a software version/date or announcement title without body details, write a concise 1-sentence factual Simplified Chinese notice stating the release/notice and directing readers to the official link, with `facts: []`.',
  'Return strict JSON only with shape: {"summary": string, "facts": string[], "entities": string[]}.',
  '- summary: concise objective Simplified Chinese brief (<= 160 chars).',
  '- facts: up to 3 concrete factual bullets present in the input (Simplified Chinese, each <= 100 chars; [] if none).',
  '- entities: up to 3 explicit named organizations/companies/agencies mentioned in the input (canonical names as written, [] if none).',
].join('\n');

function clipText(value, limit) {
  if (typeof value !== 'string') return '';
  const cleaned = value.replace(/\s+/g, ' ').trim();
  return cleaned.length > limit ? `${cleaned.slice(0, limit - 1).trimEnd()}…` : cleaned;
}

function clampInt(value, fallback, min, max) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function endpointForBaseUrl(baseUrl) {
  const clean = (baseUrl || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  return clean.endsWith('/chat/completions') ? clean : `${clean}/chat/completions`;
}

export function cacheKeyForEvent(event) {
  const hash = createHash('sha256');
  hash.update(String(event.id ?? ''));
  hash.update('\0');
  hash.update(String(event.title ?? ''));
  hash.update('\0');
  hash.update(String(event.summary ?? ''));
  hash.update('\0');
  hash.update(Array.isArray(event.facts) ? event.facts.join('\n') : '');
  return hash.digest('hex').slice(0, 24);
}

export function isEnrichableEvent(event) {
  if (!event || event.summaryMode === 'editorial' || event.summaryMode === 'ai') return false;
  const summary = typeof event.summary === 'string' ? event.summary.trim() : '';
  if (!summary) return true;
  if (event.summaryMode === 'metadata') return true;
  return !CJK_RE.test(summary);
}

export function parseModelJson(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  let candidate = rawText.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(candidate);
  if (fenced) candidate = fenced[1].trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  candidate = candidate.slice(start, end + 1);

  let parsed;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const summary = clipText(parsed.summary, 220);
  if (!summary) return null;

  const rawFacts = Array.isArray(parsed.facts) ? parsed.facts : [];
  const facts = [];
  for (const item of rawFacts) {
    const fact = clipText(item, 140);
    if (fact && !facts.includes(fact)) facts.push(fact);
    if (facts.length >= 3) break;
  }

  const rawEntities = Array.isArray(parsed.entities) ? parsed.entities : [];
  const entities = [];
  for (const item of rawEntities) {
    const entity = clipText(item, 80);
    if (entity && !entities.includes(entity)) entities.push(entity);
    if (entities.length >= 3) break;
  }

  return { summary, facts, entities };
}

function extractMessageContent(data) {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map(part => (typeof part?.text === 'string' ? part.text : ''))
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

function applyPayloadToEvent(event, payload) {
  const existingFacts = Array.isArray(event.facts) ? [...event.facts] : [];
  const mergedFacts = [...existingFacts];
  for (const fact of payload.facts ?? []) {
    if (mergedFacts.length >= 4) break;
    if (!mergedFacts.includes(fact)) mergedFacts.push(fact);
  }

  let locations = event.locations;
  if (
    Array.isArray(locations)
    && locations.length === 0
    && event.sourceId !== 'nasa'
    && Array.isArray(payload.entities)
    && payload.entities.length > 0
  ) {
    locations = resolveEntityLocations(payload.entities.join(' '), '');
  }

  return {
    ...event,
    summary: payload.summary,
    summaryMode: 'ai',
    facts: mergedFacts,
    locations,
  };
}

function normalizeCacheInput(cache) {
  const entries = cache && typeof cache === 'object' && !Array.isArray(cache) && cache.entries && typeof cache.entries === 'object'
    ? cache.entries
    : {};
  const next = {};
  const now = Date.now();
  const validRows = [];
  for (const [key, value] of Object.entries(entries)) {
    if (!value || typeof value !== 'object' || typeof value.summary !== 'string' || !value.summary.trim()) continue;
    const updatedMs = typeof value.updatedAt === 'string' ? Date.parse(value.updatedAt) : now;
    if (Number.isFinite(updatedMs) && now - updatedMs > CACHE_TTL_MS) continue;
    validRows.push([key, value, Number.isFinite(updatedMs) ? updatedMs : now]);
  }
  validRows.sort((a, b) => b[2] - a[2]);
  for (const [key, value] of validRows.slice(0, CACHE_MAX_ENTRIES)) {
    next[key] = {
      summary: clipText(value.summary, 220),
      facts: Array.isArray(value.facts) ? value.facts.map(f => clipText(f, 140)).filter(Boolean).slice(0, 3) : [],
      entities: Array.isArray(value.entities) ? value.entities.map(e => clipText(e, 80)).filter(Boolean).slice(0, 3) : [],
      updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : new Date().toISOString(),
    };
  }
  return next;
}

async function requestModelBrief(event, { apiKey, endpoint, model, timeoutMs, fetchImpl }) {
  const userPayload = {
    id: event.id,
    title: event.title,
    titleOriginal: event.titleOriginal,
    summary: clipText(event.summary, 600),
    kind: event.kind,
    publishedAt: event.publishedAt,
    sourceName: event.sources?.[0]?.name ?? event.sourceId,
    facts: (event.facts ?? []).slice(0, 4),
  };

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: JSON.stringify(userPayload) },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const data = await response.json();
  const parsed = parseModelJson(extractMessageContent(data));
  if (!parsed) throw new Error('Invalid model JSON payload');
  return parsed;
}

export async function enrichSnapshot({
  snapshot,
  cache = null,
  apiKey = '',
  baseUrl = DEFAULT_BASE_URL,
  model = DEFAULT_MODEL,
  maxItems = DEFAULT_MAX_ITEMS,
  concurrency = DEFAULT_CONCURRENCY,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = globalThis.fetch,
}) {
  const validatedInput = validateSnapshot(snapshot);
  const nextCacheEntries = normalizeCacheInput(cache);
  const stats = {
    total: validatedInput.events.length,
    eligible: 0,
    cacheHits: 0,
    enriched: 0,
    failed: 0,
    skipped: 0,
  };

  const nextEvents = [...validatedInput.events];
  const pendingIndices = [];

  for (let i = 0; i < nextEvents.length; i++) {
    const event = nextEvents[i];
    if (!isEnrichableEvent(event)) continue;
    stats.eligible++;
    const key = cacheKeyForEvent(event);
    const cached = nextCacheEntries[key];
    if (cached) {
      nextEvents[i] = applyPayloadToEvent(event, cached);
      stats.cacheHits++;
    } else {
      pendingIndices.push(i);
    }
  }

  const trimmedKey = String(apiKey ?? '').trim();
  const budget = trimmedKey ? clampInt(maxItems, DEFAULT_MAX_ITEMS, 1, 100) : 0;
  const toQuery = pendingIndices.slice(0, budget);
  stats.skipped = pendingIndices.length - toQuery.length;

  if (trimmedKey && toQuery.length > 0 && typeof fetchImpl === 'function') {
    const endpoint = endpointForBaseUrl(baseUrl);
    const workers = clampInt(concurrency, DEFAULT_CONCURRENCY, 1, 6);
    let cursor = 0;

    async function worker() {
      for (;;) {
        const slot = cursor++;
        if (slot >= toQuery.length) break;
        const eventIndex = toQuery[slot];
        const event = nextEvents[eventIndex];
        try {
          const parsed = await requestModelBrief(event, {
            apiKey: trimmedKey,
            endpoint,
            model: (model || DEFAULT_MODEL).trim(),
            timeoutMs,
            fetchImpl,
          });
          nextEvents[eventIndex] = applyPayloadToEvent(event, parsed);
          nextCacheEntries[cacheKeyForEvent(event)] = {
            ...parsed,
            updatedAt: new Date().toISOString(),
          };
          stats.enriched++;
        } catch {
          stats.failed++;
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(workers, toQuery.length) }, () => worker()));
  }

  const nextSnapshot = validateSnapshot({
    ...validatedInput,
    events: nextEvents,
  });

  return {
    snapshot: nextSnapshot,
    cache: {
      schemaVersion: 1,
      entries: nextCacheEntries,
    },
    stats,
  };
}

async function writeJsonAtomic(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(tempPath, filePath);
}

function parseCliArgs(argv) {
  let snapshotPath = 'src/data/snapshot.json';
  let cachePath = '.cache/llm-enrich.json';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--snapshot' && argv[i + 1]) snapshotPath = argv[++i];
    else if (argv[i] === '--cache' && argv[i + 1]) cachePath = argv[++i];
  }
  return {
    snapshotPath: path.resolve(snapshotPath),
    cachePath: path.resolve(cachePath),
  };
}

async function main() {
  const apiKey = (process.env.LLM_API_KEY || '').trim();
  if (!apiKey) {
    console.log('[enrich:llm] skipped: LLM_API_KEY not set');
    return;
  }

  const { snapshotPath, cachePath } = parseCliArgs(process.argv.slice(2));
  const snapshot = JSON.parse(await readFile(snapshotPath, 'utf8'));

  let cache = null;
  try {
    cache = JSON.parse(await readFile(cachePath, 'utf8'));
  } catch {
    cache = null;
  }

  const baseUrl = (process.env.LLM_BASE_URL || DEFAULT_BASE_URL).trim() || DEFAULT_BASE_URL;
  const model = (process.env.LLM_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const maxItems = clampInt(process.env.LLM_MAX_ITEMS, DEFAULT_MAX_ITEMS, 1, 100);
  const concurrency = clampInt(process.env.LLM_CONCURRENCY, DEFAULT_CONCURRENCY, 1, 6);

  const result = await enrichSnapshot({
    snapshot,
    cache,
    apiKey,
    baseUrl,
    model,
    maxItems,
    concurrency,
  });

  await writeJsonAtomic(cachePath, result.cache);
  if (result.stats.enriched > 0 || result.stats.cacheHits > 0) {
    await writeJsonAtomic(snapshotPath, result.snapshot);
  }

  const { total, eligible, cacheHits, enriched, failed, skipped } = result.stats;
  console.log(
    `[enrich:llm] model=${model} total=${total} eligible=${eligible} cacheHits=${cacheHits} enriched=${enriched} failed=${failed} skipped=${skipped}`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
