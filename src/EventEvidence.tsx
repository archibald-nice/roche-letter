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

export function EventSummary({ event, locale, contentLang }: EventProps & { contentLang: ContentLanguageMode }) {
  const t = messages[locale].reader;
  const target = resolveTargetContentLocale(locale, contentLang);
  const summary = eventSummary(event, locale, contentLang);
  const facts = eventFacts(event, locale, contentLang);
  const localizeDates = (text: string) => text.replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g, value =>
    Number.isFinite(Date.parse(value)) ? formatLocaleDate(value, locale, true) + ' UTC' : value);
  return <>
    <p className="reader-summary" lang={summary.lang}>{summary.text || (summary.mode === 'metadata' ? t.metadataFallback : t.summaryFallback)}</p>
    {(summary.text || summary.mode !== 'metadata') && <p className="summary-label">{t.summaryLabels[summary.mode]}</p>}
    {target && !summary.localized && <p className="context-notice translation-fallback">{t.translationFallback}</p>}
    {facts.items.length > 0 && <section className="reader-section"><h3>{t.facts}</h3>
      {target && !facts.lang && <p className="context-notice translation-fallback">{t.translationFallback}</p>}
      <ul className="fact-list">{facts.items.map((fact, i) => <li key={i} lang={facts.lang ?? (locale !== 'zh-CN' && containsCjk(fact) ? 'zh-CN' : undefined)}>{localizeDates(fact)}</li>)}</ul>
    </section>}
  </>;
}
