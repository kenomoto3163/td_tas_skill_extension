---
name: td-js-sdk-creator
description: ユーザーに問いかけながら、GTMに貼り付け可能なTD JS SDKタグを作成する。Playwrightでサイトを探索し、Cookie・dataLayer・イベント発火を自動調査して提案する。Use when the user asks to "create TD JS SDK tag", "JS SDKタグを作成", "GTMタグを作りたい", "Treasure Data tracking tag", "TD tracking implementation", "pageview tracking", "TD JS SDK設定", "JS SDK実装", "クリック計測タグ", "TD計測タグ", "Webトラッキング設定", or mentions TD JS SDK, GTM tag creation, or web tracking implementation for Treasure Data. Also trigger when user mentions "td-js-sdk", "trackPageview", "trackEvent", "SSC設定", "ID連携", "ID Sync", "cookie sync", "オーディエンス連携", "Profiles API", "fetchUserSegments", "Personalization Studio", "In-Browser Messaging", "td-web-sdk", "Web SDK", or "js-sdkからの移行", "Real-Time Personalization 2.0", "RT 2.0", "Personalization API", "WP13n-Token", "サーバーサイド連携", "クライアントサイド連携", or "Public Personalization API". Step −1でPersonalization Studio自動描画用td-web-sdk、独自RT 2.0のPublicブラウザ直接連携・サーバー経由、通常計測用td-js-sdkを選ぶ。
---

# TD JS SDK Tag Creator

ユーザーに対話的にヒアリングしながら、GTM（Google Tag Manager）にそのまま貼り付けて使えるTD JS SDKタグを生成する。

詳細リファレンスはサブフォルダに分割されている。各Stepで必要なファイルをReadツールで読み込んで使用すること。

ユーザーが撤回したサンプルコードは参照・継承しない。サンプル由来の接続情報・変数名・分岐条件を既定値にせず、独立して確認済みの要件と、このスキルの汎用テンプレートを使う。

## Step −1: SDK の選択（必ず最初に確認）

どの作業でも、最初に AskUserQuestion で次を確認する（テキストで聞かない）。

**Q0. Personalization Studio（Web コンテンツ最適化・In-Browser Messaging）を使いますか？**
- **使う** → Studioの配信・自動描画には **td-web-sdk**（`web-sdk/SKILL.md`）。移行なら `web-sdk/migration-from-js-sdk.md` も読む。APIの独自利用・併用があればQ0bも確認する
- **使わない** → **Q0a. Studioを使わず、RT 2.0 APIで独自パーソナライズを行いますか？** を確認する。いいえならtd-js-sdk（以下のStep 0以降）。はいならQ0bへ進む

**Q0b. RT 2.0の実装方式はどれですか？**
- **ブラウザ直接（Public API）**: `client-side/SKILL.md`。PublicトークンとWrite-Only（書き込み専用）キーで `/public/{DB}/{table}` を呼び、非PIIの `offers` を独自の画面ロジックで利用する。Web SDKによるStudio自動描画とは別
- **サーバー経由**: `server-side/SKILL.md`。Privateトークン・サーバー専用キーは自社バックエンドに保管する
- **併用**: 選んだ経路を両方読み、イベント取り込みと描画の担当を分ける。同じ論理イベントをSDK・直接fetch・サーバーから重複送信しない

回答がないまま進めない。API経路ではtd-js-sdk専用のStep 0〜6を無条件に適用しない。独自RT 2.0はnative fetchでも利用でき、Studioを使わないからRT 2.0も使わないとは限らない。Studio自動描画にはtd-web-sdkが必要。td-js-sdkとtd-web-sdkの二重ロードは避け、API併用時も同じイベント・描画を重複させない。

## サブフォルダ構成

```
td-js-sdk-creator/
├── SKILL.md                    ← 本ファイル（フロー制御）
├── cookie-analysis/SKILL.md   ← Cookie自動探索・分析リファレンス
├── datalayer/SKILL.md         ← dataLayer探索・GA4 eコマースイベントリファレンス
├── event-tracking/SKILL.md    ← イベント設計 Pattern A/B・タグ生成
├── session-management/SKILL.md ← セッション管理仕様・実装コード
├── collect-tags/SKILL.md      ← collectTags 13ベンダーリファレンス・テンプレート
├── track-clicks/SKILL.md      ← trackClicks（クリック計測）テンプレート
├── endpoints/SKILL.md         ← リージョン別エンドポイント・SDK Loader
├── id-sync/SKILL.md           ← ID連携（ID Sync Vendors）テンプレート
├── audience-sync/SKILL.md     ← Profiles APIオーディエンス連携テンプレート
├── client-side/SKILL.md       ← RT 2.0 Public API（ブラウザ直接・独自画面制御）
├── server-side/SKILL.md       ← RT 2.0 Personalization API（サーバー中継・ブラウザ呼び出し）
└── web-sdk/                   ← td-web-sdk 経路（Personalization Studio）
    ├── SKILL.md               ← web版タグのテンプレート・確認事項（W1〜W8）
    └── migration-from-js-sdk.md ← td-js-sdk からの移行 差分・対応表
```

## Step 0: td-js-sdk の最新バージョンの確認（td-js-sdk 経路のみ・毎回必須）

※ td-web-sdk 経路（Step −1 で「使う」）では実行しない。web 版の版確認は `web-sdk/SKILL.md` §0 の CDN bundle で行う。

1. WebFetchツールで `https://raw.githubusercontent.com/treasure-data/td-js-sdk/master/package.json` を取得
2. `version` フィールドからメジャー.マイナーバージョン（例: `4.4`）を抽出
3. CDN URLは `//cdn.treasuredata.com/sdk/{メジャー.マイナー}/td.min.js` 形式
4. ユーザーに通知し、タグ生成に反映
5. **Read `endpoints/SKILL.md`** でメジャーバージョンに応じた `host` エンドポイントを決定
6. **特殊な指定がない限り、取得した最新版で作る**（新規作成も既存タグの更新も同じ）。v3 は、ユーザーが明示的に指定した場合のみ使う

> WebFetchが使えない場合は、web_searchで「td-js-sdk latest version site:github.com」を検索。

## Step 1: ヒアリング（AskUserQuestionツール）

※ td-js-sdk 経路の質問。td-web-sdk 経路は `web-sdk/SKILL.md` §1 の質問（W1〜W8）を使う。

AskUserQuestion で以下をまとめて質問。わかる項目だけの回答でOK。

**基本設定**
1. TDリージョン: US / Tokyo(JP) / EU01 / AP02（デフォルト: Tokyo(JP)）。SDKバージョン: 最新（既定。Step 0 で取得した版）/ v3.1.x（ユーザーが指定した場合のみ）。v3 と v4 はホスト形式もアカウント識別子も異なるため、混ぜない
2. API Key (Write-Only)
3. Database名
4. PVテーブル名（デフォルト: `pageviews`）
5. クリックテーブル名（空欄ならクリック計測なし）

**オプション**
6. SSC: ON / OFF（ONならsscDomain, sscServer）
7. PAPI: ON / OFF（ONならaudienceToken, lookupKey）
8. クリック計測 (trackClicks): ON / OFF

**collectTags ベンダー**（v4 のみ。v3 の場合は質問9を飛ばす）
9. デフォルト全13ベンダー。除外したいものがあれば指定

**その他**
10. 特殊イベント（カート追加、お気に入り登録など）
11. 対象サイトURL（Playwright探索に使用）

**ID連携・オーディエンス連携**（Tapadは連携解除済みのため対象外）
12. ID連携ベンダー（複数可）: Google DDP / Criteo / The Trade Desk / Amazon DSP（NA/FE・EU） / LiveRamp / DigitalGarage。不要なら回答なし
13. ID種別（ID連携を選んだ場合）: sid（td_ssc_id）/ cid（td_client_id）/ gid（td_global_id）。ベンダーごとに指定
14. オーディエンス連携先（PAPI: ON の場合）: Google Tag Manager（dataLayer） / Meta（カスタムオーディエンス） / TikTok（Pixelイベント） / DLPO / Google Ad Manager（GAM）。TikTok を選んだ場合は Pixel ベースコードの準備・同意・イベント名（既定 `event_tracking`）・`td_segment_id` の受信設定を確認する。GAM を選んだ場合は、次の3点を設定時に必ず確認する: ①サイトの GPT 初期化で `enableServices()` を呼んでいるか（呼んでいれば連携側の呼び出しを外すか1箇所に集約する）、②初回広告にセグメントを反映する必要があるか（必要なら `disableInitialLoad` でセグメント応答を待ってから `display` / `refresh` する設計を提示する）、③GAM 側に `td_cdp_segment` のキーと値が作成済みか、値の形式（単一文字列か配列か）が明細のターゲティング条件に合うか

### ヒアリングのルール
- 質問は **AskUserQuestion ツール** 経由。テキスト出力で質問しない
- API Key等が空欄なら `'（後で設定）'` をプレースホルダに
- 回答がない項目はデフォルト値を使用
- Step 2以降のPlaywright探索もAskUserQuestionでURL確認後に自動実行

## Step 2: Cookie探索・分析

**Read `cookie-analysis/SKILL.md`** を読み込んでから実行する。

1. Playwrightで対象サイトを開きCookieを自動取得（複数ページ巡回）
2. Cookie分析リファレンスに従い3カテゴリに分類
3. collectTags対応/対象外の推奨Cookie/不要Cookieをユーザーに提示
4. Playwrightが使えない場合はフォールバック手順に従う

## Step 3: サイト構造・dataLayer探索

**Read `datalayer/SKILL.md`** を読み込んでから実行する。

### 3-1. サイト基本構造
1. `browser_snapshot` でページ構造を把握
2. `browser_evaluate` でmeta情報を取得
3. 取得推奨meta tag・data属性・ページタイプ判別要素を提案

### 3-2. dataLayer変数の探索
1. `browser_evaluate` でdataLayer内容を取得
2. **ECサイトの場合**: GA4 eコマースイベントリファレンス（`datalayer/SKILL.md` 内）と照合し、検出されたイベントの取得を推奨
3. 複数ページタイプで確認（トップ、商品一覧、商品詳細、カート）
4. dataLayerに有用な変数があれば `td.set` での送信コードを提案

### 3-2.5. 会員ID（ログインID）の探索
ログイン機能があるサイトでは会員IDが必ず存在する。Cookie、dataLayer、HTMLソース（JavaScript変数やdata属性）のいずれかに含まれている。`datalayer/SKILL.md` の「会員ID探索」セクションに従い、Playwrightで探索する。**探索の結果どこにも見つからない場合は、AskUserQuestionでユーザーに会員IDの取得方法を問い合わせる。**

### 3-2.6. ハッシュ化PII（Email/電話番号）の確認
購買イベントやログインイベントのdataLayer変数に、SHA-256等でハッシュ化されたEmailや電話番号が含まれる場合がある。検出された場合は `td.set` での取得を提案する（`datalayer/SKILL.md` の「ハッシュ化PII」セクション参照）。

### 3-3. ネットワークリクエスト確認（オプション）
- `browser_network_requests` で既存トラッキング発火状況を確認

### 3-4. 分析結果の整理
- Step 2 Cookie + Step 3 dataLayer + meta tagを統合してユーザーに提示

## Step 4: タグ生成

以下のサブフォルダリファレンスを読み込んでタグを生成する（td-js-sdk 経路のみ。td-web-sdk 経路は `web-sdk/SKILL.md` の手順に従い、必要な部分だけ `web-sdk/SKILL.md` §7 の差し替えを適用する）：
- **Read `endpoints/SKILL.md`** — SDK Loader テンプレート + エンドポイント
- **Read `session-management/SKILL.md`** — セッション管理コード
- **Read `collect-tags/SKILL.md`** — collectTags設定（v4 のみ。v3 では読まない）
- **Read `track-clicks/SKILL.md`** — クリック計測（質問5でテーブル名がある場合のみ）
- **Read `id-sync/SKILL.md`** — ID連携（質問12・13で選んだ場合のみ）
- **Read `audience-sync/SKILL.md`** — オーディエンス連携（PAPI ON かつ質問14で連携先を選んだ場合のみ）

### 共通ユーティリティ（全連携で共有・1回だけ置く）

TD自身のCookie（`_td` / `_td_ssc_id`）の読み取りのみに使う。広告Cookieは `collectTags` を使う。

```javascript
function getCookieByName(name) {
  var match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
  return match ? match[2] : null;
}

// 出荷前の未置換プレースホルダを含む値は送らない（安全網。出荷前チェックの代わりにはしない）
var TD_PLACEHOLDER_PATTERN = /PARTNER_ID|CRITEO_DATABASE|CRITEO_TABLE|AUDIENCE_TOKEN|LOOKUP_KEY|EVENT_NAME|YOUR_ACCOUNT_ID|YOUR_API_KEY|NUMBER_ACCORDING_TO_YOUR_ENVIRONMENT|CLICK_TABLE_NAME/;

function isFilled(value) {
  return !TD_PLACEHOLDER_PATTERN.test(String(value));
}

// 1つの連携の失敗で他の処理（PV送信など）を止めない
function safeRun(fn) {
  try {
    fn();
  } catch (e) {
    if (window.console) console.log('[td] ' + e.message);
  }
}
```

### 基本ルール
- データ送信は `td.trackPageview('テーブル名')` をデフォルト使用
- 通常のPV送信は **`td.trackPageview(pvTable);` のようにコールバックを省略**する
- `startInSignedMode: true` を必ず設定
- 広告Cookie/パラメータは **`collectTags` メソッド** で取得（手動getCookieByName禁止）。v4 のみ。v3 では collectTags が無いため、広告 Cookie の取得方法をユーザーに確認する
- `collectTags` は `td.set('$global', ...)` の後、`td.ready()` の前に配置（v4 のみ）
- セッション管理を必ず含める
- SSC使用時は `td.ready()` 内で `td.fetchServerCookie()` → `firePageviewOnce()` の順序

### 送信回数の不変条件（必須）
PVタグは、1ページにつき1レコードだけを送信する。`trackPageview(table, success, error)` の第2・第3引数は成功・失敗コールバックであり、追加レコードを送信するための引数ではない。したがって、空の `function () {}` を2つ渡さず、通常は `td.trackPageview(pvTable);` と書く。コールバックを使う場合も、コールバック内で `trackPageview` / `trackEvent` / `addRecord` を呼ばない。

`td.trackPageview(pvTable, function () {}, function () {});` という1回の呼び出しだけなら、SDKは1レコードだけを送信する。2レコード送信された場合の原因は、コールバックが2つあることではなく、`trackPageview` が同意イベント・`td.ready()`・GTMトリガー等から複数回実行されていること。生成コードではこの原因を明示し、呼び出しを1箇所の送信関数へ集約する。

`trackPageview` は、PVタグ内で次の1回限りの関数からのみ呼び出すこと。`td.ready()` のコールバックと同意イベントの両方から直接 `trackPageview` を呼んだり、初期実行と `OneTrustGroupsUpdated` のリスナーを併用したりしてはならない。

```javascript
var tdPvStartedKey = '__td_js_sdk_pv_started__' + pvTable;
var firePageviewOnce = function () {
  if (window[tdPvStartedKey]) return;
  window[tdPvStartedKey] = true;
  td.trackPageview(pvTable);
};
```

- SSCなし: 同意状態を確定した経路から `firePageviewOnce()` を1回だけ呼ぶ
- SSCあり: `td.ready()` の中で `td.fetchServerCookie(firePageviewOnce, firePageviewOnce)` を1回だけ呼ぶ。成功時・失敗時のどちらでも同じ一回限り関数へ到達させ、ガードで二重実行を防ぐ
- `td.ready(function () { firePageviewOnce(); });` と `firePageviewOnce();` を同時に書かない
- OneTrust等の同意イベントを使う場合、リスナーは名前付き関数で1つだけ登録し、初回実行後に解除する。匿名リスナーを追加で登録しない
- 送信開始フラグは `trackPageview` の直前ではなく、呼び出し前に立てる。通信エラー時の自動再送は行わず、再送は明示的な別操作として扱う
- GTM側でもPVタグのトリガーを1つにし、同じタグを複数のAll Pages / Consent Initializationトリガーに割り当てない
- ID連携・オーディエンス連携の呼び出し（`execIdSync()` / `callProfileApi()`）も `firePageviewOnce` の中からだけ行う。`td.trackPageview(pvTable, callProfileApi)` のようにコールバックへ渡さない（`id-sync/SKILL.md` / `audience-sync/SKILL.md` 参照）

OneTrust同意イベントを使う場合の最小パターンは次のとおり。初期値が存在する場合と未初期化の場合のどちらでも、`trackWithConsent()` 内から送信関数を1回だけ呼ぶ。

```javascript
var onConsentReady = function () {
  window.removeEventListener('OneTrustGroupsUpdated', onConsentReady);
  trackWithConsent();
};

if (typeof window.OnetrustActiveGroups !== 'undefined') {
  trackWithConsent();
} else {
  window.addEventListener('OneTrustGroupsUpdated', onConsentReady);
}
```

### コード構造
SDK Loader → Init Parameters（`endpoints/SKILL.md`）→ Session Management → 共通ユーティリティ → Collect Tags（v4・`collect-tags/SKILL.md`）→ ID連携ヘルパー（選択時）→ クリック計測（選択時・`track-clicks/SKILL.md`）→ `firePageviewOnce` → Profile API（選択時）→ 実行（`td.set('$global', ...)` → `td.collectTags(...)` → `td.ready(...)`）の順で完全なコードを出力。PVタグ内の `trackPageview` の実行箇所は `firePageviewOnce` の中の1箇所だけにする。`firePageviewOnce` の中では `td.trackPageview(pvTable);` を最初に呼び、続けて `safeRun(execIdSync)`（ID連携）→ `safeRun(callProfileApi)`（オーディエンス連携・毎PV）の順に呼ぶ。セグメントの送信は1ページ1回だけ（PAPI の応答後。エラー・時間切れ・呼べないときは保存済みの値）。セグメントは sessionStorage に保存して同じセッションの他のページで再利用する（`audience-sync/SKILL.md` の標準仕様）。PVを先に送ることで、連携側の失敗がPVを落とさないようにする。

### 送信重複の確認
納品前に、(1) PVタグ内の `trackPageview(` が1箇所だけ、(2) `firePageviewOnce()` の呼び出し元が1つの制御フローだけ、(3) GTMプレビューの1ページロードでTDの送信リクエストが1件だけ、(4) 同意更新イベントを複数回発火してもリクエストが増えない、を確認する。

### 出荷前チェック（未置換プレースホルダ）

チャット内に出力する前に、生成コードに次のトークンが1つも残っていないことを確認する。残っている場合は、該当する連携をコードから外すか、ユーザーに値を確認してから出す。残件は最終報告に列挙する。

`PARTNER_ID` / `CRITEO_DATABASE` / `CRITEO_TABLE` / `AUDIENCE_TOKEN` / `LOOKUP_KEY` / `EVENT_NAME` / `YOUR_ACCOUNT_ID` / `NUMBER_ACCORDING_TO_YOUR_ENVIRONMENT` / `YOUR_API_KEY` / `DATABASE` / `PV_TABLE_NAME` / `CLICK_TABLE_NAME` / `YOUR_DOMAIN` / `YOUR_SSC_DOMAIN`

## Step 5: イベントトラッキング設計

特殊イベントがStep 1で挙がった場合、またはStep 3でECイベントが検出された場合に実行。

**Read `event-tracking/SKILL.md`** を読み込んでから実行する。

1. **Playwright探索**: サイト上で操作をシミュレーションしイベント発火を調査
2. **テーブル設計提案**: Pattern A（イベント別テーブル）/ Pattern B（統合テーブル `web_events` + `td_event_name`）をサンプルデータとともに提示し選択してもらう
3. **イベントタグ生成**: 選択パターンに基づいてGTMカスタムHTMLタグを生成

## Step 6: コード確認・納品

1. **生成したJSコードをチャット内でまず出力**し、ユーザーに確認してもらう
2. ユーザーの確認・修正指示を反映した後、**ファイル作成の要望を確認**する
3. ファイル作成が承認されたら、保存先フォルダをAskUserQuestionで確認
4. ファイルを作成し `mcp__work__open_file` でコードを表示
3. GTM設定手順を説明（カスタムHTML、トリガー、発火順序）
4. テスト方法を案内（GTMプレビュー、Network確認、TDコンソール、セッション確認）
5. **取得データ一覧を通知**（以下カテゴリ別テーブル）：
   - A. SDK自動取得（trackPageview自動付与）
   - B. カスタム設定（td.set / dataLayer変数 / meta tag / Cookie）
   - C. collectTags自動収集（選択ベンダー分）
   - D. 条件付き取得（SSC / UTM自動収集）
   - E. 特殊イベントタグ（Pattern A/B に応じて提示）
   - F. ID連携・オーディエンス連携（選択時のみ）: 送信先ベンダー、送るID、発火タイミング

## 重要なルール

- **サーバー専用キー・Privateトークンはブラウザへ出さない**。Public直接連携はPublicトークンとWrite-Only（書き込み専用）キーに限定する。Write-Onlyキーはブラウザ配置可能な仕様として扱い、公開可否を再質問しない。管理・読取キーは不可（`client-side/SKILL.md` / `server-side/SKILL.md`）
- **Step −1で用途と経路を決めてから作業する**。Studio自動描画はtd-web-sdk、独自RT 2.0はPublic直接かサーバー経由、通常計測はtd-js-sdk。後続のJS専用ルールを他経路へ無条件適用しない
- **Public RT 2.0には生PII・ハッシュ化PIIを送らない**。通常の広告計測用に取得した値や `$global` / dataLayer をそのまま流用しない。機密属性によるセクション単位の `{}` を伏せ字解除で回避しない
- **trackPageview** をデフォルト送信メソッドとして使用（td-js-sdk 経路）。ただしPVタグ内の実行箇所は1箇所だけにする
- 通常のPV送信は **`td.trackPageview(pvTable);`** とし、空の成功・失敗コールバックを付けない
- `trackPageview(table, success, error)` の第2・第3引数はコールバックであり、追加送信ではない。コールバックから `trackPageview` / `trackEvent` / `addRecord` を呼ばない
- **`firePageviewOnce()` と送信開始フラグを必ず使い、同意イベント・`td.ready()`・GTM再実行による二重送信を防止**
- **startInSignedMode: true** を必ず設定
- collectTags対応の広告Cookie/パラメータは **`collectTags` メソッドを必ず使用**（v4 のみ）
- collectTags対象外Cookieは `cookies` オプションまたは `getCookieByName` + `td.set`
- **`collectTags` は `td.set('$global', ...)` の後、`td.ready()` の前**（v4 のみ）
- **SDK Loaderはスタブ関数 `r` + メソッド名配列 `s` 形式**（`endpoints/SKILL.md` 参照）
- OneTrust等の同意イベントを使う場合、初期実行と更新イベントの両方から直接送信せず、名前付きリスナーを1つだけ登録して初回処理後に解除する
- `td.ready(function () { firePageviewOnce(); });` と `firePageviewOnce();` を併記しない
- **SDK LoaderはPVタグ内で1回だけ配置**し、GTMのPVタグに複数トリガーを割り当てない
- **納品前にPVタグ内の `trackPageview(` の個数と、GTMプレビューで1ページ1リクエストを確認**
- `td.ready()` や同意イベントを複数回登録してはならない
- `trackPageview` の通信エラー時に自動再送しない（再送は明示的な操作に限定）
- **`host` はSDKバージョン（v3/v4）× リージョンで正しいものを設定**
- **セッション管理を必ず含める**（`session-management/SKILL.md` 参照）
- API Keyは実際の値をそのまま埋め込む
- 質問は **AskUserQuestion ツール** 経由
- Cookie確認は **Playwright `browser_navigate` + `browser_evaluate`** で自動取得（フォールバック: コンソールスニペット）
- `_td` と `_td_ssc_id` は **Cookie分析対象外**
- サイト構造・dataLayer確認は **Playwright `browser_snapshot` + `browser_evaluate`** で自動取得
- **ECサイトではGA4 eコマースdataLayerイベントの取得を積極的に推奨**（`datalayer/SKILL.md` のリファレンス参照）
- イベント設計時は **Pattern A / Pattern B** 両方をサンプルデータとともに提示
- Playwrightイベント探索で**購入完了・ログイン等の不可逆操作は実行しない**
- SDKバージョンは**毎回Step 0でGitHubから取得**
- **タグ生成後、取得データ一覧を必ず通知**
- **ログイン機能があるサイトでは会員IDの取得を必ず検討**する。Cookie/dataLayer/HTMLソースを探索し、見つからなければユーザーに問い合わせる
- **ハッシュ化されたEmail/電話番号**がdataLayerイベントに含まれる場合は取得を提案する（広告コンバージョン連携に有用）
- **タグコードは必ずチャット内で先に出力して確認**してからファイル作成に進む。ユーザーの承認なしにファイルを作成しない
- **特殊な指定がない限り、最新版のSDKで作る**（Step 0 で取得した版。既存タグの更新も同じ）。v3 は指定があった場合のみ
- **collectTags（v4）と trackClicks は生成に含める**。質問5（クリックテーブル）・質問9（除外ベンダー）の回答に従う。v3 では collectTags を含めない
- **trackClicks は `firePageviewOnce` の中で1回だけ呼ぶ**
- **Tapad は生成しない**（連携解除済み）
- **出荷前に未置換プレースホルダを検査する**（Step 4 の出荷前チェック）。`isFilled` は未置換値の送信を止める安全網であり、出荷前チェックの代わりにはしない
- **固定 write key は Google DDP 用の TD 仕様値（`GOOGLE_DDP_WRITE_KEY`）だけ使う**。ID連携のそれ以外の送信先は `td.client.writeKey` を使う。リージョンの接頭辞は `getTdPartnerAccount()` で付ける
- **第三者へのピクセル・セグメント送信は同意後のみ**。同意リスナーを新たに追加せず、既存の同意経路に乗せる

## SDK メソッドリファレンス

- `trackPageview(table, success, error)` — PV計測（1回の呼び出しで1レコード）。`success` / `error` はコールバックで、通常は省略する
- `trackEvent(table, record, success, error)` — カスタムイベント送信。コールバックから別の送信メソッドを呼ばない
- `addRecord(table, record, success, error)` — 直接レコード送信
- `trackClicks(options)` — クリック自動計測
- `collectTags(configs, options)` — 広告Cookie/パラメータ自動収集（v4 のみ）
- `set(table, key, value)` / `set(table, properties)` — デフォルト値設定
- `get(table)` — デフォルト値取得
- `fetchServerCookie(success, error, forceFetch)` — SSC取得
- `fetchGlobalID(success, error)` — Global ID取得
- `fetchUserSegments(options, success, error)` — セグメント取得（PAPI）
- `fetchPersonalization(config, data, success, error)` — パーソナライゼーション取得（v4 のみ）
- `setSignedMode()` / `setAnonymousMode()` / `inSignedMode()` — プライバシーモード制御
- `blockEvents()` / `unblockEvents()` / `areEventsBlocked()` — イベント送信制御
- `ready(fn)` — SDK読み込み完了コールバック