import { useLayoutEffect, useRef, useState } from 'react';

export function interpolateTickerValue(from: number, to: number, elapsedMs: number, durationMs: number): { value: number; done: boolean } {
  if (!Number.isFinite(to)) return { value: Number.isFinite(from) ? Math.round(from) : 0, done: true };
  if (!Number.isFinite(from) || !Number.isFinite(elapsedMs) || !Number.isFinite(durationMs) || durationMs <= 0 || elapsedMs >= durationMs) {
    return { value: Math.round(to), done: true };
  }
  const t = Math.max(0, elapsedMs / durationMs);
  const eased = 1 - (1 - t) ** 3;
  return { value: Math.round(from * (1 - eased) + to * eased), done: false };
}

interface NumberTickerProps {
  value: number;
  minDigits?: number;
  widthDigits?: number;
  reducedMotion: boolean;
  durationMs?: number;
}

export function NumberTicker({ value, minDigits = 2, widthDigits = minDigits, reducedMotion, durationMs = 360 }: NumberTickerProps) {
  const target = Number.isFinite(value) ? Math.round(value) : 0;
  const [displayed, setDisplayed] = useState(target);
  const displayedRef = useRef(displayed);

  useLayoutEffect(() => {
    displayedRef.current = displayed;
  }, [displayed]);

  useLayoutEffect(() => {
    const from = displayedRef.current;
    if (from === target) return;

    const media = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;
    if (reducedMotion || media?.matches || !Number.isFinite(durationMs) || durationMs <= 0) {
      setDisplayed(target);
      return;
    }

    const startedAt = performance.now();
    function tick(now: number) {
      const next = interpolateTickerValue(from, target, now - startedAt, durationMs);
      setDisplayed(next.value);
      if (!next.done) frame = requestAnimationFrame(tick);
    }
    let frame = requestAnimationFrame(tick);

    const onMotionChange = () => {
      if (media?.matches) {
        cancelAnimationFrame(frame);
        setDisplayed(target);
      }
    };
    media?.addEventListener('change', onMotionChange);
    return () => {
      cancelAnimationFrame(frame);
      media?.removeEventListener('change', onMotionChange);
    };
  }, [target, reducedMotion, durationMs]);

  const targetDigits = target.toString().padStart(minDigits, '0');
  const displayedDigits = displayed.toString().padStart(minDigits, '0');
  const reservedDigits = Math.max(widthDigits, targetDigits.length, displayedDigits.length);
  return <span className="number-ticker" style={{ inlineSize: `${reservedDigits}ch` }}>
    <span className="number-ticker-target">{targetDigits}</span>
    <span aria-hidden="true">{displayedDigits}</span>
  </span>;
}
