import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { AtlasSelect } from './AtlasSelect';
import { catalog, catalogResult, fetchCatalogFeed } from './catalog';
import { EventDates, EventSummary, localizeIsoDates } from './EventEvidence';
import type { FeedRefresh } from './useFeedRefresh';
import type { LetterDelivery } from './useLetterDelivery';
import { canonicalizeFeedUrl, customSourceId, MAX_CUSTOM_SOURCES, normalizeTags, REFRESH_MINUTES, tryFetchCustomFeed } from './customFeeds';
import type { CustomFeedState, CustomSourceConfig } from './customFeeds';
import { discoverSources, localCandidates } from './discovery';
import type { Candidate } from './discovery';
import { safeExternalUrl, themes } from './domain';
import type { ContentLanguageMode, NewsEvent, Snapshot, SourceStatus, ThemeId } from './domain';
import { eventTitle, formatLocaleDate, formatUtcStamp, kindLabel, messages, providerLabel, themeLabel } from './i18n';
import type { Locale } from './i18n';
import { followEvent, stopFollowing, summarizeLetterDiff } from './letters';
import type { Letter, LetterState } from './letters';
import { observatoryCopy } from './observatoryCopy';
import { refreshLabel, refreshMessages } from './refreshMessages';

interface Props {
  locale: Locale;
  contentLang: ContentLanguageMode;
  snapshot: Snapshot;
  custom: CustomFeedState;
  companion: boolean;
  refresh: FeedRefresh;
  delivery: LetterDelivery;
  modelAvailable: boolean;
  modelFailed: boolean;
  mail: LetterState;
  setMail: Dispatch<SetStateAction<LetterState>>;
  initial: 'find' | 'manage' | 'follow' | Letter;
  stars: ReadonlySet<string>;
  onStar: (id: string) => void;
  onSave: (config: CustomSourceConfig, source: SourceStatus, events: NewsEvent[]) => void;
  onEdit: (config: CustomSourceConfig) => void;
  onRemove: (id: string) => void;
  onOpenEvent: (event: NewsEvent) => void;
  onOpenWaitlist?: () => void;
  demoPreview?: boolean;
  children: ReactNode;
}

const OPEN_SOURCE_REPO_URL = 'https://github.com/archibald-nice/roche-letter';
const topics = Object.keys(themes) as ThemeId[];

type Tab = 'find' | 'inbox' | 'follow' | 'manage';

export function Observatory({ locale, contentLang, snapshot, custom, companion, refresh, delivery, modelAvailable, modelFailed, mail, setMail, initial, stars, onStar, onSave, onEdit, onRemove, onOpenEvent, onOpenWaitlist, demoPreview, children }: Props) {
  const t = messages[locale], c = observatoryCopy[locale], r = refreshMessages[locale];
  const [tab, setTab] = useState<Tab>(typeof initial === 'string' ? initial : 'inbox');
  const [letter, setLetter] = useState(typeof initial === 'string' ? undefined : initial);
  const nav = useRef<HTMLElement>(null);
  const [input, setInput] = useState('');
  const [results, setResults] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState<Candidate>();
  const [theme, setTheme] = useState<ThemeId>('earth');
  const [tags, setTags] = useState('');
  const [minutes, setMinutes] = useState(120);
  const [subscribe, setSubscribe] = useState(true);
  const [watch, setWatch] = useState(false);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<CustomSourceConfig>();
  const request = useRef<AbortController | null>(null);
  const examples = [
    ['USGS', snapshot.events.find(event => event.sourceId === 'usgs')?.sources[0]?.url ?? 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson'],
    ['NASA', 'https://www.nasa.gov/news-release/feed/'],
  ];
  const savedEvent = saved && !saved.watchOnly ? custom.events.find(event => event.sourceId === saved.id) : undefined;
  const existing = selected && custom.configs.find(cfg => canonicalizeFeedUrl(cfg.url) === selected.url);
  const editionSource = selected && snapshot.sources.find(source => canonicalizeFeedUrl(source.url) === selected.url);
  const unread = mail.letters.filter(item => !item.read).length;
  useEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    nav.current?.closest('dialog')?.scrollTo(0, 0);
    if (letter && !letter.read) setMail(state => ({ ...state, letters: state.letters.map(item => item.id === letter.id ? { ...item, read: true } : item) }));
  }, [letter, setMail, tab, saved]);

  function switchTab(next: Tab) {
    setTab(next); setLetter(undefined); setError('');
  }

  function changeInput(value: string) {
    setInput(value); setSelected(undefined); setResults([]); setSaved(undefined); setError('');
  }

  function choose(item: Candidate) {
    const prior = custom.configs.find(cfg => canonicalizeFeedUrl(cfg.url) === item.url);
    setSelected(item);
    setTheme(prior?.theme ?? item.theme);
    const suggested = item.tags.length ? item.tags : [item.sample ? kindLabel(item.sample.kind, locale) : new URL(item.url).hostname];
    setTags((prior ? prior.tags ?? [prior.tag] : suggested).join(', '));
    setMinutes(prior?.refreshMinutes ?? 120);
    setSubscribe(true); setWatch(false); setQuery(''); setSaved(undefined); setError('');
  }

  async function search() {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setSelected(undefined); setError(''); setResults([]); setSaved(undefined);
    const result = await discoverSources(input, snapshot, companion, controller.signal).catch(error => {
      if (!controller.signal.aborted) throw error;
    });
    if (!result) return;
    if (controller.signal.aborted) return;
    setBusy(false); setResults(result.candidates);
    if (result.issue) setError(c[result.issue]);
    else choose(result.candidates[0]);
  }

  async function save() {
    if (!selected || (!subscribe && !watch) || (watch && !query.trim())) return;
    if (!existing && custom.configs.length >= MAX_CUSTOM_SOURCES) return setError(t.studio.errMaxCustomSources(MAX_CUSTOM_SOURCES));
    const values = normalizeTags(tags);
    const config: CustomSourceConfig = {
      ...existing, id: existing?.id ?? customSourceId(selected.url), url: selected.url,
      name: existing?.name || selected.name, format: existing?.format ?? selected.format,
      theme, tag: values[0] ?? '', tags: values, refreshMinutes: minutes, watchOnly: !subscribe,
      maxEvents: existing?.maxEvents ?? 15,
    };
    const current = custom.sources.find(source => source.id === config.id);
    if (current) onEdit(config);
    else if (editionSource && selected.sample) {
      const events = snapshot.events.filter(event => event.sourceId === editionSource.id).map(event => ({ ...event, sourceId: config.id, theme, tags: values }));
      onSave({ ...config, addedAt: new Date().toISOString() }, { ...editionSource, id: config.id }, events);
    } else {
      const controller = new AbortController();
      request.current = controller;
      setBusy(true);
      const result = await tryFetchCustomFeed(config, companion, controller.signal);
      if (controller.signal.aborted) return;
      setBusy(false);
      if (!result.ok) return setError(result.corsBlocked ? c.restricted : c.unavailable);
      const accepted = catalogResult(result.config, result);
      onSave(result.config, accepted.source, accepted.events);
    }
    if (watch) setMail(state => followEvent(state, config.id, query));
    setSaved(config); setError('');
  }

  async function addFromLetter(event: NewsEvent) {
    const entry = catalog.find(item => item.id === event.sourceId);
    const config = custom.configs.find(item => item.id === event.sourceId || (entry && canonicalizeFeedUrl(item.url) === canonicalizeFeedUrl(entry.url)));
    if (entry && !config) {
      if (custom.configs.length >= MAX_CUSTOM_SOURCES) return setError(t.studio.errMaxCustomSources(MAX_CUSTOM_SOURCES));
      const controller = new AbortController();
      request.current = controller;
      setBusy(true);
      const result = delivery.preview?.config.id === entry.id ? delivery.preview : await fetchCatalogFeed(entry, companion, controller.signal);
      if (controller.signal.aborted) return;
      setBusy(false);
      if (!result) return setError(navigator.onLine ? c.unavailable : c.network);
      onSave(result.config, result.source, result.events);
      changeInput(entry.url); setSaved(result.config); switchTab('find');
      return;
    }
    const url = config?.url ?? snapshot.sources.find(item => item.id === event.sourceId)?.url ?? event.sources[0]?.url;
    if (!url) return;
    const items = localCandidates(url, snapshot);
    if (config) items.unshift({ ...config, reason: 'direct', sample: event, tags: config.tags ?? [config.tag] });
    switchTab('find'); changeInput(url); setResults(items.slice(0, 3));
    if (items[0]) choose(items[0]);
  }

  function openButton(event: NewsEvent) {
    return <button className="observe-open" onClick={() => onOpenEvent(event)}>{event.locations.length ? c.globe : c.reader} →</button>;
  }

  const feedback = error && <div role="alert">{error}
    {!companion && (error === c.restricted || error === c.redirect || error === c.unavailable) && <p>{c.companionHelp} <code>npm run companion</code>
      {onOpenWaitlist && <button onClick={onOpenWaitlist}>{t.studio.exportCloudAction}</button>}
    </p>}
  </div>;

  function evidence(event: NewsEvent) {
    return <section className="letter-evidence">
      <h3>{eventTitle(event, locale, contentLang)}</h3>
      <EventDates event={event} locale={locale} />
      <EventSummary event={event} locale={locale} contentLang={contentLang} />
      {event.sources.filter(source => safeExternalUrl(source.url)).map(source => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">{providerLabel(source.name, locale)} ↗</a>)}
    </section>;
  }

  if (demoPreview) {
    return <div className="observatory observatory--demo">
      <div className="observatory-demo-tabs" aria-hidden="true">
        {(['find', 'inbox', 'follow', 'manage'] as const).map(key => <span key={key}>{c.tabs[key]}</span>)}
      </div>
      <section className="observatory-demo-gate" aria-labelledby="observatory-demo-title">
        <span className="observatory-demo-kicker"><i aria-hidden="true" />ROCHE CLOUD // PREVIEW</span>
        <h3 id="observatory-demo-title">{c.demoTitle}</h3>
        <p>{c.demoBody}</p>
        <div className="observatory-demo-repo">
          <span>{c.demoRepoLabel}</span>
          <a href={OPEN_SOURCE_REPO_URL} target="_blank" rel="noopener noreferrer">{OPEN_SOURCE_REPO_URL}</a>
        </div>
        <div className="observe-actions">
          {onOpenWaitlist && <button type="button" className="observe-primary" onClick={onOpenWaitlist}>{c.demoWaitlistAction}</button>}
          <a className="observe-secondary" href={OPEN_SOURCE_REPO_URL} target="_blank" rel="noopener noreferrer">{c.demoDeployAction} ↗</a>
        </div>
      </section>
    </div>;
  }

  return <><div className="observatory">
    <nav ref={nav} aria-label={c.title}>{(['find', 'inbox', 'follow', 'manage'] as const).map(key => <button key={key} data-tab={key} disabled={busy} aria-label={c[key]} aria-pressed={tab === key} onClick={() => switchTab(key)}>{c.tabs[key]}{key === 'inbox' && unread > 0 && <sup>{unread}</sup>}</button>)}</nav>
    {refresh.syncFailed && <p role="alert">{c.syncError}</p>}
    {tab === 'find' && <>
      <form onSubmit={e => { e.preventDefault(); if (!busy) void search(); }}>
        <p>{c.hint}</p>
        <div className="observe-input"><input inputMode="url" aria-label={t.studio.urlLabel} required maxLength={2048} disabled={busy} value={input} onChange={e => changeInput(e.target.value)} placeholder="https://…" /><button className="observe-primary" disabled={busy || !input.trim()}>{c.find}</button></div>
        {!selected && !saved && !busy && <div className="observe-examples"><span>{c.sample}</span>{examples.map(([label, url]) => <button key={label} className="observe-example" type="button" onClick={() => changeInput(url)}>{label}</button>)}</div>}
      </form>
      {busy && <div className="observe-scan" role="status"><i />{selected ? t.studio.connecting : c.scanning}</div>}
      {feedback}
      {saved ? <section className="observe-saved" role="status">
        <small>{c.saved}</small><h3>{providerLabel(saved.name, locale)}</h3>
        <p>{themeLabel(saved.theme, locale)} · {saved.tags?.map(tag => '#' + tag).join(' ')} · {refreshLabel(saved.refreshMinutes ?? 0, locale)}</p>
        {saved.watchOnly && <p>{c.tracking}</p>}
        <p>{companion ? c.background : r.openHint}</p>
        <div className="observe-actions">
          {savedEvent && openButton(savedEvent)}
          {saved.watchOnly && <button className="observe-ghost" onClick={() => switchTab('follow')}>{c.follow} →</button>}
          <button className="observe-ghost" onClick={() => switchTab('inbox')}>{c.inbox} →</button><button className="observe-ghost" onClick={() => switchTab('manage')}>{c.manage}</button>
        </div>
      </section> : selected && <>
        <div className="observe-results">{results.map(item => <button disabled={busy} key={item.url} aria-pressed={item === selected} onClick={() => choose(item)}><small>{c[item.reason]}</small><strong>{providerLabel(item.name, locale)}</strong><span>{new URL(item.url).hostname}</span></button>)}</div>
        <div className="observe-preview"><a href={selected.url} target="_blank" rel="noopener noreferrer">{selected.url}</a>{selected.sample && <p>{eventTitle(selected.sample, locale, contentLang)} · {selected.sample.publishedAt.slice(0, 10)}</p>}{editionSource && <small>{c.cached}</small>}</div>
        <form className="observe-settings" onSubmit={e => { e.preventDefault(); if (!busy) void save(); }}>
          <div className="observe-field">
            <span>{t.studio.themeLabel}</span>
            <AtlasSelect
              className="atlas-select--field"
              ariaLabel={t.studio.themeLabel}
              value={theme}
              options={topics.map(key => ({ value: key, label: themeLabel(key, locale) }))}
              onChange={value => setTheme(value as ThemeId)}
            />
          </div>
          <div className="observe-field">
            <span>{r.frequency}</span>
            <AtlasSelect
              className="atlas-select--field"
              ariaLabel={r.frequency}
              value={String(minutes)}
              options={REFRESH_MINUTES.map(n => ({ value: String(n), label: refreshLabel(n, locale) }))}
              onChange={value => setMinutes(Number(value))}
            />
          </div>
          <label className="observe-tags">{r.tags}<input value={tags} onChange={e => setTags(e.target.value)} /></label>
          <label className="observe-check"><input type="checkbox" checked={subscribe} disabled={!!existing && !existing.watchOnly} onChange={e => setSubscribe(e.target.checked)} />{existing && !existing.watchOnly ? c.existing : c.subscribe}</label>
          <label className="observe-check"><input type="checkbox" checked={watch} disabled={mail.watches.length >= 100} onChange={e => setWatch(e.target.checked)} />{c.watch}</label>
          {watch && <input className="observe-query" aria-label={c.query} placeholder={c.query} maxLength={256} required value={query} onChange={e => setQuery(e.target.value)} />}
          <small>{companion ? c.background : r.openHint}</small>
          <button type="submit" className="observe-primary" disabled={busy || (!subscribe && !watch) || (watch && !query.trim())}>{existing ? t.studio.edit : c.save}</button>
        </form>
      </>}
      {!saved && <button disabled={busy} className="observe-manual" onClick={() => switchTab('manage')}>{c.manual} →</button>}
    </>}
    {tab === 'inbox' && (letter ? <article className="open-letter">
      <button className="observe-ghost" disabled={busy} onClick={() => switchTab('inbox')}>← {c.back}</button>
      <small>{letter.kind === 'update' ? c.watch : c.why} · {topics.includes(letter.reason as ThemeId) ? themeLabel(letter.reason as ThemeId, locale) : letter.reason}</small>
      {letter.previous && (() => {
        const diff = summarizeLetterDiff(letter.previous, letter.event);
        const hasDiff = Boolean(diff.occurredChanged || diff.publishedChanged || diff.titleChanged || diff.addedFacts.length);
        const formatDiffStamp = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : `${formatLocaleDate(value, locale, true)} UTC`);
        return hasDiff ? (
          <section className="letter-diff" aria-label={c.diffHeading}>
            <h4>{c.diffHeading}</h4>
            <dl>
              {diff.occurredChanged && (
                <div>
                  <dt>{c.diffOccurred}</dt>
                  <dd>
                    {diff.occurredChanged.before && <s>{formatDiffStamp(diff.occurredChanged.before)}</s>}
                    {diff.occurredChanged.before && <span aria-hidden="true"> → </span>}
                    <mark>{diff.occurredChanged.after ? formatDiffStamp(diff.occurredChanged.after) : '—'}</mark>
                  </dd>
                </div>
              )}
              {diff.publishedChanged && (
                <div>
                  <dt>{c.diffPublished}</dt>
                  <dd>
                    <s>{formatDiffStamp(diff.publishedChanged.before)}</s>
                    <span aria-hidden="true"> → </span>
                    <mark>{formatDiffStamp(diff.publishedChanged.after)}</mark>
                  </dd>
                </div>
              )}
              {diff.titleChanged && (
                <div>
                  <dt>{c.diffTitle}</dt>
                  <dd>
                    <s className="letter-diff-old">{diff.titleChanged.before}</s>
                    <strong className="letter-diff-new">{diff.titleChanged.after}</strong>
                  </dd>
                </div>
              )}
              {diff.addedFacts.length > 0 && (
                <div>
                  <dt>{c.diffNewFacts}</dt>
                  <dd>
                    <ul>
                      {diff.addedFacts.slice(0, 3).map((fact, idx) => <li key={idx}>{localizeIsoDates(fact, locale)}</li>)}
                    </ul>
                  </dd>
                </div>
              )}
            </dl>
          </section>
        ) : null;
      })()}
      {letter.previous && <><h4>{c.before}</h4>{evidence(letter.previous)}<h4>{c.after}</h4></>}
      {evidence(letter.event)}
      <div className="letter-actions"><button className="observe-secondary" onClick={() => onStar(letter.event.id)}>{stars.has(letter.event.id) ? t.reading.unstar : t.reading.star}</button>
        <button className="observe-primary" disabled={busy} onClick={() => void addFromLetter(letter.event)}>{busy ? t.studio.connecting : c.save}</button>
        {openButton(letter.event)}
        {letter.kind === 'discovery' && <button className="observe-danger" disabled={busy} onClick={() => { setMail(state => ({ ...state, muted: [...state.muted, letter.event.sourceId], letters: state.letters.filter(item => item.id !== letter.id) })); setLetter(undefined); }}>{c.mute}</button>}
      </div>
      {feedback}
    </article> : <>
      <label className="observe-check"><input type="checkbox" checked={mail.enabled} onChange={() => setMail(state => ({ ...state, enabled: !state.enabled, modelEnabled: false, learned: [] }))} />{c.explore}</label>
      <p>{c.privacy}</p>
      {modelAvailable && mail.enabled && <label className="observe-check"><input type="checkbox" checked={!!mail.modelEnabled} onChange={() => setMail(state => ({ ...state, modelEnabled: !state.modelEnabled, learned: [] }))} />{c.model}</label>}
      {mail.modelEnabled && <small>{modelFailed || !modelAvailable ? c.modelError : mail.learned?.join(' · ')}</small>}
      {mail.enabled && <div className="observe-topics">{topics.map(topic => <button key={topic} data-topic={topic} aria-pressed={mail.interests.includes(topic)} onClick={() => setMail(state => ({ ...state, interests: state.interests.includes(topic) ? state.interests.filter(value => value !== topic) : [...state.interests, topic] }))}>{themeLabel(topic, locale)}</button>)}</div>}
      {delivery.discovering ? <p role="status">{c.scanning}</p> : !mail.letters.length && <p>{c.none}</p>}
      {(['update', 'discovery'] as const).map(kind => {
        const items = mail.letters.filter(item => item.kind === kind);
        return items.length > 0 && <section key={kind} className="letter-group" data-kind={kind}>
          <h3>{kind === 'update' ? c.updates : c.discoveries} · {items.length}</h3>
          {items.map(item => <button key={item.id} className="letter-row" data-letter={item.read ? undefined : kind} onClick={() => setLetter(item)}>
            <span aria-hidden="true">{item.read ? '·' : kind === 'update' ? '!' : '•'}</span>
            <span><small>{!item.read && (kind === 'update' ? t.tagFilter.update : t.tagFilter.mail) + ' · '}{providerLabel(item.event.sources[0]?.name ?? item.event.sourceId, locale)}</small>{eventTitle(item.event, locale, contentLang)}</span>
          </button>)}
        </section>;
      })}
      {(mail.enabled || mail.discovered.length > 0 || mail.interests.length > 0) && <div className="observe-footer"><button className="observe-danger" onClick={() => setMail(state => ({ ...state, enabled: false, modelEnabled: false, learned: [], interests: [], muted: [], discovered: [], lastDiscoveryAt: undefined, letters: state.letters.filter(item => item.kind === 'update') }))}>{c.clear}</button></div>}
    </>)}
    {tab === 'follow' && <>
      {!mail.watches.length ? <>
        <p>{c.emptyWatch}</p>
        <div className="observe-actions">
          <button className="observe-primary" onClick={() => switchTab('find')}>{c.find} →</button>
          <button className="observe-ghost" onClick={() => switchTab('manage')}>{c.manage} →</button>
        </div>
      </> : <>
        {mail.watches.map(item => {
          const cfg = custom.configs.find(config => config.id === item.sourceId);
          const builtinSource = !cfg ? snapshot.sources.find(source => source.id === item.sourceId) : undefined;
          const checking = refresh.refreshing.has(item.sourceId);
          const update = mail.letters.find(letter => !letter.read && letter.watchId === item.id);
          return <section className="observe-watch" key={item.id}>
            <strong>{item.query}</strong>
            {cfg ? <>
              <p>{cfg.name || cfg.url} · {refreshLabel(cfg.refreshMinutes ?? 0, locale)}</p>
              <small>{r.last} · {cfg.lastAttemptedAt ? formatUtcStamp(cfg.lastAttemptedAt, locale) : r.never}</small>
              <p role="status" className="watch-status">{checking ? r.checking : cfg.lastError ? r.failed + ' · ' + cfg.lastError : !item.baseline ? c.waiting : cfg.lastAttemptedAt && !update ? r.unchanged : null}</p>
            </> : builtinSource && <>
              <p>{providerLabel(builtinSource.name, locale)}</p>
              <small>{c.snapshotSourceNote} · {formatUtcStamp(builtinSource.fetchedAt, locale)}</small>
              <p role="status" className="watch-status">{!item.baseline ? c.waiting : !update ? r.unchanged : null}</p>
            </>}
            <div className="observe-actions">
              {cfg && <button className="observe-refresh" onClick={() => checking ? refresh.cancel(cfg.id) : void refresh.refresh(cfg.id)}>{checking ? r.cancel : r.check}</button>}
              {update && <button className="observe-secondary" onClick={() => { switchTab('inbox'); setLetter(update); }}>{t.tagFilter.update} →</button>}
              <button className="observe-stop observe-danger" onClick={() => {
                setMail(state => stopFollowing(state, item.id));
                if (cfg?.watchOnly && !mail.watches.some(w => w.sourceId === item.sourceId && w.id !== item.id)) onRemove(item.sourceId);
              }}>{c.stop}</button>
            </div>
            {item.baseline && evidence(item.baseline)}
          </section>;
        })}
        <div className="observe-footer"><button className="observe-ghost" onClick={() => switchTab('manage')}>{c.manage} →</button></div>
      </>}
    </>}
  </div>{tab === 'manage' && children}</>;
}
