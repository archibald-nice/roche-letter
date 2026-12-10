export const WAITLIST_STORAGE_KEY = 'roche-waitlist-submitted-v1';

export interface WaitlistSubmission {
  email: string;
  submittedAt: string;
}

export function isValidWaitlistEmail(value: string): boolean {
  const email = value.trim();
  const [local, domain, extra] = email.split('@');
  if (!local || local.length > 64 || !domain || extra !== undefined || email.length > 254) return false;
  if (!/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i.test(local)) return false;
  const labels = domain.split('.');
  return labels.length > 1 && /^[a-z]/i.test(labels[labels.length - 1]) && labels.every(
    label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label),
  );
}

export function sanitizeWaitlistEndpoint(value: string | undefined): string {
  const endpoint = value?.trim() ?? '';
  const authority = /^https:\/\/([^/?#]+)/i.exec(endpoint)?.[1];
  if (!authority || authority.includes('@') || /[\s\\]/.test(endpoint)) return '';
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.username && !url.password ? endpoint : '';
  } catch {
    return '';
  }
}

export type WaitlistTarget =
  | { kind: 'web3forms'; accessKey: string }
  | { kind: 'worker'; endpoint: string };

export function sanitizeWeb3FormsKey(value: string | undefined): string {
  const key = value?.trim() ?? '';
  return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key) ? key : '';
}

export async function submitWaitlist(target: WaitlistTarget, email: string, locale: string): Promise<boolean> {
  const web3forms = target.kind === 'web3forms';
  const response = await fetch(web3forms ? 'https://api.web3forms.com/submit' : target.endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(web3forms
      ? { access_key: target.accessKey, email }
      : { email, locale, source: 'roche-letter' }),
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) return false;
  const receipt = await response.json();
  return web3forms ? receipt?.success === true : receipt?.ok === true;
}

export function loadWaitlistRecord(): WaitlistSubmission | null {
  try {
    const raw = typeof window === 'undefined' ? null : window.localStorage.getItem(WAITLIST_STORAGE_KEY);
    if (!raw) return null;
    const record = JSON.parse(raw);
    if (typeof record?.email !== 'string' || !isValidWaitlistEmail(record.email)
      || typeof record.submittedAt !== 'string' || !Number.isFinite(Date.parse(record.submittedAt))) return null;
    return { email: record.email, submittedAt: record.submittedAt };
  } catch {
    return null;
  }
}

export function saveWaitlistRecord(email: string): WaitlistSubmission {
  const record = { email: email.trim(), submittedAt: new Date().toISOString() };
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(WAITLIST_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // The component still shows the receipt when browser storage is restricted.
  }
  return record;
}

export function clearWaitlistRecord(): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.removeItem(WAITLIST_STORAGE_KEY);
  } catch {
    // The current session can still switch to another email address.
  }
}
