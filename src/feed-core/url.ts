export const TRACKING_PARAMS: ReadonlySet<string> = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'mc_cid',
  'mc_eid',
  '_hsenc',
  '_hsmi',
  'igshid',
  'ref_src',
  'ref_url',
  'cmpid',
]);

export function isPrivateOrLanHost(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase().replace(/^\[(.*)\]$/, '$1');
  if (!host) return false;
  if (
    host === 'localhost'
    || host.endsWith('.localhost')
    || host.endsWith('.local')
    || host.endsWith('.lan')
    || host.endsWith('.internal')
  ) {
    return true;
  }
  if (
    host === '::1'
    || host === '::'
    || host.startsWith('fc')
    || host.startsWith('fd')
    || /^fe[89ab]/i.test(host)
  ) {
    return true;
  }
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!v4) return false;
  const parts = v4.slice(1).map(Number);
  if (parts.some(n => n < 0 || n > 255)) return false;
  const [a, b] = parts;
  return a === 0
    || a === 10
    || a === 127
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168);
}

function finalizeCanonicalUrl(parsed: URL): string | null {
  if (parsed.username || parsed.password || parsed.href.length > 2048) return null;
  parsed.hash = '';
  for (const key of [...parsed.searchParams.keys()]) {
    const lower = key.toLowerCase();
    if (TRACKING_PARAMS.has(lower) || lower.startsWith('utm_')) parsed.searchParams.delete(key);
  }
  parsed.searchParams.sort();
  return parsed.href;
}

export function canonicalizeUrl(raw: unknown, baseUrl?: string): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let parsed: URL;
  try {
    parsed = baseUrl ? new URL(raw.trim(), baseUrl) : new URL(raw.trim());
  } catch {
    return null;
  }
  if (parsed.protocol === 'http:') parsed.protocol = 'https:';
  if (parsed.protocol !== 'https:') return null;
  return finalizeCanonicalUrl(parsed);
}

export function canonicalizeFeedUrl(raw: unknown, baseUrl?: string): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let parsed: URL;
  try {
    parsed = baseUrl ? new URL(raw.trim(), baseUrl) : new URL(raw.trim());
  } catch {
    return null;
  }
  const privateHost = isPrivateOrLanHost(parsed.hostname);
  if (parsed.protocol === 'http:' && !privateHost) parsed.protocol = 'https:';
  const allowedProtocol = parsed.protocol === 'https:' || (parsed.protocol === 'http:' && privateHost);
  if (!allowedProtocol) return null;
  return finalizeCanonicalUrl(parsed);
}
