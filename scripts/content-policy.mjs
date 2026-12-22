export const MAX_CATALOG_SOURCES = 48;
export const VALID_THEMES = Object.freeze(['earth', 'economy', 'ai', 'space', 'security']);

const RESTRICTED_RIGHTS_RE = /\b(?:non-?commercial\s+only|personal\s+(?:use|reading)\s+only|no\s+redistribution|not\s+for\s+redistribution|all\s+rights\s+reserved)\b|仅限个人|不得再分发|禁止再分发|不可再分发/i;

function isValidHttpsUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function validateCatalogPolicy(catalog, options = {}) {
  const { maxSources = MAX_CATALOG_SOURCES, requireRedistributable = true } = options;
  const errors = [];

  if (!Array.isArray(catalog)) {
    return { ok: false, errors: ['Catalog must be an array of source definitions.'] };
  }
  if (catalog.length > maxSources) {
    errors.push(`Catalog has ${catalog.length} sources, exceeding maxSources (${maxSources}).`);
  }

  const seenIds = new Set();
  for (let i = 0; i < catalog.length; i += 1) {
    const entry = catalog[i];
    const label = entry && typeof entry.id === 'string' && entry.id.trim()
      ? entry.id.trim()
      : `index ${i}`;

    if (!entry || typeof entry !== 'object') {
      errors.push(`[${label}] Source definition must be an object.`);
      continue;
    }
    if (typeof entry.id !== 'string' || !entry.id.trim()) {
      errors.push(`[${label}] Missing non-empty id.`);
    } else if (seenIds.has(entry.id)) {
      errors.push(`[${label}] Duplicate source id "${entry.id}".`);
    } else {
      seenIds.add(entry.id);
    }

    if (!isValidHttpsUrl(entry.url)) {
      errors.push(`[${label}] Source url must be HTTPS without credentials.`);
    }
    if (!isValidHttpsUrl(entry.policyUrl)) {
      errors.push(`[${label}] Source policyUrl must be HTTPS without credentials.`);
    }
    if (!VALID_THEMES.includes(entry.theme)) {
      errors.push(`[${label}] Invalid theme "${String(entry.theme)}".`);
    }
    if (typeof entry.rights !== 'string' || !entry.rights.trim()) {
      errors.push(`[${label}] Missing non-empty rights statement.`);
    } else if (requireRedistributable && RESTRICTED_RIGHTS_RE.test(entry.rights)) {
      errors.push(`[${label}] Rights statement indicates non-redistributable/non-commercial restriction.`);
    }

    const isResearchSecurity = entry.kind === '研究预印本' || /arxiv/i.test(String(entry.id ?? ''));
    if (entry.theme === 'security' && entry.format === 'feed' && !isResearchSecurity && entry.metadataOnly !== true) {
      errors.push(`[${label}] Non-research security feed must set metadataOnly: true.`);
    }
  }

  return { ok: errors.length === 0, errors };
}
