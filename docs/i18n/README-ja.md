<div align="center">

<img src="../images/logo.svg" alt="Atlas Dispatch" width="84" height="84" />

# Atlas Dispatch

**オープンニュースとシンジケーションフィードのためのローカルファースト 3D WebGL2 地球儀 — 根拠に基づく位置マッピング、BYO-Feeds、バックエンド不要、単一オフライン HTML。**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-e6bc8a?style=flat-square&logo=githubpages&logoColor=0b1518)](https://archibald-nice.github.io/atlas-dispatch/)
[![Pages Deploy](https://img.shields.io/github/actions/workflow/status/archibald-nice/atlas-dispatch/update-pages.yml?style=flat-square&label=Pages%20Build&color=6ea8b3)](https://github.com/archibald-nice/atlas-dispatch/actions/workflows/update-pages.yml)
[![License](https://img.shields.io/badge/License-Apache--2.0-5c919c?style=flat-square)](../../LICENSE)
[![Node](https://img.shields.io/badge/Node.js-22.18%2B-3c6e78?style=flat-square&logo=nodedotjs&logoColor=white)](../../package.json)
[![Bundle](https://img.shields.io/badge/Offline%20Bundle-~1.9%20MiB%20HTML-1e3c44?style=flat-square)](#quick-start)
[![Architecture](https://img.shields.io/badge/Backend-Zero%20%C2%B7%20Local--First-0b1518?style=flat-square)](#architecture)

<p>
  <a href="../../README.md">English</a> &nbsp;|&nbsp;
  <a href="../../README-zh.md">简体中文</a> &nbsp;|&nbsp;
  <strong>日本語</strong> &nbsp;|&nbsp;
  <a href="README-es.md">Español</a> &nbsp;|&nbsp;
  <a href="README-de.md">Deutsch</a>
</p>

<p>
  <a href="https://archibald-nice.github.io/atlas-dispatch/">ライブデモ</a> &nbsp;·&nbsp;
  <a href="#highlights">主な特長</a> &nbsp;·&nbsp;
  <a href="#bring-your-own-feeds">自分のフィードを追加</a> &nbsp;·&nbsp;
  <a href="#deploy-your-own-atlas-in-5-minutes">5分でデプロイ</a> &nbsp;·&nbsp;
  <a href="#architecture">アーキテクチャ</a> &nbsp;·&nbsp;
  <a href="https://github.com/archibald-nice/atlas-dispatch/issues/new?title=Atlas%20Cloud%20Waitlist&body=Interested%20in%20Atlas%20Cloud%20%28hosted%20feed%20sync%2C%20AI%20geo-evidence%2C%20Time%20Machine%29.%0A%0AUse%20case%20%2F%20feeds%20you%20want%20to%20follow%3A">Cloud Waitlist ↗</a>
</p>

</div>

<a href="https://archibald-nice.github.io/atlas-dispatch/">
  <img src="../images/hero-globe.png" alt="Atlas Dispatch 3D 地理ビュー" width="100%" />
</a>

> [!IMPORTANT]
> **確証がなければ推測しない。** 検証可能な地理的根拠のない記事は、無作為に首都へピン留めせず *Global / unlocated* に留めます。発行元の所在地（`publisher`）、明示された言及対象（`subject`）、実際の発生地（`event`）を厳密に分離し、日付のみのソースでは時刻やタイムゾーンを捏造しません。

---

<a id="highlights"></a>
## 主な特長

- **地球儀が主役、記事リストは補助** — **242 の Natural Earth 国・地域境界線**を delta-varint 圧縮して組み込んだインタラクティブ **WebGL2** パーティクル地球儀（全体約 1.9 MiB）。
- **地理ビュー ↔ テーマ空間** — 地球座標と4つの編集テーマクラスター（`Earth & Climate`、`Economy & Policy`、`AI & Models`、`Space & Exploration`）の間で粒子が滑らかに変形します。
- **ロックされたコンテキスト閲覧（`v0.2.0`）** — ボード切替やフィルタリング、地球儀のドラッグ操作をしても開いている記事は閉じません。既読 / 未読 / スター管理（`s` でスター、`j`/`k` で移動）、共有可能な URL ハッシュ状態、Markdown ブリーフ出力に対応し、全カードに一次ソース URL・座標精度・位置根拠を明記します。
- **インストール不要のオフラインビルド** — `npm run build` により React 19、Three.js、GLSL シェーダー、Natural Earth 境界線、検証済みスナップショットを単一の自己完結型 `dist/index.html` へコンパイル。ディスクから直接開け、サーバーやトラッキングは一切ありません。
- **5言語対応のアプリ UI** — ブラウザ言語を自動判定し、**日本語**・**English**・**簡体字中国語（`zh-CN`）**・**Español**・**Deutsch** をトップバーから即時に切り替え可能（記事本文は機械翻訳を装わず原文を保持）。キーボードショートカット（`/`、`Esc`、`Tab`、`j`/`k`、`s`）も完備。

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="../images/thematic-space.png" alt="テーマ空間 3D パーティクル変形" width="100%" />
      <p align="center"><strong>02 / テーマ空間</strong> — Earth、Economy、AI、Space の4星座へ GPU で変形。</p>
    </td>
    <td width="50%" valign="top">
      <img src="../images/source-studio.png" alt="BYO-Feeds Source Studio" width="100%" />
      <p align="center"><strong>BYO-Feeds Studio</strong> — RSS、GeoRSS、JSON Feed 1.1、Point GeoJSON、OPML をアプリ内で直接接続。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="../images/mobile-reader.png" alt="モバイル対応ロックリーダー" width="68%" />
      <p align="center"><strong>レスポンシブリーダー</strong> — 狭い画面でも位置根拠、精度、出典帰属を明瞭に表示。</p>
    </td>
    <td width="50%" valign="middle">
      <h3>自分だけの Atlas を編む</h3>
      <ul>
        <li>上部の <strong>+</strong> ボタンから任意のオープンフィードを追加し、カスタム <code>#board-tags</code> を割り当て可能。</li>
        <li>Feedly / Inoreader / NetNewsWire からの <strong>OPML 2.0</strong> 一括インポートに対応（フォルダ名が自動でタグになります）。</li>
        <li>カスタムソースの編集・一括更新や、GitHub Pages 自前ホスト用の <code>sources.json</code> / <strong>OPML 2.0</strong> エクスポートが可能。</li>
        <li>デスクトップ向けの <code>npm run companion</code> により、HTML の <code>&lt;link rel="alternate"&gt;</code> 自動検出と SSRF 保護付きローカル CORS リレーを利用できます。</li>
      </ul>
    </td>
  </tr>
</table>

---

<a id="bring-your-own-feeds"></a>
## 自分のフィードを追加（BYO-Feeds）

> [!TIP]
> **CORS 制限なしのデスクトップモード:** 静的ホスティングでも CORS 対応フィード（NASA EONET、USGS GeoJSON、Fediverse/GitHub/Cloudflare ブログなど）はそのまま動作します。CORS ヘッダーのない通常の RSS/Atom サイトを個人で購読したい場合は、ローカルで `npm run companion` を実行してください（`127.0.0.1` 上の SSRF 保護付きプロキシ経由で取得します）。

### 対応オープン標準

| 形式 / 標準 | 座標・メタデータ抽出 | カスタムタグ |
| --- | --- | --- |
| **RSS 2.0 / Atom 1.0 / RDF** | タイトル・要約・リンク・ISO/RFC 日付を抽出（手動の拠点ピンまたは未特定） | ユーザー `#tags` |
| **GeoRSS**（`<georss:point>`, `<geo:Point>`） | ソース記載の正確なイベント座標を地球儀へ配置 | ユーザー `#tags` |
| **JSON Feed 1.1** | 公式アイテム + オプションの `_geo` 座標・フィードタグ | フィード + `#tags` |
| **GeoJSON**（`FeatureCollection`） | `Point` ジオメトリをライブ地理ディスパッチとして描画 | ユーザー `#tags` |
| **NASA EONET v3 & GDACS** | 世界中の自然災害・緊急アラート | 組み込みアダプター |
| **OPML 2.0** | 階層化購読リストのワンクリック入出力 | OPML フォルダ → `#tag` |

### 実行モード

| モード | コマンド / 入口 | 永続化 | ネットワーク要件 |
| --- | --- | --- | --- |
| **単一ファイルオフライン** | `dist/index.html` を直接開く | 組み込みスナップショット + `localStorage` | 外部リクエストゼロ |
| **静的ホスティング / Pages** | GitHub Actions で `dist/` を配信 | 定期 CI スナップショット + ブラウザ BYO フィード | ライブ CORS フィードは HTTPS |
| **ローカルコンパニオン** | `npm run companion` | ローカルディスク + `localStorage` + 自動検出 | localhost リレー（SSRF 保護） |

---

<a id="architecture"></a>
## アーキテクチャ

```mermaid
flowchart LR
  A["公式フィード & BYO-Feeds (RSS / GeoRSS / JSON Feed / GeoJSON / OPML)"] --> B["アダプター & パーサー (scripts/adapters.mjs · src/customFeeds.ts)"]
  B --> C{"位置根拠 & 日付精度ルール"}
  C -->|"検証済み地点"| D["単一ファイルスナップショット + 圧縮 Natural Earth (dist/index.html)"]
  C -->|"根拠なし"| E["Global / Unlocated バケット"]
  B -->|"ブラウザ保存"| F["個人 #Board-Tags & コンパニオン中継 (scripts/companion.mjs)"]
  D --> G["WebGL2 粒子地球儀 & リーダー (Three.js + React 19)"]
  E --> G
  F --> G
```

---

<a id="quick-start"></a>
## クイックスタート

**Node.js 22.18+** と **WebGL2** 対応ブラウザが必要です。

```sh
npm ci --ignore-scripts
npm run build
# 生成された dist/index.html を直接開くだけで動作します（サーバー不要）。

# CORS 制限なしの自動検出・購読を使う場合：
npm run companion
```

検証コマンド：

```sh
npm run typecheck
npm test
```

---

<a id="deploy-your-own-atlas-in-5-minutes"></a>
## 5分で自分専用の Atlas をデプロイ

1. GitHub で **Use this template**（またはフォーク）をクリックします。
2. [`scripts/sources.json`](../../scripts/sources.json) を編集するか、公開再配布可能な [`presets/public-demo.sources.json`](../../presets/public-demo.sources.json) をベースにします（[`presets/personal-global.sources.json`](../../presets/personal-global.sources.json) は個人のローカル閲覧専用です）。
3. リポジトリの **Settings → Pages → Build and deployment → GitHub Actions** を有効化します。
4. [`update-pages.yml`](../../.github/workflows/update-pages.yml) が型チェックとテストを実行し、**6時間ごと**にフィードを更新（上流障害時は前回の有効なスナップショットを保持）して `dist/index.html` と [`llms.txt`](../../llms.txt) を GitHub Pages へ公開します。（任意でリポジトリ変数 `ATLAS_WAITLIST_URL` を設定するとトップバーの Cloud Waitlist 先を変更できます。）

---

## ライセンスと境界

- **コード:** ファーストパーティのソースコードは [**Apache-2.0**](../../LICENSE) ライセンスです。
- **地図ジオメトリ:** 同梱の国境・海岸線データは [**Natural Earth**](../../THIRD_PARTY_NOTICES.txt)（パブリックドメイン）に由来します。
- **コンテンツの権利:** 各フィードのタイトル・要約・リンクは各発行元の利用規約に従います。サードパーティフィードを公開再配布する前に必ず [`docs/PUBLICATION.md`](../PUBLICATION.md) をご確認ください。
