// Cloudflare Worker entry point. Set RESEND_API_KEY as a secret, RESEND_FROM to
// a verified sender, and ALLOWED_ORIGINS to comma-separated origins (no paths).
// The optional WAITLIST_KV binding stores successful sign-ups and deduplicates them.
import { SUPPORTED_LOCALES } from '../src/domain.ts';
import { isValidWaitlistEmail } from '../src/waitlistState.ts';

const SOURCE = 'roche-letter';
const MAX_BODY_BYTES = 1024;

function isAllowedOrigin(origin, allowedOrigins) {
  if (!origin || !allowedOrigins?.split(',').some(value => value.trim() === origin)) return false;
  try {
    const url = new URL(origin);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === origin;
  } catch {
    return false;
  }
}

async function readSubmission(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(MAX_BODY_BYTES);
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.byteLength > bytes.byteLength) {
        await reader.cancel();
        throw new RangeError('Submission too large');
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
}

async function submissionKey(email) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email));
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return `${SOURCE}/waitlist/${hex}`;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const headers = new Headers({
      'Cache-Control': 'no-store',
      Vary: 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers',
    });
    const reply = (status, body) => Response.json(body, { status, headers });
    if (!isAllowedOrigin(origin, env.ALLOWED_ORIGINS)) return reply(403, { error: 'origin_not_allowed' });

    headers.set('Access-Control-Allow-Origin', origin);
    if (request.method === 'OPTIONS') {
      const method = request.headers.get('Access-Control-Request-Method');
      const requestedHeaders = (request.headers.get('Access-Control-Request-Headers') ?? '').toLowerCase().split(',');
      if (method !== 'POST' || requestedHeaders.some(name => name.trim() && name.trim() !== 'content-type')) {
        return reply(403, { error: 'preflight_not_allowed' });
      }
      headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'Content-Type');
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== 'POST') {
      headers.set('Allow', 'POST, OPTIONS');
      return reply(405, { error: 'method_not_allowed' });
    }
    if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return reply(415, { error: 'json_required' });
    }

    let body;
    try {
      body = await readSubmission(request);
    } catch (error) {
      return error instanceof RangeError ? reply(413, { error: 'submission_too_large' }) : reply(400, { error: 'invalid_json' });
    }
    if (typeof body?.email !== 'string' || !isValidWaitlistEmail(body.email)
      || !SUPPORTED_LOCALES.includes(body.locale) || body.source !== SOURCE) {
      return reply(400, { error: 'invalid_submission' });
    }

    const email = body.email.trim();
    const at = email.lastIndexOf('@');
    const address = email.slice(0, at) + email.slice(at).toLowerCase();
    const now = new Date().toISOString();
    try {
      const key = await submissionKey(address);
      if (await env.WAITLIST_KV?.get(key)) return reply(200, { ok: true });
      if (!env.RESEND_API_KEY || !env.RESEND_FROM) return reply(503, { error: 'waitlist_unavailable' });

      // Keep the Resend payload stable so simultaneous requests or retries can
      // share an idempotency key while a KV write propagates to other locations.
      const sent = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
        },
        body: JSON.stringify({
          from: env.RESEND_FROM,
          to: [address],
          subject: 'Roche Cloud waitlist confirmation',
          text: 'You’re on the Roche Cloud waitlist. We’ll email you when Roche Cloud opens.',
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (!sent.ok) return reply(502, { error: 'confirmation_unavailable' });

      await env.WAITLIST_KV?.put(key, JSON.stringify({ email: address, locale: body.locale, source: SOURCE, submittedAt: now }));
      return reply(200, { ok: true });
    } catch {
      return reply(503, { error: 'waitlist_unavailable' });
    }
  },
};
