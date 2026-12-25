# ADR-0001: 单容器 Docker 自托管与 SQLite 轻量后端架构

- **状态**：Accepted · Phase 1 已实现并验证（待本地 Docker daemon 启动后补跑镜像构建实测）
- **日期**：2026-12-25
- **决策范围**：自托管部署形态、数据持久化、访问保护、初始信源策略与前端双模式兼容

---

## 1. 背景与问题

当前 `roche-letter`（洛希来信）采用「构建期抓取 + 单文件离线 HTML (`dist/index.html`) + 可选本机伴侣进程 (`scripts/companion.mjs`)」架构，适合零成本静态分发和离线阅读。

当项目用于个人多设备日常阅读（NAS / VPS 长期运行）或提供给开源用户通过 Docker 一键自部署时，现有架构存在四处硬边界：

1. **状态无法跨设备同步**：已读、收藏（`src/readingState.ts`）、新到已阅基线（`src/arrivalState.ts`）、关注与来信（`src/letters.ts`）以及自定义信源配置全部保存在各自浏览器的 `localStorage` 中，只能手工导入/导出 JSON。
2. **历史条目无法沉淀**：静态快照受单文件体积与上限约束（`MAX_SNAPSHOT_EVENTS = 1500`），每次构建期刷新仅保留近期窗口，早期来信无法留存与回溯。
3. **浏览器侧抓源受限**：自定义 RSS / Atom / JSON Feed 直接在浏览器拉取会频繁遭遇 CORS 拦截，需要服务端代理。
4. **现有伴侣进程不支持容器化与反代**：
   - `scripts/companion.mjs` 硬编码监听 `127.0.0.1`，容器内无法被宿主机映射访问；
   - `Host` 与 `Origin` 校验写死为 `http://127.0.0.1:<port>`，挂局域网 IP 或反向代理域名会直接返回 `403`；
   - `src/App.tsx` 仅在 `location.hostname === '127.0.0.1'` 时探测伴侣接口，部署到其他地址后不会启用后端能力。

---

## 2. 核心决策

### 决策 1：采用单容器 Node 22 + 内置 `node:sqlite`（形态 2）

- **不引入独立数据库容器，不新增第三方数据库驱动依赖**。项目已要求 `node >= 22.18.0`，直接使用 Node 原生内置的 `node:sqlite`（`DatabaseSync`，开启 `WAL` 模式），全部状态与历史数据落盘在挂载卷 `/data/roche.db`。
- 在现有 `scripts/companion.mjs` 的安全抓取与代理能力上演进出统一自托管服务，使一条 `docker compose up -d` 即可完成完整部署，备份/迁移只需拷贝 `/data/roche.db`。

### 决策 2：同一套前端，双模式自适应（零破坏保留离线单文件版）

- **离线 / 静态托管模式**（`file://` 或无后端静态站点如 GitHub Pages）：
  - `file://` 下不发任何网络探测请求；
  - `http(s)://` 下若 `/api/health` 不可达或非自托管模式，静默回退至构建期内嵌快照 + `localStorage`，现有离线单文件特性和发版流程 100% 不受影响。
- **Docker 自托管模式**（同源 `/api/health` 返回 `mode: "selfhost"`）：
  - 启动后从 `/api/snapshot` 拉取服务端最新快照覆盖构建期静态数据；
  - 从 `/api/state` 拉取个人状态并与本地状态合并，后续变更防抖写回服务端；
  - 自定义信源的发现、测试、保存与定时抓取统一走服务端。

### 决策 3：可选单人访问保护（`ROCHE_USERNAME` + `ROCHE_PASSWORD` + 30 天滑动会话）

- **未设置 `ROCHE_PASSWORD`**：免登录直接进入，适合局域网、家庭 NAS 或 Tailscale 私有网络单人自用。若服务绑定了非环回地址（如 `0.0.0.0`）且未设置密码，启动日志必须输出明确的安全提示。
- **设置了 `ROCHE_PASSWORD`**：
  - 搭配可选 `ROCHE_USERNAME`（未填写时默认 `admin`），界面在未登录时弹出标准用户名+密码登录表单（支持浏览器与密码管理器自动填充），不需要在 Caddy / Nginx 外层叠加 Basic Auth；
  - 用户名与密码校验均使用恒定时间比对（`crypto.timingSafeEqual`），通过后签发 30 天 `HttpOnly; SameSite=Lax` 会话 Cookie（HTTPS / 反代 `X-Forwarded-Proto: https` 下附带 `Secure`）；
  - **滑动过期（Sliding Expiration）**：任意有效访问若距上次签发已满 24 小时，服务端自动下发新 Cookie 将有效期重新延长至 30 天（连续 30 天无访问才需重登）；
  - **改密自动作废旧会话**：会话签名密钥由 SQLite 持久化随机密钥与当前 `username + password` 哈希共同派生——普通容器重启不掉登录，但一旦修改 `ROCHE_PASSWORD` 或 `ROCHE_USERNAME` 并重启，全部旧会话立即失效；
  - 所有写接口、状态接口与外链抓取代理接口（`/api/state`、`/api/sources`、`/api/refresh`、`/api/atlas-companion/*`）均强制鉴权，防止公网暴露后被陌生人篡改订阅或滥用抓取代理。
- **保留全部既有安全边界**：继续执行 `isBlockedIp`（禁止私网/环回/链路本地 IP）、HTTPS 默认端口校验、重定向次数与响应体积上限、超时中断，以及基于 `ROCHE_ALLOWED_ORIGINS` 的 `Origin` 校验。

### 决策 4：首次启动空库，不预置公开 Demo 信源

- 容器首次初始化空库时，**不自动导入** `presets/public-demo.sources.json`，保持 `0` 信源、`0` 来信的干净起点，全部由用户在界面中手动添加信源或导入 OPML。
- 同时保留可选的自动化入口：若用户显式通过环境变量 `ROCHE_BOOTSTRAP_CATALOG` 指定了挂载清单路径（例如自己的 `sources.json`），仅在首次空库初始化时导入一次。
- **空态体验要求**：自托管空库打开时，界面不能报错或卡死；首页与右侧栏需给出清晰的空态引导，一键直达「信源管理 / 添加订阅 / 导入 OPML」。

---

## 3. 系统架构与接口设计

### 3.1 运行拓扑

```text
docker compose up -d
└─ roche-letter (node:22-slim, 非 root 用户)
   ├─ HTTP Server (HOST=0.0.0.0, PORT=5174)
   │   ├─ GET  /                          托管构建产物 dist/index.html
   │   ├─ GET  /api/health                运行模式、版本、鉴权状态、最近刷新时间、信源数
   │   ├─ POST /api/auth/login            密码登录，下发 HttpOnly 会话 Cookie
   │   ├─ POST /api/auth/logout           注销会话
   │   ├─ GET  /api/snapshot              获取当前窗口快照（兼容 validateSnapshot 契约）
   │   ├─ GET  /api/sources               获取已配置信源及各自健康状态
   │   ├─ POST /api/sources               新增单个信源或批量导入（含 OPML 解析结果）
   │   ├─ PATCH/DELETE /api/sources/:id   启用/停用、调整周期、编辑标签或删除信源
   │   ├─ POST /api/refresh               手动触发全量或单源刷新
   │   ├─ GET/PUT /api/state              读取/同步跨设备个人状态（含乐观锁与合并）
   │   └─ POST /api/atlas-companion/*     兼容现有 discover / fetch / schedule / interests
   ├─ Background Scheduler（容器内常驻）
   │   ├─ 按各信源 refresh_minutes 调度抓取（复用 scripts/adapters.mjs 解析与限流并发）
   │   └─ 若配置 LLM_API_KEY，仅对新增未增强条目增量执行翻译/摘要（复用 scripts/enrich-llm.mjs）
   └─ /data/roche.db（SQLite WAL）
```

### 3.2 SQLite 数据模型（`/data/roche.db`）

启用 `PRAGMA journal_mode = WAL;`、`PRAGMA foreign_keys = ON;`、`PRAGMA busy_timeout = 5000;`，并维护 `schema_migrations` 版本表以便后续平滑升级。

1. **`sources`（信源配置与采集状态）**
   - `id TEXT PRIMARY KEY`
   - `name TEXT NOT NULL`
   - `url TEXT NOT NULL UNIQUE`
   - `config_json TEXT NOT NULL`（完整 `CustomSourceConfig` / 解析配置：format、theme、tags、maxEvents、publisherLocation、watchOnly 等）
   - `enabled INTEGER NOT NULL DEFAULT 1`
   - `refresh_minutes INTEGER NOT NULL DEFAULT 60`
   - `status TEXT NOT NULL DEFAULT 'idle'`（`idle` | `ok` | `error`）
   - `last_fetched_at TEXT`
   - `last_attempted_at TEXT`
   - `last_error TEXT`
   - `item_count INTEGER NOT NULL DEFAULT 0`
   - `created_at TEXT NOT NULL`
   - `updated_at TEXT NOT NULL`

2. **`items`（去重归档的来信主表）**
   - `id TEXT PRIMARY KEY`
   - `source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE`
   - `canonical_url TEXT`
   - `theme TEXT NOT NULL`
   - `published_at TEXT NOT NULL`
   - `fetched_at TEXT NOT NULL`
   - `title TEXT NOT NULL`
   - `title_original TEXT NOT NULL`
   - `summary TEXT NOT NULL`
   - `payload_json TEXT NOT NULL`（完整 `NewsEvent` JSON，保证与前端渲染结构零转换损耗）
   - `llm_enriched_at TEXT`
   - 索引：`idx_items_published (published_at DESC)`、`idx_items_source_pub (source_id, published_at DESC)`、`idx_items_unenriched (llm_enriched_at)`。
   - **刷新语义**：采集成功时按 `id` 做 `UPSERT`（保留既有 `llm_enriched_at` 与已生成的多语字段，避免重复消耗 LLM Token）；单源采集失败时**绝不清空旧条目**，仅更新 `sources.status = 'error'` 与 `last_error`。

3. **`user_state`（跨设备个人状态）**
   - `key TEXT PRIMARY KEY`（固定模块：`reading`、`arrivals`、`letters`、`prefs`）
   - `version INTEGER NOT NULL DEFAULT 1`
   - `data_json TEXT NOT NULL`
   - `updated_at TEXT NOT NULL`
   - **并发合并策略**：
     - 每次 `PUT /api/state` 携带客户端当前 `baseVersion`；
     - 若版本匹配则直接写入并递增 `version`；
     - 若发生多端并发冲突（`409` 或服务端自动合并返回最新文档）：
       - `reading.readIds`、`reading.starredIds`、`arrivals.seenIds` 采用**去重并集合并**（按最近操作截断到上限），确保电脑和手机不会互相冲掉已读、收藏与「本批已阅」；
       - `letters.watches`、`prefs` 等结构化配置以最新更新时间合并，并把合并后的最新 `version` 和内容回传前端。

4. **`refresh_runs`（刷新与增强运行日志）**
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `trigger TEXT NOT NULL`（`schedule` | `manual` | `bootstrap`）
   - `started_at TEXT NOT NULL`
   - `finished_at TEXT`
   - `ok_count INTEGER NOT NULL DEFAULT 0`
   - `fail_count INTEGER NOT NULL DEFAULT 0`
   - `new_items INTEGER NOT NULL DEFAULT 0`
   - `enriched_items INTEGER NOT NULL DEFAULT 0`
   - `summary_json TEXT`
   - 定期清理策略：仅保留最近 200 条运行记录，避免日志表无限增长。

### 3.3 快照组装与边界兼容

- `GET /api/snapshot` 默认按时间倒序读取最近活跃窗口（默认上限不超过 `MAX_SNAPSHOT_EVENTS = 1500`，兼容 `src/domain.ts` 既有 `validateSnapshot` 校验），拼装为标准 `Snapshot` JSON 返回；
- `sources` 列表为空时返回合法空快照 `{ schemaVersion: 1, generatedAt, sources: [], events: [] }`（需同步核对 `validateSnapshot` 对空数组快照的放行规则，确保空库模式一次通过校验）。

---

## 4. Docker 交付物与环境变量

实现阶段将新增以下 3 个文件（不污染现有离线构建产物）：

- `Dockerfile`：多阶段构建（构建阶段 `node:22-slim` 运行 `npm ci --ignore-scripts && npm run build -- --empty-snapshot`，剔除自托管不需要的 Demo 快照；运行阶段复制 `dist/`、`scripts/`、必要源码模块与生产依赖，以非 root `node` 用户启动，配置 `/api/health` 的 `HEALTHCHECK`）。
- 服务端交付优化：未登录访问 `/` 直接下发 `< 4 KB` 独立登录页（`Cache-Control: no-store, private`）；已登录访问 `/` 使用内存预压缩（Brotli / Gzip）+ `ETag` / `304`（`Cache-Control: private, no-cache`, `Vary: Accept-Encoding, Cookie`）。反向代理不应覆写 `/` 的缓存头。
- `docker-compose.yml`：开箱即用编排示例，映射 `5174:5174` 并挂载 `./data:/data`。
- `.dockerignore`：严格排除 `.git/`、`local/`、`docs/private/`、`releases/`、`.cache/`、`verification/`、`*.local.*`、`.env*` 等目录与私密文件。

### 核心环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `0.0.0.0`（容器内） / `127.0.0.1`（本地 `npm run companion`） | 监听地址 |
| `PORT` | `5174` | HTTP 服务端口 |
| `ROCHE_DATA_DIR` | `/data` | SQLite 数据库存放目录（落盘 `roche.db`） |
| `ROCHE_PASSWORD` | 空（关闭鉴权） | 可选单人访问密码；设置后启用 Cookie 会话登录保护 |
| `ROCHE_ALLOWED_ORIGINS` | 同源自动允许 | 逗号分隔的允许 Origin 列表（反代域名场景显式声明） |
| `ROCHE_BOOTSTRAP_CATALOG` | 空（空库启动） | 可选：首次空库时导入的自定义 `sources.json` 路径 |
| `ROCHE_REFRESH_TICK_SEC` | `30` | 后台调度轮询检查间隔（秒） |
| `LLM_ENABLED` / `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL` | 沿用现有 `enrich-llm.mjs` 变量 | 可选：开启后对新入库条目自动做增量翻译与摘要 |

---

## 5. 取舍与非目标（Non-Goals）

### 收益

- **极简运维**：单容器、零外部数据库、零新增 npm 依赖，NAS / 树莓派 / 1C1G VPS 均可长期运行。
- **版权边界清晰**：容器空库启动，所有订阅均由自托管用户自行添加或通过 OPML 导入，不在镜像中打包第三方受限内容。
- **双轨零冲突**：GitHub Pages 公开演示和本地离线 `dist/index.html` 保持原样，维护成本低。

### 明确不做（本次范围之外）

- 不做多用户注册、权限隔离与多租户 SaaS（属于形态 3，未来另立 ADR）。
- 不引入 PostgreSQL / Redis / 独立消息队列容器。
- 不替用户持久化或代理需要登录 Cookie 的私有付费墙站点。

---

## 6. 分阶段实施与验收计划

### Phase 1（自托管完整版 MVP）

1. **存储层**：新增 `scripts/server/db.mjs`（基于 `node:sqlite`，包含建表、迁移、信源 CRUD、条目 upsert、状态读写与并集合并、刷新日志）。
2. **服务与鉴权层**：新增 `scripts/server/index.mjs`（并复用 `scripts/companion.mjs` 的 SSRF/抓取/解析逻辑），补齐 `ROCHE_PASSWORD` 会话鉴权、`/api/*` 路由与后台定时抓取调度（含可选增量 LLM 增强）。
3. **前端双模式适配**：
   - 放宽 `src/App.tsx` 中仅 `127.0.0.1` 才探测后端的条件（保持 `file://` 零探测）；
   - 接入 `selfhost` 模式快照拉取、个人状态同步与极简解锁弹层（5 套 UI 语言同步更新 `src/i18n.ts` / `src/i18nLocales.ts`）；
   - 补齐 `0` 信源空库状态的首页与侧栏引导（确认 `validateSnapshot` 与地球场景在 `events: []` 下正常渲染且无报错）。
4. **容器化**：新增 `Dockerfile`、`docker-compose.yml`、`.dockerignore` 与 `docs/OPERATIONS.md` 自托管章节补充。
5. **验证闭环**：
   - 新增 `node --test` 单元测试覆盖 SQLite 迁移/upsert/失败保旧/状态并发并集合并、密码鉴权与 SSRF 拦截、空快照校验；
   - 运行 `npm run typecheck`、`npm test`、`npm run build`、`npm run verify:ui`（含桌面 + 移动端视口与离线 `file://` 零回归校验）；
   - 本地实际构建 Docker 镜像并启动验证：空库启动 → 添加源/OPML → 刷新入库 → 标记已读/收藏 → 重启容器数据仍在 → 开启 `ROCHE_PASSWORD` 后未登录拦截、登录后正常同步。

### Phase 2（日常使用后的增强项，按需推进）

- 历史归档时间窗切换与 SQLite `FTS5` 跨历史全文搜索；
- 界面内「后台刷新日志」视图与单源连续失败提醒；
- 轻量 Web Push / Webhook / 每日摘要导出（如定时生成 Markdown 简报）。
