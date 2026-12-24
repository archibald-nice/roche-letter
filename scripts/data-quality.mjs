import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPPORTED_LOCALES, isEmbodiedEvent, matchesBoard } from '../src/domain.ts';

const root = fileURLToPath(new URL('../', import.meta.url));

function pct(part, total) {
  if (!total) return 0;
  return Math.round((part / total) * 1000) / 10;
}

/**
 * Computes auditable data quality metrics for a Roche Letter snapshot.
 */
export function computeSnapshotQuality(snapshot) {
  const events = Array.isArray(snapshot?.events) ? snapshot.events : [];
  const sources = Array.isArray(snapshot?.sources) ? snapshot.sources : [];
  const totalEvents = events.length;
  const okSources = sources.filter(s => s.status === 'ok').length;
  const failedSources = sources.length - okSources;
  const retainedSources = sources.filter(s => s.status === 'error' && s.count > 0).length;

  let withEventGeo = 0;
  let withSubjectGeo = 0;
  let withPublisherGeo = 0;
  let locatedEvents = 0;
  let unlocatedEvents = 0;
  let securityMetadataCount = 0;
  let embodiedMetadataCount = 0;
  let embodiedEventsCount = 0;

  const byTheme = { earth: 0, economy: 0, ai: 0, space: 0, security: 0 };
  const byBoard = { all: totalEvents, finance: 0, tech: 0, security: 0 };
  const bySummaryMode = { editorial: 0, source: 0, metadata: 0, ai: 0 };
  const i18nCounts = Object.fromEntries(SUPPORTED_LOCALES.map(locale => [locale, 0]));

  for (const event of events) {
    if (Object.hasOwn(byTheme, event.theme)) byTheme[event.theme] += 1;
    if (matchesBoard(event, 'finance')) byBoard.finance += 1;
    if (matchesBoard(event, 'tech')) byBoard.tech += 1;
    if (matchesBoard(event, 'security')) byBoard.security += 1;
    if (Object.hasOwn(bySummaryMode, event.summaryMode)) bySummaryMode[event.summaryMode] += 1;
    if (event.security) securityMetadataCount += 1;
    if (event.embodied) embodiedMetadataCount += 1;
    if (isEmbodiedEvent(event)) embodiedEventsCount += 1;

    const locs = Array.isArray(event.locations) ? event.locations : [];
    if (locs.length === 0) {
      unlocatedEvents += 1;
    } else {
      locatedEvents += 1;
      if (locs.some(l => l.relation === 'event')) withEventGeo += 1;
      if (locs.some(l => l.relation === 'subject')) withSubjectGeo += 1;
      if (locs.some(l => l.relation === 'publisher')) withPublisherGeo += 1;
    }

    for (const locale of SUPPORTED_LOCALES) {
      const entry = event.i18n?.[locale];
      if (entry && (entry.title?.trim() || entry.summary?.trim())) {
        i18nCounts[locale] += 1;
      }
    }
  }

  const localeCoverage = Object.fromEntries(
    SUPPORTED_LOCALES.map(locale => [locale, { count: i18nCounts[locale], pct: pct(i18nCounts[locale], totalEvents) }]),
  );

  return {
    generatedAt: snapshot?.generatedAt ?? null,
    sources: {
      total: sources.length,
      ok: okSources,
      failed: failedSources,
      retained: retainedSources,
      healthPct: pct(okSources, sources.length),
    },
    events: {
      total: totalEvents,
      byTheme,
      byBoard,
      bySummaryMode,
      securityMetadataCount,
      embodiedEventsCount,
      embodiedMetadataCount,
    },
    geography: {
      locatedCount: locatedEvents,
      unlocatedCount: unlocatedEvents,
      locatedPct: pct(locatedEvents, totalEvents),
      unlocatedPct: pct(unlocatedEvents, totalEvents),
      eventGeoCount: withEventGeo,
      subjectGeoCount: withSubjectGeo,
      publisherGeoCount: withPublisherGeo,
    },
    translations: localeCoverage,
  };
}

export function formatQualitySummary(report) {
  const lines = [
    `Roche Letter Data Quality Report (${report.generatedAt ?? 'unknown'})`,
    `Sources : ${report.sources.ok}/${report.sources.total} ok (${report.sources.healthPct}%), ${report.sources.failed} failed (${report.sources.retained} retained)`,
    `Events  : ${report.events.total} total | finance ${report.events.byBoard.finance} | tech ${report.events.byBoard.tech} (embodied ${report.events.embodiedEventsCount}) | security ${report.events.byBoard.security}`,
    `Geo     : ${report.geography.locatedPct}% located (${report.geography.locatedCount}) | ${report.geography.unlocatedPct}% global/unlocated (${report.geography.unlocatedCount})`,
    `          relations -> event ${report.geography.eventGeoCount}, subject ${report.geography.subjectGeoCount}, publisher ${report.geography.publisherGeoCount}`,
    `i18n    : ${SUPPORTED_LOCALES.map(l => `${l} ${report.translations[l].pct}%`).join(' | ')}`,
  ];
  return lines.join('\n');
}

if (import.meta.main) {
  const input = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'src/data/snapshot.json');
  const raw = JSON.parse(await readFile(input, 'utf8'));
  const report = computeSnapshotQuality(raw);
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(formatQualitySummary(report));
  }
}
