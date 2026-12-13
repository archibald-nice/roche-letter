import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { canonicalizeFeedUrl, customSourceId, MAX_CUSTOM_SOURCES, normalizeTags, REFRESH_MINUTES, tryFetchCustomFeed } from './customFeeds';
import type { CustomFeedState, CustomSourceConfig } from './customFeeds';
import { discoverSources, isCatalogFeed, localCandidates } from './discovery';
import type { Candidate } from './discovery';
import { safeExternalUrl, themes } from './domain';
import type { ContentLanguageMode, NewsEvent, Snapshot, SourceStatus, ThemeId } from './domain';
import { eventTitle, kindLabel, messages, providerLabel, themeLabel } from './i18n';
import type { Locale } from './i18n';
import { followEvent, stopFollowing } from './letters';
import type { Letter, LetterState } from './letters';
import { observatoryCopy } from './observatoryCopy';
import { refreshLabel, refreshMessages } from './refreshMessages';

interface Props {
  locale: Locale;
  contentLang: ContentLanguageMode;
  snapshot: Snapshot;
  custom: CustomFeedState;
  companion: boolean;
  syncFailed: boolean;
  modelAvailable: boolean;
  modelFailed: boolean;
  mail: LetterState;
  setMail: Dispatch<SetStateAction<LetterState>>;
  initialLetter?: Letter;
  stars: ReadonlySet<string>;
  onStar: (id: string) => void;
  onSave: (config: CustomSourceConfig, source: SourceStatus, events: NewsEvent[]) => void;
  onEdit: (config: CustomSourceConfig) => void;
  onRemove: (id: string) => void;
  onManage: () => void;
}

const topics = Object.keys(themes) as ThemeId[];

export function Observatory({ locale, contentLang, snapshot, custom, companion, syncFailed, modelAvailable, modelFailed, mail, setMail, initialLetter, stars, onStar, onSave, onEdit, onRemove, onManage }: Props) {
  const t = messages[locale], c = observatoryCopy[locale], r = refreshMessages[locale];
  const [tab, setTab] = useState<'find' | 'inbox' | 'follow'>(initialLetter ? 'inbox' : 'find');
  const [letter, setLetter] = useState(initialLetter);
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
  const example = snapshot.events.find(event => event.sourceId === 'usgs') ?? snapshot.events.find(event => snapshot.sources.some(source => source.id === event.sourceId && isCatalogFeed(source.url)));
  const existing = selected && custom.configs.find(cfg => canonicalizeFeedUrl(cfg.url) === selected.url);
  const catalog = selected && snapshot.sources.find(source => canonicalizeFeedUrl(source.url) === selected.url);
  const unread = mail.letters.filter(item => !item.read).length;
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (letter) setMail(state => ({ ...state, letters: state.letters.map(item => item.id === letter.id ? { ...item, read: true } : item) }));
  }, [letter, setMail]);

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
    const result = await discoverSources(input, snapshot, companion, controller.signal);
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
    else if (catalog && selected.sample) {
      const events = snapshot.events.filter(event => event.sourceId === catalog.id).map(event => ({ ...event, sourceId: config.id, theme, tags: values }));
      onSave({ ...config, addedAt: new Date().toISOString() }, { ...catalog, id: config.id }, events);
    } else {
      const controller = new AbortController();
      request.current = controller;
      setBusy(true);
      const result = await tryFetchCustomFeed(config, companion, controller.signal);
      if (controller.signal.aborted) return;
      setBusy(false);
      if (!result.ok) return setError(result.corsBlocked ? t.studio.errCors : c.unavailable);
      onSave(result.config, result.source, result.events);
    }
    if (watch) setMail(state => followEvent(state, config.id, query));
    setSaved(config); setError('');
  }

  function evidence(event: NewsEvent) {
    return <section className="letter-evidence">
      <h3>{eventTitle(event, locale, contentLang)}</h3>
      <small>{t.reader.published} · {event.publishedAt}</small>
      {event.occurredAt && <p>{t.reader.occurred} · {event.occurredAt}</p>}
      {event.summary && <p>{event.summary}</p>}
      {event.sources.filter(source => safeExternalUrl(source.url)).map(source => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">{providerLabel(source.name, locale)} ↗</a>)}
    </section>;
  }

  return <div className="observatory">
    <nav>{(['find', 'inbox', 'follow'] as const).map(key => <button key={key} data-tab={key} disabled={busy} aria-pressed={tab === key} onClick={() => { setTab(key); setLetter(undefined); setError(''); }}>{c[key]}{key === 'inbox' && unread > 0 && ` · ${unread}`}</button>)}</nav>
    {syncFailed && <p role="alert">{c.syncError}</p>}
    {tab === 'find' && <>
      <form onSubmit={e => { e.preventDefault(); if (!busy) void search(); }}>
        <p>{c.hint}</p>
        <div className="observe-input"><input type="url" aria-label={t.studio.urlLabel} required maxLength={2048} disabled={busy} value={input} onChange={e => { setInput(e.target.value); setSelected(undefined); setResults([]); setSaved(undefined); setError(''); }} placeholder="https://…" /><button className="observe-primary" disabled={busy || !input.trim()}>{c.find}</button></div>
        {!selected && !busy && example?.sources[0] && <button className="observe-example" type="button" onClick={() => { setInput(example.sources[0].url); setError(''); }}>{c.sample} · {providerLabel(example.sources[0].name, locale)}</button>}
      </form>
      {busy && <div className="observe-scan" role="status"><i />{selected ? t.studio.connecting : c.scanning}</div>}
      {error && <p role="alert">{error}</p>}
      {saved ? <section className="observe-saved" role="status"><small>{c.saved}</small><h3>{providerLabel(saved.name, locale)}</h3><p>{themeLabel(saved.theme, locale)} · {saved.tags?.map(tag => `#${tag}`).join(' ')} · {refreshLabel(saved.refreshMinutes ?? 0, locale)}</p><p>{companion ? c.background : r.openHint}</p><button onClick={() => setTab('inbox')}>{c.inbox} →</button><button onClick={onManage}>{c.manage}</button></section> : selected && <>
        <div className="observe-results">{results.map(item => <button disabled={busy} key={item.url} aria-pressed={item === selected} onClick={() => choose(item)}><small>{c[item.reason]}</small><strong>{providerLabel(item.name, locale)}</strong><span>{new URL(item.url).hostname}</span></button>)}</div>
        <div className="observe-preview"><a href={selected.url} target="_blank" rel="noopener noreferrer">{selected.url}</a>{selected.sample && <p>{eventTitle(selected.sample, locale, contentLang)} · {selected.sample.publishedAt.slice(0, 10)}</p>}{catalog && <small>{c.cached}</small>}</div>
        <form className="observe-settings" onSubmit={e => { e.preventDefault(); if (!busy) void save(); }}>
          <label>{t.studio.themeLabel}<select value={theme} onChange={e => setTheme(e.target.value as ThemeId)}>{topics.map(key => <option key={key} value={key}>{themeLabel(key, locale)}</option>)}</select></label>
          <label>{r.frequency}<select value={minutes} onChange={e => setMinutes(Number(e.target.value))}>{REFRESH_MINUTES.map(n => <option key={n} value={n}>{refreshLabel(n, locale)}</option>)}</select></label>
          <label className="observe-tags">{r.tags}<input value={tags} onChange={e => setTags(e.target.value)} /></label>
          <label className="observe-check"><input type="checkbox" checked={subscribe} disabled={!!existing && !existing.watchOnly} onChange={e => setSubscribe(e.target.checked)} />{existing && !existing.watchOnly ? c.existing : c.subscribe}</label>
          <label className="observe-check"><input type="checkbox" checked={watch} disabled={mail.watches.length >= 100} onChange={e => setWatch(e.target.checked)} />{c.watch}</label>
          {watch && <input className="observe-query" aria-label={c.query} placeholder={c.query} maxLength={256} required value={query} onChange={e => setQuery(e.target.value)} />}
          <small>{companion ? c.background : r.openHint}</small>
          <button className="observe-primary" disabled={busy || (!subscribe && !watch) || (watch && !query.trim())}>{existing ? t.studio.edit : c.save}</button>
        </form>
      </>}
    </>}
    {tab === 'inbox' && (letter ? <article className="open-letter">
      <button onClick={() => setLetter(undefined)}>← {c.back}</button>
      <small>{letter.kind === 'update' ? c.watch : c.why} · {topics.includes(letter.reason as ThemeId) ? themeLabel(letter.reason as ThemeId, locale) : letter.reason}</small>
      {letter.previous && <><h4>{c.before}</h4>{evidence(letter.previous)}<h4>{c.after}</h4></>}
      {evidence(letter.event)}
      <div className="letter-actions"><button onClick={() => onStar(letter.event.id)}>{stars.has(letter.event.id) ? t.reading.unstar : t.reading.star}</button>
        <button className="observe-primary" onClick={() => {
          const source = snapshot.sources.find(item => item.id === letter.event.sourceId) ?? custom.sources.find(item => item.id === letter.event.sourceId);
          const url = source?.url ?? letter.event.sources[0]?.url;
          if (!url) return;
          const items = localCandidates(url, snapshot);
          const config = custom.configs.find(item => item.id === letter.event.sourceId);
          if (config) items.unshift({ ...config, reason: 'direct', sample: letter.event, tags: config.tags ?? [config.tag] });
          setTab('find'); setInput(url); setResults(items.slice(0, 3)); setSelected(undefined); setSaved(undefined);
          if (items[0]) choose(items[0]);
        }}>{c.save}</button>
        {letter.kind === 'discovery' && <button onClick={() => { setMail(state => ({ ...state, muted: [...state.muted, letter.event.sourceId], letters: state.letters.filter(item => item.id !== letter.id) })); setLetter(undefined); }}>{c.mute}</button>}
      </div>
    </article> : <>
      <label className="observe-check"><input type="checkbox" checked={mail.enabled} onChange={() => setMail(state => ({ ...state, enabled: !state.enabled, modelEnabled: false, learned: [] }))} />{c.explore}</label>
      <p>{c.privacy}</p>
      {modelAvailable && mail.enabled && <label className="observe-check"><input type="checkbox" checked={!!mail.modelEnabled} onChange={() => setMail(state => ({ ...state, modelEnabled: !state.modelEnabled, learned: [] }))} />{c.model}</label>}
      {mail.modelEnabled && <small>{modelFailed || !modelAvailable ? c.modelError : mail.learned?.join(' · ')}</small>}
      {mail.enabled && <div className="observe-topics">{topics.map(topic => <button key={topic} data-topic={topic} aria-pressed={mail.interests.includes(topic)} onClick={() => setMail(state => ({ ...state, interests: state.interests.includes(topic) ? state.interests.filter(value => value !== topic) : [...state.interests, topic] }))}>{themeLabel(topic, locale)}</button>)}</div>}
      {!mail.letters.length && <p>{c.none}</p>}
      {mail.letters.map(item => <button key={item.id} className="letter-row" onClick={() => setLetter(item)}><span aria-hidden="true">{item.read ? '·' : '!'}</span><span><small>{item.kind === 'update' ? c.after : c.why} · {providerLabel(item.event.sources[0]?.name ?? item.event.sourceId, locale)}</small>{eventTitle(item.event, locale, contentLang)}</span></button>)}
      {(mail.enabled || mail.discovered.length > 0 || mail.interests.length > 0) && <button onClick={() => setMail(state => ({ ...state, enabled: false, modelEnabled: false, learned: [], interests: [], muted: [], discovered: [], lastDiscoveryAt: undefined, letters: state.letters.filter(item => item.kind === 'update') }))}>{c.clear}</button>}
    </>)}
    {tab === 'follow' && <>
      {!mail.watches.length && <p>{c.watch} · {c.find}</p>}
      {mail.watches.map(item => <section className="observe-watch" key={item.id}><strong>{item.query}</strong><p>{custom.configs.find(cfg => cfg.id === item.sourceId)?.name}</p>{item.baseline ? evidence(item.baseline) : <p>{c.waiting}</p>}<button onClick={() => {
        setMail(state => stopFollowing(state, item.id));
        if (custom.configs.some(cfg => cfg.id === item.sourceId && cfg.watchOnly) && !mail.watches.some(w => w.sourceId === item.sourceId && w.id !== item.id)) onRemove(item.sourceId);
      }}>{c.stop}</button></section>)}
      <button onClick={onManage}>{c.manage} →</button>
    </>}
  </div>;
}
