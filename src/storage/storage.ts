export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface StorageSchema<T> {
  key: string;
  version: number;
  maxBytes?: number;
  fallback: () => T;
  validate: (raw: unknown) => T;
  migrations?: Readonly<Record<number, (data: unknown) => unknown>>;
  trimForQuota?: (value: T) => T | null;
}

interface StorageEnvelope {
  __storageVersion: number;
  data: unknown;
}

const MAX_CORRUPT_BACKUP_CHARS = 256 * 1024;
const CORRUPT_SUFFIX = ':corrupt-backup';

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

function isEnvelope(value: unknown): value is StorageEnvelope {
  return Boolean(
    value
    && typeof value === 'object'
    && !Array.isArray(value)
    && typeof (value as StorageEnvelope).__storageVersion === 'number'
    && Object.hasOwn(value, 'data'),
  );
}

function backupCorruptRaw(storage: StorageLike, key: string, raw: string): void {
  if (!raw || raw.length > MAX_CORRUPT_BACKUP_CHARS) return;
  try {
    storage.setItem(`${key}${CORRUPT_SUFFIX}`, raw);
  } catch {
    // Best-effort backup; never crash read path.
  }
}

export function loadVersioned<T>(schema: StorageSchema<T>, storage: StorageLike | null = defaultStorage()): T {
  if (!storage) return schema.fallback();
  let raw: string | null = null;
  try {
    raw = storage.getItem(schema.key);
  } catch {
    return schema.fallback();
  }
  if (!raw) return schema.fallback();
  if (schema.maxBytes && raw.length > schema.maxBytes) {
    backupCorruptRaw(storage, schema.key, raw);
    return schema.fallback();
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    let version = 1;
    let payload: unknown = parsed;
    if (isEnvelope(parsed)) {
      version = parsed.__storageVersion;
      payload = parsed.data;
    }
    if (!Number.isInteger(version) || version < 1 || version > schema.version) {
      backupCorruptRaw(storage, schema.key, raw);
      return schema.fallback();
    }
    while (version < schema.version) {
      const migrate = schema.migrations?.[version];
      if (!migrate) break;
      payload = migrate(payload);
      version += 1;
    }
    return schema.validate(payload);
  } catch {
    backupCorruptRaw(storage, schema.key, raw);
    return schema.fallback();
  }
}

export function saveVersioned<T>(
  schema: StorageSchema<T>,
  value: T,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (!storage) return false;
  let current: T | null = schema.validate(value);
  const serialize = (item: T) => (
    schema.version === 1
      ? JSON.stringify(item)
      : JSON.stringify({ __storageVersion: schema.version, data: item } satisfies StorageEnvelope)
  );
  let attempts = 0;
  while (current !== null && attempts < 12) {
    attempts += 1;
    const raw = serialize(current);
    if (schema.maxBytes && raw.length > schema.maxBytes) {
      current = schema.trimForQuota ? schema.trimForQuota(current) : null;
      continue;
    }
    try {
      storage.setItem(schema.key, raw);
      return true;
    } catch {
      current = schema.trimForQuota ? schema.trimForQuota(current) : null;
    }
  }
  return false;
}

export function hasCorruptBackup(key: string, storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    return Boolean(storage.getItem(`${key}${CORRUPT_SUFFIX}`));
  } catch {
    return false;
  }
}

export interface PersonalBackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  reading: {
    readIds: string[];
    starredIds: string[];
    seenIds?: string[];
  };
  custom: {
    configs: unknown[];
  };
  letters: {
    enabled: boolean;
    interests: string[];
    muted: string[];
    watches: unknown[];
    discovered: string[];
  };
}

export function createPersonalBackup(input: {
  reading: { readIds: readonly string[]; starredIds: readonly string[]; seenIds?: readonly string[] };
  customConfigs: readonly unknown[];
  letters: {
    enabled: boolean;
    interests: readonly string[];
    muted: readonly string[];
    watches: readonly unknown[];
    discovered: readonly string[];
  };
  exportedAt?: string;
}): PersonalBackupPayload {
  const seenIds = input.reading.seenIds ? [...new Set(input.reading.seenIds)].slice(0, 3000) : undefined;
  return {
    schemaVersion: 1,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    reading: {
      readIds: [...new Set(input.reading.readIds)].slice(0, 2000),
      starredIds: [...new Set(input.reading.starredIds)].slice(0, 1000),
      ...(seenIds && seenIds.length ? { seenIds } : {}),
    },
    custom: {
      configs: [...input.customConfigs].slice(0, 50),
    },
    letters: {
      enabled: Boolean(input.letters.enabled),
      interests: [...new Set(input.letters.interests)].slice(0, 100),
      muted: [...new Set(input.letters.muted)].slice(0, 1000),
      watches: [...input.letters.watches].slice(0, 100),
      discovered: [...new Set(input.letters.discovered)].slice(0, 1000),
    },
  };
}

export function parsePersonalBackup(raw: string): PersonalBackupPayload {
  if (!raw || raw.length > 2 * 1024 * 1024) {
    throw new Error('Backup file is empty or exceeds 2 MiB limit.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Backup payload must be a JSON object.');
  }
  const obj = parsed as Partial<PersonalBackupPayload>;
  if (obj.schemaVersion !== 1 || typeof obj.exportedAt !== 'string' || !Number.isFinite(Date.parse(obj.exportedAt))) {
    throw new Error('Unsupported backup schema version or timestamp.');
  }
  const readIds = Array.isArray(obj.reading?.readIds)
    ? obj.reading.readIds.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 256)
    : [];
  const starredIds = Array.isArray(obj.reading?.starredIds)
    ? obj.reading.starredIds.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 256)
    : [];
  const seenIds = Array.isArray(obj.reading?.seenIds)
    ? obj.reading.seenIds.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 256)
    : undefined;
  const configs = Array.isArray(obj.custom?.configs) ? obj.custom.configs.slice(0, 50) : [];
  const interests = Array.isArray(obj.letters?.interests)
    ? obj.letters.interests.filter((s): s is string => typeof s === 'string' && s.trim().length > 0 && s.length <= 256)
    : [];
  const muted = Array.isArray(obj.letters?.muted)
    ? obj.letters.muted.filter((s): s is string => typeof s === 'string' && s.trim().length > 0 && s.length <= 256)
    : [];
  const watches = Array.isArray(obj.letters?.watches) ? obj.letters.watches.slice(0, 100) : [];
  const discovered = Array.isArray(obj.letters?.discovered)
    ? obj.letters.discovered.filter((s): s is string => typeof s === 'string' && s.trim().length > 0 && s.length <= 256)
    : [];

  return {
    schemaVersion: 1,
    exportedAt: obj.exportedAt,
    reading: {
      readIds: [...new Set(readIds)].slice(0, 2000),
      starredIds: [...new Set(starredIds)].slice(0, 1000),
      ...(seenIds && seenIds.length ? { seenIds: [...new Set(seenIds)].slice(0, 3000) } : {}),
    },
    custom: { configs },
    letters: {
      enabled: obj.letters?.enabled === true,
      interests: [...new Set(interests)].slice(0, 100),
      muted: [...new Set(muted)].slice(0, 1000),
      watches,
      discovered: [...new Set(discovered)].slice(0, 1000),
    },
  };
}
