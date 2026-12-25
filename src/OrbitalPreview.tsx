import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import { themes } from './domain';
import type { ContentLanguageMode, HoveredMarkerPayload, NewsEvent } from './domain';
import { eventTitle, formatLocaleDate, providerLabel, themeLabel } from './i18n';
import type { Locale } from './i18n';

interface OrbitalPreviewProps {
  payload: HoveredMarkerPayload | null;
  eventsById: ReadonlyMap<string, NewsEvent>;
  readIds?: ReadonlySet<string>;
  starredIds?: ReadonlySet<string>;
  locale: Locale;
  contentLang: ContentLanguageMode;
  reducedMotion: boolean;
  readerOpen: boolean;
  railOpen: boolean;
  onPickEvent: (id: string, groupIds: string[]) => void;
  onOpenGroup: (id: string, groupIds: string[]) => void;
  onEnterPreview: () => void;
  onLeavePreview: () => void;
  onDismiss?: () => void;
  registerPositionUpdater?: (fn: ((x: number, y: number) => void) | null) => void;
}

const ARC_SLOTS = [
  { offsetX: 34, offsetY: -62, scale: 1.0, opacity: 1.0, width: 232 },
  { offsetX: 52, offsetY: 2, scale: 0.89, opacity: 0.9, width: 212 },
  { offsetX: 36, offsetY: 62, scale: 0.78, opacity: 0.8, width: 194 },
] as const;

const SINGLE_SLOT = { offsetX: 28, offsetY: -28, scale: 1.0, opacity: 1.0, width: 240 };

export function OrbitalPreview({
  payload,
  eventsById,
  readIds,
  starredIds,
  locale,
  contentLang,
  reducedMotion,
  readerOpen,
  railOpen,
  onPickEvent,
  onOpenGroup,
  onEnterPreview,
  onLeavePreview,
  onDismiss,
  registerPositionUpdater,
}: OrbitalPreviewProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!payload || !onDismiss) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [payload, onDismiss]);

  useEffect(() => {
    if (!registerPositionUpdater) return;
    registerPositionUpdater((x, y) => {
      const node = rootRef.current;
      if (!node) return;
      node.style.setProperty('--preview-x', `${x.toFixed(1)}px`);
      node.style.setProperty('--preview-y', `${y.toFixed(1)}px`);
    });
    return () => registerPositionUpdater(null);
  }, [registerPositionUpdater]);

  useLayoutEffect(() => {
    const node = rootRef.current;
    if (!node || !payload) return;
    node.style.setProperty('--preview-x', `${payload.x.toFixed(1)}px`);
    node.style.setProperty('--preview-y', `${payload.y.toFixed(1)}px`);
  }, [payload]);

  const items = useMemo(() => {
    if (!payload) return [];
    return payload.eventIds
      .slice(0, 3)
      .map(id => eventsById.get(id))
      .filter((event): event is NewsEvent => Boolean(event));
  }, [payload, eventsById]);

  if (!payload || items.length === 0) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const rightExclude = readerOpen || railOpen ? 448 : 24;
  const rightClear = payload.rightClearance ?? 22;
  const canFlipLeft = payload.x - 280 > 24;
  const flipX = canFlipLeft && (payload.x > 320 || payload.x + rightClear + 270 > vw - rightExclude);
  const rightShift = flipX ? 0 : Math.max(0, rightClear - 14);
  const overflowCount = Math.max(0, payload.eventIds.length - items.length);
  const isSingle = items.length === 1 && overflowCount === 0;
  const fanTop = isSingle ? -32 : -66;
  const fanBottom = isSingle ? 52 : (overflowCount > 0 ? 148 : items.length === 3 ? 124 : 74);
  const minY = 98;
  const maxY = vh - 76;
  const verticalShift = payload.y + fanTop < minY
    ? minY - (payload.y + fanTop)
    : payload.y + fanBottom > maxY
      ? maxY - (payload.y + fanBottom)
      : 0;
  const bridgeTop = (isSingle ? -40 : -74) + verticalShift;
  const bridgeHeight = isSingle ? 88 : (overflowCount > 0 ? 228 : items.length === 3 ? 204 : 152);

  return (
    <div
      ref={rootRef}
      className="orbital-preview"
      data-flip-x={flipX ? 'true' : 'false'}
      data-single={isSingle ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      style={{
        '--preview-x': `${payload.x.toFixed(1)}px`,
        '--preview-y': `${payload.y.toFixed(1)}px`,
      } as CSSProperties}
      onPointerEnter={onEnterPreview}
      onPointerLeave={onLeavePreview}
    >
      <div
        className="orbital-bridge"
        aria-hidden="true"
        style={{
          top: `${bridgeTop.toFixed(0)}px`,
          height: `${bridgeHeight}px`,
          ...(flipX ? {} : { left: `${(rightClear - 2).toFixed(0)}px`, width: `${(52 + rightShift - rightClear + 6).toFixed(0)}px` }),
        }}
      />
      {items.map((event, index) => {
        const slot = isSingle ? SINGLE_SLOT : ARC_SLOTS[index];
        const x = flipX ? -(slot.offsetX + slot.width * slot.scale) : slot.offsetX + rightShift;
        const y = slot.offsetY + verticalShift;
        const isRead = readIds?.has(event.id) ?? false;
        const isStarred = starredIds?.has(event.id) ?? false;
        const dateLabel = /^\d{4}-\d{2}-\d{2}$/.test(event.publishedAt)
          ? event.publishedAt
          : formatLocaleDate(event.publishedAt, locale, false);
        return (
          <button
            key={event.id}
            type="button"
            className={`orbital-card${isRead ? ' is-read' : ''}`}
            style={{
              '--card-color': themes[event.theme].color,
              '--card-x': `${x.toFixed(1)}px`,
              '--card-y': `${y.toFixed(1)}px`,
              '--card-scale': String(slot.scale),
              '--card-opacity': String(slot.opacity),
              '--card-delay': reducedMotion ? '0ms' : `${index * 40}ms`,
              width: `${slot.width}px`,
            } as CSSProperties}
            onClick={e => {
              e.stopPropagation();
              onPickEvent(event.id, payload.eventIds);
            }}
          >
            <span className="orbital-card-meta">
              <i />
              <span>{themeLabel(event.theme, locale)}</span>
              {isStarred && <span className="orbital-card-star" aria-hidden="true">★</span>}
              <time>{dateLabel}</time>
            </span>
            <strong className="orbital-card-title">{eventTitle(event, locale, contentLang)}</strong>
            <small className="orbital-card-source">{providerLabel(event.sources[0]?.name ?? event.sourceId, locale)}</small>
          </button>
        );
      })}
      {overflowCount > 0 && (
        <button
          type="button"
          className="orbital-overflow"
          style={{
            '--card-x': `${(flipX ? -132 : 44 + rightShift).toFixed(1)}px`,
            '--card-y': `${(114 + verticalShift).toFixed(1)}px`,
            '--card-delay': reducedMotion ? '0ms' : '120ms',
          } as CSSProperties}
          onClick={e => {
            e.stopPropagation();
            onOpenGroup(payload.eventIds[0], payload.eventIds);
          }}
        >
          ••• +{overflowCount}
        </button>
      )}
    </div>
  );
}
