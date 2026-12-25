import { useMemo, useState } from 'react';
import type { ChangeEvent, ReactNode, RefObject } from 'react';
import type { NewsEvent, SourceStatus } from './domain';
import { containsCjk, formatUtcStamp, messages, providerLabel, sourceRights } from './i18n';
import type { Locale } from './i18n';
import { AnimatedIcon } from './AnimatedIcon';
import { observatoryCopy } from './observatoryCopy';
import gemmaLicense from '../assets/gemma-docs-license.json';

const OPEN_SOURCE_REPO_URL = 'https://github.com/archibald-nice/roche-letter';

export type SourceErrorCategory = 'cors' | 'http' | 'timeout' | 'parse' | 'size' | 'network' | 'unknown';

export function classifySourceError(error: string | null): SourceErrorCategory {
  if (!error) return 'unknown';
  const text = error.toLowerCase();
  if (/cors|access-control|cross-origin|跨域/.test(text)) return 'cors';
  if (/http\s*[45]\d\d|status\s*[45]\d\d/.test(text)) return 'http';
  if (/timeout|timed out|abort|超时/.test(text)) return 'timeout';
  if (/4\s*mib|too large|size|上限|超限/.test(text)) return 'size';
  if (/未解析到|parse|invalid.*feed|xml|json/.test(text)) return 'parse';
  if (/fetch|network|econn|enotfound|dns|err_/.test(text)) return 'network';
  return 'unknown';
}

const BROWSER_RETRYABLE_BUILTIN_IDS = new Set([
  'usgs', 'eonet', 'gdacs',
  'fed', 'ecb', 'rba',
  'arxiv', 'arxiv-security', 'arxiv-robotics', 'nasa', 'nist',
  'bls-employment', 'bls-cpi', 'bea',
  'eurostat', 'cordis-newsroom', 'statice-iceland', 'cb-iceland',
  'agents-radar', 'pulsar-ai',
  'cisa-advisories', 'uk-ncsc', 'cert-eu', 'debian-security',
]);

export function isBuiltinRetryable(sourceId: string): boolean {
  return BROWSER_RETRYABLE_BUILTIN_IDS.has(sourceId);
}

export interface RetryFeedback {
  kind: 'ok' | 'cors' | 'error';
  message?: string;
}

export interface SourcesModalProps {
  locale: Locale;
  activeSnapshot: {
    generatedAt: string;
    sources: SourceStatus[];
    events: NewsEvent[];
  };
  sourceOk: number;
  initialFilter: 'all' | 'failed';
  initialTab?: 'catalog' | 'manage';
  customSourceIds: ReadonlySet<string>;
  companionAvailable: boolean;
  retryingIds: ReadonlySet<string>;
  sessionRefreshedIds: ReadonlySet<string>;
  retryFeedback: ReadonlyMap<string, RetryFeedback>;
  fileInput: RefObject<HTMLInputElement | null>;
  backupInput?: RefObject<HTMLInputElement | null>;
  backupFeedback?: { kind: 'ok' | 'err'; text: string } | null;
  demoPreview?: boolean;
  managePanel?: ReactNode;
  onExportBackup?: () => void;
  onImportBackup?: (event: ChangeEvent<HTMLInputElement>) => void;
  onRetrySource: (source: SourceStatus) => void;
  onOpenWaitlist?: () => void;
  onLockSession?: () => void;
  onImportSnapshot?: (event: ChangeEvent<HTMLInputElement>) => void;
  onClose: () => void;
  renderModal: (props: { title: string; className: string; onClose: () => void; children: ReactNode }) => ReactNode;
}

export function SourcesModal({
  locale,
  activeSnapshot,
  sourceOk,
  initialFilter,
  initialTab = 'catalog',
  customSourceIds,
  companionAvailable,
  retryingIds,
  sessionRefreshedIds,
  retryFeedback,
  fileInput,
  backupInput,
  backupFeedback,
  demoPreview,
  managePanel,
  onExportBackup,
  onImportBackup,
  onRetrySource,
  onOpenWaitlist,
  onLockSession,
  onImportSnapshot,
  onClose,
  renderModal,
}: SourcesModalProps) {
  const t = messages[locale];
  const c = observatoryCopy[locale];
  const [tab, setTab] = useState<'catalog' | 'manage'>(initialTab);
  const [filter, setFilter] = useState<'all' | 'failed'>(initialFilter);

  const failedCount = useMemo(
    () => activeSnapshot.sources.filter(source => source.status === 'error').length,
    [activeSnapshot.sources],
  );

  const orderedSources = useMemo(() => {
    const filtered = filter === 'failed'
      ? activeSnapshot.sources.filter(source => source.status === 'error')
      : activeSnapshot.sources;
    return [...filtered].sort((a, b) => {
      if (a.status === b.status) return 0;
      return a.status === 'error' ? -1 : 1;
    });
  }, [activeSnapshot.sources, filter]);

  return renderModal({
    title: t.sources.title,
    className: 'modal--sources',
    onClose,
    children: (
      <>
        <nav className="sources-modal-tabs" aria-label={t.chrome.sources}>
          <button type="button" data-sources-tab="catalog" aria-pressed={tab === 'catalog'} onClick={() => setTab('catalog')}>
            {t.sources.tabCatalog} <b>{activeSnapshot.sources.length}</b>
          </button>
          <button type="button" data-sources-tab="manage" aria-pressed={tab === 'manage'} onClick={() => setTab('manage')}>
            {t.sources.tabManage}
          </button>
        </nav>
        {tab === 'manage' ? (
          demoPreview ? (
            <div className="observatory observatory--demo">
              <section className="observatory-demo-gate" aria-labelledby="sources-demo-title">
                <span className="observatory-demo-kicker"><i aria-hidden="true" />ROCHE CLOUD // PREVIEW</span>
                <h3 id="sources-demo-title">{c.demoTitle}</h3>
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
            </div>
          ) : managePanel
        ) : (
        <>
        <p className="modal-lede">{t.sources.lede}</p>
        <dl className="data-edition">
          <div><dt>{t.sources.snapshotUtc}</dt><dd><time dateTime={activeSnapshot.generatedAt}>{formatUtcStamp(activeSnapshot.generatedAt, locale, true)}</time></dd></div>
          <div><dt>{t.sources.refreshScheduleLabel}</dt><dd>{t.sources.refreshScheduleValue}</dd></div>
          <div><dt>{t.sources.totalDispatches}</dt><dd>{activeSnapshot.events.length.toLocaleString(locale)}</dd></div>
          <div><dt>{t.sources.healthySources}</dt><dd>{sourceOk.toLocaleString(locale)}</dd></div>
        </dl>
        <div className="sources-toolbar">
          <div className="sources-filter-group" role="group" aria-label={t.chrome.sources}>
            <button
              type="button"
              aria-pressed={filter === 'all'}
              onClick={() => setFilter('all')}
            >
              {t.sources.filterAll} <b>{activeSnapshot.sources.length}</b>
            </button>
            <button
              type="button"
              className={failedCount > 0 ? 'has-errors' : undefined}
              aria-pressed={filter === 'failed'}
              onClick={() => setFilter('failed')}
            >
              {t.sources.filterFailed} <b>{failedCount}</b>
            </button>
          </div>
          <div className="studio-actions">
            <button type="button" className="subtle-button" data-tooltip={t.chrome.addSourceTip} onClick={() => setTab('manage')}>
              {t.chrome.addSource}
            </button>
          </div>
        </div>
        {filter === 'failed' && orderedSources.length === 0 ? (
          <p className="sources-empty-note" role="status">{t.sources.failedOnlyEmpty}</p>
        ) : (
          <div className="source-catalog">
            {orderedSources.map(source => {
              const rights = sourceRights(source.rights, locale);
              const isCustom = customSourceIds.has(source.id);
              const retryable = isCustom || isBuiltinRetryable(source.id);
              const isRetrying = retryingIds.has(source.id);
              const refreshed = sessionRefreshedIds.has(source.id);
              const feedback = retryFeedback.get(source.id);
              const errorCategory = source.status === 'error' ? classifySourceError(source.error) : null;
              return (
                <section key={source.id} data-status={source.status}>
                  <div className="catalog-top">
                    <h3>{providerLabel(source.name, locale)}</h3>
                    <div className="catalog-badges">
                      {refreshed && <span className="status-session">{t.sources.sessionRefreshed}</span>}
                      {errorCategory && <span className="status-category">{t.sources.errorCategories[errorCategory]}</span>}
                      <span className={source.status === 'ok' ? 'status-ok' : 'status-error'}>
                        {source.status === 'ok' ? t.sources.count(source.count) : source.count ? t.sources.retained(source.count) : t.sources.failed}
                      </span>
                    </div>
                  </div>
                  <p lang={locale !== 'zh-CN' && containsCjk(rights) ? 'zh-CN' : undefined}>{rights}</p>
                  {source.error && (
                    <p className="source-error" lang={locale !== 'zh-CN' && containsCjk(source.error) ? 'zh-CN' : undefined}>
                      {source.error} · {t.sources.errorSuffix}
                    </p>
                  )}
                  {feedback?.kind === 'cors' && !companionAvailable && (
                    <p className="source-retry-hint" role="status">{t.sources.retryCorsBlocked}</p>
                  )}
                  {feedback?.kind === 'error' && (
                    <p className="source-retry-hint" role="status">{feedback.message || t.sources.retryFailed}</p>
                  )}
                  <small>
                    {source.count ? t.sources.lastFetch(formatUtcStamp(source.fetchedAt, locale)) : t.sources.noFetch}
                    <br />
                    {source.attemptedAt ? t.sources.attempted(formatUtcStamp(source.attemptedAt, locale)) : t.sources.noAttempt}
                  </small>
                  <div className="catalog-links">
                    <a href={source.url} target="_blank" rel="noopener noreferrer">{t.sources.sourceLink}</a>
                    <a href={source.policyUrl} target="_blank" rel="noopener noreferrer">{t.sources.policyLink}</a>
                    {retryable ? (
                      <button
                        type="button"
                        className="catalog-retry"
                        disabled={isRetrying}
                        onClick={() => onRetrySource(source)}
                      >
                        {isRetrying ? t.sources.retrying : t.sources.retryAction}
                      </button>
                    ) : (
                      <span className="catalog-retry-unavailable">{t.sources.retryBuildOnly}</span>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
        <details className="content-license">
          <summary>{t.sources.gemmaSummary}</summary>
          <p lang="zh-CN">{gemmaLicense.source} · {gemmaLicense.modifications}</p>
          <a href={gemmaLicense.sourceUrl} target="_blank" rel="noopener noreferrer">{t.sources.gemmaSource}</a>
          <pre lang="en">{gemmaLicense.text}</pre>
        </details>
        {onExportBackup && onImportBackup && backupInput && (
          <details className="snapshot-debug local-backup">
            <summary>{t.sources.backupTitle}</summary>
            <p>{t.sources.backupDesc}</p>
            <div className="backup-actions">
              <button type="button" className="subtle-button" onClick={onExportBackup}>
                {t.sources.backupExport}
              </button>
              <button type="button" className="subtle-button" onClick={() => backupInput.current?.click()}>
                <AnimatedIcon name="import" size={15} />{t.sources.backupRestore}
              </button>
              <input ref={backupInput} type="file" accept="application/json,.json" hidden onChange={onImportBackup} aria-label={t.sources.backupRestore} />
            </div>
            {backupFeedback && (
              <p className={`source-retry-hint${backupFeedback.kind === 'ok' ? ' is-ok' : ''}`} role="status">{backupFeedback.text}</p>
            )}
          </details>
        )}
        {onImportSnapshot && (
          <details className="snapshot-debug">
            <summary>{t.snapshotDebug.title}</summary>
            <p>{t.snapshotDebug.description}</p>
            <button type="button" className="primary-button" onClick={() => fileInput.current?.click()}>
              <AnimatedIcon name="import" size={16} />{t.snapshotDebug.action}
            </button>
            <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={onImportSnapshot} aria-label={t.snapshotDebug.fileInput} />
          </details>
        )}
        <p className="modal-legal">{t.sources.legal}</p>
        {onLockSession && (
          <div className="selfhost-session-row">
            <button type="button" className="subtle-button" onClick={onLockSession}>{t.selfhost.lockSession}</button>
          </div>
        )}
        </>
        )}
      </>
    ),
  });
}
