import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent, RefObject } from 'react';
import { AnimatedIcon } from './AnimatedIcon.tsx';
import type { Locale } from './i18n.ts';
import { WAITLIST_COPY } from './waitlistCopy.ts';
import { clearWaitlistRecord, isValidWaitlistEmail, loadWaitlistRecord, sanitizeWaitlistEndpoint, saveWaitlistRecord } from './waitlistState.ts';

const LAUNCH_DURATION_MS = 750;
type WaitlistStatus = 'idle' | 'invalid' | 'offline' | 'error' | 'submitting' | 'launching';

export function WaitlistSatellite({
  locale,
  reducedMotion,
  open,
  onOpenChange,
  endpoint,
  fallbackUrl,
  triggerRef,
  variant = 'floating',
}: {
  locale: Locale;
  reducedMotion: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  endpoint?: string;
  fallbackUrl: string;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  variant?: 'floating' | 'topbar';
}) {
  const copy = WAITLIST_COPY[locale];
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const localTrigger = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? localTrigger;
  const popover = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef(false);

  const [record, setRecord] = useState(loadWaitlistRecord);
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<WaitlistStatus>('idle');
  const launching = status === 'launching';
  const showReceipt = record !== null && !launching;
  const busy = status === 'submitting' || launching;

  const dismiss = useCallback((restoreFocus: boolean) => {
    if (!pending.current) {
      setStatus('idle');
      if (record) setEmail('');
    }
    onOpenChange(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }, [onOpenChange, record, trigger]);

  useLayoutEffect(() => {
    if (open) (showReceipt ? closeButton.current : input.current)?.focus({ preventScroll: true });
  }, [open, showReceipt]);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (root.current && !event.composedPath().includes(root.current)) dismiss(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      dismiss(true);
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [dismiss, open]);

  useLayoutEffect(() => {
    if (!launching) return;
    if (!open) {
      setStatus('idle');
      setEmail('');
      return;
    }
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedMotion || motion.matches) {
      dismiss(true);
      return;
    }
    const timer = window.setTimeout(() => dismiss(true), LAUNCH_DURATION_MS);
    const onMotionChange = () => { if (motion.matches) dismiss(true); };
    motion.addEventListener('change', onMotionChange);
    return () => {
      window.clearTimeout(timer);
      motion.removeEventListener('change', onMotionChange);
    };
  }, [dismiss, launching, open, reducedMotion]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || launching || record) return;
    const address = email.trim();
    if (!isValidWaitlistEmail(address)) {
      setStatus('invalid');
      input.current?.focus({ preventScroll: true });
      return;
    }
    const url = sanitizeWaitlistEndpoint(endpoint);
    if (!url) {
      setStatus('offline');
      return;
    }

    pending.current = true;
    setStatus('submitting');
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: address, locale, source: 'roche-letter' }),
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        setStatus('error');
        return;
      }
      setRecord(saveWaitlistRecord(address));
      setStatus(popover.current ? 'launching' : 'idle');
    } catch {
      setStatus('error');
    } finally {
      pending.current = false;
    }
  }

  function changeEmail() {
    clearWaitlistRecord();
    setRecord(null);
    setEmail('');
    setStatus('idle');
  }

  return <div
    ref={root}
    className={`waitlist-satellite waitlist-satellite--${variant}`}
    data-open={open}
    data-reduced-motion={reducedMotion}
    onPointerDown={event => event.stopPropagation()}
  >
    <span className="waitlist-announcement" role="status">{record ? copy.receipt : ''}</span>
    <button
      ref={trigger}
      type="button"
      className="waitlist-satellite-trigger"
      aria-label={copy.triggerAria}
      aria-describedby={open ? undefined : `${id}-telegraph`}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? `${id}-popover` : undefined}
      onClick={() => open ? dismiss(true) : onOpenChange(true)}
    >
      <AnimatedIcon name="satellite" size={21} />
      <span className="waitlist-signal-dot" aria-hidden="true" />
    </button>
    <div className="waitlist-telegraph" id={`${id}-telegraph`} role="tooltip" aria-label={copy.triggerTip}>
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden="true">
        <path d="M7 7 5 3m8 4 2-4M4 12a6 5 0 1 1 12 0 6 5 0 0 1-12 0Z" />
        <circle cx="8" cy="12" r=".65" fill="currentColor" /><circle cx="12" cy="12" r=".65" fill="currentColor" />
      </svg>
      <span>{copy.telegraph}</span>
    </div>
    {open && <div
      ref={popover}
      className="waitlist-popover"
      id={`${id}-popover`}
      role="dialog"
      aria-modal="false"
      aria-labelledby={`${id}-title`}
      data-launching={launching}
      onKeyDown={event => event.stopPropagation()}
    >
      <header className="waitlist-popover-heading">
        <div>
          <span className="waitlist-radar-kicker"><i aria-hidden="true" />ROCHE CLOUD // UPLINK</span>
          <h2 id={`${id}-title`}>{copy.title}</h2>
        </div>
        <button ref={closeButton} type="button" className="waitlist-close" aria-label={copy.closeAria} onClick={() => dismiss(true)}>
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="m4 4 8 8m0-8-8 8" />
          </svg>
        </button>
      </header>
      {showReceipt ? <>
        <p className="waitlist-receipt">{copy.receipt}</p>
        <p>{copy.alreadyJoined} <span className="waitlist-email-address">{record.email}</span></p>
        <button type="button" className="waitlist-change-email" onClick={changeEmail}>{copy.changeEmail}</button>
      </> : <>
        <p>{copy.subtitle}</p>
        <form className="waitlist-form" noValidate onSubmit={submit}>
          <div className="waitlist-input-row">
            <input
              ref={input}
              id={`${id}-email`}
              type="email"
              aria-label={copy.emailLabel}
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              maxLength={254}
              readOnly={busy}
              placeholder={copy.emailPlaceholder}
              aria-invalid={status === 'invalid' || undefined}
              aria-describedby={status === 'invalid' ? `${id}-feedback` : undefined}
              value={email}
              onChange={event => { setEmail(event.target.value); setStatus('idle'); }}
            />
            <button type="submit" className="waitlist-send" disabled={busy}>
              <span>{status === 'submitting' ? copy.submitting : copy.submit}</span>
              <svg className="waitlist-ufo" viewBox="0 0 28 22" width="28" height="22" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
                <path d="M8 11a6 6 0 0 1 12 0M2 13c0-2 5.4-3.5 12-3.5S26 11 26 13s-5.4 3.5-12 3.5S2 15 2 13Zm6 6-2 2m8-3v3m6-2 2 2" />
              </svg>
            </button>
          </div>
          <p className="waitlist-privacy">{copy.privacyNote}</p>
          {(status === 'invalid' || status === 'error') && <p id={`${id}-feedback`} className="waitlist-feedback" role="alert">
            {status === 'invalid' ? copy.invalidEmail : copy.errorPrefix}
          </p>}
          {status === 'offline' && <div className="waitlist-offline">
            <p role="status">{copy.offlineNotice}</p>
            <a href={fallbackUrl} target="_blank" rel="noopener noreferrer">{copy.fallbackAction}</a>
          </div>}
        </form>
      </>}
    </div>}
  </div>;
}
