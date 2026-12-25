export type Board = 'all' | 'finance' | 'tech' | 'security' | 'earth';
export type Layout = 'globe' | 'themes';
export type ThemeId = 'earth' | 'economy' | 'ai' | 'space' | 'security';
export type SecurityEventType = 'vulnerability' | 'incident' | 'supply-chain' | 'cloud-iam' | 'advisory' | 'research';
export type SecuritySeverity = 'critical' | 'high' | 'medium' | 'low' | 'unknown';
export type SecurityEvidenceLevel = 'official' | 'research' | 'reported';

export interface SecurityMetadata {
  type: SecurityEventType;
  identifiers?: string[];
  severity?: SecuritySeverity;
  affectedProducts?: string[];
  exploitedInWild?: boolean | null;
  evidenceLevel: SecurityEvidenceLevel;
}

export type EmbodiedTrack =
  | 'robot-model'
  | 'manipulation'
  | 'locomotion'
  | 'sim2real'
  | 'hardware'
  | 'dataset'
  | 'deployment'
  | 'safety';
export type EmbodiedEvidenceLevel = 'official' | 'paper' | 'demo' | 'reported';

export interface EmbodiedMetadata {
  track: EmbodiedTrack;
  organizations?: string[];
  platform?: string;
  modality?: string[];
  evidenceLevel: EmbodiedEvidenceLevel;
}
export type SupportedLocale = 'zh-CN' | 'en' | 'ja' | 'es' | 'de';
export type ContentLanguageMode = 'original' | 'native' | 'en';

export const SUPPORTED_LOCALES: readonly SupportedLocale[] = ['zh-CN', 'en', 'ja', 'es', 'de'];

export interface LocalizedEventContent {
  title?: string;
  summary?: string;
  summaryMode?: 'metadata';
  facts?: string[];
}

export interface GeoReference {
  lat: number;
  lon: number;
  label: string;
  relation: 'event' | 'publisher' | 'subject';
  precision: 'point' | 'city' | 'country';
  evidence: string;
}

export interface ArticleSource {
  name: string;
  url: string;
  publishedAt: string;
}

export interface NewsEvent {
  id: string;
  title: string;
  titleOriginal: string;
  summary: string;
  theme: ThemeId;
  kind: string;
  publishedAt: string;
  occurredAt: string | null;
  locations: GeoReference[];
  sources: ArticleSource[];
  facts: string[];
  sourceId: string;
  summaryMode: 'editorial' | 'source' | 'metadata' | 'ai';
  i18n?: Partial<Record<SupportedLocale, LocalizedEventContent>>;
  tags?: string[];
  security?: SecurityMetadata;
  embodied?: EmbodiedMetadata;
}

export interface SourceStatus {
  id: string;
  name: string;
  url: string;
  policyUrl: string;
  rights: string;
  status: 'ok' | 'error';
  fetchedAt: string;
  attemptedAt?: string;
  count: number;
  error: string | null;
}

export interface Snapshot {
  schemaVersion: 1;
  generatedAt: string;
  sources: SourceStatus[];
  events: NewsEvent[];
}

export interface SceneState {
  events: readonly NewsEvent[];
  unread: ReadonlyMap<string, { kind: 'discovery' | 'update' }>;
  newIds?: ReadonlySet<string>;
  layout: Layout;
  selectedId: string | null;
  reducedMotion: boolean;
  autoRotate: boolean;
  quality: 'full' | 'light';
  watchFrameRate: boolean;
  railOpen: boolean;
  paused?: boolean;
}

export interface HoveredMarkerPayload {
  key: string;
  eventIds: string[];
  x: number;
  y: number;
  rightClearance?: number;
  isUnlocated?: boolean;
}

export interface SceneOptions {
  canvas: HTMLCanvasElement;
  overlay: HTMLDivElement;
  onPick: (id: string, groupIds: string[]) => void;
  onReady: () => void;
  onError: (message: string) => void;
  onZoomChange?: (zoomTarget: number) => void;
  onViewReset?: () => void;
  onSlowInteraction?: () => void;
  onMarkerHover?: (payload: HoveredMarkerPayload | null) => void;
  onMarkerHoverPosition?: (x: number, y: number) => void;
}

export const themes: Record<ThemeId, { color: string }> = {
  earth: { color: '#efb477' },
  economy: { color: '#a4cabb' },
  ai: { color: '#b5b2ec' },
  space: { color: '#8cb8db' },
  security: { color: '#e28b79' },
};

export function matchesBoard(event: Pick<NewsEvent, 'theme' | 'tags'>, board: Board): boolean {
  if (board === 'all') return true;
  if (board === 'finance') return event.theme === 'economy';
  if (board === 'tech') return event.theme === 'ai' || event.theme === 'space';
  if (board === 'earth') return event.theme === 'earth';
  return event.theme === 'security' || (event.tags?.some(tag => tag.toLowerCase() === 'security') ?? false);
}

const EMBODIED_TAG_SET = new Set(['embodied', 'robotics', 'humanoid', 'vla']);
const EMBODIED_TEXT_RE = /\b(?:embodied ai|humanoid robot(?:s|ics)?|robotics?|vision-language-action|vla model|locomotion|manipulation policy|dexterous hand)\b|具身智能|人形机器人|机器人(?:操作|控制|基础模型)/i;

export function isEmbodiedEvent(
  event: Pick<NewsEvent, 'title' | 'titleOriginal' | 'summary' | 'tags' | 'kind' | 'embodied'>,
): boolean {
  if (event.embodied) return true;
  if (event.tags?.some(tag => EMBODIED_TAG_SET.has(tag.toLowerCase()))) return true;
  const hay = `${event.title} ${event.titleOriginal} ${event.summary} ${event.kind}`;
  return EMBODIED_TEXT_RE.test(hay);
}

export function normalizeTag(value: string): string {
  return value.trim().replace(/\s+/g, ' ').slice(0, 32);
}

export function safeExternalUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

const MAX_SNAPSHOT_SOURCES = 52;
const MAX_SNAPSHOT_EVENTS = 1500;
const supportedLocales = new Set<string>(SUPPORTED_LOCALES);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function validateLocalizedContent(value: unknown): void {
  if (!isPlainObject(value)) throw new Error('事件多语言内容必须为对象。');
  for (const [locale, content] of Object.entries(value)) {
    if (!supportedLocales.has(locale)) throw new Error('事件多语言内容包含不支持的语言。');
    if (!isPlainObject(content)) throw new Error('事件多语言内容的语言条目必须为对象。');
    for (const [field, text] of Object.entries(content)) {
      if (field === 'title' && typeof text === 'string' && text.length <= 400) continue;
      if (field === 'summary' && typeof text === 'string' && text.length <= 500) continue;
      if (field === 'summaryMode' && text === 'metadata') continue;
      if (field === 'facts' && Array.isArray(text) && text.length <= 6 && Array.from(text).every(fact => typeof fact === 'string' && fact.length <= 240)) continue;
      throw new Error('事件多语言内容的字段格式无效。');
    }
  }
}

const securityEventTypes = new Set<string>(['vulnerability', 'incident', 'supply-chain', 'cloud-iam', 'advisory', 'research']);
const securitySeverities = new Set<string>(['critical', 'high', 'medium', 'low', 'unknown']);
const securityEvidenceLevels = new Set<string>(['official', 'research', 'reported']);
const securityMetaKeys = new Set<string>(['type', 'identifiers', 'severity', 'affectedProducts', 'exploitedInWild', 'evidenceLevel']);

function validateSecurityMetadata(value: unknown): void {
  if (!isPlainObject(value)) throw new Error('事件安全元数据必须为对象。');
  for (const key of Object.keys(value)) {
    if (!securityMetaKeys.has(key)) throw new Error('事件安全元数据包含不支持的字段。');
  }
  if (typeof value.type !== 'string' || !securityEventTypes.has(value.type)) {
    throw new Error('事件安全元数据 type 无效。');
  }
  if (typeof value.evidenceLevel !== 'string' || !securityEvidenceLevels.has(value.evidenceLevel)) {
    throw new Error('事件安全元数据 evidenceLevel 无效。');
  }
  if (value.identifiers !== undefined && (!Array.isArray(value.identifiers) || value.identifiers.length > 12 || !value.identifiers.every(id => typeof id === 'string' && id.trim().length > 0 && id.length <= 64))) {
    throw new Error('事件安全元数据 identifiers 格式无效。');
  }
  if (value.severity !== undefined && (typeof value.severity !== 'string' || !securitySeverities.has(value.severity))) {
    throw new Error('事件安全元数据 severity 无效。');
  }
  if (value.affectedProducts !== undefined && (!Array.isArray(value.affectedProducts) || value.affectedProducts.length > 12 || !value.affectedProducts.every(item => typeof item === 'string' && item.trim().length > 0 && item.length <= 80))) {
    throw new Error('事件安全元数据 affectedProducts 格式无效。');
  }
  if (value.exploitedInWild !== undefined && value.exploitedInWild !== null && typeof value.exploitedInWild !== 'boolean') {
    throw new Error('事件安全元数据 exploitedInWild 无效。');
  }
}

const embodiedTracks = new Set<string>([
  'robot-model', 'manipulation', 'locomotion', 'sim2real', 'hardware', 'dataset', 'deployment', 'safety',
]);
const embodiedEvidenceLevels = new Set<string>(['official', 'paper', 'demo', 'reported']);
const embodiedMetaKeys = new Set<string>(['track', 'organizations', 'platform', 'modality', 'evidenceLevel']);

function validateEmbodiedMetadata(value: unknown): void {
  if (!isPlainObject(value)) throw new Error('事件具身智能元数据必须为对象。');
  for (const key of Object.keys(value)) {
    if (!embodiedMetaKeys.has(key)) throw new Error('事件具身智能元数据包含不支持的字段。');
  }
  if (typeof value.track !== 'string' || !embodiedTracks.has(value.track)) {
    throw new Error('事件具身智能元数据 track 无效。');
  }
  if (typeof value.evidenceLevel !== 'string' || !embodiedEvidenceLevels.has(value.evidenceLevel)) {
    throw new Error('事件具身智能元数据 evidenceLevel 无效。');
  }
  if (value.organizations !== undefined && (!Array.isArray(value.organizations) || value.organizations.length > 8 || !value.organizations.every(item => typeof item === 'string' && item.trim().length > 0 && item.length <= 80))) {
    throw new Error('事件具身智能元数据 organizations 格式无效。');
  }
  if (value.platform !== undefined && (typeof value.platform !== 'string' || !value.platform.trim() || value.platform.length > 80)) {
    throw new Error('事件具身智能元数据 platform 格式无效。');
  }
  if (value.modality !== undefined && (!Array.isArray(value.modality) || value.modality.length > 8 || !value.modality.every(item => typeof item === 'string' && item.trim().length > 0 && item.length <= 40))) {
    throw new Error('事件具身智能元数据 modality 格式无效。');
  }
}

export function validateSnapshot(input: unknown): Snapshot {
  if (!input || typeof input !== 'object') throw new Error('不是有效的数据快照。');
  const s = input as Partial<Snapshot>;
  if (s.schemaVersion !== 1 || typeof s.generatedAt !== 'string' || !Number.isFinite(Date.parse(s.generatedAt)) || !Array.isArray(s.events) || !Array.isArray(s.sources)) throw new Error('快照版本、采集时间或事件结构不正确。');
  if (s.events.length > MAX_SNAPSHOT_EVENTS || s.sources.length > MAX_SNAPSHOT_SOURCES) {
    throw new Error(`快照最多支持 ${MAX_SNAPSHOT_SOURCES} 个信源和 ${MAX_SNAPSHOT_EVENTS} 条资讯。`);
  }
  const ids = new Set<string>();
  for (const e of s.events) {
    if (!e || typeof e.id !== 'string' || !e.id || ids.has(e.id) || typeof e.title !== 'string' || typeof e.titleOriginal !== 'string' || typeof e.summary !== 'string' || typeof e.theme !== 'string' || !Object.hasOwn(themes, e.theme) || typeof e.kind !== 'string' || typeof e.sourceId !== 'string' || typeof e.publishedAt !== 'string' || !Number.isFinite(Date.parse(e.publishedAt)) || !(e.occurredAt === null || (typeof e.occurredAt === 'string' && Number.isFinite(Date.parse(e.occurredAt)))) || !['editorial','source','metadata','ai'].includes(e.summaryMode) || !Array.isArray(e.locations) || !Array.isArray(e.sources) || e.sources.length === 0 || !Array.isArray(e.facts) || !e.facts.every((f: unknown) => typeof f === 'string')) throw new Error('事件字段不完整、时间无效或 ID 重复。');
    if (e.tags !== undefined && (!Array.isArray(e.tags) || e.tags.length > 12 || !e.tags.every((tag: unknown) => typeof tag === 'string' && tag.trim().length > 0 && tag.length <= 40))) throw new Error('事件标签格式无效。');
    if (e.security !== undefined) validateSecurityMetadata(e.security);
    if (e.embodied !== undefined) validateEmbodiedMetadata(e.embodied);
    if (e.i18n !== undefined) validateLocalizedContent(e.i18n);
    ids.add(e.id);
    for (const g of e.locations) {
      if (!g || !Number.isFinite(g.lat) || Math.abs(g.lat) > 90 || !Number.isFinite(g.lon) || Math.abs(g.lon) > 180 || typeof g.label !== 'string' || typeof g.evidence !== 'string' || !['event','publisher','subject'].includes(g.relation) || !['point','city','country'].includes(g.precision)) throw new Error('事件地理关系不完整或坐标越界。');
    }
    for (const a of e.sources) if (!a || typeof a.name !== 'string' || !safeExternalUrl(a.url) || typeof a.publishedAt !== 'string' || !Number.isFinite(Date.parse(a.publishedAt))) throw new Error('来源链接必须为 HTTPS，且包含有效发布时间。');
  }
  for (const source of s.sources) {
    if (!source || typeof source.id !== 'string' || typeof source.name !== 'string' || !safeExternalUrl(source.url) || !safeExternalUrl(source.policyUrl) || typeof source.rights !== 'string' || !['ok','error'].includes(source.status) || typeof source.fetchedAt !== 'string' || !Number.isFinite(Date.parse(source.fetchedAt)) || !Number.isInteger(source.count) || source.count < 0 || !(source.error === null || typeof source.error === 'string')) throw new Error('信源状态记录不完整。');
    if (source.attemptedAt !== undefined && (typeof source.attemptedAt !== 'string' || !Number.isFinite(Date.parse(source.attemptedAt)))) throw new Error('信源尝试时间无效。');
  }
  const sourceIds = new Set(s.sources.map(source => source.id));
  if (sourceIds.size !== s.sources.length) throw new Error('信源 ID 不能重复。');
  if (s.events.some(event => !sourceIds.has(event.sourceId))) throw new Error('事件引用了不存在的信源。');
  const sourceCounts = new Map<string, number>();
  for (const event of s.events) sourceCounts.set(event.sourceId, (sourceCounts.get(event.sourceId) ?? 0) + 1);
  for (const source of s.sources) if (source.count !== (sourceCounts.get(source.id) ?? 0)) throw new Error('信源记录数量与事件不一致。');
  return s as Snapshot;
}
