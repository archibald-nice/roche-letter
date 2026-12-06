// Ant Design dates follow the version heading; TDesign puts them on the same line.
const RELEASE_HEADING = /^##[ \t]+(?:🌈[ \t]+)?(\d+\.\d+\.\d+(?:-[\da-z]+(?:[.-][\da-z]+)*)?)(?:[ \t]+|[ \t]*\r?\n(?:[ \t]*\r?\n)*[ \t]*)`(\d{4}-\d{2}-\d{2})`[ \t]*\r?$/gimu;

export function parseEngineeringChangelog(text, definition) {
  const records = [];
  for (const [, version, date] of text.matchAll(RELEASE_HEADING)) {
    const day = new Date(`${date}T00:00:00Z`);
    if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) continue;
    records.push({
      key: version,
      title: `${definition.releaseProject} ${version}`,
      url: new URL(version, definition.releaseBaseUrl).href,
      publishedAt: date,
    });
  }
  return records;
}

// This category also contains occasional non-release posts. Keep only release identifiers,
// not author names, headlines, or the announcement copy from the feed.
const DEEPIN_RELEASE = /^deepin (\d+(?:\.\d+){0,2})(?: (Alpha|Beta|Preview|RC))? Release Notes?$/i;

export function deepinReleaseRecords(items) {
  const records = [];
  for (const { title, url, publishedAt } of items) {
    const match = DEEPIN_RELEASE.exec(title);
    if (!match) continue;
    const [, version, stage] = match;
    records.push({
      key: stage ? `${version}-${stage.toLowerCase()}` : version,
      title: stage ? `deepin ${version} ${stage}` : `deepin ${version}`,
      url,
      publishedAt,
    });
  }
  return records;
}
