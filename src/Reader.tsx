import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { AnimatedIcon, useIconBurst } from './AnimatedIcon';
import { EventDates, EventSummary } from './EventEvidence';
import { themes } from './domain';
import type { ContentLanguageMode, NewsEvent } from './domain';
import {
  containsCjk,
  eventSummary,
  eventTitle,
  formatUtcStamp,
  kindLabel,
  messages,
  placeEvidence,
  placeLabel,
  providerLabel,
  resolveTargetContentLocale,
  themeLabel,
} from './i18n';
import type { Locale } from './i18n';
import { formatCoordinates } from './readingState';

export interface ReaderProps {
  event: NewsEvent;
  locked: boolean;
  filteredOut: boolean;
  retainedAt?: string;
  isRead: boolean;
  isStarred: boolean;
  isFollowed?: boolean;
  locale: Locale;
  contentLang: ContentLanguageMode;
  shareUrl: string;
  relatedEvents?: readonly NewsEvent[];
  position?: { index: number; total: number } | null;
  onPrev?: () => void;
  onNext?: () => void;
  onFollow?: () => void;
  onSelectEvent?: (id: string) => void;
  onClose: () => void;
  onStar: () => void;
  onMarkUnread: () => void;
}

export function Reader({
  event,
  locked,
  filteredOut,
  retainedAt,
  isRead,
  isStarred,
  isFollowed = false,
  locale,
  contentLang,
  shareUrl,
  relatedEvents = [],
  position = null,
  onPrev,
  onNext,
  onFollow,
  onSelectEvent,
  onClose,
  onStar,
  onMarkUnread,
}: ReaderProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const copyTimer = useRef<number | undefined>(undefined);
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed' | null>(null);
  const copyBurst = useIconBurst();
  const t = messages[locale];
  const primaryTitle = eventTitle(event, locale, contentLang);
  const target = resolveTargetContentLocale(locale, contentLang);
  const titleLang = target && event.i18n?.[target]?.title?.trim() ? target : undefined;
  const secondaryTitle = primaryTitle !== event.titleOriginal.trim() && event.titleOriginal.trim()
    ? { label: t.reader.originalTitleLabel, text: event.titleOriginal }
    : primaryTitle !== event.title.trim() && event.title.trim()
      ? { label: t.reader.editorialTitleLabel, text: event.title, lang: 'zh-CN' }
      : null;
  const starLabel = isStarred ? t.reading.unstar : t.reading.star;
  const primarySource = event.sources[0];
  const extraSources = event.sources.slice(1);
  const summary = eventSummary(event, locale, contentLang);
  const primaryGeoBadge = event.locations.length > 0
    ? placeLabel(event.locations[0].label, locale)
    : t.reader.noLocationTitle;

  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [event.id]);

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  const copyLink = async () => {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(shareUrl);
      setCopyStatus('copied');
      copyBurst.replay();
    } catch {
      setCopyStatus('failed');
    }
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopyStatus(null), 1800);
  };

  const copyLabel = copyStatus === 'copied'
    ? t.reading.copied
    : copyStatus === 'failed'
      ? t.reading.copyFailed
      : t.reading.copyLink;

  return (
    <aside
      className="reader"
      role="dialog"
      aria-modal="false"
      aria-labelledby="reader-title"
      style={{ '--event-color': themes[event.theme].color } as CSSProperties}
    >
      <header className="reader-toolbar">
        <span className="eyebrow">
          <span className="reader-lock">◇</span> {t.reader.locked}
          {position && position.total > 1 && (
            <span className="reader-position" aria-hidden="true">{position.index + 1} / {position.total}</span>
          )}
        </span>
        <div className="reader-actions">
          {position && position.total > 1 && (
            <div className="reader-stepper" role="group" aria-label={t.help.keyboard.dispatch}>
              <button
                type="button"
                className="icon-button reader-step-prev"
                aria-label={t.reader.prevDispatch}
                data-tooltip={t.reader.prevDispatch}
                disabled={!onPrev}
                onClick={onPrev}
              >
                <AnimatedIcon name="chevron" size={15} />
              </button>
              <button
                type="button"
                className="icon-button reader-step-next"
                aria-label={t.reader.nextDispatch}
                data-tooltip={t.reader.nextDispatch}
                disabled={!onNext}
                onClick={onNext}
              >
                <AnimatedIcon name="chevron" size={15} />
              </button>
            </div>
          )}
          <button
            type="button"
            className="icon-button reader-star"
            aria-label={starLabel}
            aria-pressed={isStarred}
            aria-keyshortcuts="S"
            data-tooltip={starLabel}
            onClick={onStar}
          >
            <AnimatedIcon name="star" size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t.reading.markUnread}
            data-tooltip={t.reading.markUnread}
            disabled={!isRead}
            onClick={onMarkUnread}
          >
            <AnimatedIcon name="unread" size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t.reading.copyLink}
            data-tooltip={copyLabel}
            onClick={copyLink}
          >
            <AnimatedIcon name={copyStatus === 'copied' ? 'check' : 'link'} size={17} burst={copyStatus === 'copied' ? copyBurst.burst : undefined} />
          </button>
          <span className="reading-copy-status" role="status">{copyStatus && copyLabel}</span>
          <button
            type="button"
            className="icon-button"
            aria-label={t.reader.close}
            data-tooltip={t.reader.closeTip}
            onClick={onClose}
          >
            <AnimatedIcon name="close" />
          </button>
        </div>
      </header>

      <div className="reader-scroll" ref={scroll}>
        {/* Tier 1: Editorial brief above the fold */}
        <div className="reader-meta-ribbon">
          <div className="reader-kind">
            <i />
            {themeLabel(event.theme, locale)}
            <span>/</span>
            {kindLabel(event.kind, locale)}
          </div>
          {locked && <span className="reader-meta-tag">{t.reader.locked}</span>}
        </div>

        <h2 id="reader-title" ref={heading} tabIndex={-1} lang={titleLang}>{primaryTitle}</h2>
        {secondaryTitle && (
          <p className="original-title">
            {secondaryTitle.label} · <span lang={secondaryTitle.lang}>{secondaryTitle.text}</span>
          </p>
        )}
        <EventDates event={event} locale={locale} />

        {event.security && (
          <div className="security-meta-bar" aria-label={t.reader.security.heading}>
            <span className="security-pill">{t.reader.security.types[event.security.type]}</span>
            <span className="security-pill is-evidence">{t.reader.security.evidenceLevels[event.security.evidenceLevel]}</span>
            {event.security.severity && (
              <span className={`security-pill is-severity is-${event.security.severity}`}>
                {t.reader.security.severities[event.security.severity]}
              </span>
            )}
            {event.security.exploitedInWild === true && (
              <span className="security-pill is-exploited">{t.reader.security.exploitedInWild}</span>
            )}
            {event.security.identifiers?.map(id => <code className="security-id" key={id}>{id}</code>)}
          </div>
        )}

        {event.embodied && (
          <div className="security-meta-bar embodied-meta-bar" aria-label={t.reader.embodied.heading}>
            <span className="security-pill is-embodied">{t.reader.embodied.tracks[event.embodied.track]}</span>
            <span className="security-pill is-evidence">{t.reader.embodied.evidenceLevels[event.embodied.evidenceLevel]}</span>
            {event.embodied.platform && <span className="security-pill">{event.embodied.platform}</span>}
            {event.embodied.organizations?.map(org => <code className="security-id" key={org}>{org}</code>)}
          </div>
        )}

        {(locked || filteredOut) && (
          <p className="context-notice">{locked ? t.reader.lockedNotice : t.reader.filteredNotice}</p>
        )}
        {retainedAt && !locked && (
          <p className="context-notice">{t.reader.retainedNotice(formatUtcStamp(retainedAt, locale))}</p>
        )}

        <div className="reader-divider" />
        <EventSummary event={event} locale={locale} contentLang={contentLang} hideSummaryLabel />

        {primarySource && (
          <div className="reader-cta-row">
            <a
              className="source-link source-link--primary"
              href={primarySource.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>
                <strong>{t.reader.primarySourceCta} · {providerLabel(primarySource.name, locale)}</strong>
                <small>{new URL(primarySource.url).hostname}</small>
              </span>
              <AnimatedIcon name="arrow" />
            </a>
            {onFollow && (
              <button
                type="button"
                className={`reader-follow-btn${isFollowed ? ' is-following' : ''}`}
                aria-pressed={isFollowed}
                onClick={onFollow}
              >
                <span aria-hidden="true">{isFollowed ? '✓' : '+'}</span>
                <span>{isFollowed ? t.reader.followingEvent : t.reader.followEvent}</span>
              </button>
            )}
          </div>
        )}

        {/* Tier 2: Cross-source related dispatches */}
        {relatedEvents.length > 0 && (
          <section className="reader-section reader-related">
            <h3>
              {t.reader.relatedHeading}
              <span>{relatedEvents.length.toString().padStart(2, '0')}</span>
            </h3>
            <ul className="reader-related-list">
              {relatedEvents.map(item => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="reader-related-link"
                    onClick={() => onSelectEvent?.(item.id)}
                  >
                    <strong>{eventTitle(item, locale, contentLang)}</strong>
                    <small>{providerLabel(item.sources[0]?.name ?? item.sourceId, locale)}</small>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Tier 3: Collapsed evidence & provenance drawers */}
        <div className="reader-drawers">
          <details className="reader-drawer">
            <summary className="reader-drawer-summary">
              <span>{t.reader.geoDrawer}</span>
              <span className="reader-drawer-meta">{primaryGeoBadge}</span>
            </summary>
            <div className="reader-drawer-body">
              {event.locations.length ? event.locations.map((geo, i) => {
                const label = placeLabel(geo.label, locale);
                const evidence = placeEvidence(geo.evidence, locale);
                return (
                  <div className="geo-card" key={`${geo.label}-${i}`}>
                    <div>
                      <strong>{label}</strong>
                      <span className={`relation-tag ${geo.relation === 'event' ? '' : 'association'}`}>
                        {t.reader.relations[geo.relation]}
                      </span>
                    </div>
                    <p lang={locale !== 'zh-CN' && containsCjk(evidence) ? 'zh-CN' : undefined}>{evidence}</p>
                    <span className="geo-precision">
                      {t.reader.precisions[geo.precision]} · {formatCoordinates(geo.lat, geo.lon)}
                    </span>
                  </div>
                );
              }) : (
                <div className="geo-card">
                  <strong>{t.reader.noLocationTitle}</strong>
                  <p>{t.reader.noLocationBody}</p>
                </div>
              )}
            </div>
          </details>

          <details className="reader-drawer">
            <summary className="reader-drawer-summary">
              <span>{t.reader.provenanceDrawer}</span>
              <span className="reader-drawer-meta">{event.sources.length.toString().padStart(2, '0')}</span>
            </summary>
            <div className="reader-drawer-body">
              {(summary.text || summary.mode !== 'metadata') && (
                <p className="summary-label">{t.reader.summaryLabels[summary.mode]}</p>
              )}
              {extraSources.map(source => (
                <a className="source-link" href={source.url} target="_blank" rel="noopener noreferrer" key={source.url}>
                  <span>
                    <strong>{providerLabel(source.name, locale)}</strong>
                    <small>{new URL(source.url).hostname}</small>
                  </span>
                  <AnimatedIcon name="arrow" />
                </a>
              ))}
            </div>
          </details>
        </div>

        <p className="reader-footnote">{t.reader.footnote}</p>
      </div>
    </aside>
  );
}
