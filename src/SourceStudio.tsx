import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { AtlasSelect } from './AtlasSelect';
import { AnimatedIcon } from './AnimatedIcon';
import { themes } from './domain';
import type { SourceStatus, ThemeId } from './domain';
import {
  canonicalizeFeedUrl,
  configToCatalogEntry,
  customSourceId,
  exportOpml,
  exportSourcesCatalog,
  MAX_CUSTOM_SOURCES,
  MAX_OPML_BYTES,
  normalizeTags,
  parseOpml,
  REFRESH_MINUTES,
  runWithConcurrency,
  tryFetchCustomFeed,
  validateOpmlInput,
} from './customFeeds';
import type { CustomFeedFormat, CustomFeedState, CustomSourceConfig, FetchCustomResult, OpmlEntry } from './customFeeds';
import { messages, themeLabel } from './i18n';
import type { Locale, Messages } from './i18n';
import { refreshLabel, refreshMessages } from './refreshMessages';
import { observatoryCopy } from './observatoryCopy';

interface StudioPreset {
  id: string;
  label: string;
  url: string;
  format: CustomFeedFormat;
  theme: ThemeId;
  tag: string;
}

const PRESETS: readonly StudioPreset[] = [
  {
    id: 'preset-eonet',
    label: 'NASA EONET (Events)',
    url: 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30&limit=25',
    format: 'eonet',
    theme: 'earth',
    tag: 'natural-events',
  },
  {
    id: 'preset-usgs',
    label: 'USGS M4.5+ (GeoJSON)',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson',
    format: 'geojson',
    theme: 'earth',
    tag: 'seismic',
  },
  {
    id: 'preset-eonet-wildfires',
    label: 'NASA EONET Wildfires',
    url: 'https://eonet.gsfc.nasa.gov/api/v3/events?category=wildfires&status=open&days=30&limit=25',
    format: 'eonet',
    theme: 'earth',
    tag: 'wildfires',
  },
  {
    id: 'preset-usgs-significant',
    label: 'USGS Significant (Month)',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/significant_month.geojson',
    format: 'geojson',
    theme: 'earth',
    tag: 'seismic-major',
  },
  {
    id: 'preset-agents-radar',
    label: 'Agents Radar (MIT RSS)',
    url: 'https://duanyytop.github.io/agents-radar/feed.xml',
    format: 'feed',
    theme: 'ai',
    tag: 'ai-agents',
  },
  {
    id: 'preset-pulsar',
    label: 'Pulsar AI Daily (MIT RSS)',
    url: 'https://sou350121.github.io/pulsar-web/rss/ai-daily.xml',
    format: 'feed',
    theme: 'ai',
    tag: 'vla-research',
  },
];

type StudioTab = 'add' | 'opml' | 'export';

function formatFetchError(result: Extract<FetchCustomResult, { ok: false }>, s: Messages['studio']): string {
  if (result.errorCode === 'mixed-content') return s.errMixedContent;
  if (result.errorCode === 'timeout') return s.errTimeout;
  if (result.errorCode === 'cors') return `${s.errCors} (${result.message})`;
  return result.message;
}

export function downloadTextFile(filename: string, contents: string, mime = 'application/json;charset=utf-8'): void {
  const blob = new Blob([contents], { type: mime });
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export function SourceStudio({
  locale,
  companionAvailable,
  allSources,
  customState,
  onSaveFeed,
  onSaveConfigOnly,
  onUpdateCustomMetadata,
  onRemoveCustom,
  onOpenWaitlist,
  onClose,
}: {
  locale: Locale;
  companionAvailable: boolean;
  allSources: readonly SourceStatus[];
  customState: CustomFeedState;
  onSaveFeed: (config: CustomSourceConfig, source: SourceStatus, events: CustomFeedState['events']) => void;
  onSaveConfigOnly: (config: CustomSourceConfig) => void;
  onUpdateCustomMetadata: (config: CustomSourceConfig) => void;
  onRemoveCustom: (id: string) => void;
  onOpenWaitlist?: () => void;
  onClose: () => void;
}) {
  const t = messages[locale];
  const s = t.studio;
  const r = refreshMessages[locale];
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const focusEditInput = useRef(false);
  const requests = useRef<AbortController | null>(null);
  const opmlFileRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<StudioTab>('add');
  const [url, setUrl] = useState('');
  const [format, setFormat] = useState<CustomFeedFormat>('auto');
  const [name, setName] = useState('');
  const [theme, setTheme] = useState<ThemeId>('earth');
  const [tag, setTag] = useState('');
  const [refreshMinutes, setRefreshMinutes] = useState(0);
  const [declareGeo, setDeclareGeo] = useState(false);
  const [placeLabel, setPlaceLabel] = useState('');
  const [latText, setLatText] = useState('');
  const [lonText, setLonText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ current: number; total: number; kind: 'opml' | 'refresh' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string; inList?: boolean } | null>(null);
  const [corsConfig, setCorsConfig] = useState<CustomSourceConfig | null>(null);
  const [copied, setCopied] = useState(false);

  const [opmlText, setOpmlText] = useState('');
  const [opmlEntries, setOpmlEntries] = useState<OpmlEntry[]>([]);
  const [opmlSelected, setOpmlSelected] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const node = dialogRef.current;
    const controller = new AbortController();
    requests.current = controller;
    node?.showModal();
    return () => { controller.abort(); if (node?.open) node.close(); };
  }, []);

  useEffect(() => {
    if (tab === 'add' && focusEditInput.current) {
      focusEditInput.current = false;
      formRef.current?.querySelector('input')?.focus();
    }
  }, [tab]);

  const buildConfig = (override?: Pick<Partial<CustomSourceConfig>, 'id' | 'maxEvents' | 'publisherLocation'>): CustomSourceConfig | null => {
    const cleanUrl = canonicalizeFeedUrl(url);
    if (!cleanUrl) {
      setStatusMsg({ kind: 'err', text: s.invalidUrl });
      return null;
    }
    let publisherLocation = override?.publisherLocation;
    if (declareGeo && publisherLocation === undefined) {
      const lat = Number(latText);
      const lon = Number(lonText);
      if (!placeLabel.trim() || !latText.trim() || !lonText.trim() || !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) {
        setStatusMsg({ kind: 'err', text: s.invalidCoords });
        return null;
      }
      publisherLocation = { label: placeLabel.trim(), lat, lon };
    }
    const previous = customState.configs.find(cfg => cfg.id === (override?.id ?? customSourceId(cleanUrl)))
      ?? customState.configs.find(cfg => cfg.url === cleanUrl);
    const tags = normalizeTags(tag || (!editingId && previous ? [previous.tag, ...(previous.tags ?? [])].join(',') : ''));
    return {
      ...previous,
      id: previous?.id ?? override?.id ?? customSourceId(cleanUrl),
      name: name.trim(),
      url: cleanUrl,
      format,
      theme,
      tag: tags[0] || '',
      tags,
      refreshMinutes: !editingId && previous && refreshMinutes === 0 ? previous.refreshMinutes : refreshMinutes,
      publisherLocation: !editingId && previous && !declareGeo ? previous.publisherLocation : publisherLocation,
      maxEvents: override?.maxEvents ?? previous?.maxEvents ?? 15,
    };
  };

  const populateForm = (cfg?: CustomSourceConfig) => {
    setUrl(cfg?.url ?? '');
    setFormat(cfg?.format ?? 'auto');
    setTheme(cfg?.theme ?? 'earth');
    setName(cfg?.name ?? '');
    setTag(cfg ? normalizeTags([cfg.tag, ...(cfg.tags ?? [])].join(',')).join(', ') : '');
    setRefreshMinutes(cfg?.refreshMinutes ?? 0);
    setDeclareGeo(!!cfg?.publisherLocation);
    setPlaceLabel(cfg?.publisherLocation?.label ?? '');
    setLatText(cfg?.publisherLocation?.lat.toString() ?? '');
    setLonText(cfg?.publisherLocation?.lon.toString() ?? '');
  };

  const resetForm = () => {
    setEditingId(null);
    populateForm();
    setStatusMsg(null);
    setCorsConfig(null);
  };

  const editSource = (cfg: CustomSourceConfig) => {
    populateForm(cfg);
    setEditingId(cfg.id);
    setStatusMsg(null);
    setCorsConfig(null);
    if (tab === 'add') {
      formRef.current?.querySelector('input')?.focus();
    } else {
      focusEditInput.current = true;
      setTab('add');
    }
  };

  const editOverride = editingId ? {
    id: editingId,
    maxEvents: customState.configs.find(cfg => cfg.id === editingId)?.maxEvents,
  } : undefined;

  const connectConfig = async (cfg: CustomSourceConfig, resetOnSuccess: boolean) => {
    const signal = requests.current?.signal;
    const inList = !resetOnSuccess;
    setBusy(true);
    setStatusMsg(null);
    setCorsConfig(null);
    const result = await tryFetchCustomFeed(cfg, companionAvailable, signal);
    if (signal?.aborted) return;
    setBusy(false);
    if (result.ok) {
      onSaveFeed(result.config, result.source, result.events);
      if (resetOnSuccess) resetForm();
      setStatusMsg({ kind: 'ok', text: s.addedOk(result.source.name, result.events.length), inList });
      return;
    }
    const reason = formatFetchError(result, s);
    if (inList) {
      onSaveConfigOnly({ ...cfg, lastError: reason, lastAttemptedAt: new Date().toISOString() });
    }
    if (result.corsBlocked) {
      setCorsConfig({ ...cfg, lastError: reason, lastAttemptedAt: new Date().toISOString() });
      setStatusMsg({ kind: 'err', text: `${s.corsTitle} (${reason})`, inList });
    } else {
      setStatusMsg({ kind: 'err', text: reason, inList });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingId && customState.configs.length >= MAX_CUSTOM_SOURCES && !customState.configs.some(cfg => cfg.url === canonicalizeFeedUrl(url))) {
      setStatusMsg({ kind: 'err', text: s.errMaxCustomSources(MAX_CUSTOM_SOURCES) });
      return;
    }
    const cfg = buildConfig(editOverride);
    if (cfg) await connectConfig(cfg, true);
  };

  const saveMetadata = () => {
    const cfg = buildConfig(editOverride);
    if (!cfg) return;
    onUpdateCustomMetadata(cfg);
    resetForm();
    setStatusMsg({ kind: 'ok', text: s.metadataSaved(cfg.name || cfg.url) });
  };

  const handlePreset = async (preset: StudioPreset) => {
    if (customState.configs.length >= MAX_CUSTOM_SOURCES) {
      setStatusMsg({ kind: 'err', text: s.errMaxCustomSources(MAX_CUSTOM_SOURCES) });
      return;
    }
    const { label: name, ...fields } = preset;
    const cfg: CustomSourceConfig = { ...fields, name, maxEvents: 15 };
    populateForm(cfg);
    await connectConfig(cfg, true);
  };

  const refreshAll = async () => {
    const signal = requests.current?.signal;
    const configs = customState.configs;
    if (!configs.length) return;
    setBusy(true);
    setStatusMsg(null);
    setCorsConfig(null);
    setProgress({ current: 0, total: configs.length, kind: 'refresh' });
    let completed = 0;
    let ok = 0;
    await runWithConcurrency(configs, 4, async cfg => {
      const result = await tryFetchCustomFeed(cfg, companionAvailable, signal);
      if (signal?.aborted) return;
      completed++;
      setProgress({ current: completed, total: configs.length, kind: 'refresh' });
      if (result.ok) {
        onSaveFeed(result.config, result.source, result.events);
        ok++;
      } else {
        onSaveConfigOnly({ ...cfg, lastError: formatFetchError(result, s), lastAttemptedAt: new Date().toISOString() });
      }
    });
    if (signal?.aborted) return;
    setProgress(null);
    setBusy(false);
    setStatusMsg({ kind: ok === configs.length ? 'ok' : 'err', text: s.refreshSummary(ok, configs.length), inList: true });
  };

  const handleCopySnippet = async (cfg: CustomSourceConfig) => {
    const snippet = JSON.stringify(configToCatalogEntry(cfg), null, 2);
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      downloadTextFile(`${cfg.id}.json`, `${snippet}\n`);
    }
  };

  const handleParseOpml = (raw = opmlText) => {
    const check = validateOpmlInput(raw);
    if (!check.ok) {
      setOpmlEntries([]);
      setOpmlSelected(new Set());
      setStatusMsg({ kind: 'err', text: check.code === 'too-large' ? s.errOpmlTooLarge : s.errOpmlUnsafe });
      return;
    }
    const list = parseOpml(raw);
    setOpmlEntries(list);
    setOpmlSelected(new Set(list.map(item => item.url)));
    if (!list.length) setStatusMsg({ kind: 'err', text: s.opmlEmpty });
    else setStatusMsg(null);
  };

  const handleOpmlFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_OPML_BYTES) {
      setStatusMsg({ kind: 'err', text: s.errOpmlTooLarge });
      return;
    }
    const text = await file.text();
    setOpmlText(text);
    handleParseOpml(text);
  };

  const saveOpmlSelection = async (tryFetch: boolean) => {
    const chosen = opmlEntries.filter(item => opmlSelected.has(item.url));
    if (!chosen.length) return;
    const existingUrls = new Set(customState.configs.map(cfg => cfg.url));
    const newCount = chosen.filter(item => !existingUrls.has(item.url)).length;
    if (customState.configs.length + newCount > MAX_CUSTOM_SOURCES) {
      setStatusMsg({ kind: 'err', text: s.errMaxCustomSources(MAX_CUSTOM_SOURCES) });
      return;
    }
    const signal = requests.current?.signal;
    setBusy(true);
    setStatusMsg(null);
    let liveCount = 0;
    let failedCount = 0;
    let completed = 0;
    if (tryFetch) setProgress({ current: 0, total: chosen.length, kind: 'opml' });
    await runWithConcurrency(chosen, tryFetch ? 4 : chosen.length, async item => {
      const existing = customState.configs.find(cfg => cfg.url === item.url);
      const tags = normalizeTags([item.tag, ...(item.tags ?? []), tag].join(','));
      const cfg: CustomSourceConfig = existing ?? {
        id: customSourceId(item.url), name: item.name, url: item.url, format: 'feed', theme,
        tag: tags[0] || '', tags, refreshMinutes: 0, maxEvents: 15,
      };
      if (tryFetch) {
        const res = await tryFetchCustomFeed(cfg, companionAvailable, signal);
        if (signal?.aborted) return;
        completed++;
        setProgress({ current: completed, total: chosen.length, kind: 'opml' });
        if (res.ok) {
          onSaveFeed(res.config, res.source, res.events);
          liveCount++;
        } else {
          onSaveConfigOnly({ ...cfg, lastError: formatFetchError(res, s), lastAttemptedAt: new Date().toISOString() });
          failedCount++;
        }
        return;
      }
      onSaveConfigOnly(cfg);
    });
    if (signal?.aborted) return;
    setProgress(null);
    setBusy(false);
    setOpmlText('');
    setOpmlEntries([]);
    setOpmlSelected(new Set());
    if (!tryFetch) {
      setStatusMsg({ kind: 'ok', text: s.opmlSaved(chosen.length) });
    } else if (failedCount === 0) {
      setStatusMsg({ kind: 'ok', text: s.opmlAllOk(liveCount) });
    } else {
      setStatusMsg({ kind: 'err', text: s.opmlPartial(liveCount, failedCount) });
    }
  };

  const corsCard = corsConfig && (
    <div className="studio-cors-card">
      <strong>{s.corsTitle}</strong>
      <p>{s.corsBody}</p>
      <p>{s.corsHint1}</p>
      <p>{s.corsHint2}</p>
      <div className="studio-actions">
        {!customState.configs.some(cfg => cfg.id === corsConfig.id) && <button type="button" className="subtle-button" disabled={busy} onClick={() => {
          onSaveConfigOnly(corsConfig);
          setStatusMsg({ kind: 'ok', text: s.savedConfigOk(corsConfig.name || corsConfig.url) });
          setCorsConfig(null);
        }}>{s.saveConfigOnly}</button>}
        <button type="button" className="subtle-button" onClick={() => handleCopySnippet(corsConfig)}>
          {copied ? s.copied : s.copySnippet}
        </button>
      </div>
    </div>
  );

  return (
    <dialog
      ref={dialogRef}
      className="modal modal--studio"
      aria-label={s.title}
      onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => {
        const target = e.target;
        if (target === dialogRef.current || (target instanceof Element && target.matches('.studio-shell, .studio-layout'))) onClose();
      }}
    >
      <div className="studio-shell">
        <div className="studio-exterior-notes">
          <p className="modal-lede">{s.lede}</p>
          <div className={`studio-mode-banner${companionAvailable ? ' is-companion' : ''}`}>
            <i /><span>{companionAvailable ? s.companionOn : s.companionOff}</span>
          </div>
        </div>
        <div className="studio-layout">
          <div className="studio-main-card">
            <div className="modal-inner">
              <header className="modal-heading">
                <div>
                  <span className="eyebrow">{t.modal.eyebrow}</span>
                  <h2>{s.title}</h2>
                </div>
                <button type="button" className="icon-button" aria-label={t.modal.close} data-tooltip={t.modal.close} onClick={onClose}>
                  <AnimatedIcon name="close" />
                </button>
              </header>

              <div className="studio-folder">
                <nav className="studio-tabs" role="tablist" aria-label={s.title}>
                  {(['add', 'opml', 'export'] as const).map(id => (
                    <button key={id} type="button" role="tab" id={`studio-tab-${id}`} aria-controls={tab === id ? `studio-panel-${id}` : undefined} disabled={busy} aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => { setTab(id); setStatusMsg(status => status?.inList ? status : null); }}>
                      <span>{s.tabs[id]}</span>
                    </button>
                  ))}
                </nav>

                {tab === 'add' && (
                  <div className="studio-panel" role="tabpanel" id={`studio-panel-${tab}`} aria-labelledby={`studio-tab-${tab}`}>
                    <div className="studio-form-card">
                      <form ref={formRef} className="studio-form" onSubmit={handleSubmit}>
                        <fieldset disabled={busy}>
                          <label>
                            <span>{s.urlLabel}</span>
                            <input type="url" required value={url} onChange={e => setUrl(e.target.value)} placeholder={s.urlPlaceholder} />
                          </label>

                          <div className="studio-presets studio-presets--inline">
                            <span className="studio-presets-label">{s.presetsTitle} · <small>{s.presetsHint}</small></span>
                            <div>
                              {PRESETS.map(p => (
                                <button key={p.id} type="button" disabled={busy || editingId !== null} onClick={() => handlePreset(p)}>
                                  + {p.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="studio-row">
                            <div className="studio-field">
                              <span>{s.formatLabel}</span>
                              <AtlasSelect
                                className="atlas-select--field"
                                ariaLabel={s.formatLabel}
                                value={format}
                                options={(['auto', 'feed', 'json-feed', 'geojson', 'eonet'] as const).map(f => ({ value: f, label: s.formats[f] }))}
                                onChange={setFormat}
                              />
                            </div>
                            <div className="studio-field">
                              <span>{s.themeLabel}</span>
                              <AtlasSelect
                                className="atlas-select--field"
                                ariaLabel={s.themeLabel}
                                value={theme}
                                options={(Object.keys(themes) as ThemeId[]).map(id => ({ value: id, label: themeLabel(id, locale) }))}
                                onChange={setTheme}
                              />
                            </div>
                          </div>

                          <div className="studio-row">
                            <label>
                              <span>{s.nameLabel}</span>
                              <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder={s.namePlaceholder} />
                            </label>
                            <label>
                              <span>{r.tags}</span>
                              <input type="text" value={tag} onChange={e => setTag(e.target.value)} placeholder={r.tags} />
                            </label>
                          </div>

                          <div className="studio-field">
                            <span>{r.frequency}</span>
                            <AtlasSelect
                              className="atlas-select--field"
                              ariaLabel={r.frequency}
                              value={String(refreshMinutes)}
                              options={REFRESH_MINUTES.map(minutes => ({ value: String(minutes), label: refreshLabel(minutes, locale) }))}
                              onChange={value => setRefreshMinutes(Number(value))}
                            />
                            <small>{companionAvailable ? observatoryCopy[locale].background : r.openHint}</small>
                            {editingId && customState.configs.find(cfg => cfg.id === editingId)?.watchOnly && <small>{r.watchOnly}</small>}
                          </div>

                          <label className="studio-checkbox">
                            <input type="checkbox" checked={declareGeo} onChange={e => setDeclareGeo(e.target.checked)} />
                            <span>{s.geoToggle}</span>
                          </label>

                          {declareGeo && (
                            <div className="studio-row studio-row--3">
                              <label>
                                <span>{s.placeLabel}</span>
                                <input type="text" value={placeLabel} onChange={e => setPlaceLabel(e.target.value)} placeholder={s.placePlaceholder} />
                              </label>
                              <label>
                                <span>{s.latLabel}</span>
                                <input type="number" step="any" min="-90" max="90" value={latText} onChange={e => setLatText(e.target.value)} placeholder="1.3521" />
                              </label>
                              <label>
                                <span>{s.lonLabel}</span>
                                <input type="number" step="any" min="-180" max="180" value={lonText} onChange={e => setLonText(e.target.value)} placeholder="103.8198" />
                              </label>
                            </div>
                          )}

                          <div className="studio-actions">
                            <button type="submit" className="primary-button" disabled={busy}>
                              {busy && !progress ? s.connecting : editingId ? s.saveRefresh : s.connect}
                            </button>
                            {editingId && <>
                              <button type="button" className="subtle-button" onClick={saveMetadata}>{s.saveMetadata}</button>
                              <button type="button" className="subtle-button" onClick={resetForm}>{s.cancelEdit}</button>
                            </>}
                          </div>
                        </fieldset>
                      </form>
                    </div>

                    {statusMsg && !statusMsg.inList && <p className={`studio-status is-${statusMsg.kind}`} role="status">{statusMsg.text}</p>}

                    {!statusMsg?.inList && corsCard}

                    <div className="studio-standards">
                      <span>{s.standardsTitle}</span>
                      <div>{s.standards.map(std => <code key={std}>{std}</code>)}</div>
                    </div>
                  </div>
                )}

                {tab === 'opml' && (
                  <div className="studio-panel" role="tabpanel" id={`studio-panel-${tab}`} aria-labelledby={`studio-tab-${tab}`}>
                    <p className="studio-empty">{s.opmlHelp}</p>
                    <div className="studio-actions">
                      <button type="button" className="subtle-button" disabled={busy} onClick={() => opmlFileRef.current?.click()}>{s.opmlFile}</button>
                      <input ref={opmlFileRef} type="file" accept=".opml,.xml,text/xml,application/xml" hidden onChange={handleOpmlFile} />
                    </div>
                    <textarea
                      className="studio-textarea"
                      rows={6}
                      value={opmlText}
                      disabled={busy}
                      onChange={e => setOpmlText(e.target.value)}
                      placeholder={s.opmlPlaceholder}
                    />
                    <div className="studio-actions">
                      <button type="button" className="subtle-button" disabled={busy} onClick={() => handleParseOpml()}>{s.opmlParse}</button>
                    </div>
                    {progress?.kind === 'opml' && (
                      <div className="studio-progress" role="status" aria-live="polite">
                        <div className="studio-progress-meta">
                          <span>{s.opmlProgress(progress.current, progress.total)}</span>
                          <span>{Math.round((progress.current / Math.max(1, progress.total)) * 100)}%</span>
                        </div>
                        <div className="studio-progress-track" aria-hidden="true">
                          <div className="studio-progress-fill" style={{ width: `${(progress.current / Math.max(1, progress.total)) * 100}%` }} />
                        </div>
                      </div>
                    )}
                    {statusMsg && !statusMsg.inList && <p className={`studio-status is-${statusMsg.kind}`} role="status">{statusMsg.text}</p>}
                    {opmlEntries.length > 0 && (
                      <div className="studio-opml-preview">
                        <strong>{s.opmlSummary(opmlEntries.length)}</strong>
                        <ul>
                          {opmlEntries.map(item => (
                            <li key={item.url}>
                              <label>
                                <input
                                  type="checkbox"
                                  disabled={busy}
                                  checked={opmlSelected.has(item.url)}
                                  onChange={e => {
                                    const next = new Set(opmlSelected);
                                    if (e.target.checked) next.add(item.url); else next.delete(item.url);
                                    setOpmlSelected(next);
                                  }}
                                />
                                <span>{item.name}</span>
                                {item.tag && <code>#{item.tag}</code>}
                              </label>
                            </li>
                          ))}
                        </ul>
                        <div className="studio-actions">
                          <button type="button" className="subtle-button" disabled={busy} onClick={() => saveOpmlSelection(false)}>{s.opmlApply}</button>
                          <button type="button" className="primary-button" disabled={busy} onClick={() => saveOpmlSelection(true)}>{s.opmlConnectAll}</button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {tab === 'export' && (
                  <div className="studio-panel" role="tabpanel" id={`studio-panel-${tab}`} aria-labelledby={`studio-tab-${tab}`}>
                    <h3>{s.exportTitle}</h3>
                    <p className="studio-empty">{s.exportBody}</p>
                    <div className="studio-actions">
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => downloadTextFile('sources.json', exportSourcesCatalog(allSources, customState.configs))}
                      >
                        {s.downloadSources}
                      </button>
                      <button
                        type="button"
                        className="subtle-button"
                        onClick={() => downloadTextFile('atlas-feeds.opml', exportOpml(allSources, customState.configs), 'text/xml;charset=utf-8')}
                      >
                        {s.downloadOpml}
                      </button>
                    </div>
                    {onOpenWaitlist && <section className="studio-cloud-card">
                      <div>
                        <h4>{s.exportCloudTitle}</h4>
                        <p>{s.exportCloudBody}</p>
                      </div>
                      <button type="button" className="subtle-button" onClick={onOpenWaitlist}>{s.exportCloudAction}</button>
                    </section>}
                    <details className="studio-dev-details">
                      <summary>{s.selfHostSummary}</summary>
                      <ol className="studio-steps">
                        {s.selfHostSteps.map(step => <li key={step}>{step}</li>)}
                      </ol>
                    </details>
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="studio-side-card">
            <section className="studio-custom-list">
              <header>
                <h3>{s.customListTitle(customState.configs.length)}</h3>
                {customState.configs.length > 0 && <button type="button" className="subtle-button" disabled={busy} onClick={refreshAll}>{s.refreshAll}</button>}
              </header>
              {progress?.kind === 'refresh' && (
                <div className="studio-progress" role="status" aria-live="polite">
                  <div className="studio-progress-meta">
                    <span>{s.refreshProgress(progress.current, progress.total)}</span>
                    <span>{Math.round((progress.current / Math.max(1, progress.total)) * 100)}%</span>
                  </div>
                  <div className="studio-progress-track" aria-hidden="true">
                    <div className="studio-progress-fill" style={{ width: `${(progress.current / Math.max(1, progress.total)) * 100}%` }} />
                  </div>
                </div>
              )}
              {statusMsg?.inList && <p className={`studio-status is-${statusMsg.kind}`} role="status">{statusMsg.text}</p>}
              {statusMsg?.inList && corsCard}
              {customState.configs.length === 0 ? <p className="studio-empty">{s.customEmpty}</p> : (
                <ul>
                  {customState.configs.map(cfg => {
                    const liveSource = customState.sources.find(src => src.id === cfg.id);
                    return (
                      <li key={cfg.id} className={cfg.lastError ? 'has-error' : undefined}>
                        <div>
                          <div className="studio-item-head">
                            <strong>{cfg.name || cfg.url}</strong>
                            {cfg.lastError && <span className="studio-error-badge" role="img" aria-label={cfg.lastError} data-tooltip={cfg.lastError}>!</span>}
                          </div>
                          <small>{themeLabel(cfg.theme, locale)}{normalizeTags([cfg.tag, ...(cfg.tags ?? [])].join(',')).map(item => ` · #${item}`).join('')} · {refreshLabel(cfg.refreshMinutes ?? 0, locale)}{cfg.watchOnly ? ` · ${r.watchOnly}` : ''} · {liveSource ? t.sources.count(liveSource.count) : s.configOnlyBadge}</small>
                          {cfg.lastError && <small className="studio-item-error">{cfg.lastError}</small>}
                        </div>
                        <div className="studio-item-actions">
                          <button type="button" disabled={busy} onClick={() => editSource(cfg)}>{s.edit}</button>
                          <button type="button" disabled={busy} onClick={() => connectConfig(cfg, false)}>{s.refreshOne}</button>
                          <button type="button" disabled={busy} onClick={() => {
                            if (editingId === cfg.id) resetForm();
                            onRemoveCustom(cfg.id);
                          }}>{s.removeOne}</button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>
    </dialog>
  );
}
