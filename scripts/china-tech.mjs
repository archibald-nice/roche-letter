const QWEN_NEWS = 'https://github.com/QwenLM/Qwen3.8/blob/main/README.md#news';
const MINIMAX_NOTES = 'https://platform.minimax.io/docs/release-notes/models';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];

function calendarDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

// Recognize the model IDs and the two announcement forms used in the licensed News section.
// In particular, general "available in …" notices are not weight releases.
const QWEN_ID = /Qwen\d+(?:\.\d+)*(?:(?:-[A-Za-z0-9.]+)*-\d+(?:\.\d+)?[BT](?:-A\d+B)?)?/.source;
const QWEN_LAUNCH = new RegExp(`^We release (${QWEN_ID})(?=[,!?;]|\\.(?=\\s|$)|$)`);
const QWEN_AVAILABILITY = new RegExp(`^(${QWEN_ID}(?:(?:, and | and |, )${QWEN_ID})*) (?:is|are) (?:released\\b|now available on \\[Hugging Face Hub\\]\\()`);
const QWEN_ID_LIST = new RegExp(QWEN_ID, 'g');

export function parseQwenReleases(text) {
  const records = [];
  let inNews = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^#{1,2}[ \t]/.test(line)) {
      if (inNews) break;
      inNews = /^##[ \t]+News[ \t]*$/.test(line);
    }
    if (!inNews) continue;
    const row = /^-[ \t]+(\d{4}-\d{2}-\d{2}):[ \t]+(.+)$/.exec(line);
    if (!row) continue;
    const publishedAt = calendarDay(row[1]);
    if (!publishedAt) continue;
    const identifiers = QWEN_LAUNCH.exec(row[2]) ?? QWEN_AVAILABILITY.exec(row[2]);
    if (!identifiers) continue;
    const models = identifiers[1].match(QWEN_ID_LIST);
    records.push({
      key: `${publishedAt}:${models.join(',').toLowerCase()}`,
      title: `${models.join('、')} 发布`,
      url: QWEN_NEWS,
      publishedAt,
      facts: ['日期来自 Qwen 团队的公开模型发布记录；未提供具体时刻。'],
    });
  }
  return records;
}

// Read the catalog’s card labels, not its linked pages or descriptions. Some linked articles
// have a different publication day, so the dated release-note permalink is the right source.
const MINIMAX_ID = /(?:MiniMax[ -])?(?:[A-Z]{1,2}\d+(?:\.\d+)*(?:[ -](?:Flash|Image))?|(?:Hailuo|Music|Speech|Image|Text|VL|T2V|I2V)-?\d+(?:\.\d+)*(?:\+|-(?:Fast|turbo|hd|Director))?(?: \(Beta\))?|\d+(?:\.\d+)*-Fast)/.source;
const MINIMAX_MODELS = new RegExp(`^${MINIMAX_ID}(?: (?:&|/) ${MINIMAX_ID})*$`);
const MINIMAX_NON_RELEASE = /\b(?:retir(?:e[ds]?|ement)|deprecat(?:ed|ion)|sunset|rolling upgrade|in-place upgrade|regional rollout|(?:now available|rollout) (?:in|to))\b/i;

export function parseMiniMaxReleases(text) {
  const records = [];
  let date;
  let card;
  let description;
  function addCard() {
    if (!card || !description || MINIMAX_NON_RELEASE.test(description)) return;
    records.push({
      key: `${date.publishedAt}:${card.toLowerCase()}`,
      title: `${card} 发布`,
      url: `${MINIMAX_NOTES}#${date.anchor}`,
      publishedAt: date.publishedAt,
      facts: ['日期来自 MiniMax 官方发布记录；站内另有文章时，其刊登日期可能不同。'],
    });
  }
  for (const line of text.split(/\r?\n/)) {
    if (/^#{1,6}[ \t]/.test(line)) {
      addCard();
      card = description = undefined;
      const heading = /^####[ \t]+([A-Za-z]+)\. (\d{1,2}), (\d{4})[ \t]*$/.exec(line);
      const month = heading && MONTHS.indexOf(heading[1]) + 1;
      const publishedAt = month && calendarDay(`${heading[3]}-${String(month).padStart(2, '0')}-${heading[2].padStart(2, '0')}`);
      date = publishedAt ? { publishedAt, anchor: `${heading[1].toLowerCase()}-${heading[2]}-${heading[3]}` } : undefined;
    } else if (date) {
      const label = /^>[ \t]*\[card\][ \t]+(.+)$/.exec(line)?.[1].trim();
      if (label) {
        addCard();
        const name = /^\[([^\]]+)\]\([^)]+\)$/.exec(label)?.[1] ?? label;
        card = MINIMAX_MODELS.test(name) ? name : undefined;
        description = undefined;
      } else if (card && !description) {
        description = /^>[ \t]+(\S.*)$/.exec(line)?.[1];
      }
    }
  }
  addCard();
  return records;
}
