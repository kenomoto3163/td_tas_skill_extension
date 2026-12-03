# td-web-sdk（Personalization Studio 用）リファレンス

Personalization Studio（Web コンテンツ最適化・In-Browser Messaging）で使う SDK。**td-js-sdk では Personalization Studio は動かない。** `SKILL.md` の Step −1 で「使う」を選んだ場合のみ、このファイルで作る。

## 0. 前提

- **版**: Web SDK 1.0.1。公式ドキュメントでは Beta 扱い。本番利用の可否はアカウント担当に確認する
- **ローダー**: `https://cdn.treasuredata.com/sdk/web/1.0/td-sdk.min.js`（マイナー版に固定。パッチは自動反映）
- **版の確認**: td-js-sdk の GitHub 版確認（Step 0）は行わない。CDN の bundle を読む: `curl -s https://cdn.treasuredata.com/sdk/web/1.0/td-sdk.min.js | grep -o 'version="[0-9.]*"'`
- **併用禁止**: 同じサイトに td-js-sdk と td-web-sdk を入れない（PV が二重送信になる）。併用が必要な場合は作業を止めてユーザーに確認する
- **移行案件**: 既存 td-js-sdk タグの対応は `migration-from-js-sdk.md` を併読する
- **情報源**: 公式ドキュメント（Web SDK 統合・イベントトラッキング・Personalization Studio）と、CDN bundle の実装確認。bundle で確認した項目は本文で「bundle確認」と書く

## 1. 確認事項（AskUserQuestion・web 経路）

W1. **用途**: Web コンテンツ最適化 / In-Browser Messaging（Pop-up・Inline）/ 両方
W2. **RT Personalization の接続情報**: `endpoint` と `WP13n-Token`（Audience Studio の Personalization 設定。エンドポイントはリージョン依存のため CSM に確認）
W3. **新規か移行か**: 移行なら既存タグを貼ってもらい、`migration-from-js-sdk.md` の対応表で確認する
W4. **イベントの取り込み先**: `personalization` を設定すると、`trackEvent` / `trackPageview` は RT Personalization API に送られ、公式ドキュメントでは TD データベースに書き込まれないと書かれている。DB にも残す必要があるか（必要なら CSM に「デュアルパス」を相談）
W5. **SSC 基盤**: 自社サーバーに SSC エンドポイントがあるか。無ければ `SSC_ENABLED = false`（`td_client_id` にフォールバック）
W6. **同意**: 既定は `startInSignedMode: true`（本スキルの既存ルール）。同意前に識別子を送らない必要があるなら、`startInSignedMode` を外し、同意後に `td.setSignedMode()` を呼ぶ
W7. **PV の送り先**: `events`（推奨。RT Entry Criteria の入力）。既存の分析用に `pageviews` も残すか
W8. **Profiles API の連携先**: GTM / Meta / TikTok / DLPO / GAM から必要なものだけ選ぶ。TikTok は Pixel ベースコード・同意・イベント名（既定 `event_tracking`）・`td_segment_id` の受信設定を確認する。各連携先の実装は `../audience-sync/SKILL.md` を読み、§7 の差し替えを適用する

## 2. ローダー（`<head>` 最上部・全ページ）

公式ドキュメントのスニペットをそのまま使う（改変しない）。

```html
<script type="text/javascript">
!function(t,e){if(void 0===e[t]){e[t]=function(){e[t].clients.push(this),this._init=[Array.prototype.slice.call(arguments)]},e[t].clients=[];for(var r=function(t){return function(){return this["_"+t]=this["_"+t]||[],this["_"+t].push(Array.prototype.slice.call(arguments)),this}},s=["set","trackEvent","trackPageview","trackClicks","addRecord","setSignedMode","setAnonymousMode","blockEvents","unblockEvents","fetchGlobalID","fetchServerCookie","fetchUserSegments","fetchPersonalization","resetUUID","collectTags","ready"],c=0;c<s.length;c++){var o=s[c];e[t].prototype[o]=r(o)}var n=document.createElement("script");n.type="text/javascript",n.async=!0,n.src="https://cdn.treasuredata.com/sdk/web/1.0/td-sdk.min.js";var i=document.getElementsByTagName("script")[0];i.parentNode.insertBefore(n,i)}}("Treasure",this);
</script>
```

- stub のメソッドは16個（上の `s` 配列）。`collectTags` と `fetchPersonalization` を含む
- グローバルは `window.td` / `window.Treasure`

## 3. 初期化

```javascript
// ---- 設定（web-sdk 1.0.1） ----
var td = new Treasure({
  writeKey: 'YOUR_WRITE_KEY',                   // 書き込み専用APIキー
  database: 'YOUR_DATABASE',
  host: 'YOUR_REGION_HOST',                     // US us01 / Tokyo ap01 / AP02 ap02 / EU01 eu01 の *.records.in.treasuredata.com
  startInSignedMode: true,                      // 既存ルール。W6 の回答に従う
  useServerSideCookie: true,                    // SSC 基盤がある場合のみ（W5）
  sscDomain: 'YOUR_DOMAIN',                     // ルートドメイン（SSC 使用時のみ）
  personalization: {
    endpoint: 'YOUR_P13N_ENDPOINT',             // リージョン依存。CSM に確認（W2）
    token: 'YOUR_WP13N_TOKEN'                   // Audience Studio の WP13n-Token（W2）
  }
});

var PV_EVENT_TABLE = 'events';                  // W7 の回答（推奨: events）
var SSC_ENABLED = true;                         // W5 の回答
var CLICK_TABLE = 'CLICK_TABLE_NAME';           // クリックテーブル名。空欄なら計測しない
```

- `personalization` を設定すると、イベントは RT Personalization API 経由になる（W4）
- `sscServer` は公式ドキュメントに記載がない。bundle では参照されているため、SSC の構成を確認するまで省く

## 4. 識別子（`td.client` は存在しない）

td-js-sdk の `td.client.*` は web-sdk にない。公開 API を使う（bundle で確認）。

```javascript
// ---- 識別子（web-sdk 用） ----
var tdSscId = null; // fetchServerCookie 成功時に保持（失敗・未使用は null）

function getTdClientId() {
  return td.getUUID(); // td_client_id と同じ値（W5 で SSC なしのときの識別子）
}

// Profiles API の lookup・GTM 連携に渡す識別子。SSC があれば td_ssc_id、なければ td_client_id
function getTdIdForHandoff() {
  if (tdSscId) return { key: 'td_ssc_id', value: tdSscId };
  var cid = getTdClientId();
  return cid ? { key: 'td_client_id', value: cid } : null;
}
```

- `td.getUUID()` が `td_client_id` と一致することは、ブラウザで `_td` Cookie（js 版の値）と比べて確認する（移行確認事項）
- SSC 成功後の `td_ssc_id` は、その後のイベントに**自動で付く**（公式ドキュメント）。js 版のように `td.set('$global', {td_ssc_id})` で手動セットしない

## 5. PV（Personalization 用・1ページ1回）

```javascript
// ---- PV（Personalization 用）。1ページ1回 ----
var tdPvStartedKey = '__td_web_pv_started__' + PV_EVENT_TABLE;
var firePageviewOnce = function () {
  if (window[tdPvStartedKey]) return;
  window[tdPvStartedKey] = true;
  td.trackEvent(PV_EVENT_TABLE, { event_name: 'page_view' }); // RT Entry Criteria の入力（公式）
  safeRun(startClickTracking);
  safeRun(execIdSync);
  safeRun(callProfileApi);
};
```

- 公式は「すべてのページロード（SPA ではルート変更）で `trackEvent` を呼ぶ」。ページごとに1回の呼び出しで足りる
- `trackPageview` も残っているが、既定の table は `pageviews`。Personalization の入力にしたい場合は使わない（W7）
- SPA の場合は、ルート変更ごとに `firePageviewOnce` の guard を外す仕組みが必要。ページ単位の guard の設計は別途行う

## 6. 実行（SSC と ready）

```javascript
// ---- 実行 ----
// 広告Cookie収集（collect-tags と同じ。bundle で同じシグネチャを確認。除外するベンダーは配列から削除）
var TD_COLLECT_VENDORS = [
  'google_ads', 'google_ga', 'google_mp', 'meta', 'instagram', 'yahoojp_ads', 'line',
  'x', 'pinterest', 'snapchat', 'tiktok', 'marketo', 'tealium'
];
td.collectTags({ vendors: TD_COLLECT_VENDORS }); // td.ready の前

td.ready(function () {
  if (SSC_ENABLED) {
    td.setSignedMode(); // fetchServerCookie の前に必要（公式）
    td.fetchServerCookie(
      function (sscId) { tdSscId = sscId; firePageviewOnce(); },
      function () { firePageviewOnce(); } // SSC 失敗でも PV は1回送る
    );
  } else {
    firePageviewOnce();
  }
});
```

- `collectTagsSetup()` は、js 版の `collect-tags` の `td.collectTags({ vendors: TD_COLLECT_VENDORS });` を置く（bundle で同じシグネチャを確認）
- `td.set('$global', 'td_global_id', 'td_global_id')` は web 版では書かない（移行確認事項。`migration-from-js-sdk.md` 参照）

## 7. 既存 js 版のコードを流用するときの差し替え

### 7-1. そのまま流用する（差し替え不要）

- `id-sync` の送信関数（`syncGoogleDdp` / `syncCriteo` / `syncTtd` / `syncAmazon` / `syncLiveRamp` / `syncDigitalGarage` / `execIdSync`）
- `audience-sync` の設定値・保存（`loadStoredSegments` など）・`execSegmentSync` / `sendSegments` / 連携先テンプレート（GTM 以外）。TikTok の `syncTikTokSegments` は td-js-sdk / td-web-sdk 共通でそのまま使う。W8 で選択した場合だけ、設定値 `TIKTOK_EVENT_NAME`・関数・共通ディスパッチ内の呼び出しを残す
- `track-clicks` の `startClickTracking`（bundle: 既定 `tableName` は `clicks`、`ignoreAttribute` は `td-ignore`）
- `collect-tags` の `td.collectTags({ vendors })`（bundle で同じシグネチャ。13ベンダーのキーは一部のみバンドルで確認。本番前に確認する）

### 7-2. 差し替える参照

| js 版の参照 | web 版 | 対象 |
|---|---|---|
| `td.client.track.uuid` | `getTdClientId()`（= `td.getUUID()`） | `getTdId('cid')`、Google DDP、Criteo |
| `td.client.host` | `td.config.host` | `getTdRegion(...)`、Criteo の postback |
| `td.client.writeKey` | `td.getWriteKey()` | `getTdPartnerAccount()`、Criteo |
| `getCookieByName('_td_ssc_id')`（`sid`） | `tdSscId` | `getTdId('sid')` |

`id-sync` の `getTdId` は次の形にする。

```javascript
function getTdId(idType, done) {
  if (idType === 'cid') { done(getTdClientId()); return; }
  if (idType === 'sid') { done(tdSscId); return; }
  td.fetchGlobalID(function (gid) { done(gid); }, function () { done(null); });
}
```

- `fetchGlobalID` は bundle で、signed mode と global id の有効化が必要と確認（`startInSignedMode` の設定が前提）

### 7-3. audience-sync の差し替え（2関数）

Profiles API の本体（`callProfileApi`）を、次に置き換える。

```javascript
function callProfileApi() {
  if (!isFilled(PROFILE_AUDIENCE_TOKEN) || !isFilled(PROFILE_LOOKUP_KEY)) { sendStoredSegmentsFallback(); return; }
  var id = getTdIdForHandoff();
  if (!id) { sendStoredSegmentsFallback(); return; }
  var keys = {};
  keys[PROFILE_LOOKUP_KEY] = id.value;
  tdPapiTimer = setTimeout(sendStoredSegmentsFallback, PAPI_TIMEOUT_MS);
  td.fetchUserSegments(
    { audienceToken: [PROFILE_AUDIENCE_TOKEN], keys: keys },
    execSegmentSync,
    function () {
      clearTimeout(tdPapiTimer);
      sendStoredSegmentsFallback(); // エラー時は保存済みの値を送る
    }
  );
}
```

GTM 連携（`syncGtmSegments`）の Cookie 参照を、次に置き換える。

```javascript
function syncGtmSegments(segIds) {
  if (!isFilled(GTM_EVENT_NAME)) return;
  var args = { event: GTM_EVENT_NAME, td_segment_id: segIds.join(',') };
  var id = getTdIdForHandoff();
  if (id) args[id.key] = id.value;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(args);
}
```

- `fetchUserSegments` の内部には 10 秒のタイムアウトがある（bundle）。`PAPI_TIMEOUT_MS`（既定 2000ms）は、これとは別に保持する

## 8. イベント設計（RT 用・公式ドキュメントに準拠）

### 8-1. 命名

- `event_name` は GA4 標準名を推奨: `view_item` / `add_to_cart` / `view_cart` / `purchase` / `add_to_wishlist` / `login` / `sign_up`
- 送信先は `td.trackEvent('events', {...})`
- 主要プロパティ: `item_id`, `item_name`, `price`, `quantity`, `item_category`（〜`item_category5`）, `item_brand`, `transaction_id`, `revenue`, `item_count`, `cart_total`, `method`

### 8-2. 複数商品（items）

- 完全な配列は `items: JSON.stringify([...])` で送る
- トリガーに使う項目（`item_id`、`item_category`、`price` など）は、フラットなフィールドとしても送る（公式の推奨パターン）

```javascript
td.trackEvent('events', {
  event_name: 'purchase',
  transaction_id: 'ORDER-001',
  revenue: 8760,
  item_count: 2,
  item_id: 'SKU-123',            // フラット（RT 属性で使いやすい）
  item_category: 'electronics',
  price: 4380,
  items: JSON.stringify([        // 全リスト（レポート向け）
    { item_id: 'SKU-123', item_name: 'Headphones', price: 4380, quantity: 1 },
    { item_id: 'SKU-456', item_name: 'Case', price: 4380, quantity: 1 }
  ])
});
```

### 8-3. SDK の読み込み前に送るイベント

読み込みより前に送るイベントは、キューに積む（公式パターン）。

```javascript
;(window.__tdEventQueue = window.__tdEventQueue || []).push([
  'trackEvent', 'events', { event_name: 'view_item', item_id: 'SKU-001', price: 29 }
]);
```

SDK 初期化後に、キューを吐き出す（公式パターン）。キュー用の `push` を、`window.td[method].apply(window.td, entry.slice(1))` に差し替える処理を入れる。

### 8-4. GTM 連携

GA4 の dataLayer を、そのまま TD に転送する Custom HTML タグ（All Pages）を作る。公式の例では `view_item` / `add_to_cart` / `view_cart` / `purchase` / `add_to_wishlist` / `login` / `sign_up` を対象にし、`event` を `event_name` に移して `window.td.trackEvent('events', props)` を呼ぶ。

### 8-5. 自動付与される項目（bundle と公式で確認）

`td_ssc_id`（SSC 成功時）/ `td_client_id` / `td_url` / `td_path` / `td_host` / `td_referrer` / `td_title` / `td_viewport` / `td_screen` / `td_language` / `td_user_agent` / `td_version` / `td_color` / `td_charset`

`td_session_id` は、公式ドキュメントでは将来の SDK 版で付与と記載されている。web 版 1.0.x のセッションは、`session-management/SKILL.md` の仕組みで自前管理する。

## 9. Personalization Studio 側の前提（開発者・マーケター作業）

- ローダーは `<head>` の上部に置く（公式は「できるだけ上」を推奨。後ろに置くと、パーソナライズ開始が遅れる）
- 対象の DOM 要素に、安定した一意の `id` を付ける（Content Spot は `id` で指定する）
- Visual Selector は、サイトを iframe で埋め込む。開発環境で `X-Frame-Options` と `Content-Security-Policy` を一時的に外す必要がある（Requestly などのブラウザ拡張。作業中だけ有効にし、本番には残さない）
- 認証が必要なページは、別タブでログインしてからサードパーティ Cookie を許可する
- 動作確認: DevTools の Network で P13N エンドポイントへの POST を見る。レスポンスの `offers` に、有効なキャンペーンが入っていること。Console の `[td-debug]` も見る

## 10. 出荷前チェック（web 経路）

`SKILL.md` Step 4 の未置換一覧に加えて、次を確認する。

- 未置換: `YOUR_WRITE_KEY` / `YOUR_DATABASE` / `YOUR_REGION_HOST` / `YOUR_DOMAIN` / `YOUR_P13N_ENDPOINT` / `YOUR_WP13N_TOKEN` / `CLICK_TABLE_NAME`
- `td.client` を使っていない（`getTdClientId()` / `td.config.host` / `td.getWriteKey()` を使う）
- `personalization` の設定と W4 の回答が一致している
- PV は `td.trackEvent(PV_EVENT_TABLE, ...)` の1箇所だけ。`trackPageview` を並べていない
- 同意の設定は W6 の回答どおり（`startInSignedMode` と `setSignedMode()` の関係）
- 同じサイトに td-js-sdk の loader が無い
