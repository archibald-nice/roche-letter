const USGS_LOCALES = ['zh-CN', 'en', 'ja', 'es', 'de'];

const translations = {
  'zh-CN': {
    missingPlace: '位置未标明',
    summary: value => `USGS 记录：${value.magnitude ? `${value.magnitude} ` : ''}地震，${value.location}${value.depth ? `，震源深度 ${value.depth}` : ''}。时间为 USGS 事件时间（UTC）。`,
    magnitude: value => value.magnitude ? `USGS 记录震级 ${value.magnitude}。` : 'USGS 记录了一次地震。',
    location: value => `USGS 标注位置：${value.location}${value.depth ? `；震源深度 ${value.depth}` : ''}。`,
    time: value => `USGS 事件时间：${value.time}。未据震级推断伤亡、破坏或灾害严重程度。`,
  },
  en: {
    missingPlace: 'location not provided',
    summary: value => `USGS report: ${value.magnitude ? `${value.magnitude} ` : ''}earthquake; ${value.location}${value.depth ? `; depth ${value.depth}` : ''}. Time is the USGS event time (UTC).`,
    magnitude: value => value.magnitude ? `USGS reports magnitude ${value.magnitude}.` : 'USGS reports an earthquake.',
    location: value => `USGS location: ${value.location}${value.depth ? `; depth ${value.depth}` : ''}.`,
    time: value => `USGS event time: ${value.time}. No casualties, damage, or disaster severity is inferred from magnitude.`,
  },
  ja: {
    missingPlace: '位置情報は提供されていません',
    summary: value => `USGS 記録：${value.magnitude ? `${value.magnitude} の` : ''}地震、${value.location}${value.depth ? `、震源の深さ ${value.depth}` : ''}。時刻は USGS のイベント時刻（UTC）です。`,
    magnitude: value => value.magnitude ? `USGS による記録：マグニチュード ${value.magnitude}。` : 'USGS は地震を記録しました。',
    location: value => `USGS による位置：${value.location}${value.depth ? `；震源の深さ ${value.depth}` : ''}。`,
    time: value => `USGS イベント時刻：${value.time}。マグニチュードから犠牲者、被害、災害の深刻度は推定していません。`,
  },
  es: {
    missingPlace: 'ubicación no proporcionada',
    summary: value => `Registro del USGS: ${value.magnitude ? `terremoto de ${value.magnitude}` : 'terremoto'}; ${value.location}${value.depth ? `; profundidad ${value.depth}` : ''}. La hora es la del evento del USGS (UTC).`,
    magnitude: value => value.magnitude ? `El USGS registra una magnitud de ${value.magnitude}.` : 'El USGS registra un terremoto.',
    location: value => `Ubicación indicada por el USGS: ${value.location}${value.depth ? `; profundidad ${value.depth}` : ''}.`,
    time: value => `Hora del evento del USGS: ${value.time}. No se infieren víctimas, daños ni la gravedad del desastre a partir de la magnitud.`,
  },
  de: {
    missingPlace: 'Ort nicht angegeben',
    summary: value => `USGS-Meldung: ${value.magnitude ? `Erdbeben der Stärke ${value.magnitude}` : 'Erdbeben'}; ${value.location}${value.depth ? `; Tiefe ${value.depth}` : ''}. Die Zeit ist die USGS-Ereigniszeit (UTC).`,
    magnitude: value => value.magnitude ? `Das USGS meldet die Magnitude ${value.magnitude}.` : 'Das USGS meldet ein Erdbeben.',
    location: value => `Vom USGS angegebener Ort: ${value.location}${value.depth ? `; Tiefe ${value.depth}` : ''}.`,
    time: value => `USGS-Ereigniszeit: ${value.time}. Aus der Magnitude werden weder Opfer und Schäden noch der Schweregrad einer Katastrophe abgeleitet.`,
  },
};

function clipLabel(value, limit) {
  const cut = value.slice(0, limit);
  const space = cut.lastIndexOf(' ');
  return `${(space > limit * 0.7 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function fitMetadata(render, value, limit, hasSourcePlace = false) {
  const text = render(value);
  if (text.length <= limit) return text;
  if (hasSourcePlace) {
    const withoutPlace = render({ ...value, location: '' });
    const placeLimit = limit - withoutPlace.length - 1;
    if (placeLimit > 0) return render({ ...value, location: clipLabel(value.location, placeLimit) });
  }
  return clipLabel(text, limit - 1);
}

/**
 * Deterministic metadata translations. Official titles and source place labels
 * stay in their original language; only the surrounding USGS metadata is localized.
 */
export function createUsgsI18n({ magnitude, depth, place, publishedAt }) {
  const sourcePlace = typeof place === 'string' && place.trim() && place !== '位置未标明' ? place : '';
  const baseValue = {
    magnitude: Number.isFinite(magnitude) ? `M ${magnitude}` : '',
    depth: Number.isFinite(depth) ? `${depth} km` : '',
    place: sourcePlace,
    time: publishedAt,
  };
  const i18n = {};

  for (const locale of USGS_LOCALES) {
    const translation = translations[locale];
    const value = { ...baseValue, location: sourcePlace || translation.missingPlace };
    i18n[locale] = {
      summary: fitMetadata(translation.summary, value, 500, Boolean(sourcePlace)),
      summaryMode: 'metadata',
      facts: [
        fitMetadata(translation.magnitude, value, 240),
        fitMetadata(translation.location, value, 240, Boolean(sourcePlace)),
        fitMetadata(translation.time, value, 240),
      ],
    };
  }
  return i18n;
}
