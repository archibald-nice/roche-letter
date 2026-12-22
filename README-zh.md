<div align="center">

<img src="docs/images/logo.svg" alt="Roche Letter" width="84" height="84" />

# 洛希来信 · Roche Letter

**本地优先的 3D WebGL2 全球资讯地球仪 —— 有证据才标注、支持自带信源（BYO-Feeds）、零后端、单文件离线 HTML。**

*取名自「洛希极限」（Roche limit）——遥远的全球信号在临界轨道上化作可溯源的星环来信。*

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-e6bc8a?style=flat-square&logo=githubpages&logoColor=0b1518)](https://archibald-nice.github.io/roche-letter/)
[![Pages Deploy](https://img.shields.io/github/actions/workflow/status/archibald-nice/roche-letter/update-pages.yml?style=flat-square&label=Pages%20Build&color=6ea8b3)](https://github.com/archibald-nice/roche-letter/actions/workflows/update-pages.yml)
[![License](https://img.shields.io/badge/License-AGPL--3.0-5c919c?style=flat-square)](LICENSE)
[![Node](https://img.shields.io/badge/Node.js-22.18%2B-3c6e78?style=flat-square&logo=nodedotjs&logoColor=white)](package.json)
[![Bundle](https://img.shields.io/badge/Offline%20Bundle-~2.3%20MiB%20HTML-1e3c44?style=flat-square)](#quick-start)
[![Architecture](https://img.shields.io/badge/Backend-Zero%20%C2%B7%20Local--First-0b1518?style=flat-square)](#architecture)
[![LINUX DO](https://img.shields.io/badge/LINUX%20DO-%E7%A4%BE%E5%8C%BA-ffb003?style=flat-square&labelColor=1c1c1e&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI%2BPGNsaXBQYXRoIGlkPSJjIj48Y2lyY2xlIGN4PSIxNiIgY3k9IjE2IiByPSIxNSIvPjwvY2xpcFBhdGg%2BPGcgY2xpcC1wYXRoPSJ1cmwoI2MpIj48cmVjdCB3aWR0aD0iMzIiIGhlaWdodD0iMTEiIGZpbGw9IiMxYzFjMWUiLz48cmVjdCB5PSIxMSIgd2lkdGg9IjMyIiBoZWlnaHQ9IjEwIiBmaWxsPSIjZmZmIi8%2BPHJlY3QgeT0iMjEiIHdpZHRoPSIzMiIgaGVpZ2h0PSIxMSIgZmlsbD0iI2ZmYjAwMyIvPjwvZz48Y2lyY2xlIGN4PSIxNiIgY3k9IjE2IiByPSIxNC41IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMSIvPjwvc3ZnPg%3D%3D)](https://linux.do/)

<p>
  <a href="README.md">English</a> &nbsp;|&nbsp;
  <strong>简体中文</strong> &nbsp;|&nbsp;
  <a href="docs/i18n/README-ja.md">日本語</a> &nbsp;|&nbsp;
  <a href="docs/i18n/README-es.md">Español</a> &nbsp;|&nbsp;
  <a href="docs/i18n/README-de.md">Deutsch</a>
</p>

<p>
  <a href="https://archibald-nice.github.io/roche-letter/">在线演示</a> &nbsp;·&nbsp;
  <a href="https://archibald-nice.github.io/roche-letter/about/">项目介绍</a> &nbsp;·&nbsp;
  <a href="#highlights">核心亮点</a> &nbsp;·&nbsp;
  <a href="#bring-your-own-feeds">接入你的信源</a> &nbsp;·&nbsp;
  <a href="#deploy-your-own-atlas-in-5-minutes">5 分钟部署</a> &nbsp;·&nbsp;
  <a href="#architecture">架构示意</a>
</p>

</div>

<a href="https://archibald-nice.github.io/roche-letter/">
  <img src="docs/images/hero-globe.png" alt="洛希来信 Roche Letter 3D 地理视角" width="100%" />
</a>

> [!IMPORTANT]
> **不知道，就不猜。** 没有可核查地理坐标依据的事件保留在「全球 / 未定位」，绝不随机钉到首都或城市；严格区分**事件发生地**（`event`）、**发布机构所在地**（`publisher`）与**主体关联地**（`subject`）；只提供日期的来源保留日期精度，绝不伪造具体时刻与时区。

---

<a id="highlights"></a>
## 核心亮点

- **地球为主，列表为辅** — 斜轴 **WebGL2** 粒子地球内置 **242 个 Natural Earth 国家与地区边界**（delta-varint 压缩，整包约 `2.3 MiB` 单文件 HTML）；赤道洛希尘埃环采用球体遮挡弱化透视，南北极轴「入地三分」端点支持点击锁死自转轴，缓解旋转眩晕。
- **地理视角 ↔ 主题空间** — 粒子在真实经纬度地球与四大主题星座（`地球动态`、`经济与政策`、`人工智能`、`太空与科学`）之间平滑形变；顶栏中线「锚定国家」圆球支持一键亮起大圆国界。
- **锁定上下文阅读** — 支持「全部 / 未读 / 已读 / 收藏」四态筛选与 `j`/`k`/`s` 键盘流，切换观察板、筛选或拖转地球时，正在阅读的资讯始终锁定不打断；支持 URL Hash 视图分享与 Markdown 简报导出，每条资讯均明示原文链接、坐标精度与定位依据。
- **默认精细画质** — 地球默认缓慢自转，阅读时自动暂停；也可通过自转按钮单独关闭，让画面静置后停止重绘。「脉动」一键切换画质、场景动效和自转。操作持续卡顿时会切换到轻量画质，可一键恢复精细画质。
- **零安装单文件离线构建** — `npm run build` 将 React 19、Three.js、GLSL 着色器、Natural Earth 国界与已校验快照打包为单个 `dist/index.html`。双击即可从磁盘离线打开，零服务器、零埋点追踪。
- **应用内 5 语种双列「译」浮球** — 顶栏独立「译」浮球清晰分离**界面语言**（简体中文 / English / 日本語 / Español / Deutsch）与**资讯语言**（原语 / 同步界面 / 英语），并配备完整键盘快捷键（`/`、`Esc`、`Tab`、`j`/`k`、`s`）。

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/thematic-space.png" alt="主题空间 3D 粒子形变" width="100%" />
      <p align="center"><strong>02 / 主题空间</strong> — GPU 实时形变为地球、经济、AI 与太空四大主题星座。</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/source-studio.png" alt="BYO-Feeds 私人信源工作台" width="100%" />
      <p align="center"><strong>BYO-Feeds 信源工作台</strong> — 直接接入 RSS、GeoRSS、JSON Feed 1.1、Point GeoJSON 或导入 OPML。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/mobile-reader.png" alt="移动端响应式锁定阅读器" width="68%" />
      <p align="center"><strong>移动端锁定阅读器</strong> — 在窄屏下完整呈现定位依据、精度标签与原始来源归因。</p>
    </td>
    <td width="50%" valign="middle">
      <h3>定制你的私人洛希来信</h3>
      <ul>
        <li>点击顶部 <strong>观星 → 管理</strong> 接入任意开放信源，并分配自定义 <code>#板块标签</code>（在右侧资讯栏实时过滤）。</li>
        <li>通过 <strong>OPML 2.0</strong> 从 Feedly / Inoreader / NetNewsWire 批量导入订阅 — 文件夹名称自动转为板块标签。</li>
        <li>支持在应用内编辑/批量刷新自定义信源，并导出便携式 <code>sources.json</code> 或 <strong>OPML 2.0</strong> 用于 GitHub Pages 自托管。</li>
        <li>桌面端可选运行 <code>npm run companion</code>，提供网页 <code>&lt;link rel="alternate"&gt;</code> 自动嗅探与带 SSRF 防护的本地 CORS 代理。</li>
      </ul>
    </td>
  </tr>
</table>

---

<a id="bring-your-own-feeds"></a>
## 接入你的信源（BYO-Feeds）

> [!TIP]
> **无 CORS 限制的桌面伴侣模式：** 静态托管下可直接订阅开放 CORS 的信源（如 NASA EONET、USGS GeoJSON、Fediverse / GitHub / Cloudflare 博客等）。若要个人阅读无 CORS 响应头的标准 RSS/Atom 站点，在本机运行 `npm run companion` —— 请求会通过 `127.0.0.1` 上带 SSRF 防护的本地伴侣代理中转。

**观星（带环星球图标）**：粘贴公开文章或订阅地址。先查本期快照，未命中时才请求目标网站查找声明的订阅入口。最多三个候选，标明匹配依据，不是可信度评分。选择主题、逗号分隔的标签和刷新间隔。本期已有源从快照开始，其他源需要成功接入。在 **观星 → 管理** 中可手动添加、编辑、暂停（改为手动）、删除信源和导入导出 OPML。

**星际来信**：主动开启后，在本机根据兴趣、收藏和订阅，每天最多推荐一个新源。联网时优先请求匹配的公开扩展源，不发送兴趣档案；离线或不可达时从本期可用源中选择。扩展源只有收录后才会加入地球。追踪页支持立即检查和取消。关键词追踪可独立开启，对比同一来源中的匹配证据，也可以只追事件、不订阅整站。匹配是待核对的线索，不是事实认定，不需要云端画像或外部模型。

静态页面仅在可见且联网时自动刷新。需要关页刷新时，通过 `npm run companion` 提供的 `http://127.0.0.1:5174` 使用。伴侣运行期间在内存中保留任务和最新结果，重开同一浏览器配置同步并比较。停止进程即清空任务池，重启后需重新打开页面注册。不同站点与本地文件的浏览器存储相互独立。

可选的本机兴趣学习：已有本地 Ollama 运行在 `127.0.0.1:11434` 时，启动伴侣前将 `ROCHE_INTEREST_MODEL` 设为已安装的模型名，再到「星际来信」单独勾选授权。只向本地服务提交兴趣主题、收藏标题和订阅标签，模型输出只作推荐线索，不作为事件证据。

### 支持的开放标准

| 格式 / 标准 | 坐标与元数据提取 | 自定义标签 |
| --- | --- | --- |
| **RSS 2.0 / Atom 1.0 / RDF** | 提取标题、摘要、链接、ISO/RFC 日期；支持手动标注机构坐标或归入未定位 | 自定义 `#tags` |
| **GeoRSS**（`<georss:point>`、`<geo:Point>`） | 将源提供的精确事件坐标标注到地球 | 自定义 `#tags` |
| **JSON Feed 1.1** | 官方条目 + 可选 `_geo` 坐标与源自带标签 | 源标签 + 自定义 `#tags` |
| **GeoJSON**（`FeatureCollection`） | 将 `Point` 几何要素直接绘制为地理快讯 | 自定义 `#tags` |
| **NASA EONET v3 & GDACS** | 覆盖全球的自然事件与灾害实时告警 | 内置适配器 |
| **OPML 2.0** | 一键导入/导出嵌套订阅列表 | OPML 文件夹 → `#tag` |

### 运行模式

| 模式 | 启动命令 / 入口 | 数据持久化 | 网络要求 |
| --- | --- | --- | --- |
| **单文件离线版** | 直接打开 `dist/index.html` | 内置快照 + 浏览器 `localStorage` | 浏览快照无需联网；找源、探索和订阅刷新按需联网 |
| **静态托管 / Pages** | 通过 GitHub Actions 部署 `dist/` | 定时 CI 快照 + 浏览器本地 BYO 信源 | 实时 CORS 源需 HTTPS |
| **本地伴侣模式** | `npm run companion` | 本地磁盘 + 浏览器 `localStorage` + 自动嗅探 | 本机 localhost 中继（带 SSRF 防护） |

---

<a id="architecture"></a>
## 架构示意

```mermaid
flowchart LR
  A["官方信源与 BYO-Feeds (RSS / GeoRSS / JSON Feed / GeoJSON / OPML)"] --> B["适配器与自定义解析器 (scripts/adapters.mjs · src/customFeeds.ts)"]
  B --> C{"地理证据与日期精度纪律"}
  C -->|"已核实地点"| D["单文件快照 + 压缩 Natural Earth 国界 (dist/index.html)"]
  C -->|"无依据"| E["全球 / 未定位集合"]
  B -->|"浏览器存储"| F["个人 #板块标签与本地伴侣代理 (scripts/companion.mjs)"]
  D --> G["WebGL2 粒子地球与锁定阅读器 (Three.js + React 19)"]
  E --> G
  F --> G
```

---

<a id="quick-start"></a>
## 快速开始

需要 **Node.js 22.18+** 与支持 **WebGL2** 的浏览器。

```sh
npm ci --ignore-scripts
npm run build
# 直接从磁盘双击打开 dist/index.html —— 无需启动任何服务器。

# 或启动本地伴侣服务，用于无 CORS 限制的信源嗅探与实时订阅：
npm run companion
```

校验命令：

```sh
npm run typecheck
npm test
```

---

<a id="deploy-your-own-atlas-in-5-minutes"></a>
## 5 分钟部署你自己的洛希来信

1. 在 GitHub 点击 **Use this template**（或 Fork 本仓库）。
2. 自定义 [`scripts/sources.json`](scripts/sources.json)，或以 [`presets/public-demo.sources.json`](presets/public-demo.sources.json)（可公开再分发的默认目录）为起点；[`presets/personal-global.sources.json`](presets/personal-global.sources.json) 仅用于个人本地阅读，请勿公开部署。
3. 在仓库开启 **Settings → Pages → Build and deployment → GitHub Actions**。
4. [`update-pages.yml`](.github/workflows/update-pages.yml) 会自动执行类型检查与测试、后台定时刷新快照（实际新鲜度以页面显示的最近成功采集时间为准；上游失败时自动保留上一份有效快照并在 CI 中发出 warning），并将 `dist/index.html` 与 [`llms.txt`](llms.txt) 发布到你的 GitHub Pages 地址。

只有洛希来信官方 Pages 演示版显示云端候补入口。下载的离线版、默认 `npm run build` 产物以及使用默认 Pages 工作流的 Fork 均不显示。官方工作流使用 `--official-demo`，从 GitHub Actions 配置读取 Web3Forms 公开表单标识。分发离线版请使用默认构建，不要使用演示站的 HTML。参见 [Web3Forms 隐私政策](https://web3forms.com/privacy)。

### 可选 AI 简报与多语翻译

构建时 LLM 增强默认以 `LLM_MODE=backfill` 模式运行：仅对**缺少正文的增量元数据条目**补齐简洁的单语（默认 `zh-CN`）事实简介，已有原文摘要的信源不调用 API；如需多语种翻译，可设为 `LLM_MODE=translate`（搭配 `LLM_LOCALES=zh-CN,en` 或 `all` 覆盖全部五语）。内置防过量扣费保护：默认跳过结构化灾害源（`usgs,eonet,gdacs`，设 `LLM_SKIP_SOURCES=none` 可恢复）、自动关闭 DeepSeek 思考模式（`LLM_THINKING=auto`）、限制单条 `max_tokens` 并对失败条目做 24 小时负缓存冷却；普通代码 `push` 默认只读已有缓存（`--cache-only`）零新增扣费。在语言菜单中，选 **原语** 查看默认资讯文本，选 **同步界面** 跟随界面语言，或选 **英语** 优先显示英文；译文缺失时回退到默认文本。

- **GitHub Actions** — 在 **Settings → Secrets and variables → Actions** 中，将 `LLM_API_KEY` 添加为仓库 Secret，将 `LLM_BASE_URL`、`LLM_MODEL`、`LLM_MAX_ITEMS` 等（以及可选的 `LLM_MODE`、`LLM_LOCALES`、`LLM_ENABLED=false` 暂停调用、`LLM_SKIP_SOURCES`、`LLM_THINKING`、`LLM_MAX_TOKENS`）设为仓库 Variables。`actions/cache` 恢复已有译文，未配置密钥或处于暂停状态时，脚本正常退出，构建继续。
- **本地 CLI** — 执行 `cp .env.example .env.local`，在 `.env.local` 中填写 `LLM_API_KEY` 和供应商配置。在 `npm run build` 前运行 `npm run enrich:llm`，即可将译文打包进快照。

---

## 开源协议与边界

- **代码协议：** 第一方源代码采用 [**AGPL-3.0**](LICENSE) 开源许可。
- **地图几何：** 内置国家与海岸线边界数据源自 [**Natural Earth**](THIRD_PARTY_NOTICES.txt)（Public Domain）。
- **内容版权：** 各资讯的标题、摘要与链接仍受原发布机构条款约束；公开再分发第三方信源前，请务必先阅读 [`docs/PUBLICATION.md`](docs/PUBLICATION.md)。

## 社区致谢

- 感谢 [LINUX DO 社区](https://linux.do/) 提供的开源交流与反馈平台。
