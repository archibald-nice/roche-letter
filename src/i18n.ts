import type { ContentLanguageMode, NewsEvent, SupportedLocale, ThemeId } from './domain.ts';
import { SUPPORTED_LOCALES } from './domain.ts';
import { de, es, ja } from './i18nLocales.ts';

export type Locale = SupportedLocale;
export { SUPPORTED_LOCALES };
export const LOCALE_OPTIONS: readonly { value: Locale; label: string; shortLabel: string }[] = [
  { value: 'zh-CN', label: '简体中文', shortLabel: '中文' },
  { value: 'en', label: 'English', shortLabel: 'EN' },
  { value: 'ja', label: '日本語', shortLabel: '日本語' },
  { value: 'es', label: 'Español', shortLabel: 'ES' },
  { value: 'de', label: 'Deutsch', shortLabel: 'DE' },
];
export const LOCALE_STORAGE_KEY = 'atlas-locale';
export const CONTENT_LANG_STORAGE_KEY = 'atlas-content-lang-v1';
export const CONTENT_LANGUAGE_MODES = ['original', 'native', 'en'] as const;

const zh = {
  meta: {
    title: '洛希来信 · 世界正在发生',
  },
  locale: {
    switchLabel: '切换界面语言',
    switchText: '中文',
    contentLangLabel: '资讯语言',
    contentLangModes: { original: '原语', native: '同步界面', en: '英文（有译文时）' },
    hubAria: '界面与资讯语言设置',
    hubTip: '切换界面语言与资讯内容语言',
    uiColumnTitle: '界面语言',
    uiColumnHint: '控制导航、按钮与说明文案',
    contentColumnTitle: '资讯语言',
    contentColumnHint: '切换资讯标题与摘要语种',
    contentLangHints: {
      original: '保留信源原始语种',
      native: '跟随左侧界面语言',
      en: '优先显示英文；缺少译文时保留可用文本',
    },
  },
  brand: {
    primary: '洛希来信',
    secondary: 'ROCHE',
    homeLabel: '洛希来信 Roche Letter，返回全球概览',
    homeTip: '返回全球概览并重置视图',
  },
  chrome: {
    boardNav: '观察频道',
    boards: {
      all: '全视',
      finance: '金融',
      tech: '科技',
      security: '安全',
      earth: '地球',
    },
    boardTips: {
      all: '切换到全视频道',
      finance: '切换到金融频道',
      tech: '切换到科技频道',
      security: '切换到安全频道',
      earth: '切换到地球与自然事件频道',
    },
    snapshotBadge: '离线资讯',
    snapshotBadgeTip: '静态快照按最近成功采集时间展示，不承诺固定实时频率；在观星的「管理」中可在本机直连与手动刷新你的个人信源。',
    waitlist: '云端候补',
    waitlistTip: '加入 Roche Cloud 候补名单（云同步、AI 地理落点、时光机）',
    addSource: '接入信源',
    addSourceTip: '接入 RSS、GeoRSS、JSON Feed、GeoJSON 或导入 OPML',
    search: '搜索资讯',
    searchTip: '在当前本地快照中搜索',
    sources: '信源与数据说明',
    help: '操作说明',
    edition: '全球观察',
    mapLabel: '地图中的资讯地点',
    heroAria: '当前观察范围',
    hero: {
      all: {
        eyebrow: '从一个地点，看见世界的变化',
        lines: ['世界，', '正在发生'],
        tail: '。',
        body: ['不止于远方。', '让每一条变化，都有来源可循。'],
      },
      finance: {
        eyebrow: '跟随政策与经济的脉络',
        lines: ['变化，', '自有脉络'],
        tail: '。',
        body: ['政策与市场从不孤立。', '沿着信源，看清每一次变化。'],
      },
      tech: {
        eyebrow: '发现思想与技术的新坐标',
        lines: ['下一步，', '从此开始'],
        tail: '。',
        body: ['新的想法需要坐标。', '跟随证据，而不是猜测。'],
      },
      security: {
        eyebrow: '核验官方漏洞与安全通告',
        lines: ['风险，', '有迹可循'],
        tail: '。',
        body: ['只收录公开可核验的安全公告与研究。', '不臆测影响，不放大恐慌。'],
      },
      earth: {
        eyebrow: '追踪全球地震、火山与自然事件',
        lines: ['地球，', '自有节律'],
        tail: '。',
        body: ['只收录官方监测机构坐标与元数据。', '不臆测伤亡或灾害后果。'],
      },
    },
    clues: '条线索',
    places: '个地点关联',
  },
  sourceScope: {
    title: '信源筛选',
    all: '全部信源',
    aria: '信源筛选',
    selected: (count: number) => `已选 ${count} 个信源`,
    expandTip: '展开信源列表',
    collapseTip: '收起信源列表',
    reset: '重置',
    resetTip: '重置信源筛选为全部信源',
    resetAria: '重置信源筛选为全部信源',
    allTip: '显示全部信源，不清除其他筛选',
    allAria: (count: number) => `全部信源，共 ${count} 条线索`,
    optionsAria: '选择信源',
    quickAria: '常用信源快捷筛选',
    searchPlaceholder: '检索信源（中/英文或 ID）',
    searchAria: '检索信源列表',
    clearSearch: '清空搜索',
    searchStatus: (matched: number, total: number, selectedCount: number) => `匹配 ${matched} / ${total} 个信源${selectedCount > 0 ? ` · 已选 ${selectedCount}` : ''}`,
    emptySearch: '未找到匹配的信源',
    loadMore: (step: number, remaining: number) => `··· 加载更多 (+${step} / 剩 ${remaining})`,
    loadMoreTip: '多展示 5 个常用信源，或打开上方下拉框检索全部',
    rocheLimitTitle: '洛希注意力极限告警',
    rocheLimitWarning: '警告！您的洛希注意力极限即将突破！请收缩心智负担。',
    rocheLimitHint: '主界面同时铺开过多信源胶囊会挤压视野空间。建议使用顶部信源下拉框的快捷检索功能，精准定位目标信源。',
    rocheLimitSearchAction: '开启下拉检索',
    rocheLimitCollapseAction: '收缩回 Top 10',
    sourceTip: (label: string, active: boolean) => active ? `取消信源筛选：${label}` : `只看信源：${label}`,
    sourceAria: (label: string, count: number) => `信源筛选：${label}，${count} 条线索`,
  },
  regionAnchor: {
    trigger: '锚定国家',
    triggerAria: '锚定国家，打开国家目录',
    triggerTip: '选择一个国家或地区，在球面上高亮其真实边界',
    currentAria: (name: string) => `更换锚定国家，当前：${name}`,
    currentTip: (name: string) => `更换锚定国家（当前：${name}）`,
    title: '选择锚定国家',
    searchAria: '搜索国家或地区',
    searchPlaceholder: '搜索中文、英文、ISO 代码或别称',
    listAria: '国家目录',
    clear: '清除锚定',
    clearAria: '清除国家锚定',
    clearTip: '移除国家边界高亮，不改变资讯筛选',
    note: (count: number) => `共 ${count} 个国家或地区可选。锚定只改变地图视野；点击「查看线索」才筛选资讯。`,
    empty: '没有匹配的国家或地区。',
    emptyHint: '可尝试中文名、英文名、ISO 代码或常用别称。',
  },
  regionBrowse: {
    view: (name: string) => `查看${name}线索`,
    exitNamed: (name: string) => `退出区域筛选：${name}`,
    exit: '退出区域筛选',
    title: (name: string) => `${name}线索`,
    back: '返回该区域全部线索',
    events: '事件发生地',
    associations: '机构／主体关联',
    empty: (name: string) => `当前筛选下无${name}线索`,
    emptyHint: '仅列出有地点证据且落在地图边界内的记录。退出区域筛选可回到原资讯范围。',
  },
  rail: {
    aria: '资讯线索',
    eyebrow: '现场快讯',
    worldTitle: '世界的此刻',
    techTitle: '科技动态',
    regionTitle: '这个地点的线索',
    expand: '展开资讯列表',
    collapse: '收起资讯列表',
    expandTip: '展开资讯列表以便阅读',
    collapseTip: '收起资讯列表，留出地图空间',
    rangeAria: '时间范围',
    rangeTip: '按资讯发布时间筛选',
    rangeNote: '以本版整理时间为基准',
    liveRangeNote: '按版本与订阅分别计时',
    liveRangeTip: '本期以整理时间为准。更新的个人订阅按各源最新发布时间计算。',
    ranges: {
      day: '最近 24 小时',
      week: '最近 7 天',
      all: '快照全部',
    },
    techTracksAria: '科技资讯分类',
    techTracks: { releases: '官方发布', research: '研究预印本', embodied: '具身智能', other: '其他科技' },
    releaseHistory: '全部发布记录',
    releaseHistoryAction: '查看历史发布',
    releaseEmptyPeriod: '这段时间未收录官方模型发布',
    releaseEmptyEdition: '本版未收录官方模型发布',
    releaseEmptyHint: '这里只展示官方发布；研究预印本另列。',
    sourceEmptyPeriod: '所选信源在当前时间范围内没有线索',
    sourceHistoryHint: '快照收录了更早的线索，可扩大时间范围查看。',
    sourceHistoryAction: '查看所选信源的历史记录',
    back: '返回全部线索',
    backTip: '返回全部线索并重置视图',
    emptyTitle: '这个范围暂无线索',
    emptyBody: ['尝试调整时间、观察板或搜索。', '没有收录，不代表没有发生。'],
    emptyAction: '查看当前板块全部记录',
    emptyTrackAction: '查看此分类全部记录',
    emptyTip: '清除筛选并查看全部快照记录',
    foot: (ok: number, total: number) => `${ok} / ${total} 信源最近采集成功`,
    footTip: '查看信源与数据说明',
    clearAllFilters: '清除全部筛选',
  },
  event: {
    retained: '保留旧数据',
    readTip: (title: string) => `阅读：${title}`,
  },
  reader: {
    locked: '阅读已锁定',
    close: '关闭资讯详情',
    closeTip: '关闭资讯详情',
    publishedDay: '发布日',
    timeMissing: '时刻／时区未提供',
    published: '发布',
    occurred: '发生',
    lockedNotice: '新快照已载入，仍保留你正在阅读的版本。重新选择事件可查看新版本。',
    filteredNotice: '此事件不在当前筛选内，阅读仍为你保留。',
    retainedNotice: (stamp: string) => `此信源最近一次采集失败；当前记录保留自 ${stamp} UTC 的采集。`,
    summaryKicker: '事件简述',
    summaryFallback: '来源未提供摘要。请从下方链接阅读原始材料。',
    metadataFallback: '此条目仅索引官方公开题录与元数据，不转载原文正文。请通过下方链接查看原始发布页。',
    translationFallback: '此快照部分字段没有所选语言译文，现显示可用文本。',
    summaryLabels: {
      editorial: '中文编辑摘要 · 依据原始材料整理',
      source: '来源描述 · 保留原文，不冒充机器翻译',
      metadata: '结构化事实 · 不包含未经验证的解读',
      ai: '模型辅助提炼 · 依据官方元信息整理，请以原始链接为准',
    },
    originalTitleLabel: '原文标题',
    editorialTitleLabel: '保留的中文编辑标题',
    facts: '已知信息',
    relationHeading: '这条资讯与地点的关系',
    relations: {
      event: '事件地点',
      publisher: '发布主体所在地',
      subject: '关联主体所在地',
    },
    precisions: {
      point: '来源提供坐标',
      city: '城市级关联，非精确发生点',
      country: '国家级关联',
    },
    noLocationTitle: '全球性 / 地点未确认',
    noLocationBody: '来源没有给出可核实的事件坐标。它仍可在主题空间中发现，不会被随意钉到某座城市。',
    sources: '直达信源',
    primarySourceCta: '阅读原文',
    prevDispatch: '上一条 (k)',
    nextDispatch: '下一条 (j)',
    followEvent: '追踪此事',
    followingEvent: '已在追踪',
    geoDrawer: '地理与坐标依据',
    provenanceDrawer: '摘要说明与来源',
    relatedHeading: '跨信源相关报道',
    embodied: {
      heading: '具身智能元数据',
      evidenceLevels: {
        official: '官方发布',
        paper: '研究论文',
        demo: '原型演示',
        reported: '公开报道',
      },
      tracks: {
        'robot-model': '机器人基础模型',
        manipulation: '灵巧操作',
        locomotion: '运动与导航',
        sim2real: '仿真与 Sim2Real',
        hardware: '本体与硬件',
        dataset: '数据集与评测',
        deployment: '场景部署',
        safety: '机器人安全',
      },
    },
    security: {
      heading: '安全元数据',
      exploitedInWild: '来源标明已知利用',
      evidenceLevels: {
        official: '官方来源',
        research: '研究预印本',
        reported: '公开报道',
      },
      types: {
        vulnerability: '漏洞',
        incident: '安全事件',
        'supply-chain': '供应链',
        'cloud-iam': '云与身份',
        advisory: '安全公告',
        research: '安全研究',
      },
      severities: {
        critical: '严重',
        high: '高危',
        medium: '中危',
        low: '低危',
        unknown: '未知',
      },
    },
    footnote: '本地资讯快照，不代表完整报道覆盖。机构所在地不等于事件发生地；研究或发布方的主张不等于独立验证。',
  },
  modal: {
    eyebrow: 'ROCHE / 现场笔记',
    close: '关闭弹窗',
  },
  search: {
    aria: '搜索资讯',
    inputAria: '搜索标题、地点或来源',
    placeholder: '搜索标题、地点、来源…',
    close: '关闭搜索',
    closeTip: '关闭搜索并清除关键词',
    clear: '清除搜索',
    clearTip: '清除关键词并返回当前筛选结果',
  },
  command: {
    title: '命令面板',
    placeholder: '搜索板块、操作、国家或 CVE / 资讯…',
    empty: '没有匹配的命令、地区或资讯',
    groups: {
      actions: '快捷操作',
      regions: '锚定国家 / 地区',
      dispatches: '资讯与安全编号',
    },
    actions: {
      board: '切换板块',
      embodied: '科技板：具身智能',
      layout: '切换视图',
      toggleSpin: '切换自转',
      toggleQuality: '切换画质档位',
      observatory: '打开来信与追踪',
      newOnly: '仅看新抵达',
      markBatchSeen: '本批已过目归零',
      unreadOnly: '仅看未读',
      starredOnly: '仅看收藏',
      openSources: '查看信源与异常',
      failedSources: '查看异常信源',
      resetView: '重置视角',
    },
  },
  sources: {
    title: '每条线索，都有来处。',
    lede: '这里展示的是离线资讯，不是实时新闻服务。各信源的采集时间可能不同，打开页面不会联网采集。',
    generated: '本版资讯整理时间',
    snapshotUtc: '快照时间（UTC）',
    totalDispatches: '资讯总数',
    healthySources: '采集成功的信源',
    refreshScheduleLabel: '更新说明',
    refreshScheduleValue: '按最近成功采集时间展示',
    tabCatalog: '信源目录与健康',
    tabManage: '自定义与 OPML',
    filterAll: '全部',
    filterFailed: '异常',
    failedBadge: (count: number) => `${count} 源沿用旧快照`,
    failedOnlyEmpty: '当前没有采集异常的信源。',
    retryAction: '重试拉取',
    retrying: '拉取中…',
    sessionRefreshed: '本次会话已刷新',
    retryBuildOnly: '仅构建时更新',
    retryCorsBlocked: '浏览器跨域受限，需连接本地伴侣后重试',
    retryFailed: '本次重试未成功，仍保留旧快照',
    errorCategories: {
      cors: 'CORS 受限',
      http: 'HTTP 错误',
      timeout: '超时',
      parse: '解析为空',
      size: '响应超限',
      network: '网络错误',
      unknown: '采集异常',
    },
    recordSummary: (events: number, sources: number) => `${events} 条记录 · ${sources} 个信源最近采集成功`,
    count: (count: number) => `${count} 条`,
    retained: (count: number) => `保留 ${count} 条旧记录`,
    failed: '采集失败',
    errorSuffix: '不伪装为已更新。',
    lastFetch: (stamp: string) => `最近成功采集 ${stamp} UTC`,
    noFetch: '尚无成功采集记录',
    attempted: (stamp: string) => `最近尝试 ${stamp} UTC`,
    noAttempt: '旧版快照未单列尝试时间',
    sourceLink: '来源入口 ↗',
    policyLink: '使用条件 ↗',
    gemmaSummary: 'Google Gemma 文档来源与完整许可证（Apache-2.0）',
    gemmaSource: '官方文档源码 ↗',
    backupTitle: '本地个人数据备份与恢复',
    backupDesc: '导出或恢复你的自定义信源配置、已读/收藏、追踪规则与兴趣设置（纯本地 JSON 文件）。',
    backupExport: '导出备份 JSON',
    backupRestore: '恢复备份',
    backupRestored: (configs: number, starred: number, watches: number) => `已合并恢复 ${configs} 个信源、${starred} 条收藏、${watches} 条追踪。`,
    backupFailed: '备份文件格式无效，当前数据未被改动。',
    legal: '地表数据：Natural Earth（公有领域）。本产品不隶属任何信源机构，也不代表其背书。公开发布、商业使用及新增信源须再次核实权限。',
  },
  snapshotDebug: {
    title: '开发调试',
    description: '载入采集器生成的 JSON，仅替换当前页面的数据，保留已打开的正文。重新加载页面可恢复内置数据。',
    action: '导入快照 JSON',
    fileInput: '载入资讯快照文件',
  },
  help: {
    title: '换一个角度，理解世界。',
    items: [
      {
        index: '01',
        title: '先看分布',
        body: '拖动地球，滚轮或双指缩放。光点对应真实记录；同一地点的多条资讯会聚合显示。',
      },
      {
        index: '02',
        title: '再看关系',
        body: '切到主题空间，按经济、人工智能、地球动态与太空科学重新理解同一批线索。',
      },
      {
        index: '03',
        title: '让阅读停下来',
        body: '点击事件后内容锁定。切观察板、切布局或导入快照，都不会突然换掉你正在阅读的资讯。',
      },
      {
        index: '04',
        title: '不知道，就不猜',
        body: '没有可靠坐标的内容保留在全球／未定位入口。机构所在地、事件地点与影响范围不是一回事。',
      },
    ],
    keyboard: {
      command: '命令面板',
      search: '搜索',
      dispatch: '上一篇 / 下一篇资讯',
      star: '收藏 / 取消收藏当前资讯',
      markSeen: '本批已过目归零',
      escape: '逐层关闭阅读或筛选',
      tab: '键盘选择光点与资讯',
    },
    cloudTitle: 'Roche Cloud（即将推出）',
    cloudBody: '当前开源离线版永久免费、零后端零追踪。如果你期待多端云同步、无坐标信源 AI 证据落点、多语种每日快照与时光机分析，欢迎加入候补名单。',
    cloudAction: '加入云端候补',
    legal: '地球默认缓慢自转，阅读时会暂停。「脉动」可以一键切换画质、场景动效和自转。',
  },
  footer: {
    eventPlace: '事件地点',
    subjectLink: '主体关联',
    global: '全球 / 未定位',
    unlocatedTip: '查看没有可靠地点坐标的资讯',
    snapshot: '资讯整理于',
    sourcesTip: '查看各信源的采集时间与使用条件',
    sourceCode: '查看开源代码',
  },

  layout: {
    aria: '空间布局',
    globe: '地理',
    themes: '主题',
    globeTip: '切换到地理视角',
    themesTip: '切换到主题空间',
  },
  scene: {
    effectsGroup: '地球渲染设置',
    pulse: '脉动',
    enablePulseTip: '激活脉动：开启精细画质、场景动效和自转',
    disablePulseTip: '关闭脉动：切换轻量画质、减少场景动效并停止自转',
    spin: '地球自转',
    startSpinTip: '开启地球自转',
    stopSpinTip: '停止地球自转，静置时不再重绘',
    spinPausedTip: '已开启自转；当前因阅读、锚定国家或弹窗而暂停',
    qualityFull: '精细画质',
    qualityTipFull: '切换到轻量画质以降低绘制成本',
    qualityTipLight: '切换到精细画质以提升细节',
    adaptiveQualityNotice: '画面持续卡顿，已切换到轻量画质。',
    restoreFullQuality: '恢复精细画质',
    motion: '场景动效',
    reduceMotionTip: '减少场景动画与动态过渡',
    enableMotionTip: '恢复场景动画与动态过渡',
    reset: '返回全球概览',
    resetTip: '返回全球概览并重置视图',
    loading: '正在展开世界',
    initError: '无法初始化三维场景。',
    errorTitle: '三维场景暂不可用',
    errorSuffix: '资讯仍可从列表阅读。',
    unlocatedOnly: (count: number) => `当前 ${count} 条线索均无地点坐标，留在「全球 / 未定位」`,
    unlocatedSwitchThemes: '切换到主题视图',
    hideChrome: '收起界面栏',
    showChrome: '展开界面栏',
  },
  gesture: {
    drag: '拖动探索',
    zoom: '滚轮缩放',
    click: '点击光点阅读',
  },
  notice: {
    imported: (count: number) => `已载入 ${count} 条真实记录；正在阅读的内容保持不变。`,
    tooLarge: '快照文件不能超过 8 MB。',
    importFailed: '快照读取失败，原有内容保持不变。',
    close: '关闭提示',
  },
  fatal: {
    eyebrow: 'ROCHE / 数据错误',
    title: '这份快照未能载入。',
    fallback: '数据格式不正确。',
    instructions: '请重新获取洛希来信页面或联系维护者。',
  },
  dates: {
    unknown: '时间未确认',
  },
  tagFilter: {
    aria: '自定义板块标签筛选',
    all: '全部标签',
    prefix: '#',
    mail: '未读探索来信', update: '未读追踪更新',
  },
  reading: {
    aria: '阅读状态筛选',
    filters: { all: '全部', new: '新抵达', unread: '未读', read: '已读', starred: '收藏' },
    star: '收藏',
    unstar: '取消收藏',
    markUnread: '标为未读',
    markBatchSeen: '本批已阅',
    markBatchSeenTip: '将当前列表标为已过目，清空新抵达提醒 (Shift+A)',
    allCaughtUp: '已全部过目',
    newArrivals: (count: number) => `+${count} 新抵达`,
    copyLink: '复制链接',
    copied: '已复制链接',
    copyFailed: '无法复制链接',
    export: '导出 .md',
  },
  brief: {
    title: '洛希来信简报',
    snapshot: '快照时间（UTC）',
    count: (count: number) => `共 ${count} 条资讯`,
  },
  themeFilter: {
    aria: '按主题筛选',
    apply: (theme: string) => `只看${theme}`,
    clear: (theme: string) => `清除主题筛选「${theme}」`,
  },
  marker: {
    unlocated: '未定位',
    unnamedPlace: '未命名地点',
    detailUnlocated: (global: string, theme: string, count: number) => `${global}，${theme}，${count} 条线索`,
    detailGroup: (name: string, count: number, relation: string) => `${name}，${count} 条线索，${relation}`,
    detailSingle: (name: string, title: string, relation: string) => `${name}：${title}。${relation}`,
    openHint: (group: boolean): string => group ? '。按回车查看。' : '。按回车打开。',
    tooltip: (name: string, group: boolean) => `${group ? '查看线索' : '阅读资讯'} · ${name}`,
  },
  axis: {
    lockTip: '点击或向外拉出以锁定自转轴（防上下偏转眩晕）',
    unlockTip: '点击或向内推回以解锁自由旋转',
    lockAria: '锁定地球南北极自转轴',
    unlockAria: '解锁地球南北极自转轴，恢复自由旋转',
  },
  onboarding: {
    text: '第一次来？用四步了解如何探索全球线索。',
    startAction: '快速了解',
    dismissAria: '关闭引导提示',
    title: '欢迎使用洛希来信',
    reopenAction: '重新打开使用指南',
    aboutAction: '关于洛希来信',
    skipAction: '跳过',
    backAction: '上一步',
    nextAction: '下一步',
    finishAction: '开始探索',
    steps: [
      { title: '探索地球', body: '拖动地球寻找各地线索，也可轻触极轴锁定旋转，避免上下偏转。' },
      { title: '阅读线索', body: '选择地球上的标点或列表中的条目，打开简报并查看原始来源。' },
      { title: '切换视角', body: '按板块筛选内容，或在地球与阅读视图之间切换，按自己的节奏浏览。' },
      { title: '接入个人信源（可选）', body: '通过 RSS 或 OPML 接入你信任的信源，打造自己的全球阅读视野。' },
    ],
  },
  selfhost: {
    authTitle: '登录洛希来信',
    authSubtitle: '登录后保持 30 天免登录（日常使用自动续期），支持浏览器自动保存密码。',
    usernameLabel: '用户名',
    usernamePlaceholder: '输入用户名（默认 admin）',
    passwordLabel: '密码',
    passwordPlaceholder: '输入密码…',
    unlock: '登录',
    unlocking: '正在验证…',
    invalidPassword: '用户名或密码不正确，请重试。',
    rateLimited: '尝试次数过多，请稍后再试。',
    lockSession: '退出登录',
    emptyTitle: '尚无订阅信源',
    emptyBody: '当前自托管数据库为空。请添加 RSS / Atom / JSON Feed 或导入 OPML，开始收集你的全球线索。',
    emptyAction: '添加信源或导入 OPML',
    syncWarning: '未能同步到服务端，将在下次变更时重试。',
  },
  studio: {
    title: '接入你的信源，组装私人洛希来信。',
    lede: '支持标准开放订阅格式；有坐标的源自动落点，无坐标的源也可手动标注发布机构位置或留在「全球／未定位」。',
    companionOn: '已启用本机直连通道：可直接嗅探网页订阅源并自动绕过跨域限制。',
    companionOff: '可直接接入允许跨域的公开源；若遇到网站拦截，可导出配置用桌面脚本或 GitHub 自动更新接入。',
    tabs: {
      add: '接入单个信源',
      opml: '导入 OPML',
      export: '导出与自部署',
    },
    standardsTitle: '支持的开放格式规范',
    standards: [
      'RSS 2.0 / Atom 1.0 / RDF',
      'GeoRSS (point)',
      'JSON Feed 1.1',
      'GeoJSON (Point)',
      'OPML 2.0',
    ],
    presetsTitle: '一键试接示例',
    presetsHint: '不知道填什么？点选下方任一开放订阅直接体验：',
    urlLabel: '信源或网站 URL（HTTPS / 本地自部署 HTTP）',
    urlPlaceholder: 'https://example.com/feed.xml 或本地部署地址',
    formatLabel: '解析格式',
    formats: {
      auto: '自动识别',
      feed: 'RSS / Atom / GeoRSS',
      'json-feed': 'JSON Feed 1.1',
      geojson: 'GeoJSON (Point)',
      eonet: 'NASA EONET v3',
    },
    nameLabel: '显示名称（可选）',
    namePlaceholder: '留空则自动读取 Feed 标题',
    themeLabel: '空间星团归属',
    tagLabel: '自定义板块 Tag（可选）',
    tagPlaceholder: '例如：ai-agents、climate、macro',
    tagComingSoon: '即将开放（v0.4.0）',
    geoToggle: '为此机构源指定发布所在地（可选，不冒充事件地）',
    placeLabel: '机构地点名称',
    placePlaceholder: '例如：新加坡（新加坡金管局）',
    latLabel: '纬度',
    lonLabel: '经度',
    connect: '立即接入并预览',
    edit: '编辑',
    saveRefresh: '保存并刷新',
    saveMetadata: '仅保存元数据',
    cancelEdit: '取消编辑',
    metadataSaved: (name: string) => `已保存「${name}」的元数据。`,
    refreshAll: '刷新全部',
    refreshProgress: (current: number, total: number) => `正在刷新 ${current}/${total}…`,
    refreshSummary: (ok: number, total: number) => `已刷新 ${ok}/${total} 个信源。${ok < total ? '刷新失败的信源保留原有缓存。' : ''}`,
    connecting: '正在读取并校验…',
    corsTitle: '浏览器跨域拦截了直连请求',
    corsBody: '这是目标站点未开放浏览器 CORS 导致的正常安全限制，不代表源不可用。你可以：',
    corsHint1: '1. 在项目目录运行 npm run companion，再打开本地地址即可由本机代抓并自动嗅探页面 RSS。',
    corsHint2: '2. 或点击下方按钮直接导出为标准 sources.json，用于 npm run refresh 或你的 GitHub Pages 定时更新。',
    saveConfigOnly: '仍保存为配置（待导出或本地采集）',
    copySnippet: '复制 sources.json 条目',
    copied: '已复制',
    customListTitle: (count: number) => `已添加的自定义信源 (${count})`,
    customEmpty: '暂未在浏览器中添加自定义信源。可从上方试接示例或填入任意开放 Feed 地址。',
    refreshOne: '刷新',
    removeOne: '移除',
    configOnlyBadge: '仅配置',
    opmlHelp: '导入 RSS 阅读器导出的 OPML 文件或粘贴 XML，即可批量导入订阅源。',
    opmlFile: '选择 OPML / XML 文件',
    opmlPlaceholder: '粘贴 <opml>...</opml> 内容…',
    opmlParse: '解析 OPML',
    opmlSummary: (count: number) => `识别到 ${count} 个订阅源`,
    opmlApply: '保存选中信源到配置',
    opmlConnectAll: '保存并尝试直连',
    opmlProgress: (current: number, total: number) => `正在校验并接入 ${current}/${total}…`,
    opmlAllOk: (count: number) => `已全部导入并接通 ${count} 个订阅源。`,
    opmlPartial: (ok: number, failed: number) => `已完成导入：${ok} 个已接通，${failed} 个无法连接（已在右侧用红色 ! 标出）。`,
    errMixedContent: '公网 HTTPS 页面无法直连局域网 HTTP 地址；若在本地自部署打开可直接使用，或改用公网 HTTPS 源。',
    errTimeout: '连接超时，请检查源地址或网络可达性。',
    errCors: '目标站点未允许浏览器跨域直连（CORS）。',
    exportTitle: '备份你的订阅清单，或预约云端托管同步',
    exportBody: '你可以随时将已接入的信源导出为标准 OPML 或 sources.json 文件；所有自定义源目前安全保存在当前浏览器中。',
    exportCloudTitle: '想要云端同步与自定义后台定时刷新？',
    exportCloudBody: '加入候补名单后，未来开放体验版并接入 Google 登录即可云端保存订阅、自由设定后台刷新频率或随时手动刷新，无需折腾部署。',
    exportCloudAction: '加入云端候补名单',
    downloadSources: '下载 sources.json',
    downloadOpml: '导出 atlas-feeds.opml',
    selfHostSummary: '面向开发者的自部署指引（GitHub Actions / 本地命令行）',
    selfHostSteps: [
      '使用公开仓库模板创建你的仓库（或本地运行 npm run oss:export）。',
      '用导出的文件替换 scripts/sources.json，即可在自己的仓库定时更新并发布静态页。',
      '本地离线使用可直接运行 npm run companion 或 npm run update && npm run build。',
    ],
    invalidUrl: '请输入有效的 HTTPS 地址，或本地/局域网 HTTP 地址。',
    invalidCoords: '请填写合法的经纬度（纬度 -90~90，经度 -180~180）和地点名称。',
    addedOk: (name: string, count: number) => `已接入「${name}」（${count} 条线索）`,
    savedConfigOk: (name: string) => `已将「${name}」保存为配置，可导出至 sources.json。`,
    opmlEmpty: '未在 OPML 中找到有效的订阅地址（支持 HTTPS 或本地/局域网 HTTP）。',
    opmlSaved: (count: number) => `已导入 ${count} 个订阅配置。`,
    errOpmlTooLarge: 'OPML 文件或内容超过 512 KB 安全上限，已拦截。',
    errOpmlUnsafe: '检测到不安全的 XML 实体声明（DOCTYPE/ENTITY），已拒绝解析。',
    errMaxCustomSources: (limit: number) => `当前浏览器最多保存 ${limit} 个自定义信源，请先清理闲置条目或导出备份。`,
  },
};

export type Messages = typeof zh;

const en: Messages = {
  meta: {
    title: 'Roche Letter · The world in motion',
  },
  locale: {
    switchLabel: 'Switch interface language',
    switchText: 'EN',
    contentLangLabel: 'Dispatch language',
    contentLangModes: { original: 'Original', native: 'Match UI', en: 'English when available' },
    hubAria: 'Interface & dispatch language',
    hubTip: 'Switch interface & dispatch language',
    uiColumnTitle: 'Interface',
    uiColumnHint: 'Menus, buttons & labels',
    contentColumnTitle: 'Dispatches',
    contentColumnHint: 'Story titles & summaries',
    contentLangHints: {
      original: 'Keep source language',
      native: 'Follow UI language',
      en: 'Show English translations when available; otherwise keep available text',
    },
  },
  brand: {
    primary: 'ROCHE',
    secondary: 'LETTER',
    homeLabel: 'Roche Letter, return to global overview',
    homeTip: 'Return to the global overview and reset the view',
  },
  chrome: {
    boardNav: 'Channels',
    boards: {
      all: 'All',
      finance: 'Finance',
      tech: 'Tech',
      security: 'Security',
      earth: 'Earth',
    },
    boardTips: {
      all: 'Switch to all stories',
      finance: 'Switch to Finance',
      tech: 'Switch to Tech',
      security: 'Switch to Security',
      earth: 'Switch to Earth & natural events',
    },
    snapshotBadge: 'Offline edition',
    snapshotBadgeTip: 'Static snapshots reflect each source’s last successful collection time without fixed live cadence guarantees. Open Observatory → Manage to refresh personal feeds locally.',
    waitlist: 'Cloud',
    waitlistTip: 'Join the Roche Cloud waitlist (hosted sync, AI geo-evidence, Time Machine)',
    addSource: 'Add source',
    addSourceTip: 'Connect RSS, GeoRSS, JSON Feed, GeoJSON, or import OPML',
    search: 'Search dispatches',
    searchTip: 'Search within the current snapshot',
    sources: 'Sources and data notes',
    help: 'How to use Roche Letter',
    edition: 'THE WORLD, IN PERSPECTIVE',
    mapLabel: 'News locations on the map',
    heroAria: 'Current scope',
    hero: {
      all: {
        eyebrow: 'See a changing world from a single place',
        lines: ['The world,', 'in motion'],
        tail: '.',
        body: ['Not only far away.', 'Every shift should lead back to a source.'],
      },
      finance: {
        eyebrow: 'Follow the lines of policy and economy',
        lines: ['Change has', 'its own logic'],
        tail: '.',
        body: ['Policy and markets never move alone.', 'Follow each shift back to its source.'],
      },
      tech: {
        eyebrow: 'Find new coordinates for ideas and technology',
        lines: ['The next step', 'starts here'],
        tail: '.',
        body: ['New ideas need coordinates.', 'Follow the evidence, not the guesswork.'],
      },
      security: {
        eyebrow: 'Track verified security advisories and research',
        lines: ['Risks leave', 'clear trails'],
        tail: '.',
        body: ['Official bulletins and open research only.', 'No inferred severity, no guesswork.'],
      },
      earth: {
        eyebrow: 'Track seismic, volcanic and natural earth events',
        lines: ['Earth moves', 'in real time'],
        tail: '.',
        body: ['Official monitoring coordinates and structured metadata only.', 'No inferred impact or speculation.'],
      },
    },
    clues: 'dispatches',
    places: 'place links',
  },
  sourceScope: {
    title: 'BY SOURCE',
    all: 'All sources',
    aria: 'Source filter',
    selected: (count: number) => `${count} ${count === 1 ? 'source' : 'sources'} selected`,
    expandTip: 'Expand the source list',
    collapseTip: 'Collapse the source list',
    reset: 'Reset',
    resetTip: 'Reset the source filter to all sources',
    resetAria: 'Reset the source filter to all sources',
    allTip: 'Show all sources without changing other filters',
    allAria: (count: number) => `All sources, ${count} ${count === 1 ? 'dispatch' : 'dispatches'}`,
    optionsAria: 'Choose sources',
    quickAria: 'Quick source filters',
    searchPlaceholder: 'Filter sources (name or ID)',
    searchAria: 'Filter source list',
    clearSearch: 'Clear search',
    searchStatus: (matched: number, total: number, selectedCount: number) => `${matched} of ${total} sources${selectedCount > 0 ? ` · ${selectedCount} selected` : ''}`,
    emptySearch: 'No matching sources',
    loadMore: (step: number, remaining: number) => `··· Load more (+${step} / ${remaining} left)`,
    loadMoreTip: 'Show 5 more quick sources, or use the dropdown to search all',
    rocheLimitTitle: 'Roche Attention Limit',
    rocheLimitWarning: 'Warning! Your Roche Attention Limit is about to be breached! Please reduce your cognitive load.',
    rocheLimitHint: 'Too many source pills on the main canvas crowd the view. Open the searchable source dropdown to filter feeds precisely.',
    rocheLimitSearchAction: 'Open dropdown search',
    rocheLimitCollapseAction: 'Collapse to Top 10',
    sourceTip: (label: string, active: boolean) => active ? `Remove source filter: ${label}` : `View only this source: ${label}`,
    sourceAria: (label: string, count: number) => `Filter by source: ${label}, ${count} ${count === 1 ? 'dispatch' : 'dispatches'}`,
  },
  regionAnchor: {
    trigger: 'Anchor country',
    triggerAria: 'Anchor country, open the country directory',
    triggerTip: 'Choose a country or territory to highlight its real boundary on the globe',
    currentAria: (name: string) => `Change anchored country (current: ${name})`,
    currentTip: (name: string) => `Change anchored country (current: ${name})`,
    title: 'Anchor a country',
    searchAria: 'Search countries and regions',
    searchPlaceholder: 'Search Chinese, English, ISO codes, or aliases',
    listAria: 'Country directory',
    clear: 'Clear anchor',
    clearAria: 'Clear the anchored country',
    clearTip: 'Remove the boundary highlight without changing dispatch filters',
    note: (count: number) => `${count} countries & territories available. Anchoring changes the map view only; choose “View dispatches” to filter stories.`,
    empty: 'No matching countries.',
    emptyHint: 'Try a Chinese name, English name, ISO code, or common alias.',
  },
  regionBrowse: {
    view: (name: string) => `View dispatches: ${name}`,
    exitNamed: (name: string) => `Clear region filter: ${name}`,
    exit: 'Clear region filter',
    title: (name: string) => `Dispatches: ${name}`,
    back: 'Back to region dispatches',
    events: 'Event locations',
    associations: 'Publisher or subject associations',
    empty: (name: string) => `No dispatches for ${name} under the current filters`,
    emptyHint: 'Only records with a documented location inside the mapped boundary are included. Clear the region filter to return to your previous scope.',
  },
  rail: {
    aria: 'News dispatches',
    eyebrow: 'FIELD DISPATCHES',
    worldTitle: 'The world right now',
    techTitle: 'Technology dispatches',
    regionTitle: 'Dispatches from this place',
    expand: 'Expand news list',
    collapse: 'Collapse news list',
    expandTip: 'Expand the news list for reading',
    collapseTip: 'Collapse the news list and leave more room for the map',
    rangeAria: 'Time range',
    rangeTip: 'Filter by publication date',
    rangeNote: 'Relative to this edition',
    liveRangeNote: 'By edition and feed',
    liveRangeTip: 'Relative to this edition, or the latest publication of each newer personal feed.',
    ranges: {
      day: 'Last 24 hours',
      week: 'Last 7 days',
      all: 'Full snapshot',
    },
    techTracksAria: 'Technology news categories',
    techTracks: { releases: 'Official releases', research: 'Research preprints', embodied: 'Embodied AI', other: 'Other tech' },
    releaseHistory: 'All release records',
    releaseHistoryAction: 'View release history',
    releaseEmptyPeriod: 'No official model releases recorded in this period',
    releaseEmptyEdition: 'No official model releases in this edition',
    releaseEmptyHint: 'This section is for official releases. Research preprints are listed separately.',
    sourceEmptyPeriod: 'No dispatches from the selected sources in this period',
    sourceHistoryHint: 'This snapshot contains earlier matches. Expand the time range to see them.',
    sourceHistoryAction: 'View history for selected sources',
    back: 'Back to all dispatches',
    backTip: 'Return to all dispatches and reset the view',
    emptyTitle: 'No dispatches in this range',
    emptyBody: ['Try adjusting the time, board, or search.', 'Not being listed does not mean it did not happen.'],
    emptyAction: 'View all records in this board',
    emptyTrackAction: 'View all records in this category',
    emptyTip: 'Clear filters and view every record in the snapshot',
    foot: (ok: number, total: number) => `${ok} / ${total} sources last fetched successfully`,
    footTip: 'View sources and data notes',
    clearAllFilters: 'Clear all filters',
  },
  event: {
    retained: 'Retained older record',
    readTip: (title: string) => `Read: ${title}`,
  },
  reader: {
    locked: 'READING LOCKED',
    close: 'Close event details',
    closeTip: 'Close event details',
    publishedDay: 'Published',
    timeMissing: 'time/timezone not provided',
    published: 'Published',
    occurred: 'Occurred',
    lockedNotice: 'A new snapshot has loaded, but the version you are reading is retained. Select the event again to view the new version.',
    filteredNotice: 'This event is outside the current filter. Your reading copy is still retained.',
    retainedNotice: (stamp: string) => `This source failed to update; the current record is retained from the collection at ${stamp} UTC.`,
    summaryKicker: 'EVENT SUMMARY',
    summaryFallback: 'The source provided no summary. Read the original material through the links below.',
    metadataFallback: 'This entry indexes official metadata and link only without republishing source prose. Open the primary link below for full details.',
    translationFallback: 'This snapshot has no translation for some fields. Showing available text.',
    summaryLabels: {
      editorial: 'Chinese editorial summary · based on original source material',
      source: 'Source description · original text retained, not presented as machine translation',
      metadata: 'Structured facts · no unverified interpretation',
      ai: 'AI-assisted brief · distilled from official metadata; verify via primary link',
    },
    originalTitleLabel: 'Original title',
    editorialTitleLabel: 'Retained Chinese editorial title',
    facts: 'Known information',
    relationHeading: 'How this event relates to places',
    relations: {
      event: 'Event location',
      publisher: 'Publisher location',
      subject: 'Subject location',
    },
    precisions: {
      point: 'Coordinates supplied by the source',
      city: 'City-level association, not an exact event point',
      country: 'Country-level association',
    },
    noLocationTitle: 'Global / location unconfirmed',
    noLocationBody: 'The source provides no verifiable event coordinates. The event can still be found in thematic space and will not be pinned to an arbitrary city.',
    sources: 'Original sources',
    primarySourceCta: 'Read original',
    prevDispatch: 'Previous (k)',
    nextDispatch: 'Next (j)',
    followEvent: 'Follow updates',
    followingEvent: 'Following',
    geoDrawer: 'Geographic evidence',
    provenanceDrawer: 'Provenance & extra sources',
    relatedHeading: 'Related cross-source coverage',
    embodied: {
      heading: 'Embodied AI metadata',
      evidenceLevels: {
        official: 'Official release',
        paper: 'Research paper',
        demo: 'Demo',
        reported: 'Reported',
      },
      tracks: {
        'robot-model': 'Robot foundation model',
        manipulation: 'Manipulation',
        locomotion: 'Locomotion & nav',
        sim2real: 'Sim2Real',
        hardware: 'Hardware',
        dataset: 'Datasets & evals',
        deployment: 'Deployment',
        safety: 'Robot safety',
      },
    },
    security: {
      heading: 'Security metadata',
      exploitedInWild: 'Exploitation noted by source',
      evidenceLevels: {
        official: 'Official',
        research: 'Research preprint',
        reported: 'Reported',
      },
      types: {
        vulnerability: 'Vulnerability',
        incident: 'Incident',
        'supply-chain': 'Supply chain',
        'cloud-iam': 'Cloud & IAM',
        advisory: 'Advisory',
        research: 'Research',
      },
      severities: {
        critical: 'Critical',
        high: 'High',
        medium: 'Medium',
        low: 'Low',
        unknown: 'Unknown',
      },
    },
    footnote: 'This is a local news snapshot, not complete coverage. An institution’s location is not the event location; a claim by a researcher or publisher is not independent verification.',
  },
  modal: {
    eyebrow: 'ROCHE / FIELD NOTES',
    close: 'Close dialog',
  },
  search: {
    aria: 'Search dispatches',
    inputAria: 'Search titles, places, or sources',
    placeholder: 'Search titles, places, sources…',
    close: 'Close search',
    closeTip: 'Close search and clear the keyword',
    clear: 'Clear search',
    clearTip: 'Clear the keyword and return to the current filter results',
  },
  command: {
    title: 'Command Palette',
    placeholder: 'Jump to board, action, region, or CVE / dispatch…',
    empty: 'No matching commands, regions, or dispatches',
    groups: {
      actions: 'Actions',
      regions: 'Anchor regions',
      dispatches: 'Dispatches & IDs',
    },
    actions: {
      board: 'Switch board',
      embodied: 'Tech: Embodied AI',
      layout: 'Switch layout',
      toggleSpin: 'Toggle spin',
      toggleQuality: 'Toggle render quality',
      observatory: 'Open Letters & watches',
      newOnly: 'Filter: New arrivals',
      markBatchSeen: 'Mark current batch seen',
      unreadOnly: 'Filter: Unread only',
      starredOnly: 'Filter: Starred only',
      openSources: 'Sources & errors',
      failedSources: 'Inspect source issues',
      resetView: 'Reset view',
    },
  },
  sources: {
    title: 'Every dispatch has a provenance.',
    lede: 'This offline edition is not a live news service. Collection times vary by source. Opening the page does not fetch news.',
    generated: 'Edition compiled',
    snapshotUtc: 'Snapshot (UTC)',
    totalDispatches: 'Total dispatches',
    healthySources: 'Healthy sources',
    refreshScheduleLabel: 'Update model',
    refreshScheduleValue: 'Shows last successful collection time',
    tabCatalog: 'Catalog & health',
    tabManage: 'Custom & OPML',
    filterAll: 'All',
    filterFailed: 'Issues',
    failedBadge: (count: number) => `${count} ${count === 1 ? 'source' : 'sources'} retained`,
    failedOnlyEmpty: 'No sources are reporting errors.',
    retryAction: 'Retry fetch',
    retrying: 'Retrying…',
    sessionRefreshed: 'Refreshed in session',
    retryBuildOnly: 'Build-time only',
    retryCorsBlocked: 'Blocked by CORS — connect the local companion to retry',
    retryFailed: 'Retry failed; previous snapshot retained',
    errorCategories: {
      cors: 'CORS blocked',
      http: 'HTTP error',
      timeout: 'Timeout',
      parse: 'Parse empty',
      size: 'Too large',
      network: 'Network error',
      unknown: 'Fetch issue',
    },
    recordSummary: (events: number, sources: number) => `${events} ${events === 1 ? 'record' : 'records'} · ${sources} ${sources === 1 ? 'source' : 'sources'} last fetched successfully`,
    count: (count: number) => `${count} ${count === 1 ? 'record' : 'records'}`,
    retained: (count: number) => `Retained ${count} older ${count === 1 ? 'record' : 'records'}`,
    failed: 'Collection failed',
    errorSuffix: 'not presented as an update.',
    lastFetch: (stamp: string) => `Last successful collection ${stamp} UTC`,
    noFetch: 'No successful collection yet',
    attempted: (stamp: string) => `Last attempt ${stamp} UTC`,
    noAttempt: 'Older snapshots did not record the attempt time',
    sourceLink: 'Source entry ↗',
    policyLink: 'Usage terms ↗',
    gemmaSummary: 'Google Gemma documentation source and full license (Apache-2.0)',
    gemmaSource: 'Official documentation source ↗',
    backupTitle: 'Local personal backup & restore',
    backupDesc: 'Export or restore your custom feed configs, read/starred items, watches, and interests as a local JSON file.',
    backupExport: 'Export backup JSON',
    backupRestore: 'Restore backup',
    backupRestored: (configs: number, starred: number, watches: number) => `Merged ${configs} feeds, ${starred} starred items, and ${watches} watches.`,
    backupFailed: 'Invalid backup file; current local data was kept intact.',
    legal: 'Surface data: Natural Earth (public domain). This product is not affiliated with, or endorsed by, any source institution. Public release, commercial use, and new sources require renewed permission checks.',
  },
  snapshotDebug: {
    title: 'Developer tools',
    description: 'Load collector-generated JSON for this page only. The open article stays unchanged. Reload to restore the built-in data.',
    action: 'Import snapshot JSON',
    fileInput: 'Load a news snapshot file',
  },
  help: {
    title: 'Change the angle. Read the world.',
    items: [
      {
        index: '01',
        title: 'Start with the distribution',
        body: 'Drag the globe, then use the wheel or a pinch to zoom. Each point is a real record; multiple stories from one place are grouped.',
      },
      {
        index: '02',
        title: 'Then read the relationships',
        body: 'Switch to thematic space to reconsider the same dispatches through the economy, artificial intelligence, Earth systems, and space science.',
      },
      {
        index: '03',
        title: 'Let reading pause',
        body: 'Selecting an event locks the reading copy. Changing the board, layout, or snapshot never swaps out what you are reading.',
      },
      {
        index: '04',
        title: 'When uncertain, do not guess',
        body: 'Content without reliable coordinates stays at the global / unlocated entry. An institution’s location, the event location, and the area of impact are not the same thing.',
      },
    ],
    keyboard: {
      command: 'Command palette',
      search: 'Search',
      dispatch: 'Previous / next dispatch',
      star: 'Star / unstar the open dispatch',
      markSeen: 'Mark current batch seen',
      escape: 'Close reading or filters step by step',
      tab: 'Select points and dispatches by keyboard',
    },
    cloudTitle: 'Roche Cloud (Coming Soon)',
    cloudBody: 'This local-first edition is free, offline-capable, and AGPL-3.0 open source. Join the waitlist for hosted sync, AI geo-evidence, multilingual daily snapshots, and Time Machine.',
    cloudAction: 'Join Cloud Waitlist',
    legal: 'The globe spins slowly by default and pauses while you read. Pulse switches quality, scene motion, and spin together.',
  },
  footer: {
    eventPlace: 'Event location',
    subjectLink: 'Subject association',
    global: 'Global / unlocated',
    unlocatedTip: 'View dispatches without reliable location coordinates',
    snapshot: 'Edition compiled',
    sourcesTip: 'View collection times and usage terms by source',
    sourceCode: 'View source code on GitHub',
  },

  layout: {
    aria: 'Spatial layout',
    globe: 'Globe',
    themes: 'Themes',
    globeTip: 'Switch to the geographic view',
    themesTip: 'Switch to thematic space',
  },
  scene: {
    effectsGroup: 'Globe rendering controls',
    pulse: 'Pulse',
    enablePulseTip: 'Enable Pulse: turn on full quality, scene motion, and spin',
    disablePulseTip: 'Disable Pulse: use light quality, reduce scene motion, and stop spin',
    spin: 'Globe spin',
    startSpinTip: 'Start globe spin',
    stopSpinTip: 'Stop globe spin and let the scene rest when idle',
    spinPausedTip: 'Spin is on, temporarily paused while reading, anchored, or viewing a dialog',
    qualityFull: 'Full quality',
    qualityTipFull: 'Switch to light quality to lower rendering cost',
    qualityTipLight: 'Switch to full quality for more detail',
    adaptiveQualityNotice: 'The scene was consistently slow, so light quality is now on.',
    restoreFullQuality: 'Restore full quality',
    motion: 'Scene motion',
    reduceMotionTip: 'Reduce scene animation and transitions',
    enableMotionTip: 'Restore scene animation and transitions',
    reset: 'Return to global overview',
    resetTip: 'Return to the global overview and reset the view',
    loading: 'Unfolding the world',
    initError: 'The 3D scene could not be initialized.',
    errorTitle: '3D scene unavailable',
    errorSuffix: 'Dispatches are still available in the list.',
    unlocatedOnly: (count: number) => `All ${count} matching ${count === 1 ? 'dispatch has' : 'dispatches have'} no geographic coordinates`,
    unlocatedSwitchThemes: 'View in Themes',
    hideChrome: 'Hide controls',
    showChrome: 'Show controls',
  },
  gesture: {
    drag: 'Drag to explore',
    zoom: 'Wheel to zoom',
    click: 'Select a point to read',
  },
  notice: {
    imported: (count: number) => `Loaded ${count} real ${count === 1 ? 'record' : 'records'}; the event you are reading stays unchanged.`,
    tooLarge: 'The snapshot file cannot exceed 8 MB.',
    importFailed: 'The snapshot could not be read; existing content is unchanged.',
    close: 'Close notification',
  },
  fatal: {
    eyebrow: 'ROCHE / DATA ERROR',
    title: 'This snapshot could not be loaded.',
    fallback: 'The data format is invalid.',
    instructions: 'Get a fresh copy of Roche Letter or contact the maintainer.',
  },
  dates: {
    unknown: 'Time unconfirmed',
  },
  tagFilter: {
    aria: 'Custom board tags',
    all: 'All tags',
    prefix: '#',
    mail: 'Unread discovery', update: 'Unread tracking update',
  },
  reading: {
    aria: 'Filter by reading status',
    filters: { all: 'All', new: 'New', unread: 'Unread', read: 'Read', starred: 'Starred' },
    star: 'Star',
    unstar: 'Unstar',
    markUnread: 'Mark unread',
    markBatchSeen: 'Mark seen',
    markBatchSeenTip: 'Clear new-arrival highlights for the current list (Shift+A)',
    allCaughtUp: 'All caught up',
    newArrivals: (count: number) => `+${count} new`,
    copyLink: 'Copy link',
    copied: 'Link copied',
    copyFailed: 'Could not copy link',
    export: 'Export .md',
  },
  brief: {
    title: 'Roche Letter Brief',
    snapshot: 'Snapshot timestamp (UTC)',
    count: (count: number) => `Dispatches · ${count}`,
  },
  themeFilter: {
    aria: 'Filter by theme',
    apply: (theme: string) => `Show only ${theme}`,
    clear: (theme: string) => `Clear theme filter for ${theme}`,
  },
  marker: {
    unlocated: 'Unlocated',
    unnamedPlace: 'Unnamed place',
    detailUnlocated: (global: string, theme: string, count: number) => `${global}, ${theme}, ${count} ${count === 1 ? 'event' : 'events'}`,
    detailGroup: (name: string, count: number, relation: string) => `${name}, ${count} events, ${relation}`,
    detailSingle: (name: string, title: string, relation: string) => `${name}: ${title}. ${relation}`,
    openHint: (group: boolean) => group ? '. Press Enter to view.' : '. Press Enter to open.',
    tooltip: (name: string, group: boolean) => `${group ? 'View events' : 'Read event'} · ${name}`,
  },
  axis: {
    lockTip: 'Click or pull outward to lock the polar axis (yaw-only spin)',
    unlockTip: 'Click or push inward to unlock free 3D rotation',
    lockAria: 'Lock polar spin axis',
    unlockAria: 'Unlock polar spin axis for free rotation',
  },
  onboarding: {
    text: 'New here? Explore the world’s signals in four quick steps.',
    startAction: 'Take a quick tour',
    dismissAria: 'Dismiss quick guide',
    title: 'Welcome to Roche Letter',
    reopenAction: 'Reopen the guide',
    aboutAction: 'About Roche Letter',
    skipAction: 'Skip',
    backAction: 'Back',
    nextAction: 'Next',
    finishAction: 'Start exploring',
    steps: [
      { title: 'Explore the globe', body: 'Drag the globe to find stories, or lock the polar axis to prevent vertical tilt.' },
      { title: 'Read the signals', body: 'Choose a marker or an item in the list to open its brief and original source.' },
      { title: 'Switch board or view', body: 'Filter by board and move between globe and reading views to browse your way.' },
      { title: 'Add your feeds (optional)', body: 'Connect trusted sources with RSS or OPML to shape your own view of the world.' },
    ],
  },
  selfhost: {
    authTitle: 'Sign in to Roche Letter',
    authSubtitle: 'Stays signed in for 30 days with automatic daily renewal. Compatible with browser password managers.',
    usernameLabel: 'Username',
    usernamePlaceholder: 'Enter username (default: admin)',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Enter password…',
    unlock: 'Sign in',
    unlocking: 'Checking…',
    invalidPassword: 'Incorrect username or password. Please try again.',
    rateLimited: 'Too many attempts. Please try again later.',
    lockSession: 'Sign out',
    emptyTitle: 'No feeds configured yet',
    emptyBody: 'Your self-hosted database starts empty. Add an RSS / Atom / JSON Feed or import an OPML file to begin.',
    emptyAction: 'Add feeds or import OPML',
    syncWarning: 'Could not sync state to server; will retry on next change.',
  },
  studio: {
    title: 'Bring your own feeds. Build a personal Roche Letter.',
    lede: 'Supports open syndication standards. Geo-tagged feeds pin automatically; non-geo feeds stay global unless you declare a publisher location.',
    companionOn: 'Local direct channel active: auto-detects page feeds and bypasses browser CORS limits.',
    companionOff: 'Connect open CORS-enabled feeds directly; if a site blocks browser access, export config for local scripts or GitHub Actions.',
    tabs: {
      add: 'Add Feed',
      opml: 'Import OPML',
      export: 'Export & Self-Host',
    },
    standardsTitle: 'Supported Open Standards',
    standards: [
      'RSS 2.0 / Atom 1.0 / RDF',
      'GeoRSS (point)',
      'JSON Feed 1.1',
      'GeoJSON (Point)',
      'OPML 2.0',
    ],
    presetsTitle: 'Try a live open feed',
    presetsHint: 'Not sure where to start? Click any live open source below:',
    urlLabel: 'Feed or site URL (HTTPS / local HTTP)',
    urlPlaceholder: 'https://example.com/feed.xml or local self-hosted URL',
    formatLabel: 'Format',
    formats: {
      auto: 'Auto-detect',
      feed: 'RSS / Atom / GeoRSS',
      'json-feed': 'JSON Feed 1.1',
      geojson: 'GeoJSON (Point)',
      eonet: 'NASA EONET v3',
    },
    nameLabel: 'Display name (optional)',
    namePlaceholder: 'Leave blank to use the feed title',
    themeLabel: 'Thematic cluster',
    tagLabel: 'Custom board tag (optional)',
    tagPlaceholder: 'e.g. ai-agents, climate, macro',
    tagComingSoon: 'Coming soon (v0.4.0)',
    geoToggle: 'Declare publisher location (optional; never presented as event site)',
    placeLabel: 'Publisher place label',
    placePlaceholder: 'e.g. Singapore (MAS)',
    latLabel: 'Latitude',
    lonLabel: 'Longitude',
    connect: 'Connect & preview',
    edit: 'Edit',
    saveRefresh: 'Save & Refresh',
    saveMetadata: 'Save Metadata Only',
    cancelEdit: 'Cancel Edit',
    metadataSaved: (name: string) => `Saved metadata for “${name}”.`,
    refreshAll: 'Refresh All',
    refreshProgress: (current: number, total: number) => `Refreshing ${current}/${total}…`,
    refreshSummary: (ok: number, total: number) => `Refreshed ${ok}/${total} feeds.${ok < total ? ' Kept the existing cache for feeds that failed.' : ''}`,
    connecting: 'Fetching & validating…',
    corsTitle: 'Blocked by browser CORS policy',
    corsBody: 'This remote site does not send CORS headers for direct browser requests. You can still use it cleanly:',
    corsHint1: '1. Run npm run companion locally to auto-discover site feeds and fetch without CORS restrictions.',
    corsHint2: '2. Or save and export sources.json below for npm run refresh or your GitHub Pages workflow.',
    saveConfigOnly: 'Save config for export',
    copySnippet: 'Copy sources.json entry',
    copied: 'Copied',
    customListTitle: (count: number) => `Custom feeds (${count})`,
    customEmpty: 'No custom feeds added in this browser yet. Try a live preset above or paste any open feed URL.',
    refreshOne: 'Refresh',
    removeOne: 'Remove',
    configOnlyBadge: 'Config only',
    opmlHelp: 'Import an OPML file or paste XML from your RSS reader to batch-add feeds.',
    opmlFile: 'Choose OPML / XML file',
    opmlPlaceholder: 'Paste <opml>...</opml> here…',
    opmlParse: 'Parse OPML',
    opmlSummary: (count: number) => `Found ${count} feeds`,
    opmlApply: 'Save selected configs',
    opmlConnectAll: 'Save & try live fetch',
    opmlProgress: (current: number, total: number) => `Checking & connecting ${current}/${total}…`,
    opmlAllOk: (count: number) => `Imported and connected all ${count} feeds.`,
    opmlPartial: (ok: number, failed: number) => `Import finished: ${ok} connected, ${failed} unreachable (marked with a red ! on the right).`,
    errMixedContent: 'Public HTTPS pages cannot reach plain HTTP LAN addresses (mixed content). Works in local self-hosted builds or over public HTTPS.',
    errTimeout: 'Connection timed out while checking the feed.',
    errCors: 'Target site blocks browser cross-origin (CORS) fetches.',
    exportTitle: 'Back up your feeds, or join Cloud Waitlist for auto-sync',
    exportBody: 'Export your custom feeds anytime as standard OPML or sources.json. Today your sources stay privately in this browser.',
    exportCloudTitle: 'Want cloud sync and custom refresh schedules?',
    exportCloudBody: 'Join the waitlist for upcoming cloud access with Google sign-in: import feeds once, pick your background refresh interval, or refresh manually anytime.',
    exportCloudAction: 'Join Cloud Waitlist',
    downloadSources: 'Download sources.json',
    downloadOpml: 'Export atlas-feeds.opml',
    selfHostSummary: 'For developers: self-host steps (GitHub Actions / CLI)',
    selfHostSteps: [
      'Fork or use the open-source template repository (or run npm run oss:export locally).',
      'Replace scripts/sources.json with your exported file to schedule automated updates in your own repo.',
      'For local offline reading, run npm run companion or npm run update && npm run build.',
    ],
    invalidUrl: 'Please enter a valid HTTPS or local LAN HTTP URL.',
    invalidCoords: 'Please provide a place label and valid coordinates (lat -90..90, lon -180..180).',
    addedOk: (name: string, count: number) => `Connected “${name}” (${count} dispatches)`,
    savedConfigOk: (name: string) => `Saved “${name}” as config for export or companion refresh.`,
    opmlEmpty: 'No valid HTTPS or local HTTP feeds found in this OPML.',
    opmlSaved: (count: number) => `Imported ${count} feed configurations.`,
    errOpmlTooLarge: 'OPML input exceeds the 512 KB safety limit and was blocked.',
    errOpmlUnsafe: 'Unsafe XML DOCTYPE or ENTITY declarations detected and rejected.',
    errMaxCustomSources: (limit: number) => `At most ${limit} custom feeds can be stored in this browser. Remove unused feeds or export first.`,
  },
};

export const messages: Record<Locale, Messages> = { 'zh-CN': zh, en, ja, es, de };

const dateFormatters: Record<Locale, Intl.DateTimeFormat> = {
  'zh-CN': new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', month: '2-digit', day: '2-digit' }),
  en: new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short', day: '2-digit' }),
  ja: new Intl.DateTimeFormat('ja-JP', { timeZone: 'UTC', month: '2-digit', day: '2-digit' }),
  es: new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'short', day: '2-digit' }),
  de: new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', month: '2-digit', day: '2-digit' }),
};
const dateTimeFormatters: Record<Locale, Intl.DateTimeFormat> = {
  'zh-CN': new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }),
  en: new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }),
  ja: new Intl.DateTimeFormat('ja-JP', { timeZone: 'UTC', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }),
  es: new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }),
  de: new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }),
};
const editionFormatters: Record<Locale, Intl.DateTimeFormat> = {
  'zh-CN': new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' }),
  en: new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', year: 'numeric', month: 'short', day: '2-digit' }),
  ja: new Intl.DateTimeFormat('ja-JP', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' }),
  es: new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', year: 'numeric', month: 'short', day: '2-digit' }),
  de: new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', year: 'numeric', month: 'short', day: '2-digit' }),
};
const stampFormatters: Record<Locale, Intl.DateTimeFormat> = {
  'zh-CN': new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }),
  en: new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }),
  ja: new Intl.DateTimeFormat('ja-JP', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }),
  es: new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }),
  de: new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }),
};
const secondStampFormatters: Record<Locale, Intl.DateTimeFormat> = {
  'zh-CN': new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }),
  en: new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }),
  ja: new Intl.DateTimeFormat('ja-JP', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }),
  es: new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }),
  de: new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }),
};

function validDate(value: string): Date | null {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function formatLocaleDate(value: string, locale: Locale, withTime = false): string {
  const date = validDate(value);
  if (!date) return messages[locale].dates.unknown;
  return (withTime ? dateTimeFormatters : dateFormatters)[locale].format(date);
}

export function formatEditionDay(value: string, locale: Locale): string {
  const date = validDate(value);
  return date ? editionFormatters[locale].format(date) : messages[locale].dates.unknown;
}

export function formatUtcStamp(value: string, locale: Locale, withSeconds = false): string {
  const date = validDate(value);
  if (!date) return messages[locale].dates.unknown;
  return (withSeconds ? secondStampFormatters : stampFormatters)[locale].format(date);
}

const kindEntries = [
  { key: 'earthquake', 'zh-CN': '地震', en: 'Earthquake', ja: '地震', es: 'Terremoto', de: 'Erdbeben' },
  { key: 'naturalEvent', 'zh-CN': '自然事件', en: 'Natural event', ja: '自然現象', es: 'Evento natural', de: 'Naturereignis' },
  { key: 'disasterAlert', 'zh-CN': '灾害警报', en: 'Disaster alert', ja: '災害警報', es: 'Alerta de desastre', de: 'Katastrophenwarnung' },
  { key: 'nasaRelease', 'zh-CN': 'NASA 发布', en: 'NASA release', ja: 'NASA 発表', es: 'Nota NASA', de: 'NASA-Meldung' },
  { key: 'esaRelease', 'zh-CN': 'ESA 发布', en: 'ESA release', ja: 'ESA 発表', es: 'Nota ESA', de: 'ESA-Meldung' },
  { key: 'researchPreprint', 'zh-CN': '研究预印本', en: 'Research preprint', ja: '研究プレプリント', es: 'Preprint', de: 'Preprint' },
  { key: 'institutionalRelease', 'zh-CN': '机构发布', en: 'Institutional release', ja: '機関発表', es: 'Nota institucional', de: 'Mitteilung' },
  { key: 'securityAdvisory', 'zh-CN': '安全公告', en: 'Security advisory', ja: 'セキュリティ勧告', es: 'Aviso de seguridad', de: 'Sicherheitshinweis' },
  { key: 'researchAward', 'zh-CN': '科研资助', en: 'Research award', ja: '研究助成', es: 'Ayuda a la investigación', de: 'Forschungsförderung' },
  { key: 'officialModelRelease', 'zh-CN': '官方模型发布', en: 'Official model release', ja: '公式モデル公開', es: 'Lanzamiento oficial', de: 'Modell-Release' },
  { key: 'rssFeed', 'zh-CN': 'RSS 订阅', en: 'RSS feed', ja: 'RSS フィード', es: 'Feed RSS', de: 'RSS-Feed' },
  { key: 'atomFeed', 'zh-CN': 'Atom 订阅', en: 'Atom feed', ja: 'Atom フィード', es: 'Feed Atom', de: 'Atom-Feed' },
  { key: 'jsonFeed', 'zh-CN': 'JSON Feed 订阅', en: 'JSON Feed', ja: 'JSON Feed', es: 'JSON Feed', de: 'JSON Feed' },
  { key: 'geoJsonPoint', 'zh-CN': 'GeoJSON 点位', en: 'GeoJSON point', ja: 'GeoJSON ポイント', es: 'Punto GeoJSON', de: 'GeoJSON-Punkt' },
  { key: 'customFeed', 'zh-CN': '自定义信源', en: 'Custom feed', ja: 'カスタムソース', es: 'Fuente propia', de: 'Eigener Feed' },
] as const;

type KnownKind = typeof kindEntries[number]['key'];

export function kindLabel(value: string, locale: Locale): string {
  const entry = kindEntries.find(item => item['zh-CN'] === value || item.en === value);
  return entry ? entry[locale] : value;
}

function isKind(value: string, key: KnownKind): boolean {
  return kindEntries.some(item => item.key === key && (item['zh-CN'] === value || item.en === value));
}

export function isOfficialModelRelease(value: string): boolean {
  return isKind(value, 'officialModelRelease');
}

export function isResearchPreprint(value: string): boolean {
  return isKind(value, 'researchPreprint');
}

const themeNames: Record<ThemeId, Record<Locale, string>> = {
  earth: { 'zh-CN': '地球动态', en: 'Earth systems', ja: '地球動態', es: 'Sistemas terrestres', de: 'Erdsysteme' },
  economy: { 'zh-CN': '经济与政策', en: 'Economy & policy', ja: '経済・政策', es: 'Economía y política', de: 'Wirtschaft & Politik' },
  ai: { 'zh-CN': '人工智能', en: 'Artificial intelligence', ja: '人工知能', es: 'Inteligencia artificial', de: 'Künstliche Intelligenz' },
  space: { 'zh-CN': '太空与科学', en: 'Space & science', ja: '宇宙・科学', es: 'Espacio y ciencia', de: 'Raumfahrt & Wissenschaft' },
  security: { 'zh-CN': '安全动态', en: 'Security', ja: 'セキュリティ', es: 'Seguridad', de: 'Sicherheit' },

};

export function themeLabel(theme: ThemeId, locale: Locale): string {
  return themeNames[theme][locale];
}

const providerNames = [
  { zh: 'USGS 地震监测', en: 'USGS Earthquake Monitoring' },
  { zh: 'NASA EONET 自然事件', en: 'NASA EONET Natural Events' },
  { zh: 'GDACS 全球灾害警报', en: 'GDACS Global Disaster Alerts' },
  { zh: '美联储理事会', en: 'Federal Reserve Board' },
  { zh: '欧洲央行', en: 'European Central Bank' },
  { zh: '日本央行', en: 'Bank of Japan' },
  { zh: '英格兰银行', en: 'Bank of England' },
  { zh: '澳大利亚储备银行', en: 'Reserve Bank of Australia' },
  { zh: '国家统计局 · 宏观数据', en: 'National Bureau of Statistics of China · Economic Data' },
  { zh: '全国银行间同业拆借中心 · LPR', en: 'National Interbank Funding Center · LPR' },
  { zh: '美国劳工统计局 · 就业', en: 'U.S. Bureau of Labor Statistics · Employment' },
  { zh: '美国劳工统计局 · 消费价格', en: 'U.S. Bureau of Labor Statistics · Consumer Prices' },
  { zh: '美国经济分析局', en: 'U.S. Bureau of Economic Analysis' },
  { zh: '美国国家标准与技术研究院', en: 'U.S. National Institute of Standards and Technology' },
  { zh: '美国国家科学基金会 · 计算机研究资助', en: 'U.S. National Science Foundation · Computing Awards' },
  { zh: 'Qwen 官方模型发布记录', en: 'Qwen Official Model Releases' },
  { zh: 'MiniMax 官方模型发布记录', en: 'MiniMax Official Model Releases' },
  { zh: '加拿大统计局 · 经济账户', en: 'Statistics Canada · Economic Accounts' },
  { zh: '欧盟统计局 · 欧元区与欧盟经济指标', en: 'Eurostat · Euro Indicators' },
  { zh: '日本统计局 · 统计公报', en: 'Statistics Bureau of Japan · Statistics Bulletin' },
  { zh: '欧盟 CORDIS · 科研动态', en: 'EU CORDIS · Research News' },
  { zh: '巴西央行 · 利率决定', en: 'Central Bank of Brazil · Rate Decisions' },
  { zh: '冰岛统计局 · 统计公报', en: 'Statistics Iceland · Statistical Releases' },
  { zh: '冰岛统计局', en: 'Statistics Iceland' },
  { zh: '冰岛中央银行', en: 'Central Bank of Iceland' },
  { zh: '深圳市统计局 · 经济运行', en: 'Shenzhen Statistics Bureau · Economic Activity' },
  { zh: '广州市统计局 · 经济运行', en: 'Guangzhou Statistics Bureau · Economic Activity' },
  { zh: '武汉市统计局 · 经济运行', en: 'Wuhan Statistics Bureau · Economic Activity' },
  { zh: '杭州市统计局 · 经济运行', en: 'Hangzhou Statistics Bureau · Economic Activity' },
  { zh: '美国劳工统计局 · 纽约都会区', en: 'U.S. Bureau of Labor Statistics · New York Metro' },
  { zh: '美国劳工统计局 · 芝加哥都会区', en: 'U.S. Bureau of Labor Statistics · Chicago Metro' },
  { zh: '美国劳工统计局 · 亚特兰大都会区', en: 'U.S. Bureau of Labor Statistics · Atlanta Metro' },
  { zh: '美国劳工统计局 · 达拉斯都会区', en: 'U.S. Bureau of Labor Statistics · Dallas Metro' },
  { zh: '美国劳工统计局 · 洛杉矶都会区', en: 'U.S. Bureau of Labor Statistics · Los Angeles Metro' },
  { zh: '美国劳工统计局 · 旧金山都会区', en: 'U.S. Bureau of Labor Statistics · San Francisco Metro' },
  { zh: '美国劳工统计局 · 西雅图都会区', en: 'U.S. Bureau of Labor Statistics · Seattle Metro' },
  { zh: '美国国家科学基金会 · 工程研究资助', en: 'U.S. National Science Foundation · Engineering Awards' },
  { zh: '腾讯 TDesign Vue · 版本发布', en: 'Tencent TDesign Vue Releases' },
  { zh: 'deepin · 版本发布', en: 'deepin Releases' },
  { zh: '蚂蚁 Ant Design · 版本发布', en: 'Ant Group Ant Design Releases' },
  { zh: 'arXiv 研究元数据', en: 'arXiv Research Metadata' },
  { zh: 'NASA 官方内容', en: 'NASA Official Content' },
  { zh: '欧洲航天局', en: 'European Space Agency' },
  { zh: 'Google Gemma 官方发布记录', en: 'Google Gemma Official Release Records' },
  { zh: 'USGS', en: 'USGS' },
  { zh: 'NASA EONET', en: 'NASA EONET' },
  { zh: 'GDACS', en: 'GDACS' },
  { zh: 'NASA', en: 'NASA' },
  { zh: 'arXiv', en: 'arXiv' },
  { zh: '美联储', en: 'Federal Reserve' },
  { zh: 'Google Gemma · 发布记录', en: 'Google Gemma · release notes' },
  { zh: '官方文档源码 · Apache-2.0', en: 'Official documentation source · Apache-2.0' },
] as const;

export function providerLabel(value: string, locale: Locale): string {
  const entry = providerNames.find(item => item.zh === value || item.en === value);
  return entry ? entry[locale === 'zh-CN' ? 'zh' : 'en'] : value;
}

const placeLabels = [
  { zh: '华盛顿特区（美联储理事会）', en: 'Washington, D.C. (Federal Reserve Board)' },
  { zh: '法兰克福（欧洲央行）', en: 'Frankfurt (European Central Bank)' },
  { zh: '东京（日本央行）', en: 'Tokyo (Bank of Japan)' },
  { zh: '伦敦（英格兰银行）', en: 'London (Bank of England)' },
  { zh: '悉尼（澳大利亚储备银行）', en: 'Sydney (Reserve Bank of Australia)' },
  { zh: '北京（国家统计局）', en: 'Beijing (National Bureau of Statistics of China)' },
  { zh: '上海（全国银行间同业拆借中心）', en: 'Shanghai (National Interbank Funding Center)' },
  { zh: '苏特兰（BLS / BEA）', en: 'Suitland, MD (BLS / BEA)' },
  { zh: '盖瑟斯堡（NIST）', en: 'Gaithersburg, MD (NIST)' },
  { zh: '上海（MiniMax Group）', en: 'Shanghai (MiniMax Group)' },
  { zh: '渥太华（加拿大统计局）', en: 'Ottawa (Statistics Canada)' },
  { zh: '卢森堡（欧盟统计局）', en: 'Luxembourg (Eurostat)' },
  { zh: '东京（日本统计局）', en: 'Tokyo (Statistics Bureau of Japan)' },
  { zh: '卢森堡（CORDIS）', en: 'Luxembourg (CORDIS)' },
  { zh: '巴西利亚（巴西央行）', en: 'Brasília (Banco Central do Brasil)' },
  { zh: '雷克雅未克（冰岛统计局）', en: 'Reykjavík (Statistics Iceland)' },
  { zh: '雷克雅未克（冰岛中央银行）', en: 'Reykjavík (Central Bank of Iceland)' },
  { zh: '雷克雅未克', en: 'Reykjavík' },
  { zh: '深圳市', en: 'Shenzhen' },
  { zh: '广州市', en: 'Guangzhou' },
  { zh: '武汉市', en: 'Wuhan' },
  { zh: '杭州市', en: 'Hangzhou' },
  { zh: '纽约', en: 'New York, NY' },
  { zh: '芝加哥', en: 'Chicago, IL' },
  { zh: '亚特兰大', en: 'Atlanta, GA' },
  { zh: '达拉斯', en: 'Dallas, TX' },
  { zh: '洛杉矶', en: 'Los Angeles, CA' },
  { zh: '旧金山', en: 'San Francisco, CA' },
  { zh: '西雅图', en: 'Seattle, WA' },
  { zh: '深圳（腾讯 TDesign）', en: 'Shenzhen (Tencent TDesign)' },
  { zh: '武汉（deepin）', en: 'Wuhan (deepin)' },
  { zh: '杭州（蚂蚁 Ant Design）', en: 'Hangzhou (Ant Group Ant Design)' },
  { zh: '巴黎（欧洲航天局总部）', en: 'Paris (ESA Headquarters)' },
  { zh: '库鲁航天发射场', en: 'Guiana Space Centre (Kourou)' },
  { zh: '欧洲空间操作中心（达姆施塔特）', en: 'ESOC (Darmstadt)' },
  { zh: '欧洲空间研究与技术中心（诺德韦克）', en: 'ESTEC (Noordwijk)' },
  { zh: '欧洲空间地球观测中心（弗拉斯卡蒂）', en: 'ESRIN (Frascati)' },
  { zh: '欧洲空间天文学中心（马德里）', en: 'ESAC (Madrid)' },
  { zh: '肯尼迪航天中心', en: 'Kennedy Space Center' },
  { zh: '约翰逊航天中心', en: 'Johnson Space Center' },
  { zh: '喷气推进实验室', en: 'Jet Propulsion Laboratory' },
  { zh: '戈达德航天中心', en: 'Goddard Space Flight Center' },
  { zh: '马歇尔航天中心', en: 'Marshall Space Flight Center' },
  { zh: '阿姆斯特朗飞行研究中心', en: 'Armstrong Flight Research Center' },
  { zh: '艾姆斯研究中心', en: 'Ames Research Center' },
  { zh: '兰利研究中心', en: 'Langley Research Center' },
  { zh: '斯坦尼斯航天中心', en: 'Stennis Space Center' },
  { zh: '沃洛普斯飞行设施', en: 'Wallops Flight Facility' },
  { zh: '梅溪站', en: 'Plum Brook Station' },
  { zh: '位置未标明', en: 'Location unspecified' },
  { zh: 'USGS 震中', en: 'USGS epicenter' },
  { zh: '帕罗奥图', en: 'Palo Alto, CA' },
  { zh: '圣何塞', en: 'San Jose, CA' },
  { zh: '伦敦', en: 'London' },
  { zh: '巴黎', en: 'Paris' },
  { zh: '多伦多', en: 'Toronto' },
  { zh: '海德堡', en: 'Heidelberg' },
  { zh: '弗赖堡', en: 'Freiburg' },
  { zh: '东京', en: 'Tokyo' },
  { zh: '特拉维夫', en: 'Tel Aviv' },
  { zh: '阿布扎比', en: 'Abu Dhabi' },
  { zh: '山景城', en: 'Mountain View, CA' },
  { zh: '门洛帕克', en: 'Menlo Park, CA' },
  { zh: '库比蒂诺', en: 'Cupertino, CA' },
  { zh: '雷德蒙德', en: 'Redmond, WA' },
  { zh: '奥斯汀', en: 'Austin, TX' },
  { zh: '阿蒙克', en: 'Armonk, NY' },
  { zh: '丹佛', en: 'Denver, CO' },
  { zh: '博兹曼', en: 'Bozeman, MT' },
  { zh: '沃尔瑟姆', en: 'Waltham, MA' },
  { zh: '渥太华', en: 'Ottawa' },
  { zh: '瓦尔多夫', en: 'Walldorf' },
  { zh: '圣克拉拉', en: 'Santa Clara, CA' },
  { zh: '圣迭戈', en: 'San Diego, CA' },
  { zh: '博伊西', en: 'Boise, ID' },
  { zh: '桑尼维尔', en: 'Sunnyvale, CA' },
  { zh: '英国剑桥', en: 'Cambridge, UK' },
  { zh: '埃因霍温', en: 'Eindhoven / Veldhoven' },
  { zh: '新竹', en: 'Hsinchu' },
  { zh: '首尔', en: 'Seoul' },
  { zh: '慕尼黑', en: 'Munich' },
  { zh: '北京', en: 'Beijing' },
  { zh: '上海', en: 'Shanghai' },
  { zh: '宁德', en: 'Ningde' },
  { zh: '斯坦福', en: 'Stanford, CA' },
  { zh: '伯克利', en: 'Berkeley, CA' },
  { zh: '波士顿剑桥', en: 'Cambridge, MA' },
  { zh: '匹兹堡', en: 'Pittsburgh, PA' },
  { zh: '苏黎世', en: 'Zurich' },
  { zh: '牛津', en: 'Oxford' },
  { zh: '蒙特利尔', en: 'Montreal' },
  { zh: '日内瓦', en: 'Geneva' },
  { zh: '新加坡', en: 'Singapore' },
  { zh: '班加罗尔', en: 'Bengaluru' },
  { zh: '华盛顿特区', en: 'Washington, D.C.' },
  { zh: '法兰克福', en: 'Frankfurt' },
  { zh: '巴塞尔', en: 'Basel' },
  { zh: '维也纳', en: 'Vienna' },
  { zh: '布鲁塞尔', en: 'Brussels' },
] as const;

/**
 * Translates known built-in Chinese place/facility labels for the active locale.
 */
export function placeLabel(value: string, locale: Locale): string {
  const entry = placeLabels.find(item => item.zh === value || item.en === value);
  return entry ? entry[locale === 'zh-CN' ? 'zh' : 'en'] : value;
}

const exactPlaceEvidences: Record<string, string> = {
  '美联储理事会位于华盛顿特区；该坐标表示发布机构所在地，并非事件发生地，也不表示政策影响范围。':
    'The Federal Reserve Board is located in Washington, D.C.; these coordinates denote the publisher location, not the event site or policy impact area.',
  '美联储理事会位于华盛顿特区；该坐标只表示发布机构所在地，并非事件发生地，也不表示政策影响范围。':
    'The Federal Reserve Board is located in Washington, D.C.; these coordinates denote only the publisher location, not the event site or policy impact area.',
  '欧洲央行总部位于法兰克福；该坐标表示发布机构所在地，并非事件发生地，也不表示政策影响范围。':
    'The European Central Bank is headquartered in Frankfurt; these coordinates denote the publisher location, not the event site or policy impact area.',
  '欧洲央行总部位于德国法兰克福；该坐标表示发布机构所在地，并非事件发生地，也不表示政策影响范围。':
    'The European Central Bank is headquartered in Frankfurt, Germany; these coordinates denote the publisher location, not the event site or policy impact area.',
  '欧洲央行总部位于德国法兰克福；该坐标只表示发布机构所在地，并非事件发生地，也不表示政策影响范围。':
    'The European Central Bank is headquartered in Frankfurt, Germany; these coordinates denote only the publisher location, not the event site or policy impact area.',
  '日本央行总部位于日本东京；该坐标表示发布机构所在地，并非事件发生地，也不表示政策影响范围。':
    'The Bank of Japan is headquartered in Tokyo, Japan; these coordinates denote the publisher location, not the event site or policy impact area.',
  '英格兰银行总部位于英国伦敦；该坐标表示发布机构所在地，并非事件发生地，也不表示政策影响范围。':
    'The Bank of England is headquartered in London, United Kingdom; these coordinates denote the publisher location, not the event site or policy impact area.',
  '澳大利亚储备银行总部位于澳大利亚悉尼；该坐标表示发布机构所在地，并非事件发生地，也不表示政策影响范围。':
    'The Reserve Bank of Australia is headquartered in Sydney, Australia; these coordinates denote the publisher location, not the event site or policy impact area.',
  '欧洲航天局总部位于法国巴黎；该坐标表示发布机构所在地，并非事件发生地或任务地点。':
    'The European Space Agency is headquartered in Paris, France; these coordinates denote the publisher location, not the event or mission site.',
  '国家统计局官方联系地址位于北京；此处仅表示发布机构所在地。':
    'The National Bureau of Statistics of China lists Beijing as its contact address. This is the publisher location only.',
  '全国银行间同业拆借中心官方联系地址位于上海；央行站点刊载的公告明确由该中心受权发布。':
    'The National Interbank Funding Center lists Shanghai as its contact address. The notice carried by the central bank identifies the Center as the authorized issuer.',
  '美国劳工统计局和经济分析局的官方办公地点均在马里兰州苏特兰联邦中心；此处仅表示发布机构所在地。':
    'BLS and BEA list their offices at the Suitland Federal Center in Maryland. This is the publisher location only.',
  '盖瑟斯堡是 NIST 官方列出的主要园区之一；此点仅标发布机构所在地，不代表每篇研究或活动都在当地发生。':
    'Gaithersburg is one of NIST’s official main campuses. This point identifies the publisher, not the site of every study or activity.',
  'MiniMax Group 年报列出上海市徐汇区为总部及中国主要营业地点；此点仅表示发布机构所在地。':
    'MiniMax Group’s annual report lists Xuhui, Shanghai, as its headquarters and main place of business in China. This is the publisher location only.',
};

const facilityEvidencePattern = /^(NASA|ESA) 原文明确提及 (.+?)；坐标为其公开所在地，仅表示被提及的机构\/设施位置，不表示事件影响范围或发生地。$/;
const usgsLocalEvidencePattern = /^USGS 事件坐标（纬度 ([\d.-]+)，经度 ([\d.-]+)）；(深度未提供|震源深度 ([\d.-]+) km)。坐标表示震中位置，不用于判断灾害严重程度。$/;
const usgsPublicEvidencePattern = /^USGS 发布的结构化事件坐标（纬度 ([\d.-]+)，经度 ([\d.-]+)）；仅表示震中位置，不表示灾害严重程度或影响范围。$/;
const eonetEvidencePattern = /^NASA EONET 结构化事件坐标（纬度 ([\d.-]+)，经度 ([\d.-]+)）；类别：(.+?)。坐标表示最新观测点，不用于判断灾害严重程度。$/;
const gdacsEvidencePattern = /^GDACS 全球灾害警报坐标（纬度 ([\d.-]+)，经度 ([\d.-]+)）；事件类型：(.+?)，警报级别：(.+?)。警报由自动模型生成，仅供参考，不替代当地官方通知。$/;
const entityEvidencePattern = /^标题或摘要明确提及「(.+?)」；坐标为其公开总部所在城市（(.+?)），仅表示关联主体所在地，并非事件发生地。$/;

const hazardTranslations: Record<string, string> = {
  野火: 'Wildfire',
  强风暴: 'Severe storm',
  火山: 'Volcano',
  洪涝: 'Flood',
  '海冰／湖冰': 'Sea/lake ice',
  干旱: 'Drought',
  '沙尘／霾': 'Dust & haze',
  滑坡: 'Landslide',
  暴雪: 'Snow',
  极端气温: 'Temperature extremes',
  自然事件: 'Natural event',
  热带气旋: 'Tropical cyclone',
  红色警报: 'Red alert',
  橙色警报: 'Orange alert',
  绿色提示: 'Green notice',
  常规提示: 'General notice',
};

/**
 * Translates known built-in geographic evidence statements into English when `locale === 'en'`.
 * Unknown or custom evidence strings pass through verbatim.
 */
export function placeEvidence(value: string, locale: Locale): string {
  if (locale === 'zh-CN') {
    const publisher = /^User-declared publisher location for (.+); denotes the publisher only, not the event location\.$/.exec(value);
    return publisher ? `用户为「${publisher[1]}」声明的发布机构所在地。` : value;
  }
  const exact = exactPlaceEvidences[value];
  if (exact) return exact;
  const facility = facilityEvidencePattern.exec(value);
  if (facility) {
    return `The ${facility[1]} release explicitly mentions ${placeLabel(facility[2], 'en')}; the coordinates mark its published facility location, indicating only the referenced institution/facility rather than impact area or event site.`;
  }
  const usgsLocal = usgsLocalEvidencePattern.exec(value);
  if (usgsLocal) {
    const depth = usgsLocal[4] ? `focal depth ${usgsLocal[4]} km` : 'depth not provided';
    return `USGS event coordinates (lat ${usgsLocal[1]}, lon ${usgsLocal[2]}); ${depth}. Coordinates indicate the epicenter and do not imply hazard severity.`;
  }
  const usgsPublic = usgsPublicEvidencePattern.exec(value);
  if (usgsPublic) {
    return `Structured USGS event coordinates (lat ${usgsPublic[1]}, lon ${usgsPublic[2]}); indicates the epicenter only and does not imply hazard severity or impact area.`;
  }
  const eonet = eonetEvidencePattern.exec(value);
  if (eonet) {
    const category = hazardTranslations[eonet[3]] ?? eonet[3];
    return `Structured NASA EONET coordinates (lat ${eonet[1]}, lon ${eonet[2]}); category: ${category}. Coordinates indicate the latest observed point and do not imply hazard severity.`;
  }
  const gdacs = gdacsEvidencePattern.exec(value);
  if (gdacs) {
    const type = hazardTranslations[gdacs[3]] ?? gdacs[3];
    const alert = hazardTranslations[gdacs[4]] ?? gdacs[4];
    return `GDACS global alert coordinates (lat ${gdacs[1]}, lon ${gdacs[2]}); type: ${type}, level: ${alert}. Automated model alert for reference only; does not replace local official advisories.`;
  }
  const entity = entityEvidencePattern.exec(value);
  if (entity) {
    return `Title or summary explicitly mentions ${entity[1]}; coordinates mark its published headquarters city (${placeLabel(entity[2], 'en')}), indicating a subject association rather than the event site.`;
  }
  return value;
}

const englishSourceRights: Record<string, string> = {
  '仅收录城市、统计期、主题、公布日期和官方链接，不转载原文、图表或附件。':
    'Index of official city, reference period, topic, publication date, and link only. Does not reproduce article text, charts, or attachments.',
  '仅收录城市、统计期、主题、公布日期和官方链接，不转载原文、图表或附件。来源：深圳市统计局网站；仅供非商业展示。':
    'Index of official city, reference period, topic, publication date, and link only. Source: Shenzhen Statistics Bureau website. Noncommercial display only.',
  '仅索引官方软件名称、版本、公布日期和原文链接；不转载发布说明、图片或徽标。':
    'Index of official software names, versions, publication dates, and links only. No release-note prose, images, or logos.',
  'USGS 地震目录属美国政府公开数据，可复制与再分发；本产品只展示结构化事件元数据并署名 USGS，不据震级推断伤亡、破坏或灾害严重程度。第三方内容除外。':
    'USGS earthquake catalogs are U.S. government public data eligible for copying and redistribution; this product displays structured event metadata attributed to USGS and does not infer casualties, damage, or hazard severity from magnitude. Excludes third-party content.',
  'NASA EONET 地球观测自然事件元数据属美国政府公开数据（CC0）；本产品只展示官方结构化事件元数据并署名 NASA EONET，不据事件类型推断伤亡、损失或灾害严重程度。第三方链接与图像适用各自条款。':
    'NASA EONET natural event metadata is U.S. government public data (CC0); this product displays official structured event metadata attributed to NASA EONET without inferring casualties, loss, or hazard severity. Third-party links and imagery remain subject to their own terms.',
  'GDACS 由联合国与欧盟联合运营，允许在署名 Global Disaster Alert and Coordination System (GDACS) 前提下用于公益与信息展示；警报多由自动模型生成，仅供参考，不替代当地官方应急通知。':
    'GDACS is jointly operated by the UN and EU and permits public-interest display with attribution to Global Disaster Alert and Coordination System (GDACS); alerts are largely model-generated for reference only and do not substitute for official local warnings.',
  '美联储理事会网站内容除特别标注外属公有领域，可复制与分发；本产品只使用新闻稿标题、短描述与链接并注明来源，不改写为美联储立场。第三方材料与引用除外。':
    'Content on the Federal Reserve Board website is in the public domain unless otherwise noted and may be copied and distributed; this product uses only press release titles, short descriptions, and links with attribution, without reframing as Federal Reserve positions. Excludes third-party material and citations.',
  '欧洲央行允许在注明来源的前提下使用网站信息，修改须明确说明；本产品展示新闻稿标题、短描述与链接，中文编辑标题保留原文并标注编辑，不转载署名文章全文。统计与第三方材料适用各自政策。':
    'The European Central Bank permits reuse of website information with attribution and clear notice of modifications; this product displays press release titles, short descriptions, and links, retaining original titles on edited Chinese entries without republishing authored full texts. Statistics and third-party materials remain subject to their respective policies.',
  '日本央行网站与 RSS 内容受日本著作权法保护，允许非商业用途在署名 Bank of Japan 的前提下复制与引用；不得擅自篡改，商业使用及图片转载须事先获得许可。':
    'Bank of Japan website and RSS content is protected under Japanese copyright law and may be reproduced or quoted non-commercially with attribution to the Bank of Japan; unauthorized modification, commercial reuse, and image reproduction require prior permission.',
  '英格兰银行网站与 RSS 内容允许用于个人及非商业内部阅读与展示；商业再分发、改写或使用第三方金融数据须另行取得许可。':
    'Bank of England website and RSS content may be used for personal or internal non-commercial reading and display; commercial redistribution, modification, or reuse of third-party financial data requires separate permission.',
  '澳大利亚储备银行新闻稿正文按 CC BY 4.0 国际许可协议提供，署名 Reserve Bank of Australia 即可共享与使用；徽标、钞票图像及第三方数据除外。':
    'Reserve Bank of Australia media release texts are provided under CC BY 4.0 and may be shared and used with attribution to the Reserve Bank of Australia; logos, banknote images, and third-party data are excluded.',
  '仅索引国家统计局宏观发布的指标、日期与原文链接；引自国家统计局网站（www.stats.gov.cn）。不转载原文、图表或第三方材料。':
    'Index of economic indicators, dates, and official links only. Source: National Bureau of Statistics of China (www.stats.gov.cn). No article text, charts, or third-party content is reproduced.',
  '仅索引人民银行网站刊载的 LPR 公告日期、事项和原文链接。不转载公告正文、行情或历史利率数据库。':
    'Index of LPR notice dates, topics, and official links carried by the People’s Bank of China. No notice text, market quotes, or rate database is reproduced.',
  '美国劳工统计局的政府出版内容通常属公有领域；署名 U.S. Bureau of Labor Statistics。不复制第三方材料、图片或徽标。':
    'BLS government publications are generally in the public domain. Source: U.S. Bureau of Labor Statistics. Excludes third-party materials, images, and logos.',
  '美国经济分析局站点信息除另有注明外属公有领域；署名 U.S. Bureau of Economic Analysis。不转载第三方内容。':
    'BEA website information is in the public domain unless otherwise noted. Source: U.S. Bureau of Economic Analysis. Excludes third-party material.',
  'NIST 未标为版权材料的网站信息可分发；这里只保留标题、日期和原文链接并署名 NIST，不复制图片、标志和第三方内容。':
    'NIST website information not marked as copyrighted may be distributed. Only headlines, dates, and official links are shown, with NIST attribution; no images, logos, or third-party material.',
  'NSF 奖项数据属于公有领域；仅展示奖项编号、项目标题、授予日期及受资助机构元数据，不复制论文或联系方式。':
    'NSF award data is in the public domain. Only award IDs, project titles, award dates, and awardee metadata are shown; no papers or personal contact details.',
  'Qwen3.8 官方仓库采用 Apache-2.0。这里只索引事实性型号、发布日和证据链接，不转载文档文字或模型权重。':
    'The official Qwen3.8 repository uses Apache-2.0. Only factual model IDs, release dates, and evidence links are indexed; no documentation prose or model weights.',
  '仅索引 MiniMax 官方发布记录中的型号、日期及原文链接。不转载产品文案、素材、徽标或权重，不声明开放许可。':
    'Only factual model names, dates, and source links from MiniMax’s official release notes are indexed. No marketing copy, assets, logos, or weights are reproduced; no open license is asserted.',
  'arXiv 明确允许检索、存储、转换与分享描述性元数据（CC0）；本产品仅展示标题、摘要元数据、作者与链接，不镜像 PDF 或源码。论文版权仍属作者，预印本未经同行评审。':
    'arXiv explicitly permits retrieving, storing, transforming, and sharing descriptive metadata (CC0); this product shows only titles, abstract metadata, authors, and links, without mirroring PDFs or source files. Paper copyright remains with the authors, and preprints are not peer-reviewed.',
  'NASA 内容通常不受美国版权保护，使用需注明 NASA 且不得暗示 NASA 背书；本产品仅使用官方内容的标题、短描述与链接，不使用图像或全文。第三方材料与引用除外。':
    'NASA content is generally not subject to U.S. copyright and may be used with attribution without implying NASA endorsement; this product uses only official titles, short descriptions, and links, without images or full text. Excludes third-party material and citations.',
  '欧洲航天局（ESA）RSS 供个人非商业信息订阅阅读；未经 ESA 事先书面授权不得商业利用、大范围再分发或冒充官方背书。本产品仅作本地个人阅读展示标题、短摘要与原文链接。':
    'European Space Agency (ESA) RSS feeds are provided for personal, non-commercial informational reading; commercial exploitation, broad redistribution, or implied endorsement requires prior written authorization from ESA. This local reader displays titles, short summaries, and official links.',
  'Google DeepMind 官方 google-gemma/docs 文档源码以 Apache-2.0 授权。环讯提取发布条目、保留来源短描述并生成中文标题；完整许可证随离线页面提供。仅记录官方文档明确的模型发布，不下载模型、图片或全文；文档许可不等于各模型权重许可，亦不代表 Google 背书。':
    'Official Google DeepMind google-gemma/docs documentation source is licensed under Apache-2.0. Roche Letter extracts release entries, retains short source descriptions, and adds Chinese titles; the full license is bundled with this offline page. Only documented official model releases are listed without downloading weights, images, or full docs; the documentation license does not govern model weight licenses or imply Google endorsement.',
  'USGS 地震目录通常属美国政府公开数据，可复制与再分发并须署名 USGS；本公开候选只保留结构化地震元数据，不据震级推断伤亡、破坏或灾害严重程度。第三方内容除外。':
    'USGS earthquake catalogs are generally U.S. government public data eligible for copying and redistribution with attribution to USGS; this public candidate retains only structured earthquake metadata and does not infer casualties, damage, or hazard severity from magnitude. Excludes third-party content.',
  '美联储理事会网站内容除特别标注外属公有领域，可复制与分发，但须注明理事会为来源；第三方材料、照片、图形及印章/徽标除外。本公开候选只链接官方新闻稿，不转载标题或摘要。':
    'Content on the Federal Reserve Board website is in the public domain unless otherwise noted and may be copied and distributed with attribution to the Board; excludes third-party material, photographs, graphics, and seals/logos. This public candidate links only to official press releases without republishing titles or summaries.',
  '欧洲央行允许在注明来源、保证信息准确并说明修改的前提下免费使用网站信息；含作者署名的文件如工作论文、不定期论文以不同出版物形式再版须事先书面授权。出售含其信息的文件须在付费前及每次访问时告知信息可免费获取。本公开候选只链接官方页面，不构成付费内容或全文再分发授权。':
    'The European Central Bank permits free use of website information with attribution, accuracy, and disclosure of modifications; republishing authored papers such as working or occasional papers requires prior written permission. Paid redistribution requires disclosing prior to payment and on each access that the data is freely available. This public candidate links only to official pages and grants no paid or full-text redistribution rights.',
  'arXiv 允许检索、存储、转换与分享描述性元数据（CC0 1.0）；论文内容版权仍属作者，不得存储或提供 PDF/源码，除非许可允许。本公开候选只保留题录并链接摘要页，不包含论文全文或摘要正文。':
    'arXiv permits retrieving, storing, transforming, and sharing descriptive metadata (CC0 1.0); paper copyright remains with the authors and PDFs/source files may not be stored or served unless permitted by license. This public candidate retains bibliographic records and links to official abstract pages without full text or abstract bodies.',
  'NASA 内容通常不受美国版权保护，可在不暗示 NASA 背书的前提下作事实性使用并注明 NASA；第三方版权材料、徽标、可识别人物及商业/周边用途适用额外条件。本公开候选只链接官方页面，不使用图片、徽标或全文。':
    'NASA content is generally not subject to U.S. copyright and may be used factually with attribution without implying NASA endorsement; third-party materials, logos, identifiable individuals, and commercial or merchandise uses carry additional conditions. This public candidate links only to official pages without images, logos, or full text.',
  'google-gemma/docs 文档源码以 Apache-2.0 授权；本公开候选摘录官方发布条目并生成中文标题，已注明修改并随附许可证。文档许可不等于各模型权重许可，也不表示 Google 或 DeepMind 背书。':
    'The google-gemma/docs documentation source is licensed under Apache-2.0; this public candidate excerpts official release entries with Chinese titles, states modifications, and bundles the license. The documentation license does not equal model weight licenses and does not imply endorsement by Google or DeepMind.',
};

/**
 * Translates known built-in source rights statements into English when `locale === 'en'`.
 * Unknown or custom rights strings pass through verbatim.
 */
export function sourceRights(value: string, locale: Locale): string {
  if (locale === 'zh-CN') return value;
  return englishSourceRights[value] ?? value;
}

export function containsCjk(value: string): boolean {
  return /[\u3400-\u9fff]/.test(value);
}

export function resolveTargetContentLocale(uiLocale: Locale, contentLang: ContentLanguageMode): Locale | null {
  if (contentLang === 'original') return null;
  return contentLang === 'native' ? uiLocale : 'en';
}

export function eventTitle(event: NewsEvent, locale: Locale, contentLang: ContentLanguageMode = 'original'): string {
  const target = resolveTargetContentLocale(locale, contentLang);
  const title = target ? event.i18n?.[target]?.title?.trim() : undefined;
  if (title) return title;
  if ((target ?? locale) === 'zh-CN') return event.title.trim() || event.titleOriginal;
  return event.titleOriginal.trim() || event.title;
}

export function eventSummary(event: NewsEvent, locale: Locale, contentLang: ContentLanguageMode = 'original'): { text: string; mode: NewsEvent['summaryMode']; lang?: string; localized: boolean } {
  const target = resolveTargetContentLocale(locale, contentLang);
  if (target) {
    const text = event.i18n?.[target]?.summary?.trim();
    if (text) return { text, mode: event.i18n?.[target]?.summaryMode ?? 'ai', lang: target, localized: true };
  }
  return {
    text: event.summary,
    mode: event.summaryMode,
    lang: event.summaryMode === 'editorial' || event.summaryMode === 'ai' ? 'zh-CN' : undefined,
    localized: false,
  };
}

export function eventFacts(event: NewsEvent, locale: Locale, contentLang: ContentLanguageMode = 'original'): { items: readonly string[]; lang?: string } {
  const target = resolveTargetContentLocale(locale, contentLang);
  if (target) {
    const items = event.i18n?.[target]?.facts;
    if (items?.length) return { items, lang: target };
  }
  return { items: event.facts };
}

export function detectBrowserLocale(language: string | undefined): Locale {
  if (!language) return 'zh-CN';
  if (/^zh\b/i.test(language)) return 'zh-CN';
  if (/^ja\b/i.test(language)) return 'ja';
  if (/^es\b/i.test(language)) return 'es';
  if (/^de\b/i.test(language)) return 'de';
  return 'en';
}

export function getStoredLocale(): Locale {
  try {
    if (typeof window === 'undefined') return 'zh-CN';
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (stored && (SUPPORTED_LOCALES as readonly string[]).includes(stored)) return stored as Locale;
    const browserLang = typeof navigator !== 'undefined' ? navigator.language || '' : '';
    return detectBrowserLocale(browserLang);
  } catch {
    return 'zh-CN';
  }
}

export function storeLocale(locale: Locale): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Language choice remains usable for this session when storage is unavailable.
  }
}

export function getStoredContentLang(): ContentLanguageMode {
  try {
    if (typeof window !== 'undefined') {
      const stored = window.localStorage.getItem(CONTENT_LANG_STORAGE_KEY);
      return CONTENT_LANGUAGE_MODES.find(mode => mode === stored) ?? 'original';
    }
  } catch {
    // Storage may be restricted for local files or private browsing.
  }
  return 'original';
}

export function storeContentLang(mode: ContentLanguageMode): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(CONTENT_LANG_STORAGE_KEY, mode);
  } catch {
    // Language choice remains usable for this session when storage is unavailable.
  }
}
