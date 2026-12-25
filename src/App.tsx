import { useCallback, useDeferredValue, useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { AtlasScene } from './scene/AtlasScene';
import { isEmbodiedEvent, matchesBoard, themes, validateSnapshot } from './domain';
import type { Board, ContentLanguageMode, GeoReference, HoveredMarkerPayload, Layout, NewsEvent, Snapshot, SourceStatus, ThemeId } from './domain';
import { buildRelatedEventsMap } from './eventDedup';
import { Reader } from './Reader';
import { OrbitalPreview } from './OrbitalPreview';
import { CommandPalette } from './CommandPalette';
import { deriveInteractionLayers } from './interactionLayers';
import { canonicalizeFeedUrl, clearCustomSource, loadCustomState, normalizeTags, saveCustomState, tryFetchCustomFeed, updateCustomSourceMetadata } from './customFeeds';
import type { CustomFeedState, CustomSourceConfig } from './customFeeds';
import { SourcesModal } from './SourcesModal';
import type { RetryFeedback } from './SourcesModal';
import { downloadTextFile, SourceStudio } from './SourceStudio';
import { Observatory } from './Observatory';
import { catalogResult } from './catalog';
import { observatoryCopy } from './observatoryCopy';
import { loadLetters, saveLetters, followEvent } from './letters';
import { useLetterDelivery } from './useLetterDelivery';
import type { Letter } from './letters';
import { createPersonalBackup, parsePersonalBackup } from './storage/storage';
import { useFeedRefresh } from './useFeedRefresh';
import {
  AuthRequiredError,
  createEmptySnapshot,
  deleteSelfhostSource,
  fetchSelfhostHealth,
  fetchSelfhostSnapshot,
  fetchSelfhostSources,
  fetchSelfhostState,
  isSelfhostDocument,
  loginSelfhost,
  logoutSelfhost,
  mergeArrivalState,
  mergeLetterState,
  mergeReadingState,
  patchSelfhostSource,
  putSelfhostState,
  serverRowsToCustomConfigs,
  triggerSelfhostRefresh,
  upsertSelfhostSource,
} from './selfhostClient';
import type { ServerSourceRow } from './selfhostClient';
import { LanguageHub } from './LanguageHub';
import { OnboardingGuide } from './OnboardingGuide';
import {
  eventTitle,
  formatEditionDay,
  formatLocaleDate,
  getStoredContentLang,
  getStoredLocale,
  isOfficialModelRelease,
  isResearchPreprint,
  kindLabel,
  messages,
  placeLabel,
  providerLabel,
  resolveTargetContentLocale,
  storeContentLang,
  storeLocale,
  themeLabel,
} from './i18n';
import { ANCHOR_REGIONS, RegionAnchor } from './RegionAnchor';
import { indexRegionLocations, regionName } from './regions';
import type { AnchorRegion } from './regions';
import type { Locale } from './i18n';
import { AtlasSelect } from './AtlasSelect';
import { AnimatedIcon, useIconBurst } from './AnimatedIcon';
import { NumberTicker } from './NumberTicker';
import { TooltipLayer } from './TooltipLayer';
import { WaitlistSatellite } from './WaitlistSatellite';
import type { WaitlistTarget } from './waitlistState';
import { filterSourceOptions } from './sourceFilter.ts';
import type { SourceOption } from './sourceFilter.ts';
import { formatMarkdownBrief, loadReadingState, markRead, markUnread, saveReadingState, toggleStarred } from './readingState';
import type { ReadingFilter, ReadingState } from './readingState';
import { isNewArrival, loadArrivalState, markEventSeen, markSeenBatch, saveArrivalState } from './arrivalState';
import type { ArrivalState } from './arrivalState';
import { buildShareUrl, parseUrlHash, readLocationHash, serializeUrlHash, techTracks, writeLocationHash } from './urlState';
import type { Period, TechTrack, UrlViewState } from './urlState';

// Both entry points replace these expressions at build time.
declare const process: { env: { NODE_ENV: string; ATLAS_BUILD_WEB3FORMS_FORM: string; ATLAS_WAITLIST_ENDPOINT: string } };

const web3formsKey = process.env.ATLAS_BUILD_WEB3FORMS_FORM;
const waitlistEndpoint = process.env.ATLAS_WAITLIST_ENDPOINT;
const waitlistTarget: WaitlistTarget | null = web3formsKey ? { kind: 'web3forms', accessKey: web3formsKey }
  : waitlistEndpoint ? { kind: 'worker', endpoint: waitlistEndpoint } : null;

const readingFilters = ['all', 'new', 'unread', 'read', 'starred'] as const;
const OPEN_SOURCE_REPO_URL = 'https://github.com/archibald-nice/roche-letter';

function findAnchorRegion(token: string | undefined): AnchorRegion | null {
  if (!token) return null;
  const iso = token.toUpperCase();
  return ANCHOR_REGIONS.find(region => region.id === token || region.iso?.toUpperCase() === iso) ?? null;
}

type EventGroup = { kind: 'place'; ids: string[] } | { kind: 'unlocated' };

function matchesScope(event: NewsEvent, board: Board, track: TechTrack): boolean {
  if (!matchesBoard(event, board)) return false;
  if (board !== 'tech') return true;
  if (track === 'embodied') return isEmbodiedEvent(event);
  if (isEmbodiedEvent(event)) return false;
  const kind = isOfficialModelRelease(event.kind) ? 'releases' : isResearchPreprint(event.kind) ? 'research' : 'other';
  return kind === track;
}

function countPlaceLinks(events: NewsEvent[]): number {
  return new Set(events.flatMap(event => event.locations.map(place => `${place.label}:${place.relation}`))).size;
}

function AtlasMark() {
  return <svg className="brand-mark" width="34" height="34" viewBox="0 0 40 40" fill="none" aria-hidden="true"><circle cx="20" cy="20" r="14" stroke="currentColor" strokeWidth="1" /><ellipse cx="20" cy="20" rx="7" ry="14" stroke="currentColor" strokeWidth="1" transform="rotate(35 20 20)" /><path d="M6 22c9-8 18-8 28-4" stroke="currentColor" /><circle cx="29" cy="9" r="3" fill="var(--amber)" stroke="var(--background)" strokeWidth="2" /></svg>;
}

function Modal({ title, locale, className, onClose, children }: { title: string; locale: Locale; className?: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const unmounting = useRef(false);
  const t = messages[locale];
  useEffect(() => {
    unmounting.current = false;
    const node = dialog.current;
    node?.showModal();
    return () => {
      unmounting.current = true;
      if (node?.open) node.close();
    };
  }, []);
  return <dialog
    ref={dialog}
    {...({ closedby: 'any' } as Record<string, string>)}
    className={`modal${className ? ` ${className}` : ''}`}
    aria-label={title}
    onCancel={e => { e.preventDefault(); onClose(); }}
    onClose={() => { if (!unmounting.current) onClose(); }}
    onClick={e => {
      const node = dialog.current;
      if (!node || e.target !== node) return;
      const rect = node.getBoundingClientRect();
      const inside = rect.top <= e.clientY && e.clientY <= rect.top + rect.height
        && rect.left <= e.clientX && e.clientX <= rect.left + rect.width;
      if (!inside) onClose();
    }}
  >
    <div className="modal-inner"><header className="modal-heading"><div><span className="eyebrow">{t.modal.eyebrow}</span><h2>{title}</h2></div><button type="button" className="icon-button" aria-label={t.modal.close} data-tooltip={t.modal.close} onClick={onClose}><AnimatedIcon name="close" /></button></header>{children}</div>
  </dialog>;
}

function AuthUnlockModal({
  locale,
  onUnlocked,
}: {
  locale: Locale;
  onUnlocked: () => void;
}) {
  const t = messages[locale].selfhost;
  const dialog = useRef<HTMLDialogElement>(null);
  const usernameRef = useRef<HTMLInputElement>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    requestAnimationFrame(() => usernameRef.current?.focus());
    return () => { if (node?.open) node.close(); };
  }, []);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const user = username.trim();
    if (!user || !password || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await loginSelfhost(user, password);
      setPassword('');
      onUnlocked();
    } catch (err) {
      const code = (err as { code?: string; status?: number })?.code;
      const status = (err as { status?: number })?.status;
      if (code === 'rate-limited' || status === 429) setError(t.rateLimited);
      else setError(t.invalidPassword);
      usernameRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      {...({ closedby: 'none' } as Record<string, string>)}
      className="modal modal--auth"
      aria-label={t.authTitle}
      onCancel={e => e.preventDefault()}
    >
      <div className="modal-inner">
        <header className="modal-heading auth-heading">
          <div className="auth-brand">
            <AtlasMark />
            <div>
              <span className="eyebrow">{messages[locale].modal.eyebrow}</span>
              <h2>{t.authTitle}</h2>
            </div>
          </div>
        </header>
        <form className="auth-form" method="post" action="/api/auth/login" onSubmit={event => { void submit(event); }}>
          <p className="auth-subtitle">{t.authSubtitle}</p>
          <label className="auth-field">
            <span>{t.usernameLabel}</span>
            <input
              ref={usernameRef}
              name="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder={t.usernamePlaceholder}
              value={username}
              onChange={e => setUsername(e.target.value)}
              disabled={submitting}
              required
            />
          </label>
          <label className="auth-field">
            <span>{t.passwordLabel}</span>
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder={t.passwordPlaceholder}
              value={password}
              onChange={e => setPassword(e.target.value)}
              disabled={submitting}
              required
            />
          </label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button type="submit" className="primary-button auth-submit" disabled={submitting || !username.trim() || !password}>
            {submitting ? t.unlocking : t.unlock}
          </button>
        </form>
      </div>
    </dialog>
  );
}

function EventRow({ event, active, retained, isRead, isNew, isStarred, locale, contentLang, places, onClick }: {
  event: NewsEvent; active: boolean; retained: boolean; isRead: boolean; isNew: boolean; isStarred: boolean;
  locale: Locale; contentLang: ContentLanguageMode; places?: readonly GeoReference[]; onClick: () => void;
}) {
  const t = messages[locale];
  const title = eventTitle(event, locale, contentLang);
  const target = resolveTargetContentLocale(locale, contentLang);
  const titleLang = target && event.i18n?.[target]?.title?.trim() ? target : undefined;
  return <button type="button" className={`event-row${active ? ' is-active' : ''}${isRead ? ' is-read' : ''}`} data-arrival={isNew ? 'new' : undefined} onClick={onClick} aria-pressed={active} data-tooltip={t.event.readTip(title)} style={{ '--event-color': themes[event.theme].color } as CSSProperties}>
    <span className="event-line"><span className="event-category"><i />{kindLabel(event.kind, locale)}</span>{isStarred && <span className="event-star" role="img" aria-label={t.reading.filters.starred}><AnimatedIcon name="star" size={12} /></span>}{isNew && <span className="event-new-dot" aria-hidden="true" />}<time dateTime={event.publishedAt}>{isOfficialModelRelease(event.kind) ? formatEditionDay(event.publishedAt, locale) : formatLocaleDate(event.publishedAt, locale)}</time></span>
    <span className="event-title" lang={titleLang}>{title}</span>
    {places && <span className="event-region-places">{places.map((place, index) => <span key={index}>{t.reader.relations[place.relation]} · {placeLabel(place.label, locale)}</span>)}</span>}
    <span className="event-bottom"><span>{providerLabel(event.sources[0].name, locale)}{retained && <em className="retained-tag">{t.event.retained}</em>}</span><AnimatedIcon name="arrow" size={15} /></span>
  </button>;
}

function SourceFilter({ locale, options, scopeKey, total, selected, onToggle, onReset }: {
  locale: Locale;
  options: readonly SourceOption[];
  scopeKey: string;
  total: number;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onReset: () => void;
}) {
  const t = messages[locale].sourceScope;
  const bodyId = useId();
  const root = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const allSelected = selected.size === 0;
  const resetBurst = useIconBurst();
  const searching = filterQuery.trim() !== '';
  const visibleOptions = useMemo(() => filterSourceOptions(options, filterQuery, locale), [options, filterQuery, locale]);

  useEffect(() => {
    setFilterQuery('');
  }, [scopeKey]);

  const closeDropdown = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    setFilterQuery('');
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: PointerEvent) => {
      if (root.current && event.target instanceof Node && !root.current.contains(event.target)) closeDropdown(false);
    };
    document.addEventListener('pointerdown', onOutside, true);
    const frame = typeof matchMedia === 'undefined' || !matchMedia('(pointer: coarse)').matches
      ? requestAnimationFrame(() => searchInput.current?.focus({ preventScroll: true }))
      : undefined;
    return () => {
      document.removeEventListener('pointerdown', onOutside, true);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [open, closeDropdown]);

  const clearSearch = useCallback(() => {
    setFilterQuery('');
    searchInput.current?.focus({ preventScroll: true });
  }, []);

  const handleEscape = useCallback((event: KeyboardEvent | ReactKeyboardEvent<HTMLElement>) => {
    const nativeEvent = 'nativeEvent' in event ? event.nativeEvent : event;
    if (!open || event.key !== 'Escape' || nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    if (searching) clearSearch();
    else closeDropdown(true);
  }, [open, searching, clearSearch, closeDropdown]);

  useEffect(() => {
    if (!open) return;
    // Tab can move focus out of the open dropdown without dismissing it.
    const onKeyDown = (event: KeyboardEvent) => {
      const button = trigger.current;
      if (event.key === 'Escape' && !event.defaultPrevented && button?.getClientRects().length && !button.closest('[inert], dialog')) {
        if (event.target instanceof Element && event.target.closest('dialog')) return;
        handleEscape(event);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, handleEscape]);

  return <section ref={root} className={`source-scope source-scope--rail${open ? ' is-open' : ''}`} aria-label={t.aria} onKeyDown={handleEscape}>
    <div className="source-scope-anchor">
      <header className="source-scope-heading">
        <h2>{t.title}</h2>
        <button ref={trigger} type="button" className="source-scope-trigger" aria-expanded={open} aria-controls={bodyId} data-tooltip={open ? t.collapseTip : t.expandTip} onClick={() => { if (open) closeDropdown(false); else setOpen(true); }}>
          <span>{allSelected ? t.all : t.selected(selected.size)}</span><AnimatedIcon name="chevron" size={14} />
        </button>
        {!allSelected && (
          <button type="button" className="source-scope-reset" aria-label={t.resetAria} data-tooltip={t.resetTip} onClick={() => { resetBurst.replay(); onReset(); }}><AnimatedIcon name="reset" size={13} burst={resetBurst.burst} /></button>
        )}
      </header>
      <div className="source-scope-body" id={bodyId} data-open={open ? 'true' : 'false'}>
        <div className="source-scope-controls">
          <div className="source-scope-search">
            <AnimatedIcon name="search" size={13} />
            <input ref={searchInput} type="search" value={filterQuery} onChange={event => setFilterQuery(event.currentTarget.value)} onKeyDown={handleEscape} placeholder={t.searchPlaceholder} aria-label={t.searchAria} />
            {filterQuery !== '' && <button type="button" aria-label={t.clearSearch} onClick={clearSearch}><AnimatedIcon name="close" size={13} /></button>}
          </div>
          {searching ? <div className="source-scope-status">
            <span role="status">{t.searchStatus(visibleOptions.length, options.length, selected.size)}</span>
            {!allSelected && <button type="button" className="source-scope-status-reset" aria-label={t.resetAria} onClick={() => { onReset(); searchInput.current?.focus({ preventScroll: true }); }}>{t.reset}</button>}
          </div> : <button type="button" className="source-scope-all" data-active={allSelected ? 'true' : 'false'} data-source-id="all" aria-pressed={allSelected} aria-label={t.allAria(total)} data-tooltip={t.allTip} onClick={onReset}><span>{t.all}</span><b>{total}</b></button>}
        </div>
        <div className="source-scope-options" role="group" aria-label={t.optionsAria}>
          {visibleOptions.map(({ source, count }) => {
            const label = providerLabel(source.name, locale);
            const active = selected.has(source.id);
            return <button type="button" key={source.id} aria-pressed={active} aria-label={t.sourceAria(label, count)} data-tooltip={t.sourceTip(label, active)} data-source-id={source.id} onClick={() => onToggle(source.id)}><AnimatedIcon name="check" size={13} /><span>{label}</span><b>{count}</b></button>;
          })}
          {visibleOptions.length === 0 && <p className="source-scope-empty">{t.emptySearch}</p>}
        </div>
      </div>
    </div>
  </section>;
}

const ONBOARDING_DISMISSED_KEY = 'roche-quick-start-dismissed-v1';
const COMPACT_VIEWPORT_QUERY = '(max-width: 760px), (orientation: landscape) and (max-height: 500px)';
const QUALITY_NOTICE_AUTO_CLOSE_MS = 5200;

function getInitialOnboardingDismissed(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_DISMISSED_KEY) === '1'
      || window.localStorage.getItem('roche-onboarding-dismissed-v1') === '1';
  } catch {
    return false;
  }
}

function railDefaultOpen() {
  return !matchMedia(COMPACT_VIEWPORT_QUERY).matches;
}

export function App({ initialSnapshot }: { initialSnapshot: Snapshot }) {
  const selfhostMode = useMemo(() => isSelfhostDocument(), []);
  const [locale, setLocale] = useState<Locale>(getStoredLocale);
  const [contentLang, setContentLang] = useState<ContentLanguageMode>(getStoredContentLang);
  const [snapshot, setSnapshot] = useState<Snapshot>(() => selfhostMode ? createEmptySnapshot() : initialSnapshot);
  const [initialView] = useState(() => parseUrlHash(readLocationHash()));
  const [initialRegion] = useState(() => findAnchorRegion(initialView.region));
  const [customState, setCustomState] = useState<CustomFeedState>(() => selfhostMode ? { configs: [], sources: [], events: [] } : loadCustomState());
  const [board, setBoard] = useState<Board>(initialView.board ?? 'all');
  const [techTrack, setTechTrack] = useState<TechTrack>(initialView.track ?? 'releases');
  const [layout, setLayout] = useState<Layout>(initialView.layout ?? 'globe');
  const initialReleaseTrack = initialView.board === 'tech' && (initialView.track ?? 'releases') === 'releases';
  const [period, setPeriod] = useState<Period>(initialReleaseTrack ? 'week' : initialView.period ?? 'week');
  const [releasePeriod, setReleasePeriod] = useState<Period>(initialReleaseTrack ? initialView.period ?? 'week' : 'week');
  const [readingState, setReadingState] = useState(loadReadingState);
  const [arrivalState, setArrivalState] = useState(loadArrivalState);
  const [readingFilter, setReadingFilter] = useState<ReadingFilter>(initialView.view ?? 'all');
  const [themeFilter, setThemeFilter] = useState<ThemeId | null>(initialView.theme ?? null);
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const id = initialView.event;
    if (!id || selfhostMode) return null;
    return initialSnapshot.events.some(event => event.id === id) || customState.events.some(event => event.id === id) ? id : null;
  });
  const [pinnedEvent, setPinnedEvent] = useState<NewsEvent | null>(null);
  const [eventGroup, setEventGroup] = useState<EventGroup | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [sourcesFilter, setSourcesFilter] = useState<'all' | 'failed'>('all');
  const [sourcesTab, setSourcesTab] = useState<'catalog' | 'manage'>('catalog');
  const [sessionOverrides, setSessionOverrides] = useState<ReadonlyMap<string, { source: SourceStatus; events: NewsEvent[] }>>(() => new Map());
  const [builtinRetrying, setBuiltinRetrying] = useState<ReadonlySet<string>>(() => new Set());
  const [retryFeedback, setRetryFeedback] = useState<ReadonlyMap<string, RetryFeedback>>(() => new Map());
  const [helpOpen, setHelpOpen] = useState(false);
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [langHubOpen, setLangHubOpen] = useState(false);
  const [companion, setCompanion] = useState<boolean | null>(() => (selfhostMode || location.hostname === '127.0.0.1') ? null : false);
  const companionAvailable = companion === true;
  const [selfhostAuthRequired, setSelfhostAuthRequired] = useState(false);
  const [authLocked, setAuthLocked] = useState(false);
  const [selfhostHydrated, setSelfhostHydrated] = useState(false);
  const [selfhostSyncWarning, setSelfhostSyncWarning] = useState(false);
  const stateVersionsRef = useRef<{ reading?: number; arrivals?: number; letters?: number }>({});
  const lastSyncedJsonRef = useRef<{ reading?: string; arrivals?: string; letters?: string }>({});
  const lastServerRefreshRef = useRef<string | null>(null);
  const readingStateRef = useRef(readingState);
  readingStateRef.current = readingState;
  const arrivalStateRef = useRef(arrivalState);
  arrivalStateRef.current = arrivalState;
  const [mail, setMail] = useState(loadLetters);
  const mailRef = useRef(mail);
  mailRef.current = mail;
  const [modelAvailable, setModelAvailable] = useState(false);
  const [modelFailed, setModelFailed] = useState(false);
  const [observing, setObserving] = useState<'inbox' | 'follow' | 'find' | Letter | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [observationEvent, setObservationEvent] = useState<NewsEvent | null>(null);
  const { unread, unreadCount, unreadKind } = useMemo(() => {
    const unread = new Map<string, Letter>();
    let unreadCount = 0;
    let unreadKind: Letter['kind'] | undefined;
    for (const item of mail.letters) {
      if (item.read) continue;
      unreadCount++;
      if (unreadKind !== 'update') unreadKind = item.kind;
      const prior = unread.get(item.event.id);
      if (!prior || (prior.kind === 'discovery' && item.kind === 'update')) unread.set(item.event.id, item);
    }
    return { unread, unreadCount, unreadKind };
  }, [mail.letters]);
  const letterRef = useRef(unread);
  letterRef.current = unread;
  const [tagFilter, setTagFilter] = useState<string | null>(initialView.tag ?? null);
  const [anchoredRegion, setAnchoredRegion] = useState(initialRegion);
  const [areaScope, setAreaScope] = useState(initialView.area ? initialRegion : null);
  const [railOpen, setRailOpen] = useState(() => (initialView.area && !!initialRegion) || railDefaultOpen());
  const [qualityMode, setQualityMode] = useState<'auto' | 'full' | 'light' | 'adaptive-light'>('auto');
  const quality = qualityMode === 'light' || qualityMode === 'adaptive-light' ? 'light' : 'full';
  const watchFrameRate = qualityMode === 'auto';
  const [reducedMotion, setReducedMotion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [autoRotate, setAutoRotate] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [sceneReady, setSceneReady] = useState(false);
  const [sceneError, setSceneError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [mobileViewport, setMobileViewport] = useState(() => matchMedia(COMPACT_VIEWPORT_QUERY).matches);
  const [zoomSubdued, setZoomSubdued] = useState(false);
  const [chromeOverride, setChromeOverride] = useState<'shown' | 'hidden' | null>(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(getInitialOnboardingDismissed);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [hoveredMarker, setHoveredMarker] = useState<HoveredMarkerPayload | null>(null);
  const hoverOpenTimerRef = useRef<number | undefined>(undefined);
  const hoverCloseTimerRef = useRef<number | undefined>(undefined);
  const pointerInPreviewRef = useRef(false);
  const hoverPositionUpdaterRef = useRef<((x: number, y: number) => void) | null>(null);
  const hoveredMarkerRef = useRef<HoveredMarkerPayload | null>(null);
  hoveredMarkerRef.current = hoveredMarker;
  const mobileViewportRef = useRef(mobileViewport);
  mobileViewportRef.current = mobileViewport;
  const clearHoverPreview = useCallback(() => {
    window.clearTimeout(hoverOpenTimerRef.current);
    window.clearTimeout(hoverCloseTimerRef.current);
    pointerInPreviewRef.current = false;
    setHoveredMarker(null);
  }, []);
  const registerHoverPositionUpdater = useCallback((fn: ((x: number, y: number) => void) | null) => {
    hoverPositionUpdaterRef.current = fn;
  }, []);
  const [qualityNotice, setQualityNotice] = useState<'hidden' | 'open'>('hidden');
  const [qualityNoticePaused, setQualityNoticePaused] = useState(false);
  const prevQualityMode = useRef(qualityMode);
  const restoreSceneView = useRef(!!(initialRegion || selectedId));
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const scene = useRef<AtlasScene | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const backupInput = useRef<HTMLInputElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const rangeSelect = useRef<HTMLButtonElement>(null);
  const waitlistTriggerRef = useRef<HTMLButtonElement>(null);
  const chromeBookmark = useRef<HTMLButtonElement>(null);
  const helpTrigger = useRef<HTMLButtonElement>(null);
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const t = messages[locale];
  const isReleaseTrack = board === 'tech' && techTrack === 'releases';
  const activePeriod = isReleaseTrack ? releasePeriod : period;

  const openRail = useCallback(() => setRailOpen(true), []);

  const dismissOnboarding = useCallback(() => {
    setOnboardingDismissed(true);
    try {
      window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, '1');
    } catch {
      // Ignore storage failures in private modes.
    }
  }, []);

  const closeOnboarding = () => {
    dismissOnboarding();
    setOnboardingOpen(false);
    requestAnimationFrame(() => helpTrigger.current?.focus({ preventScroll: true }));
  };

  const updateReading = useCallback((update: (state: ReadingState) => ReadingState) => {
    setReadingState(current => {
      const next = update(current);
      saveReadingState(next);
      return next;
    });
  }, []);
  const updateArrival = useCallback((update: (state: ArrivalState) => ArrivalState) => {
    setArrivalState(current => {
      const next = update(current);
      saveArrivalState(next);
      return next;
    });
  }, []);
  const markEventRead = useCallback((id: string) => {
    updateReading(state => markRead(state, id));
    updateArrival(state => markEventSeen(state, id));
  }, [updateArrival, updateReading]);
  const starEvent = useCallback((id: string) => updateReading(state => toggleStarred(state, id)), [updateReading]);
  const changeReadingFilter = (filter: ReadingFilter) => {
    setReadingFilter(filter);
    setEventGroup(null);
  };
  const toggleThemeFilter = (theme: ThemeId) => {
    setThemeFilter(current => current === theme ? null : theme);
    setEventGroup(null);
  };


  const activeSnapshot = useMemo<Snapshot>(() => {
    const hasSession = sessionOverrides.size > 0;
    const baseSources = hasSession
      ? snapshot.sources.map(source => sessionOverrides.get(source.id)?.source ?? source)
      : snapshot.sources;
    const baseEvents = hasSession
      ? [...snapshot.events.filter(event => !sessionOverrides.has(event.sourceId)), ...[...sessionOverrides.values()].flatMap(entry => entry.events)]
      : snapshot.events;
    if (!customState.sources.length) {
      return hasSession ? { ...snapshot, sources: baseSources, events: baseEvents } : snapshot;
    }
    const hidden = new Set(customState.configs.filter(cfg => cfg.watchOnly).map(cfg => cfg.id));
    const personal = customState.sources.filter(source => !hidden.has(source.id));
    const replaced = new Set(baseSources.filter(source => personal.some(item => item.url === source.url)).map(source => source.id));
    return {
      ...snapshot,
      sources: [...baseSources.filter(source => !replaced.has(source.id)), ...personal],
      events: [...baseEvents.filter(event => !replaced.has(event.sourceId)), ...customState.events.filter(event => !hidden.has(event.sourceId))],
    };
  }, [snapshot, customState, sessionOverrides]);
  const customSourceIds = useMemo(() => new Set(customState.configs.map(cfg => cfg.id)), [customState.configs]);
  const sessionRefreshedIds = useMemo(() => new Set(sessionOverrides.keys()), [sessionOverrides]);
  const openSourcesModal = useCallback((initial: 'all' | 'failed' = 'all', tab: 'catalog' | 'manage' = 'catalog') => {
    setSourcesFilter(initial);
    setSourcesTab(tab);
    setBackupFeedback(null);
    setSourcesOpen(true);
  }, []);
  const tags = useMemo(() => [...new Set(activeSnapshot.events.flatMap(event => event.tags ?? []))], [activeSnapshot]);

  const eventMap = useMemo(() => new Map(activeSnapshot.events.map(event => [event.id, event])), [activeSnapshot]);
  const sourceMap = useMemo(() => new Map(activeSnapshot.sources.map(source => [source.id, source])), [activeSnapshot]);
  const relatedEventsMap = useMemo(() => buildRelatedEventsMap(activeSnapshot.events), [activeSnapshot.events]);
  const selectedEvent = selectedId ? (pinnedEvent?.id === selectedId ? pinnedEvent : eventMap.get(selectedId)) ?? null : null;
  const selectedRelatedEvents = useMemo(() => {
    if (!selectedEvent) return [];
    const ids = relatedEventsMap.get(selectedEvent.id);
    if (!ids?.length) return [];
    return ids.map(id => eventMap.get(id)).filter((item): item is NewsEvent => Boolean(item));
  }, [selectedEvent, relatedEventsMap, eventMap]);
  const selectedSource = selectedEvent ? sourceMap.get(selectedEvent.sourceId) : undefined;
  const selectedRef = useRef(selectedEvent);
  selectedRef.current = selectedEvent;
  const applySelfhostData = useCallback((srvSources: readonly ServerSourceRow[], srvSnapshot: Snapshot) => {
    setSnapshot(current => ({
      ...current,
      schemaVersion: 1,
      generatedAt: srvSnapshot.generatedAt,
      sources: [],
      events: [],
    }));
    setCustomState({
      configs: serverRowsToCustomConfigs(srvSources),
      sources: srvSnapshot.sources,
      events: srvSnapshot.events,
    });
  }, []);

  const hydrateFromSelfhost = useCallback(async (signal?: AbortSignal) => {
    try {
      const [srvSnap, srvSources, srvState] = await Promise.all([
        fetchSelfhostSnapshot(signal),
        fetchSelfhostSources(signal),
        fetchSelfhostState(signal),
      ]);
      if (signal?.aborted) return;
      applySelfhostData(srvSources, srvSnap);
      if (srvState.reading) {
        stateVersionsRef.current.reading = srvState.reading.version;
        const merged = mergeReadingState(readingStateRef.current, srvState.reading.data);
        lastSyncedJsonRef.current.reading = JSON.stringify(srvState.reading.data);
        setReadingState(merged);
        saveReadingState(merged);
      } else {
        lastSyncedJsonRef.current.reading = undefined;
      }
      if (srvState.arrivals) {
        stateVersionsRef.current.arrivals = srvState.arrivals.version;
        const merged = mergeArrivalState(arrivalStateRef.current, srvState.arrivals.data);
        lastSyncedJsonRef.current.arrivals = JSON.stringify(srvState.arrivals.data);
        setArrivalState(merged);
        saveArrivalState(merged);
      } else {
        lastSyncedJsonRef.current.arrivals = undefined;
      }
      if (srvState.letters) {
        stateVersionsRef.current.letters = srvState.letters.version;
        const merged = mergeLetterState(mailRef.current, srvState.letters.data);
        lastSyncedJsonRef.current.letters = JSON.stringify(srvState.letters.data);
        setMail(merged);
      } else {
        lastSyncedJsonRef.current.letters = undefined;
      }
      setSelfhostSyncWarning(false);
      setSelfhostHydrated(true);
    } catch (err) {
      if (signal?.aborted) return;
      if (err instanceof AuthRequiredError) {
        setAuthLocked(true);
      } else {
        setSelfhostSyncWarning(true);
      }
    }
  }, [applySelfhostData]);

  const selfhostRefreshConfig = useMemo(() => (selfhostMode ? {
    enabled: true,
    refreshSource: async (id: string): Promise<boolean> => {
      try {
        const res = await triggerSelfhostRefresh(id);
        applySelfhostData(res.sources, res.snapshot);
        setSelfhostSyncWarning(false);
        return res.run.failCount === 0;
      } catch (err) {
        if (err instanceof AuthRequiredError) setAuthLocked(true);
        return false;
      }
    },
  } : undefined), [selfhostMode, applySelfhostData]);

  const feedRefresh = useFeedRefresh(customState, setCustomState, companion, () => setPinnedEvent(current => current ?? selectedRef.current), selfhostRefreshConfig);
  const scopeEvents = useMemo(() => activeSnapshot.events.filter(event => matchesScope(event, board, techTrack)), [activeSnapshot.events, board, techTrack]);
  const areaPlaces = useMemo(() => areaScope ? indexRegionLocations(activeSnapshot.events, areaScope) : null, [areaScope, activeSnapshot.events]);
  const editionEnd = Date.parse(snapshot.generatedAt);
  // A live subscription may be newer than the offline edition. It must not age unrelated feeds out of view.
  const feedEnds = useMemo(() => {
    const latest = new Map<string, number>();
    const now = Date.now();
    for (const event of customState.events) {
      const time = Date.parse(event.publishedAt);
      if (time <= now && time > (latest.get(event.sourceId) ?? editionEnd)) latest.set(event.sourceId, time);
    }
    return latest;
  }, [editionEnd, customState.events]);
  const deferredQuery = useDeferredValue(query);
  const searchIndex = useMemo(() => {
    const target = resolveTargetContentLocale(locale, contentLang);
    const map = new Map<string, string>();
    for (const event of scopeEvents) {
      const localized = target ? event.i18n?.[target] : undefined;
      map.set(event.id, [
        event.title,
        event.titleOriginal,
        event.summary,
        ...event.facts,
        localized?.title,
        localized?.summary,
        ...(localized?.facts ?? []),
        event.kind,
        ...(event.tags ?? []),
        ...(event.security?.identifiers ?? []),
        kindLabel(event.kind, 'zh-CN'),
        kindLabel(event.kind, 'en'),
        themeLabel(event.theme, 'zh-CN'),
        themeLabel(event.theme, 'en'),
        ...event.locations.flatMap(g => [g.label, placeLabel(g.label, 'zh-CN'), placeLabel(g.label, 'en')]),
        ...event.sources.map(s => s.name),
        ...event.sources.map(s => providerLabel(s.name, 'zh-CN')),
        ...event.sources.map(s => providerLabel(s.name, 'en')),
      ].join(' ').toLocaleLowerCase());
    }
    return map;
  }, [scopeEvents, locale, contentLang]);
  const matchingEvents = useMemo(() => {
    const tokens = deferredQuery.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return scopeEvents.filter(event => {
      if (areaPlaces && !areaPlaces.has(event.id)) return false;
      if (tagFilter && !(event.tags ?? []).includes(tagFilter)) return false;
      if (Date.parse(event.publishedAt) > (feedEnds.get(event.sourceId) ?? editionEnd) + 300_000) return false;
      if (!tokens.length) return true;
      const haystack = searchIndex.get(event.id) ?? '';
      return tokens.every(token => haystack.includes(token));
    });
  }, [scopeEvents, areaPlaces, editionEnd, feedEnds, deferredQuery, tagFilter, searchIndex]);
  const candidates = useMemo(() => {
    const duration = (activePeriod === 'day' ? 1 : 7) * 86_400_000;
    return matchingEvents.filter(event => activePeriod === 'all' || Date.parse(event.publishedAt) >= (feedEnds.get(event.sourceId) ?? editionEnd) - duration)
      .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  }, [matchingEvents, editionEnd, feedEnds, activePeriod]);
  const sourceMatched = useMemo(() => sourceFilter.size === 0 ? candidates : candidates.filter(event => sourceFilter.has(event.sourceId)), [candidates, sourceFilter]);
  const themeMatched = useMemo(() => themeFilter ? sourceMatched.filter(event => event.theme === themeFilter) : sourceMatched, [sourceMatched, themeFilter]);
  const readIds = useMemo(() => new Set(readingState.readIds), [readingState.readIds]);
  const starredIds = useMemo(() => new Set(readingState.starredIds), [readingState.starredIds]);
  const seenIds = useMemo(() => new Set(arrivalState.seenIds), [arrivalState.seenIds]);
  const newIds = useMemo(() => {
    const ids = new Set<string>();
    for (const event of activeSnapshot.events) {
      if (isNewArrival(event.id, seenIds, readIds)) ids.add(event.id);
    }
    return ids;
  }, [activeSnapshot.events, seenIds, readIds]);
  useEffect(() => { saveLetters(mail); }, [mail]);
  useEffect(() => {
    if (!modelAvailable || !mail.enabled || !mail.modelEnabled) return;
    const samples = [...mail.interests];
    for (const id of starredIds) {
      const event = eventMap.get(id);
      if (event) samples.push(event.titleOriginal.slice(0, 180));
      if (samples.length >= 16) break;
    }
    for (const cfg of customState.configs) if (!cfg.watchOnly) samples.push(...(cfg.tags ?? []));
    const texts = samples.filter(text => text && !/https?:\/\//i.test(text)).slice(0, 20);
    if (!texts.length) {
      setMail(state => state.learned?.length ? { ...state, learned: [] } : state);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/atlas-companion/interests', {
          method: 'POST', headers: { 'content-type': 'application/json' }, signal: controller.signal,
          body: JSON.stringify({ samples: texts }),
        });
        if (!response.ok) throw Error('Local model unavailable');
        const { topics } = await response.json();
        if (!controller.signal.aborted) {
          setMail(state => ({ ...state, learned: topics }));
          setModelFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) setModelFailed(true);
      }
    }, 1000);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [modelAvailable, mail.enabled, mail.modelEnabled, mail.interests, starredIds, eventMap, customState.configs]);
  const delivery = useLetterDelivery(mail, setMail, snapshot, customState, starredIds, companion);
  const readingCounts = useMemo(() => ({
    all: themeMatched.length,
    new: themeMatched.filter(event => newIds.has(event.id)).length,
    unread: themeMatched.filter(event => !readIds.has(event.id)).length,
    read: themeMatched.filter(event => readIds.has(event.id)).length,
    starred: themeMatched.filter(event => starredIds.has(event.id)).length,
  }), [themeMatched, newIds, readIds, starredIds]);
  const applyReadingFilter = useCallback((events: NewsEvent[]) => {
    if (readingFilter === 'new') return events.filter(event => newIds.has(event.id));
    if (readingFilter === 'unread') return events.filter(event => !readIds.has(event.id));
    if (readingFilter === 'read') return events.filter(event => readIds.has(event.id));
    if (readingFilter === 'starred') return events.filter(event => starredIds.has(event.id));
    return events;
  }, [readingFilter, newIds, readIds, starredIds]);
  const filtered = useMemo(() => applyReadingFilter(themeMatched), [applyReadingFilter, themeMatched]);

  const areaEvents = useMemo(() => {
    if (!areaPlaces) return filtered;
    return filtered.map(event => {
      const locations = areaPlaces.get(event.id)!;
      return locations.length === event.locations.length ? event : { ...event, locations };
    });
  }, [areaPlaces, filtered]);

  const sceneEvents = useMemo(() => {
    // A letter can refer to an older edition, a watch-only feed or an unsaved preview.
    if (observationEvent && observationEvent === selectedEvent && !areaEvents.some(event => event.id === observationEvent.id)) {
      return [...areaEvents, observationEvent];
    }
    return areaEvents;
  }, [areaEvents, observationEvent, selectedEvent]);
  const sourceOptions = useMemo(() => {
    const boardSourceIds = new Set(scopeEvents.map(event => event.sourceId));
    const stats = new Map<string, { count: number; latestAt?: number }>();
    for (const event of candidates) {
      const stat = stats.get(event.sourceId) ?? { count: 0 };
      const publishedAt = Date.parse(event.publishedAt);
      stat.count++;
      if (Number.isFinite(publishedAt)) stat.latestAt = Math.max(stat.latestAt ?? publishedAt, publishedAt);
      stats.set(event.sourceId, stat);
    }
    return activeSnapshot.sources.filter(source => boardSourceIds.has(source.id)).map(source => {
      const stat = stats.get(source.id);
      return { source, count: stat?.count ?? 0, latestAt: stat?.latestAt ?? 0 };
    });
  }, [activeSnapshot.sources, scopeEvents, candidates]);
  const sourceScopeKey = `${board}:${board === 'tech' ? techTrack : 'general'}`;
  const unlocatedEvents = useMemo(() => filtered.filter(event => event.locations.length === 0), [filtered]);
  const railEvents = useMemo(() => {
    if (eventGroup?.kind === 'unlocated') return unlocatedEvents;
    if (eventGroup?.kind === 'place') return filtered.filter(event => eventGroup.ids.includes(event.id));
    return filtered;
  }, [filtered, eventGroup, unlocatedEvents]);
  const areaGroups = useMemo(() => {
    if (!areaPlaces) return null;
    const local: NewsEvent[] = [], associated: NewsEvent[] = [];
    for (const event of railEvents) {
      (areaPlaces.get(event.id)?.some(place => place.relation === 'event') ? local : associated).push(event);
    }
    return { local, associated };
  }, [areaPlaces, railEvents]);
  const hasSourceHistory = activePeriod !== 'all' && sourceFilter.size > 0 && sourceMatched.length === 0
    && matchingEvents.some(event => sourceFilter.has(event.sourceId));
  const releaseEmpty = isReleaseTrack && candidates.length === 0 && !query.trim();
  const hasReleaseHistory = isReleaseTrack && scopeEvents.length > 0;
  const sourceOk = activeSnapshot.sources.filter(source => source.status === 'ok').length;
  const failedSourceCount = activeSnapshot.sources.length - sourceOk;
  const areaName = areaScope ? regionName(areaScope, locale) : null;
  const railTitle = areaName ? t.regionBrowse.title(areaName) : eventGroup?.kind === 'unlocated' ? t.footer.global : eventGroup ? t.rail.regionTitle : board === 'tech' ? t.rail.techTitle : t.rail.worldTitle;
  const placeCount = useMemo(() => countPlaceLinks(sceneEvents), [sceneEvents]);
  const placeDigits = useMemo(() => countPlaceLinks(activeSnapshot.events).toString().length, [activeSnapshot.events]);
  const eventDigits = activeSnapshot.events.length.toString().length;
  const snapshotDay = formatEditionDay(activeSnapshot.generatedAt, locale);
  const viewState: UrlViewState = {
    board, track: techTrack, layout, period: activePeriod, theme: themeFilter ?? undefined,
    region: (areaScope ?? anchoredRegion)?.id, area: !!areaScope, tag: tagFilter ?? undefined,
    view: readingFilter, event: selectedEvent?.id,
  };
  const serializedHash = serializeUrlHash(viewState);

  useEffect(() => { writeLocationHash(serializedHash); }, [serializedHash]);
  useEffect(() => {
    const onHashChange = () => {
      const hash = readLocationHash();
      if (hash === serializedHash) return;
      const next = parseUrlHash(hash);
      const nextBoard = next.board ?? 'all';
      const track = next.track ?? 'releases';
      const region = findAnchorRegion(next.region);
      setBoard(nextBoard);
      setTechTrack(track);
      setLayout(next.layout ?? 'globe');
      if (nextBoard === 'tech' && track === 'releases') setReleasePeriod(next.period ?? 'week');
      else setPeriod(next.period ?? 'week');
      setThemeFilter(next.theme ?? null);
      setTagFilter(next.tag ?? null);
      setReadingFilter(next.view ?? 'all');
      setAnchoredRegion(region);
      setAreaScope(next.area ? region : null);
      setEventGroup(null);
      if (next.area && region) openRail();
      if (next.event && eventMap.has(next.event)) {
        setSelectedId(next.event);
        setPinnedEvent(null);
      }
      restoreSceneView.current = !sceneReady;
      if (sceneReady) {
        scene.current?.setAnchorRegion(region, region !== null);
        if (next.event && eventMap.has(next.event)) scene.current?.focusEvent(next.event);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [eventMap, openRail, sceneReady, serializedHash]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = t.meta.title;
    storeLocale(locale);
  }, [locale, t]);

  useEffect(() => { storeContentLang(contentLang); }, [contentLang]);

  const {
    canHoverGlobeMarkers,
    canAutoSubdueChrome,
    scenePaused,
  } = deriveInteractionLayers({
    mobileViewport,
    railOpen,
    hasSelectedEvent: Boolean(selectedEvent),
    hasEventGroup: Boolean(eventGroup),
    searchOpen,
    sourcesOpen,
    observing: Boolean(observing),
    helpOpen,
    onboardingOpen,
    commandOpen,
    waitlistOpen,
    langHubOpen,
    authLocked: selfhostMode && authLocked,
  });
  const canHoverGlobeMarkersRef = useRef(canHoverGlobeMarkers);
  canHoverGlobeMarkersRef.current = canHoverGlobeMarkers;
  const chromeHidden = canAutoSubdueChrome && !sceneError && (
    chromeOverride === 'hidden' ? true : chromeOverride === 'shown' ? false : zoomSubdued
  );
  const sceneRailOpen = railOpen && !chromeHidden;
  const onSceneZoom = useEffectEvent((zoom: number) => {
    if (!zoomSubdued && zoom <= 0.86) {
      if (document.activeElement?.closest('[data-edge-chrome]')) {
        chromeBookmark.current?.focus({ preventScroll: true });
      }
      setZoomSubdued(true);
      setChromeOverride(null);
    } else if (zoomSubdued && zoom >= 0.90) {
      setZoomSubdued(false);
      setChromeOverride(null);
    }
  });

  useEffect(() => {
    if (!canvas.current || !overlay.current) return;
    try {
      scene.current = new AtlasScene({ canvas: canvas.current, overlay: overlay.current,
        onReady: () => setSceneReady(true), onError: message => setSceneError(message),
        onZoomChange: zoom => onSceneZoom(zoom),
        onSlowInteraction: () => setQualityMode(mode => mode === 'auto' ? 'adaptive-light' : mode),
        onViewReset: () => {
          setZoomSubdued(false);
          setChromeOverride(null);
        },
        onMarkerHoverPosition: (x, y) => {
          hoverPositionUpdaterRef.current?.(x, y);
        },
        onMarkerHover: payload => {
          window.clearTimeout(hoverOpenTimerRef.current);
          if (!payload) {
            window.clearTimeout(hoverCloseTimerRef.current);
            hoverCloseTimerRef.current = window.setTimeout(() => {
              if (!pointerInPreviewRef.current) setHoveredMarker(null);
            }, 260);
            return;
          }
          window.clearTimeout(hoverCloseTimerRef.current);
          if (!canHoverGlobeMarkersRef.current) return;
          if (hoveredMarkerRef.current) {
            setHoveredMarker(payload);
          } else {
            hoverOpenTimerRef.current = window.setTimeout(() => {
              if (canHoverGlobeMarkersRef.current) {
                setHoveredMarker(payload);
              }
            }, 180);
          }
        },
        onPick: (id, groupIds) => {
          clearHoverPreview();
          const letter = groupIds.length === 1 && letterRef.current.get(groupIds[0]);
          if (letter) { setObserving(letter); return; }
          if (groupIds.length > 1) {
            setSelectedId(null);
            setPinnedEvent(null);
            setEventGroup({ kind: 'place', ids: groupIds });
            openRail();
          } else { setSelectedId(id); setPinnedEvent(null); markEventRead(id); }
        },
      });
    } catch (error) { setSceneError(error instanceof Error ? error.message : messages[localeRef.current].scene.initError); }
    return () => {
      window.clearTimeout(hoverOpenTimerRef.current);
      window.clearTimeout(hoverCloseTimerRef.current);
      scene.current?.dispose();
      scene.current = null;
    };
  }, [clearHoverPreview, markEventRead, openRail]);

  const dismissQualityNotice = useCallback(() => {
    setQualityNotice('hidden');
  }, []);

  useEffect(() => {
    if (prevQualityMode.current === 'auto' && qualityMode === 'adaptive-light') {
      setQualityNoticePaused(false);
      setQualityNotice('open');
    } else if (qualityMode !== 'adaptive-light' && qualityNotice === 'open') {
      setQualityNotice('hidden');
    }
    prevQualityMode.current = qualityMode;
  }, [qualityMode, qualityNotice]);

  useEffect(() => {
    if (qualityNotice !== 'open' || qualityNoticePaused) return;
    const timer = window.setTimeout(dismissQualityNotice, QUALITY_NOTICE_AUTO_CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [qualityNotice, qualityNoticePaused, dismissQualityNotice]);

  useEffect(() => {
    scene.current?.setLocale(locale, contentLang);
  }, [locale, contentLang]);

  useEffect(() => {
    if (!selfhostMode && location.hostname !== '127.0.0.1') return;
    const controller = new AbortController();
    fetchSelfhostHealth(AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]))
      .then(data => {
        if (controller.signal.aborted) return;
        const isSelfhost = data?.ok === true && data.mode === 'selfhost';
        const available = isSelfhost || (data?.ok === true && data.mode === 'companion' && data.version >= 2);
        setCompanion(available);
        setModelAvailable(available && data.interests === true);
        if (isSelfhost) {
          lastServerRefreshRef.current = data.lastRefreshedAt ?? null;
          setSelfhostAuthRequired(Boolean(data.authRequired));
          if (data.authRequired && !data.authenticated) {
            setAuthLocked(true);
          } else {
            setAuthLocked(false);
            void hydrateFromSelfhost(controller.signal);
          }
        }
      })
      .catch(() => { if (!controller.signal.aborted) setCompanion(false); });
    return () => controller.abort();
  }, [selfhostMode, hydrateFromSelfhost]);

  useEffect(() => {
    if (!selfhostMode || !selfhostHydrated || authLocked) return;
    const payload = readingState;
    const json = JSON.stringify(payload);
    if (lastSyncedJsonRef.current.reading === json) return;
    const timer = window.setTimeout(() => {
      void putSelfhostState('reading', stateVersionsRef.current.reading, payload)
        .then(res => {
          stateVersionsRef.current.reading = res.version;
          lastSyncedJsonRef.current.reading = JSON.stringify(res.data);
          setSelfhostSyncWarning(false);
          if (res.merged) {
            setReadingState(res.data);
            saveReadingState(res.data);
          }
        })
        .catch(err => {
          if (err instanceof AuthRequiredError) setAuthLocked(true);
          else setSelfhostSyncWarning(true);
        });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [selfhostMode, selfhostHydrated, authLocked, readingState]);

  useEffect(() => {
    if (!selfhostMode || !selfhostHydrated || authLocked) return;
    const payload = arrivalState;
    const json = JSON.stringify(payload);
    if (lastSyncedJsonRef.current.arrivals === json) return;
    const timer = window.setTimeout(() => {
      void putSelfhostState('arrivals', stateVersionsRef.current.arrivals, payload)
        .then(res => {
          stateVersionsRef.current.arrivals = res.version;
          lastSyncedJsonRef.current.arrivals = JSON.stringify(res.data);
          setSelfhostSyncWarning(false);
          if (res.merged) {
            setArrivalState(res.data);
            saveArrivalState(res.data);
          }
        })
        .catch(err => {
          if (err instanceof AuthRequiredError) setAuthLocked(true);
          else setSelfhostSyncWarning(true);
        });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [selfhostMode, selfhostHydrated, authLocked, arrivalState]);

  useEffect(() => {
    if (!selfhostMode || !selfhostHydrated || authLocked) return;
    const payload = mail;
    const json = JSON.stringify(payload);
    if (lastSyncedJsonRef.current.letters === json) return;
    const timer = window.setTimeout(() => {
      void putSelfhostState('letters', stateVersionsRef.current.letters, payload)
        .then(res => {
          stateVersionsRef.current.letters = res.version;
          lastSyncedJsonRef.current.letters = JSON.stringify(res.data);
          setSelfhostSyncWarning(false);
          if (res.merged) setMail(res.data);
        })
        .catch(err => {
          if (err instanceof AuthRequiredError) setAuthLocked(true);
          else setSelfhostSyncWarning(true);
        });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [selfhostMode, selfhostHydrated, authLocked, mail]);

  useEffect(() => {
    if (!selfhostMode || !selfhostHydrated || authLocked) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void fetchSelfhostHealth()
        .then(health => {
          if (health.authRequired && !health.authenticated) {
            setAuthLocked(true);
            return;
          }
          if (health.lastRefreshedAt && health.lastRefreshedAt !== lastServerRefreshRef.current) {
            lastServerRefreshRef.current = health.lastRefreshedAt;
            void Promise.all([fetchSelfhostSnapshot(), fetchSelfhostSources()])
              .then(([srvSnap, srvSources]) => applySelfhostData(srvSources, srvSnap))
              .catch(() => {});
          }
        })
        .catch(() => {});
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [selfhostMode, selfhostHydrated, authLocked, applySelfhostData]);

  const visibleNewIds = useMemo(
    () => railEvents.filter(event => newIds.has(event.id)).map(event => event.id),
    [railEvents, newIds],
  );
  const markVisibleBatchSeen = useCallback(() => {
    if (!visibleNewIds.length) return;
    updateArrival(state => markSeenBatch(state, visibleNewIds));
  }, [visibleNewIds, updateArrival]);

  useEffect(() => {
    scene.current?.update({ events: sceneEvents, unread, newIds, layout, selectedId, reducedMotion, autoRotate, quality, watchFrameRate, railOpen: sceneRailOpen, paused: scenePaused });
  }, [sceneEvents, unread, newIds, layout, selectedId, reducedMotion, autoRotate, quality, watchFrameRate, sceneRailOpen, scenePaused]);
  useEffect(() => {
    if (!canHoverGlobeMarkers) clearHoverPreview();
  }, [canHoverGlobeMarkers, clearHoverPreview]);
  useEffect(() => {
    scene.current?.setHoverPause(Boolean(hoveredMarker));
  }, [hoveredMarker]);
  useEffect(() => {
    if (!sceneReady || !restoreSceneView.current) return;
    restoreSceneView.current = false;
    scene.current?.setAnchorRegion(anchoredRegion, anchoredRegion !== null);
    if (selectedId) scene.current?.focusEvent(selectedId);
  }, [anchoredRegion, sceneReady, selectedId]);

  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => {
      if (!media.matches) return;
      setReducedMotion(true);
      setAutoRotate(false);
    };
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    const media = matchMedia(COMPACT_VIEWPORT_QUERY);
    const change = () => setMobileViewport(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => { if (searchOpen) searchInput.current?.focus(); }, [searchOpen]);
  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setQuery('');
    searchToggle.current?.focus({ preventScroll: true });
  }, []);
  const selectEvent = useCallback((id: string) => {
    setSelectedId(id); setPinnedEvent(null);
    markEventRead(id);
    scene.current?.focusEvent(id);
  }, [markEventRead]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (event.defaultPrevented || event.isComposing) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        if (sourcesOpen || observing || helpOpen || onboardingOpen) return;
        event.preventDefault();
        setCommandOpen(open => !open);
        return;
      }
      if (target?.closest('dialog') || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape') {
        if (searchOpen) closeSearch();
        else if (selectedId !== null) { setSelectedId(null); setPinnedEvent(null); }
        else if (eventGroup !== null) { setEventGroup(null); if (!railDefaultOpen()) setRailOpen(false); }
        else if (areaScope !== null) setAreaScope(null);
        else if (tagFilter !== null) setTagFilter(null);
        else if (themeFilter !== null) setThemeFilter(null);
        else if (readingFilter !== 'all') setReadingFilter('all');
        else if (sourceFilter.size > 0) setSourceFilter(new Set<string>());
        else if (!railDefaultOpen() && railOpen) setRailOpen(false);
        return;
      }
      if (target?.closest('input, select, textarea, [role="listbox"], .atlas-select, .region-anchor, .source-scope-body, .lang-hub, [contenteditable]')) return;
      if (event.key === '/') { event.preventDefault(); setSearchOpen(true); return; }
      if (event.shiftKey && event.key.toLowerCase() === 'a' && !event.repeat) {
        if (visibleNewIds.length > 0) {
          event.preventDefault();
          markVisibleBatchSeen();
        }
        return;
      }
      if (event.key === 's' && selectedId && !event.repeat) {
        event.preventDefault();
        starEvent(selectedId);
        return;
      }
      const direction = event.key === 'j' || event.key === 'ArrowDown' ? 1 : event.key === 'k' || event.key === 'ArrowUp' ? -1 : 0;
      if (!direction || !railEvents.length) return;
      event.preventDefault();
      const index = railEvents.findIndex(item => item.id === selectedId);
      const next = index < 0 ? 0 : Math.max(0, Math.min(railEvents.length - 1, index + direction));
      selectEvent(railEvents[next].id);
      window.requestAnimationFrame(() => document.querySelector('.dispatch-list .event-row.is-active')?.scrollIntoView({ block: 'nearest' }));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [areaScope, closeSearch, eventGroup, helpOpen, markVisibleBatchSeen, observing, onboardingOpen, railEvents, railOpen, readingFilter, searchOpen, selectEvent, selectedId, sourceFilter.size, sourcesOpen, starEvent, tagFilter, themeFilter, visibleNewIds.length]);

  const toggleSource = (id: string) => {
    const next = new Set(sourceFilter);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSourceFilter(next);
    setEventGroup(null);
    if (next.size > 0 && !candidates.some(event => next.has(event.sourceId))) openRail();
  };
  const resetSources = useCallback(() => {
    if (sourceFilter.size === 0) return;
    setSourceFilter(new Set<string>());
    setEventGroup(null);
  }, [sourceFilter.size]);
  const reset = () => {
    setSelectedId(null); setPinnedEvent(null); setEventGroup(null); setRailOpen(railDefaultOpen());
    setAreaScope(null); setThemeFilter(null); setTagFilter(null); setReadingFilter('all');
    setZoomSubdued(false); setChromeOverride(null);
    setLayout('globe'); scene.current?.resetView();
  };
  const retrySource = useCallback(async (source: SourceStatus) => {
    if (customSourceIds.has(source.id)) {
      setRetryFeedback(current => {
        const next = new Map(current);
        next.delete(source.id);
        return next;
      });
      const ok = await feedRefresh.refresh(source.id);
      if (!ok) {
        setRetryFeedback(current => new Map(current).set(source.id, { kind: 'error' }));
      }
      return;
    }
    if (builtinRetrying.has(source.id)) return;
    setBuiltinRetrying(current => new Set(current).add(source.id));
    setRetryFeedback(current => {
      const next = new Map(current);
      next.delete(source.id);
      return next;
    });
    try {
      const existingEvents = activeSnapshot.events.filter(event => event.sourceId === source.id);
      const sampleTheme: ThemeId = existingEvents[0]?.theme ?? (source.id.includes('security') || source.id === 'cisa-advisories' || source.id === 'uk-ncsc' || source.id === 'cert-eu' ? 'security' : 'earth');
      const config: CustomSourceConfig = {
        id: source.id,
        name: source.name,
        url: source.url,
        format: source.id === 'usgs' ? 'geojson' : source.id === 'eonet' ? 'eonet' : 'feed',
        theme: sampleTheme,
        tag: sampleTheme === 'security' ? 'security' : '',
        maxEvents: Math.max(8, existingEvents.length),
      };
      const result = await tryFetchCustomFeed(config, companionAvailable);
      if (result.ok) {
        const normalizedEvents = result.events.map(event => ({
          ...event,
          theme: existingEvents[0]?.theme ?? sampleTheme,
          kind: existingEvents[0]?.kind ?? event.kind,
          locations: event.locations.length ? event.locations : (existingEvents[0]?.locations ?? []),
          tags: sampleTheme === 'security' && !(event.tags?.some(tag => tag.toLowerCase() === 'security'))
            ? [...(event.tags ?? []), 'security']
            : event.tags,
        }));
        const patchedSource: SourceStatus = {
          ...source,
          status: 'ok',
          error: null,
          fetchedAt: result.source.fetchedAt,
          attemptedAt: new Date().toISOString(),
          count: normalizedEvents.length,
        };
        setPinnedEvent(current => current ?? selectedRef.current);
        setSessionOverrides(current => new Map(current).set(source.id, { source: patchedSource, events: normalizedEvents }));
        setRetryFeedback(current => new Map(current).set(source.id, { kind: 'ok' }));
      } else {
        setRetryFeedback(current => new Map(current).set(source.id, {
          kind: result.corsBlocked ? 'cors' : 'error',
          message: result.message,
        }));
      }
    } finally {
      setBuiltinRetrying(current => {
        const next = new Set(current);
        next.delete(source.id);
        return next;
      });
    }
  }, [activeSnapshot.events, builtinRetrying, companionAvailable, customSourceIds, feedRefresh]);

  const retryingIds = useMemo(() => {
    const merged = new Set(feedRefresh.refreshing);
    for (const id of builtinRetrying) merged.add(id);
    return merged;
  }, [builtinRetrying, feedRefresh.refreshing]);

  const changeScope = (next: Board, track = techTrack) => {
    const applicable = new Set(activeSnapshot.events.filter(event => matchesScope(event, next, track)).map(event => event.sourceId));
    setBoard(next); setTechTrack(track); setEventGroup(null);
    if (next !== board) setThemeFilter(current => current && matchesBoard({ theme: current, tags: undefined }, next) ? current : null);
    setTagFilter(null);

    if (next === 'tech' && board !== 'tech') openRail();
    setSourceFilter(current => {
      if (current.size === 0) return current;
      const kept = [...current].filter(id => applicable.has(id));
      return kept.length === current.size ? current : new Set(kept);
    });
  };
  const saveCustomFeed = (config: CustomSourceConfig, source: SourceStatus, events: NewsEvent[]) => {
    setPinnedEvent(current => current ?? selectedRef.current);
    const cleaned: CustomSourceConfig = { ...config, lastError: undefined };
    setCustomState(current => {
      const existing = current.configs.some(item => item.id === cleaned.id);
      const next: CustomFeedState = {
        configs: existing ? current.configs.map(item => item.id === cleaned.id ? cleaned : item) : [...current.configs, cleaned],
        sources: current.sources.some(item => item.id === source.id)
          ? current.sources.map(item => item.id === source.id ? source : item)
          : [...current.sources, source],
        events: [...current.events.filter(event => event.sourceId !== cleaned.id), ...events],
      };
      if (!selfhostMode) saveCustomState(next);
      return next;
    });
    if (selfhostMode) {
      void upsertSelfhostSource({ config: cleaned, source, events })
        .then(res => applySelfhostData(res.sources, res.snapshot))
        .catch(err => {
          if (err instanceof AuthRequiredError) setAuthLocked(true);
          else setSelfhostSyncWarning(true);
        });
    }
  };
  const saveCustomConfigOnly = (config: CustomSourceConfig) => {
    setCustomState(current => {
      const existing = current.configs.some(item => item.id === config.id);
      const next = {
        ...current,
        configs: existing
          ? current.configs.map(item => item.id === config.id ? config : item)
          : [...current.configs, config],
      };
      if (!selfhostMode) saveCustomState(next);
      return next;
    });
    if (selfhostMode) {
      void upsertSelfhostSource({ config })
        .then(res => applySelfhostData(res.sources, res.snapshot))
        .catch(err => {
          if (err instanceof AuthRequiredError) setAuthLocked(true);
          else setSelfhostSyncWarning(true);
        });
    }
  };
  const saveCustomMetadata = (config: CustomSourceConfig) => {
    setCustomState(current => {
      const next = updateCustomSourceMetadata(current, config);
      if (!selfhostMode) saveCustomState(next);
      return next;
    });
    if (selfhostMode) {
      void patchSelfhostSource(config.id, { config })
        .then(res => applySelfhostData(res.sources, res.snapshot))
        .catch(err => {
          if (err instanceof AuthRequiredError) setAuthLocked(true);
          else setSelfhostSyncWarning(true);
        });
    }
  };
  const removeCustomFeed = (id: string) => {
    setMail(current => ({ ...current, watches: current.watches.filter(item => item.sourceId !== id) }));
    setPinnedEvent(current => current ?? selectedRef.current);
    setCustomState(current => {
      const next = clearCustomSource(current, id);
      if (!selfhostMode) saveCustomState(next);
      return next;
    });
    if (selfhostMode) {
      void deleteSelfhostSource(id)
        .then(res => applySelfhostData(res.sources, res.snapshot))
        .catch(err => {
          if (err instanceof AuthRequiredError) setAuthLocked(true);
          else setSelfhostSyncWarning(true);
        });
    }
  };
  const changePeriod = (next: Period) => {
    if (isReleaseTrack) setReleasePeriod(next);
    else setPeriod(next);
    setEventGroup(null);
  };
  const changeAnchor = (region: AnchorRegion | null) => {
    setAnchoredRegion(region);
    scene.current?.setAnchorRegion(region, region !== null);
  };
  const browseArea = (region: AnchorRegion) => {
    setAreaScope(region);
    setEventGroup(null);
    openRail();
  };
  const exitArea = () => {
    setAreaScope(null);
    setEventGroup(null);
  };
  const renderRow = (event: NewsEvent) => {
    const row = <EventRow key={event.id} event={event} active={selectedId === event.id} isRead={readIds.has(event.id)} isNew={newIds.has(event.id)} isStarred={starredIds.has(event.id)} retained={sourceMap.get(event.sourceId)?.status === 'error'} locale={locale} contentLang={contentLang} places={areaPlaces?.get(event.id)} onClick={() => selectEvent(event.id)} />;
    const letter = eventGroup && unread.get(event.id);
    return letter ? <div key={event.id} className="group-letter-row">{row}
      <button className="group-letter" data-letter={letter.kind} onClick={() => setObserving(letter)}>
        {letter.kind === 'update' ? t.tagFilter.update : t.tagFilter.mail} →
      </button>
    </div> : row;
  };
  const openObservation = (event: NewsEvent) => {
    setObserving(null);
    setLayout('globe');
    setObservationEvent(event);
    setPinnedEvent(eventMap.get(event.id) === event ? null : event);
    const { id } = event;
    setSelectedId(id);
    markEventRead(id);
    scene.current?.focusEvent(id);
    if (selectedId === id) requestAnimationFrame(() => document.getElementById('reader-title')?.focus({ preventScroll: true }));
  };
  const openWaitlist = waitlistTarget && !sceneError ? () => { setObserving(null); setSourcesOpen(false); setWaitlistOpen(true); } : undefined;
  const mailLabel = unreadKind === 'update' ? t.tagFilter.update : unreadKind ? t.tagFilter.mail : observatoryCopy[locale].inbox;
  const selectedIndex = useMemo(
    () => (selectedId ? railEvents.findIndex(item => item.id === selectedId) : -1),
    [railEvents, selectedId],
  );
  const activeFilterCount = (query.trim() ? 1 : 0)
    + (tagFilter ? 1 : 0)
    + (themeFilter ? 1 : 0)
    + (sourceFilter.size > 0 ? 1 : 0)
    + (readingFilter !== 'all' ? 1 : 0)
    + (areaScope ? 1 : 0);
  const clearAllFilters = useCallback(() => {
    setQuery('');
    setTagFilter(null);
    setThemeFilter(null);
    setSourceFilter(new Set<string>());
    setReadingFilter('all');
    setAreaScope(null);
    setEventGroup(null);
  }, []);
  const suggestWatchQuery = useCallback((event: NewsEvent) => {
    const firstId = event.security?.identifiers?.[0];
    if (firstId) return firstId;
    const raw = (event.titleOriginal || event.title).trim();
    const compact = raw.split(/\s+/).slice(0, 6).join(' ');
    return compact.slice(0, 64) || raw.slice(0, 64);
  }, []);
  const selectedWatch = useMemo(() => {
    if (!selectedEvent) return undefined;
    const headline = (selectedEvent.titleOriginal || selectedEvent.title).toLocaleLowerCase();
    return mail.watches.find(w => w.sourceId === selectedEvent.sourceId
      && (w.baseline?.id === selectedEvent.id || headline.includes(w.query.toLocaleLowerCase())));
  }, [mail.watches, selectedEvent]);
  const followSelectedEvent = useCallback(() => {
    if (!selectedEvent) return;
    if (selectedWatch) {
      setObserving('follow');
      return;
    }
    const q = suggestWatchQuery(selectedEvent);
    if (!q) return;
    setMail(state => followEvent(state, selectedEvent.sourceId, q, selectedEvent));
  }, [selectedEvent, selectedWatch, suggestWatchQuery]);

  const exportPersonalBackup = useCallback(() => {
    const payload = createPersonalBackup({
      reading: { ...readingState, seenIds: arrivalState.seenIds },
      customConfigs: customState.configs,
      letters: mail,
    });
    const day = new Date().toISOString().slice(0, 10);
    downloadTextFile(`roche-letter-backup-${day}.json`, `${JSON.stringify(payload, null, 2)}\n`, 'application/json;charset=utf-8');
  }, [readingState, arrivalState.seenIds, customState.configs, mail]);

  const importPersonalBackup = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const parsed = parsePersonalBackup(await file.text());
      updateReading(current => ({
        readIds: [...new Set([...parsed.reading.readIds, ...current.readIds])].slice(0, 2000),
        starredIds: [...new Set([...parsed.reading.starredIds, ...current.starredIds])].slice(0, 1000),
      }));
      if (parsed.reading.seenIds?.length) {
        updateArrival(current => ({
          ...current,
          seenIds: [...new Set([...parsed.reading.seenIds!, ...current.seenIds])].slice(0, 3000),
        }));
      }
      const validFormats = new Set(['auto', 'feed', 'json-feed', 'geojson', 'eonet']);
      const validConfigs: CustomSourceConfig[] = [];
      for (const rawCfg of parsed.custom.configs) {
        if (!rawCfg || typeof rawCfg !== 'object' || Array.isArray(rawCfg)) continue;
        const c = rawCfg as Partial<CustomSourceConfig>;
        const safeUrl = typeof c.url === 'string' ? canonicalizeFeedUrl(c.url) : null;
        if (!safeUrl || typeof c.id !== 'string' || !c.id.trim() || c.id.length > 128) continue;
        const safeTheme: ThemeId = typeof c.theme === 'string' && Object.hasOwn(themes, c.theme) ? c.theme as ThemeId : 'earth';
        const safeFormat = typeof c.format === 'string' && validFormats.has(c.format) ? c.format : 'auto';
        const safeTags = Array.isArray(c.tags)
          ? normalizeTags(c.tags.filter((x): x is string => typeof x === 'string').join(','))
          : typeof c.tag === 'string' ? normalizeTags(c.tag) : [];
        validConfigs.push({
          id: c.id.trim(),
          name: typeof c.name === 'string' && c.name.trim() ? c.name.trim().slice(0, 120) : new URL(safeUrl).hostname,
          url: safeUrl,
          format: safeFormat,
          theme: safeTheme,
          tag: safeTags[0] ?? '',
          ...(safeTags.length ? { tags: safeTags } : {}),
          ...(typeof c.refreshMinutes === 'number' && Number.isFinite(c.refreshMinutes) ? { refreshMinutes: Math.max(0, Math.min(1440, Math.round(c.refreshMinutes))) } : {}),
          ...(c.watchOnly === true ? { watchOnly: true } : {}),
          maxEvents: Math.max(1, Math.min(40, Math.round(Number(c.maxEvents) || 15))),
        });
      }
      if (validConfigs.length > 0) {
        setCustomState(current => {
          const existingIds = new Set(current.configs.map(c => c.id));
          const merged = [...current.configs, ...validConfigs.filter(c => !existingIds.has(c.id))].slice(0, 50);
          const next = { ...current, configs: merged };
          saveCustomState(next);
          return next;
        });
      }
      setMail(current => {
        const existingWatchIds = new Set(current.watches.map(w => w.id));
        const restoredWatches = parsed.letters.watches
          .filter((w): w is { id: string; sourceId: string; query: string } =>
            Boolean(w && typeof w === 'object' && !Array.isArray(w)
              && typeof (w as { id?: unknown }).id === 'string' && (w as { id: string }).id.length > 0 && (w as { id: string }).id.length <= 4096
              && typeof (w as { sourceId?: unknown }).sourceId === 'string' && (w as { sourceId: string }).sourceId.length > 0 && (w as { sourceId: string }).sourceId.length <= 256
              && typeof (w as { query?: unknown }).query === 'string' && (w as { query: string }).query.trim().length > 0 && (w as { query: string }).query.length <= 256))
          .map(w => ({ id: w.id, sourceId: w.sourceId, query: w.query.trim() }));
        return {
          ...current,
          enabled: current.enabled || parsed.letters.enabled,
          interests: [...new Set([...current.interests, ...parsed.letters.interests])].slice(0, 100),
          muted: [...new Set([...current.muted, ...parsed.letters.muted])].slice(0, 1000),
          discovered: [...new Set([...current.discovered, ...parsed.letters.discovered])].slice(0, 1000),
          watches: [...current.watches, ...restoredWatches.filter(w => !existingWatchIds.has(w.id))].slice(0, 100),
        };
      });
      setBackupFeedback({
        kind: 'ok',
        text: t.sources.backupRestored(validConfigs.length, parsed.reading.starredIds.length, parsed.letters.watches.length),
      });
    } catch {
      setBackupFeedback({ kind: 'err', text: t.sources.backupFailed });
    }
  }, [t.sources, updateReading]);

  const exportBrief = () => {
    const generatedAt = activeSnapshot.generatedAt;
    const contents = formatMarkdownBrief(railEvents, { title: t.brief.title, generatedAt, locale, contentLang, scopeNote: railTitle });
    const day = new Date(generatedAt).toISOString().slice(0, 10);
    downloadTextFile(`atlas-brief-${day}.md`, contents, 'text/markdown;charset=utf-8');
  };
  const importSnapshot = process.env.NODE_ENV === 'development' ? async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setSourcesOpen(false);
    if (file.size > 8_000_000) { setNotice(t.notice.tooLarge); return; }
    try {
      const next = validateSnapshot(JSON.parse(await file.text()));
      setPinnedEvent(selectedRef.current); setSnapshot(next); setEventGroup(null); setSourceFilter(new Set<string>());
      setNotice(t.notice.imported(next.events.length));
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';
      setNotice(locale === 'zh-CN' ? (detail || t.notice.importFailed) : `${t.notice.importFailed}${detail ? ` (${detail})` : ''}`);
    }
  } : undefined;

  const spinPaused = autoRotate && !reducedMotion && (layout !== 'globe' || Boolean(selectedEvent || anchoredRegion || scenePaused));
  const spinToggle = (
    <button
      type="button"
      className="icon-button scene-spin"
      aria-label={t.scene.spin}
      aria-pressed={autoRotate}
      data-spin-paused={spinPaused ? 'true' : undefined}
      data-tooltip={spinPaused ? t.scene.spinPausedTip : autoRotate ? t.scene.stopSpinTip : t.scene.startSpinTip}
      onClick={() => setAutoRotate(value => {
        const next = !value;
        if (next) setReducedMotion(false);
        return next;
      })}
    >
      <AnimatedIcon name="spin" />
    </button>
  );

  return <div className={`app${selectedEvent ? ' has-reader' : ''}`} data-layout={layout} data-board={board} data-reduced-motion={reducedMotion} data-chrome={chromeHidden ? 'hidden' : 'visible'}>
    <div className="scene-layer" aria-hidden="true"><canvas ref={canvas} /></div>
    <div ref={overlay} className="atlas-overlay" aria-label={t.chrome.mapLabel} />
    <div className="scene-vignette" aria-hidden="true" />
    <header className="topbar" data-edge-chrome="top" inert={chromeHidden}>
      <button type="button" className="brand" onClick={reset} aria-label={t.brand.homeLabel} data-tooltip={t.brand.homeTip}><AtlasMark /><span className="brand-name">{t.brand.primary}<span>{t.brand.secondary}</span></span></button>
      <div className="board-cluster">
        {mobileViewport && <RegionAnchor locale={locale} selected={anchoredRegion} scope={areaScope} onSelect={changeAnchor} onBrowse={browseArea} onExit={exitArea} />}
        <nav className="board-nav" aria-label={t.chrome.boardNav}>{(['all', 'finance', 'tech', 'security', 'earth'] as const).map(id => <button type="button" key={id} className={board === id ? 'active' : ''} aria-pressed={board === id} data-tooltip={t.chrome.boardTips[id]} onClick={() => changeScope(id)}>{t.chrome.boards[id]}</button>)}</nav>
      </div>

      <div className="topbar-tools">
        <button type="button" className="icon-button observe-trigger" data-letter={unreadKind} aria-label={`${observatoryCopy[locale].tabs.inbox} · ${mailLabel} ${unreadCount}`} data-tooltip={unreadKind ? mailLabel : observatoryCopy[locale].inbox} onClick={() => setObserving('inbox')}>
          <AnimatedIcon name="unread" size={18} />
          <span>{observatoryCopy[locale].tabs.inbox}</span>{unreadCount > 0 && <b aria-hidden="true">{unreadKind === 'update' ? '!' : unreadCount}</b>}
        </button>
        {!mobileViewport && <RegionAnchor className="region-anchor--topbar" locale={locale} selected={anchoredRegion} scope={areaScope} onSelect={changeAnchor} onBrowse={browseArea} onExit={exitArea} />}
        <button ref={searchToggle} type="button" className="icon-button search-toggle" aria-label={t.chrome.search} aria-expanded={searchOpen} data-tooltip={t.chrome.searchTip} onClick={() => searchOpen ? closeSearch() : setSearchOpen(true)}><AnimatedIcon name="search" /></button>
        <button type="button" className="icon-button sources-trigger" data-has-errors={failedSourceCount > 0 ? 'true' : undefined} aria-label={t.chrome.sources} data-tooltip={t.chrome.sources} onClick={() => openSourcesModal('all', 'catalog')}><AnimatedIcon name="layers" /></button>
        <button ref={helpTrigger} type="button" className="icon-button help-trigger" aria-label={t.chrome.help} data-tooltip={t.chrome.help} onClick={() => setHelpOpen(true)}><AnimatedIcon name="info" /></button>
        <LanguageHub
          locale={locale}
          contentLang={contentLang}
          open={langHubOpen}
          onOpenChange={setLangHubOpen}
          onLocaleChange={setLocale}
          onContentLangChange={setContentLang}
        />
      </div>
    </header>

    <div className="edition" data-edge-chrome="left" inert={chromeHidden}>
      <div className="edition-masthead">
        <span>{t.chrome.edition}</span>
        <i aria-hidden="true">·</i>
        <time dateTime={activeSnapshot.generatedAt}>{snapshotDay.toUpperCase()} UTC</time>
      </div>
      <div className="scope-stats">
        <span><strong><NumberTicker value={filtered.length} widthDigits={eventDigits} reducedMotion={reducedMotion} /></strong> {t.chrome.clues}</span>
        <i aria-hidden="true">·</i>
        <span><strong><NumberTicker value={placeCount} widthDigits={placeDigits} reducedMotion={reducedMotion} /></strong> {t.chrome.places}</span>
        {readingCounts.new > 0 ? (
          <>
            <i className="edition-triage-sep" aria-hidden="true">·</i>
            <span className="edition-new-count">{t.reading.newArrivals(readingCounts.new)}</span>
          </>
        ) : arrivalState.lastClearedAt && (
          <>
            <i className="edition-triage-sep" aria-hidden="true">·</i>
            <span className="edition-caught-up">{t.reading.allCaughtUp}</span>
          </>
        )}
      </div>
    </div>

    <div className={`rail-dock${selectedEvent ? ' behind-reader' : ''}`} data-edge-chrome="right" data-open={railOpen} data-reduced-motion={reducedMotion} inert={!!selectedEvent || chromeHidden}>
      <button type="button" className="rail-toggle" aria-label={railOpen ? t.rail.collapse : t.rail.expand} aria-expanded={railOpen} aria-controls="dispatch-rail" data-tooltip={railOpen ? t.rail.collapseTip : t.rail.expandTip} onClick={() => setRailOpen(value => !value)}>
        <AnimatedIcon name="fold" size={18} />
        <AnimatedIcon name="globe" size={20} />
        <span className="rail-toggle-count" aria-hidden="true">{railEvents.length}</span>
      </button>
      <aside id="dispatch-rail" className={`dispatch-rail${railOpen ? ' is-open' : ''}`} aria-label={t.rail.aria} inert={!railOpen}>
        <header className="rail-heading">
          <span className="eyebrow">{t.rail.eyebrow}</span>
          <h2>{railTitle}<NumberTicker value={railEvents.length} widthDigits={eventDigits} reducedMotion={reducedMotion || !railOpen || !!selectedEvent} /></h2>
        </header>
        <div className="rail-body">
          {board === 'tech' && <div className="tech-tracks" role="group" aria-label={t.rail.techTracksAria}>
            {techTracks.map(track => <button key={track} type="button" aria-pressed={techTrack === track} onClick={() => changeScope('tech', track)}>{t.rail.techTracks[track]}</button>)}
          </div>}
          <div className="rail-options"><AtlasSelect triggerRef={rangeSelect} className="rail-range-select" ariaLabel={t.rail.rangeAria} tooltip={feedEnds.size ? t.rail.liveRangeTip : t.rail.rangeTip} value={activePeriod} options={[{ value: 'day', label: t.rail.ranges.day }, { value: 'week', label: t.rail.ranges.week }, { value: 'all', label: isReleaseTrack ? t.rail.releaseHistory : t.rail.ranges.all }]} onChange={changePeriod} /><SourceFilter locale={locale} options={sourceOptions} scopeKey={sourceScopeKey} total={candidates.length} selected={sourceFilter} onToggle={toggleSource} onReset={resetSources} /></div>
          {(tags.length > 0 || tagFilter) && <div className="tag-filter-bar" role="group" aria-label={t.tagFilter.aria}>
            <button type="button" aria-pressed={!tagFilter} onClick={() => { setTagFilter(null); setEventGroup(null); }}>{t.tagFilter.all}</button>
            {(tagFilter && !tags.includes(tagFilter) ? [tagFilter, ...tags] : tags).map(tag => <button type="button" key={tag} aria-pressed={tagFilter === tag} onClick={() => { setTagFilter(tagFilter === tag ? null : tag); setEventGroup(null); }}>{t.tagFilter.prefix}{tag}</button>)}
          </div>}
          <div className="reading-filter-bar">
            <div role="group" aria-label={t.reading.aria}>
              {readingFilters.map(filter => <button key={filter} type="button" data-reading-filter={filter} aria-pressed={readingFilter === filter} onClick={() => changeReadingFilter(filter)}>
                {t.reading.filters[filter]}{filter !== 'all' && <b>{readingCounts[filter]}</b>}
              </button>)}
            </div>
            <div className="reading-bar-actions">
              <button
                type="button"
                className="batch-seen-btn"
                disabled={visibleNewIds.length === 0}
                aria-keyshortcuts="Shift+A"
                data-tooltip={t.reading.markBatchSeenTip}
                onClick={markVisibleBatchSeen}
              >
                <AnimatedIcon name="check" size={12} />
                <span>{visibleNewIds.length > 0 ? t.reading.markBatchSeen : t.reading.allCaughtUp}</span>
              </button>
              <button type="button" className="reading-export" disabled={railEvents.length === 0} onClick={exportBrief}>{t.reading.export}</button>
            </div>
          </div>
          {(activeFilterCount > 0 || Boolean(eventGroup) || (Boolean(anchoredRegion) && !areaScope)) && (
            <div className="active-filters-bar" role="region" aria-label={t.rail.clearAllFilters}>
              {anchoredRegion && !areaScope && (
                <span className="filter-pill filter-pill--anchor">
                  <button type="button" className="filter-pill-action" onClick={() => browseArea(anchoredRegion)}>
                    <AnimatedIcon name="pin" size={12} />
                    <span>{t.regionBrowse.view(regionName(anchoredRegion, locale))}</span>
                  </button>
                  <button type="button" className="filter-pill-dismiss" aria-label={t.regionAnchor.clearAria} onClick={() => changeAnchor(null)}>
                    <AnimatedIcon name="close" size={11} />
                  </button>
                </span>
              )}
              {areaScope && (
                <button type="button" className="filter-pill return-link area-exit" onClick={() => { exitArea(); rangeSelect.current?.focus({ preventScroll: true }); }}>
                  <span>{t.regionBrowse.exit}</span>
                  <AnimatedIcon name="close" size={12} />
                </button>
              )}
              {eventGroup && (
                <button type="button" className="filter-pill return-link" data-tooltip={eventGroup.kind === 'place' && !areaScope ? t.rail.backTip : undefined} onClick={() => { setEventGroup(null); if (eventGroup.kind === 'place' && !areaScope) scene.current?.resetView(); }}>
                  <AnimatedIcon name="back" size={12} />
                  <span>{areaScope ? t.regionBrowse.back : t.rail.back}</span>
                </button>
              )}
              {query.trim() && (
                <button type="button" className="filter-pill" aria-label={t.search.clear} onClick={() => setQuery('')}>
                  <span>“{query.trim()}”</span>
                  <AnimatedIcon name="close" size={11} />
                </button>
              )}
              {sourceFilter.size > 0 && (
                <button type="button" className="filter-pill" aria-label={t.sourceScope.resetAria} onClick={resetSources}>
                  <span>{t.sourceScope.selected(sourceFilter.size)}</span>
                  <AnimatedIcon name="close" size={11} />
                </button>
              )}
              {tagFilter && (
                <button type="button" className="filter-pill" onClick={() => { setTagFilter(null); setEventGroup(null); }}>
                  <span>{t.tagFilter.prefix}{tagFilter}</span>
                  <AnimatedIcon name="close" size={11} />
                </button>
              )}
              {themeFilter && (
                <button type="button" className="filter-pill theme-filter-chip" aria-label={t.themeFilter.clear(themeLabel(themeFilter, locale))} onClick={() => toggleThemeFilter(themeFilter)}>
                  <span>{themeLabel(themeFilter, locale)}</span>
                  <AnimatedIcon name="close" size={11} />
                </button>
              )}
              {activeFilterCount > 0 && (
                <button type="button" className="clear-filters-chip" onClick={clearAllFilters}>
                  <span>{t.rail.clearAllFilters} ({activeFilterCount})</span>
                  <AnimatedIcon name="close" size={11} />
                </button>
              )}
            </div>
          )}
          {selfhostMode && selfhostSyncWarning && (
            <div className="selfhost-sync-warn" role="status">{t.selfhost.syncWarning}</div>
          )}
          <div className="dispatch-list" key={`${board === 'tech' ? techTrack : 'general'}:${areaScope?.id ?? ''}`}>
            {selfhostMode && activeSnapshot.sources.length === 0 ? (
              <div className="empty-state selfhost-empty">
                <AnimatedIcon name="layers" size={26} />
                <h3>{t.selfhost.emptyTitle}</h3>
                <p>{t.selfhost.emptyBody}</p>
                <button type="button" className="primary-button" onClick={() => openSourcesModal('all', 'manage')}>
                  {t.selfhost.emptyAction}
                </button>
              </div>
            ) : (
            <>
            {areaGroups ? <>
              {areaGroups.local.length > 0 && <section className="region-result-group"><h3>{t.regionBrowse.events}</h3>{areaGroups.local.map(renderRow)}</section>}
              {areaGroups.associated.length > 0 && <section className="region-result-group"><h3>{t.regionBrowse.associations}</h3>{areaGroups.associated.map(renderRow)}</section>}
            </> : railEvents.map(renderRow)}
            {hasSourceHistory ? <div className="empty-state release-empty">
              <h3>{t.rail.sourceEmptyPeriod}</h3>
              <p>{t.rail.sourceHistoryHint}</p>
              <button type="button" onClick={() => { changePeriod('all'); rangeSelect.current?.focus({ preventScroll: true }); }}>{t.rail.sourceHistoryAction}<AnimatedIcon name="arrow" size={14} /></button>
            </div> : areaName && railEvents.length === 0 ? <div className="empty-state"><h3>{t.regionBrowse.empty(areaName)}</h3><p>{t.regionBrowse.emptyHint}</p></div>
            : !areaScope && releaseEmpty ? <div className="empty-state release-empty">
              <h3>{hasReleaseHistory && activePeriod !== 'all' ? t.rail.releaseEmptyPeriod : t.rail.releaseEmptyEdition}</h3>
              <p>{t.rail.releaseEmptyHint}</p>
              {hasReleaseHistory && activePeriod !== 'all' && <button type="button" onClick={() => { changePeriod('all'); rangeSelect.current?.focus({ preventScroll: true }); }}>{t.rail.releaseHistoryAction}<AnimatedIcon name="arrow" size={14} /></button>}
            </div> : railEvents.length === 0 && <div className="empty-state"><AnimatedIcon name="search" size={26} /><h3>{t.rail.emptyTitle}</h3><p>{t.rail.emptyBody[0]}<br />{t.rail.emptyBody[1]}</p><button type="button" data-tooltip={t.rail.emptyTip} onClick={() => { setQuery(''); setSourceFilter(new Set<string>()); setThemeFilter(null); setReadingFilter('all'); changePeriod('all'); }}>{board === 'tech' ? t.rail.emptyTrackAction : t.rail.emptyAction}</button></div>}
            </>
            )}
          </div>
          <button type="button" className="rail-foot" data-has-errors={failedSourceCount > 0 ? 'true' : undefined} data-tooltip={t.rail.footTip} onClick={() => openSourcesModal(failedSourceCount > 0 ? 'failed' : 'all')}><span>{t.rail.foot(sourceOk, activeSnapshot.sources.length)}{failedSourceCount > 0 && <em className="rail-foot-error">{t.sources.failedBadge(failedSourceCount)}</em>}</span><AnimatedIcon name="arrow" size={15} /></button>
        </div>
      </aside>
    </div>

    {selectedEvent && <Reader key={selectedEvent.id} event={selectedEvent} locked={pinnedEvent?.id === selectedEvent.id}
      filteredOut={!filtered.some(event => event.id === selectedEvent.id)} retainedAt={selectedSource?.status === 'error' ? selectedSource.fetchedAt : undefined}
      isRead={readIds.has(selectedEvent.id)} isStarred={starredIds.has(selectedEvent.id)} isFollowed={Boolean(selectedWatch)} locale={locale} contentLang={contentLang}
      shareUrl={buildShareUrl(window.location.href, viewState)}
      relatedEvents={selectedRelatedEvents}
      position={selectedIndex >= 0 ? { index: selectedIndex, total: railEvents.length } : null}
      onPrev={selectedIndex > 0 ? () => selectEvent(railEvents[selectedIndex - 1].id) : undefined}
      onNext={selectedIndex >= 0 && selectedIndex < railEvents.length - 1 ? () => selectEvent(railEvents[selectedIndex + 1].id) : undefined}
      onFollow={waitlistTarget ? undefined : followSelectedEvent}
      onSelectEvent={selectEvent}
      onClose={() => { setSelectedId(null); setPinnedEvent(null); }}
      onStar={() => starEvent(selectedEvent.id)}
      onMarkUnread={() => updateReading(state => markUnread(state, selectedEvent.id))}
    />}
    {canHoverGlobeMarkers && hoveredMarker && (
      <OrbitalPreview
        payload={hoveredMarker}
        eventsById={eventMap}
        readIds={readIds}
        starredIds={starredIds}
        locale={locale}
        contentLang={contentLang}
        reducedMotion={reducedMotion}
        readerOpen={Boolean(selectedEvent)}
        railOpen={railOpen}
        onPickEvent={id => {
          clearHoverPreview();
          selectEvent(id);
        }}
        onOpenGroup={(_id, groupIds) => {
          clearHoverPreview();
          setSelectedId(null);
          setPinnedEvent(null);
          setEventGroup({ kind: 'place', ids: groupIds });
          openRail();
        }}
        onEnterPreview={() => {
          pointerInPreviewRef.current = true;
          window.clearTimeout(hoverCloseTimerRef.current);
        }}
        onLeavePreview={() => {
          pointerInPreviewRef.current = false;
          window.clearTimeout(hoverCloseTimerRef.current);
          hoverCloseTimerRef.current = window.setTimeout(() => {
            if (!pointerInPreviewRef.current) setHoveredMarker(null);
          }, 260);
        }}
        onDismiss={clearHoverPreview}
        registerPositionUpdater={registerHoverPositionUpdater}
      />
    )}

    <div className="bottom-interface" data-edge-chrome="bottom" inert={chromeHidden}>
      <div className="bottom-spacer" aria-hidden="true" />
      <nav className="layout-toggle" aria-label={t.layout.aria}><button type="button" onClick={() => setLayout('globe')} className={layout === 'globe' ? 'active' : ''} aria-pressed={layout === 'globe'} data-tooltip={t.layout.globeTip}><AnimatedIcon name="globe" size={16} />{t.layout.globe}</button><button type="button" onClick={() => setLayout('themes')} className={layout === 'themes' ? 'active' : ''} aria-pressed={layout === 'themes'} data-tooltip={t.layout.themesTip}><AnimatedIcon name="clusters" size={16} />{t.layout.themes}</button></nav>
      <div className="scene-tools">
        {!mobileViewport && waitlistTarget && !sceneError && (
          <WaitlistSatellite
            variant="scene"
            locale={locale}
            reducedMotion={reducedMotion}
            open={waitlistOpen}
            onOpenChange={setWaitlistOpen}
            target={waitlistTarget}
            triggerRef={waitlistTriggerRef}
            chromeHidden={chromeHidden}
          />
        )}
        {spinToggle}
        <button type="button" className="icon-button scene-reset" aria-label={t.scene.reset} data-tooltip={t.scene.resetTip} onClick={reset}><AnimatedIcon name="back" size={17} /></button>
      </div>
    </div>
    <footer className="footnote" data-edge-chrome="bottom" inert={chromeHidden}>
      <span><span className="footnote-legend">● {t.footer.eventPlace} <i>◇ {t.footer.subjectLink}</i></span>{layout === 'globe' && unlocatedEvents.length > 0
        ? <button type="button" className="unlocated-entry" aria-controls="dispatch-rail" data-tooltip={t.footer.unlocatedTip} onClick={() => { setEventGroup({ kind: 'unlocated' }); openRail(); }}>◌ {t.footer.global} {unlocatedEvents.length}</button>
        : <i className="footnote-legend">◌ {t.footer.global} {unlocatedEvents.length}</i>}</span>
      <div className="footnote-meta">
        <a className="source-repo-link" href={OPEN_SOURCE_REPO_URL} target="_blank" rel="noopener noreferrer" aria-label={t.footer.sourceCode} data-tooltip={t.footer.sourceCode}><AnimatedIcon name="github" size={16} /></a>
        <span className="snapshot-badge" data-tooltip={t.chrome.snapshotBadgeTip}><i />{t.chrome.snapshotBadge}</span>
        {failedSourceCount > 0 && <button type="button" className="footnote-error-pill" onClick={() => openSourcesModal('failed')}>{t.sources.failedBadge(failedSourceCount)}</button>}
        <button type="button" data-tooltip={t.footer.sourcesTip} onClick={() => openSourcesModal('all')}>{t.footer.snapshot} {formatLocaleDate(activeSnapshot.generatedAt, locale, true)} UTC <span>↗</span></button>
      </div>
    </footer>

    {canAutoSubdueChrome && !sceneError && (
      <button
        ref={chromeBookmark}
        type="button"
        className="chrome-bookmark"
        aria-pressed={chromeHidden}
        aria-label={chromeHidden ? t.scene.showChrome : t.scene.hideChrome}
        data-tooltip={chromeHidden ? t.scene.showChrome : t.scene.hideChrome}
        onClick={() => setChromeOverride(chromeHidden ? 'shown' : 'hidden')}
      >
        <span className="chrome-bookmark-dot" aria-hidden="true" />
        <AnimatedIcon name="chevron" size={14} />
      </button>
    )}
    <div className="gesture-hint" data-edge-chrome="bottom" inert={chromeHidden}><span>{t.gesture.drag}</span><i />{t.gesture.zoom}<i />{t.gesture.click}</div>
    {!onboardingDismissed && !sceneError && sceneReady && layout === 'globe' && canAutoSubdueChrome && qualityNotice === 'hidden' && !(placeCount === 0 && filtered.length > 0) && !(selfhostMode && activeSnapshot.sources.length === 0) && (
      <div className="onboarding-pill" data-edge-chrome={mobileViewport ? 'left' : 'top'} inert={chromeHidden} role="region" aria-label={t.onboarding.text}>
        <span className="onboarding-dot" aria-hidden="true" />
        <span className="onboarding-text">{t.onboarding.text}</span>
        <button type="button" className="onboarding-action" onClick={() => setOnboardingOpen(true)}>{t.onboarding.startAction}</button>
        <button type="button" className="onboarding-dismiss" aria-label={t.onboarding.dismissAria} onClick={closeOnboarding}><AnimatedIcon name="close" size={12} /></button>
      </div>
    )}
    {layout === 'globe' && filtered.length > 0 && placeCount === 0 && !selectedEvent && !sceneError && (
      <div className="globe-unlocated-banner" data-edge-chrome={mobileViewport ? 'left' : 'bottom'} inert={chromeHidden} role="status">
        <span className="globe-unlocated-icon" aria-hidden="true">◌</span>
        <span className="globe-unlocated-text">{t.scene.unlocatedOnly(filtered.length)}</span>
        <button type="button" className="globe-unlocated-action" onClick={() => setLayout('themes')}>
          <span>{t.scene.unlocatedSwitchThemes}</span>
          <AnimatedIcon name="arrow" size={13} />
        </button>
      </div>
    )}
    {waitlistTarget && mobileViewport && !sceneError && <WaitlistSatellite variant="floating" locale={locale} reducedMotion={reducedMotion} open={waitlistOpen} onOpenChange={setWaitlistOpen} target={waitlistTarget} triggerRef={waitlistTriggerRef} chromeHidden={chromeHidden} />}
    {!sceneReady && !sceneError && <div className="scene-loading" role="status"><span className="loading-orbit" />{t.scene.loading}</div>}
    {sceneError && <div className="gpu-notice" role="alert"><strong>{t.scene.errorTitle}</strong><span>{sceneError} {t.scene.errorSuffix}</span></div>}

    {searchOpen && <section className="search-panel" role="search" aria-label={t.search.aria}><AnimatedIcon name="search" /><input ref={searchInput} aria-label={t.search.inputAria} placeholder={t.search.placeholder} value={query} onChange={e => { setQuery(e.target.value); setEventGroup(null); openRail(); }} /><kbd>/</kbd>{(query || eventGroup) && <button type="button" className="clear-filter" data-tooltip={t.search.clearTip} onClick={() => { setQuery(''); setEventGroup(null); }}>{t.search.clear}</button>}<button type="button" className="icon-button" aria-label={t.search.close} data-tooltip={t.search.closeTip} onClick={closeSearch}><AnimatedIcon name="close" /></button></section>}

    {sourcesOpen && <SourcesModal
      key={`${sourcesTab}:${sourcesFilter}`}
      locale={locale}
      activeSnapshot={activeSnapshot}
      sourceOk={sourceOk}
      initialFilter={sourcesFilter}
      initialTab={sourcesTab}
      customSourceIds={customSourceIds}
      companionAvailable={companionAvailable}
      retryingIds={retryingIds}
      sessionRefreshedIds={sessionRefreshedIds}
      retryFeedback={retryFeedback}
      fileInput={fileInput}
      backupInput={waitlistTarget ? undefined : backupInput}
      backupFeedback={backupFeedback}
      demoPreview={Boolean(waitlistTarget)}
      managePanel={
        <SourceStudio locale={locale} companionAvailable={companionAvailable} allSources={activeSnapshot.sources} customState={customState}
          onSaveFeed={(config, source, events) => {
            const accepted = catalogResult(config, { source, events });
            saveCustomFeed(config, accepted.source, accepted.events);
          }}
          onSaveConfigOnly={saveCustomConfigOnly} onUpdateCustomMetadata={saveCustomMetadata} onRemoveCustom={removeCustomFeed} onOpenWaitlist={openWaitlist} refresh={feedRefresh} />
      }
      onExportBackup={waitlistTarget ? undefined : exportPersonalBackup}
      onImportBackup={waitlistTarget ? undefined : importPersonalBackup}
      onRetrySource={source => { void retrySource(source); }}
      onOpenWaitlist={openWaitlist}
      onLockSession={selfhostMode && selfhostAuthRequired ? () => {
        void logoutSelfhost().finally(() => {
          setSourcesOpen(false);
          setSelfhostHydrated(false);
          setAuthLocked(true);
        });
      } : undefined}
      onImportSnapshot={process.env.NODE_ENV === 'development' ? importSnapshot : undefined}
      onClose={() => setSourcesOpen(false)}
      renderModal={({ title, className, onClose, children }) => <Modal title={title} locale={locale} className={className} onClose={onClose}>{children}</Modal>}
    />}
    {observing && <Modal className="modal--observe" title={observatoryCopy[locale].inbox} locale={locale} onClose={() => setObserving(null)}>
      <Observatory locale={locale} contentLang={contentLang} snapshot={snapshot} custom={customState} companion={companionAvailable} refresh={feedRefresh}
        modelAvailable={modelAvailable} modelFailed={modelFailed} delivery={delivery}
        mail={mail} setMail={setMail} initial={observing} stars={starredIds} onStar={starEvent}
        onSave={saveCustomFeed} onEdit={saveCustomMetadata} onRemove={removeCustomFeed} onOpenEvent={openObservation}
        onOpenManageSources={() => { setObserving(null); openSourcesModal('all', 'manage'); }}
        onOpenWaitlist={openWaitlist} demoPreview={Boolean(waitlistTarget)} />
    </Modal>}
    {helpOpen && <Modal title={t.help.title} locale={locale} onClose={() => setHelpOpen(false)}>
      <div className="help-grid">{t.help.items.map(item => <section key={item.index}><span>{item.index}</span><h3>{item.title}</h3><p>{item.body}</p></section>)}</div>
      <div className="keyboard-guide"><span><kbd>⌘K</kbd> {t.help.keyboard.command}</span><span><kbd>/</kbd> {t.help.keyboard.search}</span><span><kbd>Esc</kbd> {t.help.keyboard.escape}</span><span><kbd>Tab</kbd> {t.help.keyboard.tab}</span><span><kbd>k</kbd> / <kbd>j</kbd> {t.help.keyboard.dispatch}</span><span><kbd>s</kbd> {t.help.keyboard.star}</span><span><kbd>⇧A</kbd> {t.help.keyboard.markSeen}</span></div>
      <div className="help-actions">
        <button type="button" className="subtle-button" onClick={() => { setHelpOpen(false); setOnboardingOpen(true); }}>{t.onboarding.reopenAction}</button>
        {waitlistTarget && /^https?:$/.test(window.location.protocol) && <a className="subtle-button" href={`./about/?lang=${locale}`} target="_blank" rel="noopener">{t.onboarding.aboutAction} ↗</a>}
      </div>
      <p className="modal-legal">{t.help.legal}</p>
    </Modal>}
    {commandOpen && <CommandPalette
      locale={locale}
      contentLang={contentLang}
      events={activeSnapshot.events}
      layout={layout}
      autoRotate={autoRotate}
      reducedMotion={reducedMotion}
      quality={quality}
      failedSourceCount={failedSourceCount}
      newCount={readingCounts.new}
      onClose={() => setCommandOpen(false)}
      onSelectEvent={selectEvent}
      onSelectRegion={id => changeAnchor(ANCHOR_REGIONS.find(item => item.id === id) ?? null)}
      onChangeBoard={next => changeScope(next)}
      onSelectEmbodied={() => changeScope('tech', 'embodied')}
      onChangeLayout={setLayout}
      onToggleSpin={() => setAutoRotate(value => {
        const next = !value;
        if (next) setReducedMotion(false);
        return next;
      })}
      onToggleMotion={() => setReducedMotion(value => {
        const next = !value;
        if (next) setAutoRotate(false);
        return next;
      })}
      onToggleQuality={() => setQualityMode(quality === 'full' ? 'light' : 'full')}
      onOpenObservatory={() => setObserving('inbox')}
      onFilterNew={() => { changeReadingFilter('new'); openRail(); }}
      onMarkBatchSeen={markVisibleBatchSeen}
      onFilterUnread={() => { changeReadingFilter('unread'); openRail(); }}
      onFilterStarred={() => { changeReadingFilter('starred'); openRail(); }}
      onOpenSources={initial => openSourcesModal(initial ?? 'all')}
      onResetView={reset}
    />}
    {onboardingOpen && <Modal title={t.onboarding.title} locale={locale} className="modal--onboarding" onClose={closeOnboarding}><OnboardingGuide locale={locale} onDone={closeOnboarding} /></Modal>}
    {qualityNotice !== 'hidden' && (
      <div className={`render-quality-anchor${mobileViewport ? ' is-mobile' : ''}`}>
        <div
          className="render-quality-notice"
          onPointerEnter={() => setQualityNoticePaused(true)}
          onPointerLeave={() => setQualityNoticePaused(false)}
          onFocus={() => setQualityNoticePaused(true)}
          onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setQualityNoticePaused(false);
            }
          }}
        >
          <span className="pulse-bubble-dot" aria-hidden="true" />
          <span className="pulse-bubble-text" role="status">{t.scene.adaptiveQualityNotice}</span>
          <button
            type="button"
            className="pulse-bubble-restore"
            onClick={() => {
              setQualityMode('full');
              dismissQualityNotice();
            }}
          >
            {t.scene.restoreFullQuality}
          </button>
          <button
            type="button"
            className="icon-button pulse-bubble-close"
            aria-label={t.notice.close}
            onClick={dismissQualityNotice}
          >
            <AnimatedIcon name="close" size={13} />
          </button>
        </div>
      </div>
    )}
    {selfhostMode && authLocked && (
      <AuthUnlockModal
        locale={locale}
        onUnlocked={() => {
          setAuthLocked(false);
          void hydrateFromSelfhost();
        }}
      />
    )}
    {process.env.NODE_ENV === 'development' && notice && <div className="toast" role="status"><span>{notice}</span><button type="button" className="icon-button" aria-label={t.notice.close} data-tooltip={t.notice.close} onClick={() => setNotice('')}><AnimatedIcon name="close" size={15} /></button></div>}
    <TooltipLayer />
  </div>;
}
