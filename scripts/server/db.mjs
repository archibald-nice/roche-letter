import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { validateSnapshot } from '../../src/domain.ts';
import { canonicalizeUrl } from '../adapters.mjs';

const SCHEMA_VERSION = 1;
const MAX_SOURCES = 50;
const MAX_SNAPSHOT_EVENTS = 1500;
const MAX_REFRESH_RUNS = 200;
const VALID_THEMES = new Set(['earth', 'economy', 'ai', 'space', 'security']);
const VALID_FORMATS = new Set(['auto', 'feed', 'json-feed', 'geojson', 'eonet', 'gdacs']);
const PUBLIC_STATE_KEYS = new Set(['reading', 'arrivals', 'letters', 'prefs']);

const READ_LIMIT = 2000;
const STAR_LIMIT = 1000;
const SEEN_LIMIT = 3000;
const LETTER_LIMIT = 200;
const WATCH_LIMIT = 100;
const LIST_LIMIT = 1000;
const INTEREST_LIMIT = 100;

function nowIso() {
  return new Date().toISOString();
}

function clampInt(value, fallback, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function recentUnique(ids, limit) {
  if (!Array.isArray(ids)) return [];
  const out = [];
  const seen = new Set();
  for (const id of ids) {
    if (typeof id !== 'string' || !id || id.length > 256 || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}

function normalizeTags(raw) {
  const values = [];
  if (Array.isArray(raw.tags)) values.push(...raw.tags);
  else if (typeof raw.tag === 'string') values.push(...raw.tag.split(/[,，]/));
  const out = [];
  const seen = new Set();
  for (const item of values) {
    if (typeof item !== 'string') continue;
    const tag = item.trim().slice(0, 32);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= 12) break;
  }
  return out;
}

function normalizePublisherLocation(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 120) : '';
  const lat = Number(raw.lat);
  const lon = Number(raw.lon);
  if (!label || !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) {
    return undefined;
  }
  return { label, lat, lon };
}

function normalizeSourceConfig(raw, existing = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('信源配置必须是对象。');
  }
  const urlRaw = typeof raw.url === 'string' ? raw.url.trim() : existing?.url;
  const url = typeof urlRaw === 'string' ? canonicalizeUrl(urlRaw) : null;
  if (!url) throw new Error('信源地址必须是有效的 HTTPS URL。');
  const host = new URL(url).hostname;
  const idRaw = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : existing?.id || `custom-${host}`;
  const id = idRaw.slice(0, 48);
  if (!id) throw new Error('信源 ID 不能为空。');
  const name = (typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : existing?.name || host).slice(0, 120);
  const theme = VALID_THEMES.has(raw.theme) ? raw.theme : existing?.config?.theme && VALID_THEMES.has(existing.config.theme) ? existing.config.theme : 'earth';
  const format = VALID_FORMATS.has(raw.format) ? raw.format : existing?.config?.format && VALID_FORMATS.has(existing.config.format) ? existing.config.format : 'auto';
  const tags = raw.tags !== undefined || raw.tag !== undefined
    ? normalizeTags(raw)
    : Array.isArray(existing?.config?.tags) ? existing.config.tags : [];
  const refreshMinutes = raw.refreshMinutes !== undefined
    ? clampInt(raw.refreshMinutes, 60, 0, 1440)
    : existing?.refreshMinutes ?? 60;
  const maxEvents = raw.maxEvents !== undefined
    ? clampInt(raw.maxEvents, 15, 1, 40)
    : existing?.config?.maxEvents ?? 15;
  const watchOnly = raw.watchOnly !== undefined ? Boolean(raw.watchOnly) : Boolean(existing?.config?.watchOnly);
  const publisherLocation = raw.publisherLocation !== undefined
    ? normalizePublisherLocation(raw.publisherLocation)
    : normalizePublisherLocation(existing?.config?.publisherLocation);
  const policyUrl = typeof raw.policyUrl === 'string' && canonicalizeUrl(raw.policyUrl)
    ? canonicalizeUrl(raw.policyUrl)
    : existing?.config?.policyUrl || url;
  const rights = typeof raw.rights === 'string' && raw.rights.trim()
    ? raw.rights.trim().slice(0, 500)
    : existing?.config?.rights || `自托管订阅信源 (${url})。对外分发前请另行核实来源使用条款。`;
  const kind = typeof raw.kind === 'string' && raw.kind.trim()
    ? raw.kind.trim().slice(0, 48)
    : existing?.config?.kind || tags[0] || '自定义信源';

  const config = {
    id,
    name,
    url,
    format,
    theme,
    tag: tags[0] ?? '',
    ...(tags.length ? { tags } : {}),
    refreshMinutes,
    maxEvents,
    ...(watchOnly ? { watchOnly: true } : {}),
    ...(publisherLocation ? { publisherLocation } : {}),
    policyUrl,
    rights,
    kind,
  };
  return config;
}

function safeJsonParse(raw, fallback) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function rowToSource(row) {
  if (!row) return null;
  const parsed = safeJsonParse(row.config_json, {});
  const config = {
    ...parsed,
    id: row.id,
    name: row.name,
    url: row.url,
    refreshMinutes: row.refresh_minutes,
    ...(row.last_attempted_at ? { lastAttemptedAt: row.last_attempted_at } : {}),
    ...(row.last_error ? { lastError: row.last_error } : {}),
  };
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    config,
    enabled: row.enabled === 1,
    refreshMinutes: row.refresh_minutes,
    status: row.status === 'error' ? 'error' : row.status === 'ok' ? 'ok' : 'idle',
    lastFetchedAt: row.last_fetched_at ?? null,
    lastAttemptedAt: row.last_attempted_at ?? null,
    lastError: row.last_error ?? null,
    itemCount: Number(row.item_count) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mergeUserState(key, current, incoming) {
  const cur = current && typeof current === 'object' && !Array.isArray(current) ? current : {};
  const inc = incoming && typeof incoming === 'object' && !Array.isArray(incoming) ? incoming : {};
  if (key === 'reading') {
    return {
      readIds: recentUnique([...(Array.isArray(inc.readIds) ? inc.readIds : []), ...(Array.isArray(cur.readIds) ? cur.readIds : [])], READ_LIMIT),
      starredIds: recentUnique([...(Array.isArray(inc.starredIds) ? inc.starredIds : []), ...(Array.isArray(cur.starredIds) ? cur.starredIds : [])], STAR_LIMIT),
    };
  }
  if (key === 'arrivals') {
    const seenIds = recentUnique([...(Array.isArray(inc.seenIds) ? inc.seenIds : []), ...(Array.isArray(cur.seenIds) ? cur.seenIds : [])], SEEN_LIMIT);
    const curCleared = typeof cur.lastClearedAt === 'string' && Number.isFinite(Date.parse(cur.lastClearedAt)) ? cur.lastClearedAt : undefined;
    const incCleared = typeof inc.lastClearedAt === 'string' && Number.isFinite(Date.parse(inc.lastClearedAt)) ? inc.lastClearedAt : undefined;
    const lastClearedAt = curCleared && incCleared
      ? (Date.parse(incCleared) >= Date.parse(curCleared) ? incCleared : curCleared)
      : (incCleared ?? curCleared);
    return lastClearedAt ? { seenIds, lastClearedAt } : { seenIds };
  }
  if (key === 'letters') {
    const watchMap = new Map();
    for (const w of Array.isArray(cur.watches) ? cur.watches : []) {
      if (w && typeof w.id === 'string' && w.id) watchMap.set(w.id, w);
    }
    for (const w of Array.isArray(inc.watches) ? inc.watches : []) {
      if (w && typeof w.id === 'string' && w.id) watchMap.set(w.id, w);
    }
    const letterMap = new Map();
    for (const l of Array.isArray(cur.letters) ? cur.letters : []) {
      if (l && typeof l.id === 'string' && l.id) letterMap.set(l.id, l);
    }
    for (const l of Array.isArray(inc.letters) ? inc.letters : []) {
      if (l && typeof l.id === 'string' && l.id) {
        const prev = letterMap.get(l.id);
        letterMap.set(l.id, prev ? { ...l, read: Boolean(prev.read || l.read) } : l);
      }
    }
    const letters = [...letterMap.values()]
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
      .slice(0, LETTER_LIMIT);
    const merged = {
      ...cur,
      ...inc,
      enabled: Boolean(cur.enabled || inc.enabled),
      interests: recentUnique([...(Array.isArray(inc.interests) ? inc.interests : []), ...(Array.isArray(cur.interests) ? cur.interests : [])], INTEREST_LIMIT),
      muted: recentUnique([...(Array.isArray(inc.muted) ? inc.muted : []), ...(Array.isArray(cur.muted) ? cur.muted : [])], LIST_LIMIT),
      discovered: recentUnique([...(Array.isArray(inc.discovered) ? inc.discovered : []), ...(Array.isArray(cur.discovered) ? cur.discovered : [])], LIST_LIMIT),
      watches: [...watchMap.values()].slice(0, WATCH_LIMIT),
      letters,
    };
    return merged;
  }
  return { ...cur, ...inc };
}

function runInTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw error;
  }
}

export function openRocheDb(dbPath = ':memory:') {
  if (dbPath !== ':memory:') {
    mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set(
    db.prepare('SELECT version FROM schema_migrations').all().map(row => Number(row.version)),
  );
  if (!applied.has(1)) {
    runInTransaction(db, () => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS sources (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          url TEXT NOT NULL UNIQUE,
          config_json TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          refresh_minutes INTEGER NOT NULL DEFAULT 60,
          status TEXT NOT NULL DEFAULT 'idle',
          last_fetched_at TEXT,
          last_attempted_at TEXT,
          last_error TEXT,
          item_count INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS items (
          id TEXT PRIMARY KEY,
          source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
          canonical_url TEXT,
          theme TEXT NOT NULL,
          published_at TEXT NOT NULL,
          fetched_at TEXT NOT NULL,
          title TEXT NOT NULL,
          title_original TEXT NOT NULL,
          summary TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          llm_enriched_at TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_items_published ON items(published_at DESC);
        CREATE INDEX IF NOT EXISTS idx_items_source_pub ON items(source_id, published_at DESC);
        CREATE INDEX IF NOT EXISTS idx_items_unenriched ON items(llm_enriched_at);

        CREATE TABLE IF NOT EXISTS user_state (
          key TEXT PRIMARY KEY,
          version INTEGER NOT NULL DEFAULT 1,
          data_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS refresh_runs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          trigger TEXT NOT NULL,
          started_at TEXT NOT NULL,
          finished_at TEXT,
          ok_count INTEGER NOT NULL DEFAULT 0,
          fail_count INTEGER NOT NULL DEFAULT 0,
          new_items INTEGER NOT NULL DEFAULT 0,
          enriched_items INTEGER NOT NULL DEFAULT 0,
          summary_json TEXT
        );
      `);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(SCHEMA_VERSION, nowIso());
    });
  }

  function getSourceRow(id) {
    return db.prepare('SELECT * FROM sources WHERE id = ?').get(id);
  }

  function listSources() {
    return db.prepare('SELECT * FROM sources ORDER BY created_at ASC, id ASC').all().map(rowToSource);
  }

  function getSource(id) {
    return rowToSource(getSourceRow(id));
  }

  function getInternalSecret(key) {
    const row = db.prepare('SELECT data_json FROM user_state WHERE key = ?').get(key);
    if (!row) return null;
    const parsed = safeJsonParse(row.data_json, null);
    return typeof parsed === 'string' ? parsed : null;
  }

  function ensureInternalSecret(key) {
    const existing = getInternalSecret(key);
    if (existing) return existing;
    const secret = randomBytes(32).toString('hex');
    const now = nowIso();
    db.prepare(`
      INSERT OR IGNORE INTO user_state (key, version, data_json, updated_at)
      VALUES (?, 1, ?, ?)
    `).run(key, JSON.stringify(secret), now);
    return getInternalSecret(key) ?? secret;
  }

  function upsertItemsInner(sourceId, events, fetchedAt, sourceMeta) {
    const sourceRow = getSourceRow(sourceId);
    if (!sourceRow) throw new Error(`未找到信源：${sourceId}`);
    const existingStmt = db.prepare('SELECT payload_json, llm_enriched_at FROM items WHERE id = ?');
    const upsertStmt = db.prepare(`
      INSERT INTO items (
        id, source_id, canonical_url, theme, published_at, fetched_at,
        title, title_original, summary, payload_json, llm_enriched_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        source_id = excluded.source_id,
        canonical_url = excluded.canonical_url,
        theme = excluded.theme,
        published_at = excluded.published_at,
        fetched_at = excluded.fetched_at,
        title = excluded.title,
        title_original = excluded.title_original,
        summary = excluded.summary,
        payload_json = excluded.payload_json,
        llm_enriched_at = excluded.llm_enriched_at
    `);
    const newIds = [];
    for (const rawEvent of Array.isArray(events) ? events : []) {
      if (!rawEvent || typeof rawEvent.id !== 'string' || !rawEvent.id) continue;
      let event = { ...rawEvent, sourceId };
      const existing = existingStmt.get(event.id);
      let llmEnrichedAt = null;
      if (!existing) {
        newIds.push(event.id);
      } else if (existing.llm_enriched_at) {
        const oldEvent = safeJsonParse(existing.payload_json, null);
        if (oldEvent?.i18n && !event.i18n) {
          event = { ...event, i18n: oldEvent.i18n };
        }
        if (oldEvent?.summaryMode === 'ai' && event.summaryMode !== 'editorial') {
          event = {
            ...event,
            title: oldEvent.title ?? event.title,
            summary: oldEvent.summary ?? event.summary,
            facts: Array.isArray(oldEvent.facts) ? oldEvent.facts : event.facts,
            summaryMode: 'ai',
          };
        }
        llmEnrichedAt = existing.llm_enriched_at;
      }
      const canonicalUrl = event.sources?.[0]?.url ?? null;
      upsertStmt.run(
        event.id,
        sourceId,
        canonicalUrl,
        VALID_THEMES.has(event.theme) ? event.theme : 'earth',
        typeof event.publishedAt === 'string' && Number.isFinite(Date.parse(event.publishedAt)) ? event.publishedAt : fetchedAt,
        fetchedAt,
        typeof event.title === 'string' ? event.title : '',
        typeof event.titleOriginal === 'string' ? event.titleOriginal : (typeof event.title === 'string' ? event.title : ''),
        typeof event.summary === 'string' ? event.summary : '',
        JSON.stringify(event),
        llmEnrichedAt,
      );
    }
    const countRow = db.prepare('SELECT COUNT(*) AS count FROM items WHERE source_id = ?').get(sourceId);
    const itemCount = Number(countRow?.count) || 0;
    const prevConfig = safeJsonParse(sourceRow.config_json, {});
    const mergedConfig = sourceMeta ? {
      ...prevConfig,
      ...(typeof sourceMeta.policyUrl === 'string' && canonicalizeUrl(sourceMeta.policyUrl) ? { policyUrl: canonicalizeUrl(sourceMeta.policyUrl) } : {}),
      ...(typeof sourceMeta.rights === 'string' && sourceMeta.rights.trim() ? { rights: sourceMeta.rights.trim().slice(0, 500) } : {}),
    } : prevConfig;
    db.prepare(`
      UPDATE sources
      SET config_json = ?, status = 'ok', last_fetched_at = ?, last_attempted_at = ?,
          last_error = NULL, item_count = ?, updated_at = ?
      WHERE id = ?
    `).run(JSON.stringify(mergedConfig), fetchedAt, fetchedAt, itemCount, fetchedAt, sourceId);
    return { total: Array.isArray(events) ? events.length : 0, itemCount, newIds };
  }

  function upsertItems(sourceId, events, fetchedAt = nowIso(), sourceMeta = undefined) {
    return runInTransaction(db, () => upsertItemsInner(sourceId, events, fetchedAt, sourceMeta));
  }

  function upsertSource(rawConfig, initialResult = undefined) {
    return runInTransaction(db, () => {
      const existingById = typeof rawConfig?.id === 'string' && rawConfig.id.trim()
        ? rowToSource(getSourceRow(rawConfig.id.trim().slice(0, 48)))
        : null;
      const canonical = typeof rawConfig?.url === 'string' ? canonicalizeUrl(rawConfig.url.trim()) : null;
      const existingByUrl = !existingById && canonical
        ? rowToSource(db.prepare('SELECT * FROM sources WHERE url = ?').get(canonical))
        : null;
      const existing = existingById ?? existingByUrl;
      if (!existing) {
        const total = Number(db.prepare('SELECT COUNT(*) AS count FROM sources').get()?.count) || 0;
        if (total >= MAX_SOURCES) {
          throw new Error(`最多支持 ${MAX_SOURCES} 个信源。`);
        }
      }
      const config = normalizeSourceConfig({ ...rawConfig, ...(existing && !rawConfig?.id ? { id: existing.id } : {}) }, existing);
      const duplicateUrl = db.prepare('SELECT id FROM sources WHERE url = ? AND id != ?').get(config.url, config.id);
      if (duplicateUrl) {
        throw new Error(`信源地址已存在（${duplicateUrl.id}）。`);
      }
      const now = nowIso();
      if (existing) {
        db.prepare(`
          UPDATE sources
          SET name = ?, url = ?, config_json = ?, refresh_minutes = ?, updated_at = ?
          WHERE id = ?
        `).run(config.name, config.url, JSON.stringify(config), config.refreshMinutes, now, config.id);
      } else {
        db.prepare(`
          INSERT INTO sources (
            id, name, url, config_json, enabled, refresh_minutes, status,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, 1, ?, 'idle', ?, ?)
        `).run(config.id, config.name, config.url, JSON.stringify(config), config.refreshMinutes, now, now);
      }
      if (initialResult && Array.isArray(initialResult.events)) {
        const fetchedAt = typeof initialResult.source?.fetchedAt === 'string' && Number.isFinite(Date.parse(initialResult.source.fetchedAt))
          ? initialResult.source.fetchedAt
          : now;
        upsertItemsInner(config.id, initialResult.events, fetchedAt, initialResult.source);
      }
      return getSource(config.id);
    });
  }

  function patchSource(id, patch) {
    return runInTransaction(db, () => {
      const existing = getSource(id);
      if (!existing) return null;
      const enabled = patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : (existing.enabled ? 1 : 0);
      const mergedRaw = {
        ...existing.config,
        ...(patch.config && typeof patch.config === 'object' ? patch.config : {}),
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.refreshMinutes !== undefined ? { refreshMinutes: patch.refreshMinutes } : {}),
        ...(patch.theme !== undefined ? { theme: patch.theme } : {}),
        ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
        ...(patch.tag !== undefined ? { tag: patch.tag } : {}),
        ...(patch.watchOnly !== undefined ? { watchOnly: patch.watchOnly } : {}),
        ...(patch.maxEvents !== undefined ? { maxEvents: patch.maxEvents } : {}),
        ...(patch.publisherLocation !== undefined ? { publisherLocation: patch.publisherLocation } : {}),
        id: existing.id,
        url: existing.url,
      };
      const config = normalizeSourceConfig(mergedRaw, existing);
      const now = nowIso();
      db.prepare(`
        UPDATE sources
        SET name = ?, config_json = ?, enabled = ?, refresh_minutes = ?, updated_at = ?
        WHERE id = ?
      `).run(config.name, JSON.stringify(config), enabled, config.refreshMinutes, now, existing.id);
      return getSource(existing.id);
    });
  }

  function deleteSource(id) {
    const info = db.prepare('DELETE FROM sources WHERE id = ?').run(id);
    return Number(info.changes) > 0;
  }

  function recordSourceError(sourceId, attemptedAt = nowIso(), errorMessage = 'Refresh failed') {
    const existing = getSourceRow(sourceId);
    if (!existing) return;
    const message = String(errorMessage || 'Refresh failed').slice(0, 600);
    db.prepare(`
      UPDATE sources
      SET status = 'error', last_attempted_at = ?, last_error = ?, updated_at = ?
      WHERE id = ?
    `).run(attemptedAt, message, attemptedAt, sourceId);
  }

  function getUnenrichedItems(limit = 50) {
    const capped = clampInt(limit, 50, 1, 200);
    return db.prepare(`
      SELECT payload_json FROM items
      WHERE llm_enriched_at IS NULL
      ORDER BY published_at DESC
      LIMIT ?
    `).all(capped).map(row => safeJsonParse(row.payload_json, null)).filter(Boolean);
  }

  function getItemsByIds(ids) {
    if (!Array.isArray(ids) || !ids.length) return [];
    const out = [];
    const stmt = db.prepare('SELECT payload_json FROM items WHERE id = ?');
    for (const id of ids) {
      const row = stmt.get(id);
      if (row) {
        const parsed = safeJsonParse(row.payload_json, null);
        if (parsed) out.push(parsed);
      }
    }
    return out;
  }

  function applyEnrichedEvents(events, enrichedAt = nowIso()) {
    if (!Array.isArray(events) || !events.length) return 0;
    return runInTransaction(db, () => {
      const stmt = db.prepare(`
        UPDATE items
        SET title = ?, summary = ?, payload_json = ?, llm_enriched_at = ?
        WHERE id = ?
      `);
      let updated = 0;
      for (const event of events) {
        if (!event?.id) continue;
        const info = stmt.run(
          typeof event.title === 'string' ? event.title : '',
          typeof event.summary === 'string' ? event.summary : '',
          JSON.stringify(event),
          enrichedAt,
          event.id,
        );
        updated += Number(info.changes) > 0 ? 1 : 0;
      }
      return updated;
    });
  }

  function getSnapshot({ limit = MAX_SNAPSHOT_EVENTS, maxSources = MAX_SOURCES } = {}) {
    const cappedLimit = clampInt(limit, MAX_SNAPSHOT_EVENTS, 1, MAX_SNAPSHOT_EVENTS);
    const cappedSources = clampInt(maxSources, MAX_SOURCES, 1, MAX_SOURCES);
    const sourceRows = db.prepare(`
      SELECT * FROM sources
      WHERE enabled = 1
      ORDER BY created_at ASC, id ASC
      LIMIT ?
    `).all(cappedSources);
    const enabledIds = sourceRows.map(row => row.id);
    const events = [];
    const counts = new Map();
    let latestTimestamp = null;

    if (enabledIds.length > 0) {
      const placeholders = enabledIds.map(() => '?').join(', ');
      const itemRows = db.prepare(`
        SELECT source_id, payload_json, fetched_at
        FROM items
        WHERE source_id IN (${placeholders})
        ORDER BY published_at DESC, fetched_at DESC
        LIMIT ?
      `).all(...enabledIds, cappedLimit);
      for (const row of itemRows) {
        const parsed = safeJsonParse(row.payload_json, null);
        if (!parsed) continue;
        events.push(parsed);
        counts.set(row.source_id, (counts.get(row.source_id) ?? 0) + 1);
        if (row.fetched_at && (!latestTimestamp || row.fetched_at > latestTimestamp)) {
          latestTimestamp = row.fetched_at;
        }
      }
    }

    const sources = sourceRows.map(row => {
      const parsedConfig = safeJsonParse(row.config_json, {});
      const policyUrl = typeof parsedConfig.policyUrl === 'string' && canonicalizeUrl(parsedConfig.policyUrl)
        ? canonicalizeUrl(parsedConfig.policyUrl)
        : row.url;
      const rights = typeof parsedConfig.rights === 'string' && parsedConfig.rights.trim()
        ? parsedConfig.rights.trim()
        : `自托管订阅信源 (${row.url})。对外分发前请另行核实来源使用条款。`;
      const fetchedAt = row.last_fetched_at || row.created_at;
      if (fetchedAt && (!latestTimestamp || fetchedAt > latestTimestamp)) {
        latestTimestamp = fetchedAt;
      }
      return {
        id: row.id,
        name: row.name,
        url: row.url,
        policyUrl,
        rights,
        status: row.status === 'error' ? 'error' : 'ok',
        fetchedAt,
        ...(row.last_attempted_at ? { attemptedAt: row.last_attempted_at } : {}),
        count: counts.get(row.id) ?? 0,
        error: row.status === 'error' ? (row.last_error || '刷新失败') : null,
      };
    });

    const latestRun = getLatestRefreshRun();
    const generatedAt = latestRun?.finishedAt || latestTimestamp || nowIso();
    return validateSnapshot({
      schemaVersion: 1,
      generatedAt,
      sources,
      events,
    });
  }

  function getPublicUserState() {
    const rows = db.prepare("SELECT key, version, data_json, updated_at FROM user_state WHERE key NOT LIKE '\\_%' ESCAPE '\\'").all();
    const out = {};
    for (const row of rows) {
      if (!PUBLIC_STATE_KEYS.has(row.key)) continue;
      out[row.key] = {
        version: Number(row.version) || 1,
        data: safeJsonParse(row.data_json, {}),
        updatedAt: row.updated_at,
      };
    }
    return out;
  }

  function putUserState(key, data, baseVersion = undefined) {
    if (!PUBLIC_STATE_KEYS.has(key)) {
      throw new Error(`不支持的状态键：${String(key)}`);
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('状态数据必须是 JSON 对象。');
    }
    return runInTransaction(db, () => {
      const current = db.prepare('SELECT version, data_json FROM user_state WHERE key = ?').get(key);
      const now = nowIso();
      if (!current) {
        db.prepare(`
          INSERT INTO user_state (key, version, data_json, updated_at)
          VALUES (?, 1, ?, ?)
        `).run(key, JSON.stringify(data), now);
        return { key, version: 1, data, merged: false, updatedAt: now };
      }
      const curVersion = Number(current.version) || 1;
      const expected = typeof baseVersion === 'number' && Number.isInteger(baseVersion) ? baseVersion : curVersion;
      if (expected === curVersion) {
        const nextVersion = curVersion + 1;
        db.prepare(`
          UPDATE user_state SET version = ?, data_json = ?, updated_at = ? WHERE key = ?
        `).run(nextVersion, JSON.stringify(data), now, key);
        return { key, version: nextVersion, data, merged: false, updatedAt: now };
      }
      const merged = mergeUserState(key, safeJsonParse(current.data_json, {}), data);
      const nextVersion = curVersion + 1;
      db.prepare(`
        UPDATE user_state SET version = ?, data_json = ?, updated_at = ? WHERE key = ?
      `).run(nextVersion, JSON.stringify(merged), now, key);
      return { key, version: nextVersion, data: merged, merged: true, updatedAt: now };
    });
  }

  function recordRefreshRun(run) {
    const startedAt = run.startedAt || nowIso();
    const finishedAt = run.finishedAt || nowIso();
    const trigger = ['schedule', 'manual', 'bootstrap'].includes(run.trigger) ? run.trigger : 'manual';
    const info = db.prepare(`
      INSERT INTO refresh_runs (
        trigger, started_at, finished_at, ok_count, fail_count, new_items, enriched_items, summary_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      trigger,
      startedAt,
      finishedAt,
      clampInt(run.okCount, 0, 0, 1000),
      clampInt(run.failCount, 0, 0, 1000),
      clampInt(run.newItems, 0, 0, 100_000),
      clampInt(run.enrichedItems, 0, 0, 100_000),
      run.summary ? JSON.stringify(run.summary) : null,
    );
    db.prepare(`
      DELETE FROM refresh_runs
      WHERE id NOT IN (
        SELECT id FROM refresh_runs ORDER BY id DESC LIMIT ?
      )
    `).run(MAX_REFRESH_RUNS);
    return Number(info.lastInsertRowid);
  }

  function getLatestRefreshRun() {
    const row = db.prepare('SELECT * FROM refresh_runs ORDER BY id DESC LIMIT 1').get();
    if (!row) return null;
    return {
      id: Number(row.id),
      trigger: row.trigger,
      startedAt: row.started_at,
      finishedAt: row.finished_at ?? null,
      okCount: Number(row.ok_count) || 0,
      failCount: Number(row.fail_count) || 0,
      newItems: Number(row.new_items) || 0,
      enrichedItems: Number(row.enriched_items) || 0,
      summary: row.summary_json ? safeJsonParse(row.summary_json, null) : null,
    };
  }

  function bootstrapCatalogIfEmpty(catalogPath) {
    if (!catalogPath) return 0;
    const count = Number(db.prepare('SELECT COUNT(*) AS count FROM sources').get()?.count) || 0;
    if (count > 0) return 0;
    const raw = JSON.parse(readFileSync(catalogPath, 'utf8'));
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.sources) ? raw.sources : [];
    let imported = 0;
    for (const entry of list.slice(0, MAX_SOURCES)) {
      if (!entry || typeof entry !== 'object') continue;
      upsertSource(entry);
      imported++;
    }
    return imported;
  }

  function close() {
    db.close();
  }

  return {
    dbPath,
    getInternalSecret,
    ensureInternalSecret,
    listSources,
    getSource,
    upsertSource,
    patchSource,
    deleteSource,
    upsertItems,
    recordSourceError,
    getUnenrichedItems,
    getItemsByIds,
    applyEnrichedEvents,
    getSnapshot,
    getPublicUserState,
    putUserState,
    recordRefreshRun,
    getLatestRefreshRun,
    bootstrapCatalogIfEmpty,
    close,
  };
}
