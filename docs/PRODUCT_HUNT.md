# Roche Letter · 洛希来信 · `v0.3.1` Multi-Platform Launch Pack

> Aligned launch channels: **Wave 1 (`LinuxDO` + `X` + `Telegram Tech Channels`) → Wave 2 (`Product Hunt`)**.  
> Repository: `archibald-nice/roche-letter` · Live Demo: `https://archibald-nice.github.io/roche-letter/` · License: `Apache-2.0`

---

## 1. GitHub `v0.3.1` Release Notes Draft (EN + ZH)

### English

**Roche Letter `v0.3.1`** packs a tilted 3D WebGL2 Earth, an equatorial Roche dust ring with behind-globe analytical occlusion, an anti-vertigo lockable polar axis, a revamped BYO-Feeds Source Studio, and hardened single-file offline distribution (`~2.3 MiB` `dist/index.html`) with zero runtime backend.

#### Highlights in `v0.3.0` → `v0.3.1`
- **3D Orbit & Polar Axis Interaction**: Planetary axial tilt (`-0.32 rad`), analytical ray–sphere occlusion along the Roche dust ring and subsurface polar axis stems, and click/drag polar tips to lock rotation around the tilted North–South axis.
- **Calm Topbar Navigation & 5-Locale Switcher**: Divider-centered **Anchor Country** orb on desktop, dual-column **Translate** orb separating UI locale (`en`, `zh-CN`, `ja`, `es`, `de`) from dispatch language (`Original / Match UI / English`), and topbar **Cloud Waitlist** satellite.
- **Locked Reading & Status Filters**: Added **All / Unread / Read / Starred** views (`s` to star, `j`/`k` to step), preserved open reader while dragging/filtering, shareable URL hash state, and Markdown brief export.
- **Source Studio & OPML 2.0 Overhaul**: Folder-tabbed studio (`Add Feed / Import OPML / Export Bundle`) paired with a persistent right-side feed manager, 4-way concurrent OPML validation with 0ms LAN detection and `!` failure badges, plus XXE/SSRF/redirect hardening in both OPML parsing and `npm run companion`.
- **Cost-Controlled Build Pipeline**: Twice-daily GitHub Pages refresh (`13:23` & `22:23 UTC`), `LLM_MODE=backfill` vs `translate` separation, structured hazard-feed skip (`usgs,eonet,gdacs`), DeepSeek thinking auto-disable, and `--cache-only` code-push builds.

### 简体中文

**洛希来信（Roche Letter）`v0.3.1`** 带来斜轴 3D WebGL2 地球、球体背侧遮挡弱化的赤道洛希尘埃环、防晕可锁定「入地三分」南北极轴、书签页重构后的 BYO-Feeds 信源工作台，以及零运行后端、开箱双击可用的单文件离线产物（`dist/index.html` 约 `2.3 MiB`）。

#### `v0.3.0` → `v0.3.1` 核心更新
- **3D 轨道与极轴立体交互**：恢复行星斜轴倾角（`-0.32 rad`），通过解析球体遮挡弱化背面环带并让南北极轴中间 80% 隐于球内、仅极点入地消隐；轻触或拖拽极点可锁定绕斜轴自转以缓解旋转眩晕。
- **克制顶栏与双列「译」浮球**：桌面端顶栏中线悬浮「锚定国家」圆球，独立「译」浮球分列展示**界面语言**（简中/英/日/西/德）与**资讯语言**（原语/同步界面/英语），「云端候补」小卫星收拢至顶栏。
- **锁定阅读与完整阅读态**：新增「全部 / 未读 / 已读 / 收藏」筛选栏与 `j`/`k`/`s` 键盘流，拖转地球或切板块不打断当前阅读。
- **信源工作台与安全加固**：三栏书签切换搭配常驻右侧自定义信源管理面板，支持 OPML 2.0 4 路并发校验、0ms 局域网检测与逐源红色 `!` 报错，并在浏览器端与 `npm run companion` 补齐防 XXE、逐跳重定向 SSRF 检查与流式体量熔断。

---

## 2. Wave 1 · LinuxDO 首发长帖草稿（中文社区 · 开源 + 自部署切入）

- **建议版块**：`开发调优` / `搞七捻三` / `开源分享`（以实际发帖版规为准）
- **标题备选**：
  - `[开源自荐] 我把 WebGL2 粒子地球、242 国国界、RSS/OPML 阅读器打包进了一个 2.3MB 单文件离线 HTML —— 洛希来信 v0.3.1`
  - `[开源项目] 厌倦了 AI 瞎猜地理坐标的资讯地图？我做了个本地优先 3D 全球订阅台：零后端、可导入 OPML、5 分钟 GitHub Pages 白嫖自部署`
- **正文结构**：
  1. **痛点开场（3 句话）**：市面上的全球资讯大屏要么拿大模型对着标题瞎猜首都经纬度，要么把你的 RSS 锁在闭源 SaaS 后台里。我想要一个**干净、可核查、能离线跑在自己手里的空间资讯台**。
  2. **核心特点（克制真实，不吹虚的）**：
     - **不知道就不猜**：有真实现场坐标的灾害/事件（USGS/EONET/GDACS/GeoRSS）落到地表亮柱，只标出发布总部或正文提及的严格区分 `event / publisher / subject`，没证据的乖乖放在赤道洛希外环（冷灰菱形流光标记），不乱钉首都。
     - **纯单文件离线 HTML（~2.3 MiB）**：React 19 + Three.js + delta-varint 压缩 Natural Earth 242 国国界打包成单个 `dist/index.html`，双击即开，零运行时后端、零追踪。
     - **自带信源（BYO-Feeds）**：点击顶栏 `+` 接入 RSS / Atom / GeoRSS / JSON Feed 1.1 / Point GeoJSON，支持从 Feedly / Inoreader / Follow / FreshRSS 导入导出 **OPML 2.0**；**针对内网自建 RSSHub（如 `http://192.168.x.x:1200`）或无 CORS 源，项目自带 `npm run companion` 本地 SSRF 隔离中继**（这点对 LinuxDO 自建玩家最香）。
     - **防晕与阅读流**：3D 斜轴地球可点击南北极点锁死自转轴防眩晕；拖球切视图不关右侧阅读器；支持 `已读 / 未读 / 收藏`、`j/k/s` 快捷键和 `#hash` 分享链接。
  3. **5 分钟免费自部署（Template Repo）**：直接 `Use this template` 到自己 GitHub，开 Pages Actions（默认每 12 小时刷新一次，失败自动回退保留上一份有效快照，还带可选 LLM 成本熔断开关）。
  4. **诚实求拍砖 + Waitlist**：欢迎丢过来你最奇葩的 OPML / 内网源报错、或者说说你希望先加什么能力；如果以后懒得配本地 Companion 想用云端多设备同步，右上角小卫星可留邮箱（不打算收费之前先纯开源验证需求）。
- **配图/媒体**：优先挂 25s MP4/GIF 动图 + `docs/images/hero-globe.png` & `docs/images/source-studio.png`。

---

## 3. Wave 1 · X (Twitter) 发布文案（中英双版本，配 25–30s 演示视频）

### 英文主推（Build in Public / Engineering Craft，适合配视频发 Thread 首条）
> Packed a tilted WebGL2 particle Earth, 242 Natural Earth country borders (delta-varint compressed), a locked reader, and an OPML 2.0 RSS studio into a **single ~2.3 MiB offline `index.html`**.
>
> No backend. No tracking. Zero AI-guessed coordinates — unlocated dispatches orbit along an equatorial Roche dust ring instead of getting pinned to random capitals.
>
> Apache-2.0 open source + 5-min GitHub Pages template 👇
> Live: https://archibald-nice.github.io/roche-letter/
> Code: https://github.com/archibald-nice/roche-letter

### 中文补充（面向中文独立开发与 RSS 圈）
> 花两周打磨完「洛希来信 Roche Letter」v0.3.1，开源上线：
> 一个把 Three.js WebGL2 地球、242 国边界和 RSS / GeoRSS / OPML 订阅塞进 **单个 2.3MB 离线 HTML** 的空间资讯阅读台。
>
> 三个克制设计：
> - 有证据才落点，没坐标就乖乖漂在赤道洛希带外环，绝不乱猜首都
> - 轻点极轴「入地三分」端点即可锁定斜轴自转，告别拖屏眩晕
> - 支持 OPML 批量导入 & 本地 Companion 中继自建 RSSHub，5 分钟用 GitHub Pages 免费拥有自己的实例
>
> 在线体验 & 源码 👇

---

## 4. Wave 1 · Telegram 技术推广频道投放沟通模板与避坑清单

### 私信频道主询价模板（中文 / 英文通用结构）
> 你好，我是独立开发者 Archie，刚开源了一个零后端单文件 3D 全球开源资讯阅读台 **Roche Letter（洛希来信）**（Apache-2.0，可直接在线双击体验 + 支持导入 OPML / GitHub Pages 5 分钟自部署）。
> 想咨询贵频道的技术开源推荐/推广排期与报价：
> 1. 支持哪种展示形态（带演示动图/视频的图文帖 vs 纯文案）？是否保留 GitHub 仓库直链与在线 Demo 链接？
> 2. 过往类似「开源前端工具 / RSS / 效率应用」的平均真实曝光、点击跳转（Link Clicks）区间是多少？能否看近期非敏感推广条目的互动截图？
> 3. 如果单条试水效果不错，是否方便走带 `?utm_source=tg&utm_campaign=...` 统计链以便我评估转化？

### Telegram 付费推流红线 Checklist（下单前必核）
1. **单渠道试水预算封印**：先挑 **1–2 个口碑清晰、评论/转发区有真实人类讨论** 的技术频道各试投 1 条低客单价广告，切忌一上来买打包套餐。
2. **机器人刷量识别**：观察频道近期 10 条帖子「浏览量 vs Emoji 反应 vs 转发数」比例是否自然；全篇零反应但浏览量整千整万、或半夜秒涨固定数字的直接 Pass。
3. **必备可观测归因**：发出去的 Demo URL 统一带 UTM 或短链（例如 `https://archibald-nice.github.io/roche-letter/?utm_source=tg&utm_medium=channel_name`），用 GitHub 流量面板（`Insights → Traffic`）的 Referring sites + Waitlist 填写增长直接算真实 CAC，不看频道主自报展示量。

---

## 5. Wave 2 · Product Hunt Listing Copy (`v0.3.1`)

- **Name:** `Roche Letter`
- **Tagline (57 chars):** `Local-first 3D globe for your own RSS, GeoRSS & OPML feeds`
- **Alternative Tagline (55 chars):** `Turn your RSS & OPML feeds into an offline 3D WebGL globe`
- **Topics:** `Open Source`, `Developer Tools`, `News`, `Productivity`, `Data Visualization`
- **Short Description (247 chars):**
  > A local-first WebGL2 particle globe and thematic space for your own feeds. Connect RSS, Atom, GeoRSS, JSON Feed, Point GeoJSON, or import OPML 2.0. Evidence-based geo pinning (no AI guessing), locked reading state, and single-file offline HTML.

### Maker's First Comment (English)

> Hey Product Hunt! 👋
>
> Most "global news maps" either hallucinate city coordinates from headlines with an LLM, blur official releases with social noise, or trap your feeds inside a closed SaaS subscription.
>
> **Roche Letter (`v0.3.1`)** goes the opposite way:
>
> 1. **When uncertain, do not guess.** Events without verifiable coordinates stay orbiting along an equatorial Roche dust ring instead of getting pinned to random capitals. Publisher headquarters (`publisher`), facility mentions (`subject`), and verified incident sites (`event`, e.g., USGS, NASA EONET, GDACS) are strictly separated.
> 2. **Spatial calm & polar axis lock.** Switch smoothly between the tilted 3D geographic globe and 4 thematic clusters — drag freely or click the North/South pole tips to lock rotation along the Earth's spin axis without motion vertigo. Dragging, filtering, or switching boards never dismisses what you're reading.
> 3. **Bring Your Own Feeds (OPML 2.0 + Local Companion).** Click `+` to connect RSS/Atom, GeoRSS, JSON Feed 1.1, or Point GeoJSON, bulk-import/export OPML 2.0 with concurrent validation, or run `npm run companion` locally for SSRF-guarded feed sniffing on non-CORS sites.
> 4. **Zero-backend single-file distribution.** Run `npm run build` and get a self-contained ~2.3 MiB `dist/index.html` bundling React 19, Three.js, GLSL shaders, 242 packed Natural Earth country outlines, 5 UI languages (`EN / 中文 / 日本語 / ES / DE`), and your verified snapshot — double-click it offline anywhere.
> 5. **Deploy your own instance in 5 minutes.** Click *Use this template* on GitHub and Actions refreshes your snapshot twice daily to GitHub Pages with built-in fallback retention and optional cost-guarded LLM enrichment.
>
> Apache-2.0 open source — I'd love your feedback on what open standards, presets, or sync capabilities (`v0.4.0` Cloud Waitlist is open via the topbar satellite!) matter most to you!

---

## 6. Gallery & 25–30s Demo Video Storyboard (`v0.3.1`)

1. **Cover Video / GIF (25–30s)**:
   - `0:00–0:05`: Tilted 3D globe + faint equatorial Roche dust ring + whisper-faint subsurface polar tips; smooth mouse drag across continents.
   - `0:05–0:11`: Click **Anchor Country** orb on topbar divider → pick `Japan` → golden great-circle border outline lights up; click polar tip to lock/unlock spin axis.
   - `0:11–0:18`: Click a globe spire / orbiting diamond to open the **Locked Reader** (`s` to star, `j` to step), then toggle **Globe ↔ Themes** to show particle morph while keeping the dispatch open.
   - `0:18–0:26`: Click `+` (**Source Studio**) → briefly sweep tabs (`Add Feed / Import OPML`) showing the persistent custom deck; close and open **Translate** dual-column orb (`UI Locale` + `Dispatch Language`).
2. **Gallery Images (`docs/images/`)**:
   - `hero-globe.png` (`1440×860`): Desktop 3D tilted globe with anchored golden border outline, Roche dust ring, and clean topbar.
   - `thematic-space.png` (`1440×860`): 4-cluster Thematic Space particle morph alongside the locked Reader drawer.
   - `source-studio.png` (`1440×860`): Folder-tabbed BYO-Feeds Source Studio & right-side custom deck.
   - `mobile-reader.png` (`780×1688` @2x): Mobile responsive locked reader sheet.
