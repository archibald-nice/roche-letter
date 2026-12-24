import type { ContentLanguageMode, NewsEvent } from './domain';
import { containsCjk, eventFacts, eventSummary, formatLocaleDate, messages, resolveTargetContentLocale } from './i18n';
import type { Locale } from './i18n';

interface EventProps { event: NewsEvent; locale: Locale }

export function EventDates({ event, locale }: EventProps) {
  const t = messages[locale].reader;
  const dayOnly = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = (value: string) => <time dateTime={value}>{dayOnly(value) ? value : `${formatLocaleDate(value, locale, true)} UTC`}</time>;
  return <div className="reader-dates">
    <span>{dayOnly(event.publishedAt) ? t.publishedDay : t.published} {date(event.publishedAt)}{dayOnly(event.publishedAt) && ` · ${t.timeMissing}`}</span>
    {event.occurredAt && <span>{t.occurred} {date(event.occurredAt)}</span>}
  </div>;
}

export function localizeIsoDates(text: string, locale: Locale): string {
  return text.replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g, value =>
    Number.isFinite(Date.parse(value)) ? `${formatLocaleDate(value, locale, true)} UTC` : value);
}

export function EventSummary({ event, locale, contentLang, hideSummaryLabel = false }: EventProps & {
  contentLang: ContentLanguageMode;
  hideSummaryLabel?: boolean;
}) {
  const t = messages[locale].reader;
  const target = resolveTargetContentLocale(locale, contentLang);
  const summary = eventSummary(event, locale, contentLang);
  const facts = eventFacts(event, locale, contentLang);
  const showFallback = Boolean(target && (!summary.localized || (facts.items.length > 0 && !facts.lang)));
  return <>
    <p className="reader-summary" lang={summary.lang}>{summary.text || (summary.mode === 'metadata' ? t.metadataFallback : t.summaryFallback)}</p>
    {!hideSummaryLabel && (summary.text || summary.mode !== 'metadata') && <p className="summary-label">{t.summaryLabels[summary.mode]}</p>}
    {showFallback && <p className="context-notice translation-fallback">{t.translationFallback}</p>}
    {facts.items.length > 0 && <section className="reader-section"><h3>{t.facts}</h3>
      <ul className="fact-list">{facts.items.map((fact, i) => <li key={i} lang={facts.lang ?? (locale !== 'zh-CN' && containsCjk(fact) ? 'zh-CN' : undefined)}>{localizeIsoDates(fact, locale)}</li>)}</ul>
    </section>}
  </>;
}
