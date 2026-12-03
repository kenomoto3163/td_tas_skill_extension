# td-js-sdk → td-web-sdk 移行リファレンス

既存の td-js-sdk タグを td-web-sdk（Personalization Studio 用）へ移す案件で使う。移行の前提は `SKILL.md` Step −1 で「Personalization Studio を使う」と決まったこと。`web-sdk/SKILL.md` の手順でタグを組み、このファイルの対応表で既存タグの各部分を置き換える。

## 1. 前提の違い

| 項目 | td-js-sdk（4.4） | td-web-sdk（1.0.1） |
|---|---|---|
| ローダー | `https://cdn.treasuredata.com/sdk/4.4/td.min.js` | `https://cdn.treasuredata.com/sdk/web/1.0/td-sdk.min.js`（マイナー固定） |
| 版の確認 | GitHub の package.json（Step 0） | CDN bundle の `version="..."`（GitHub の web 版は確認できず） |
| グローバル | `var td = new Treasure({...})` | 同じ（`window.td` / `window.Treasure`） |
| 位置付け | 一般の計測・GTM 向け | Personalization Studio（Web コンテンツ最適化・In-Browser Messaging）で必要。Beta |
| 識別子の取得 | `td.client.*` | `td.getUUID()` / `td.config.*` / `td.getWriteKey()`（`td.client` は無い） |

## 2. API 対応表

| 機能 | td-js-sdk | td-web-sdk | 扱い・根拠 |
|---|---|---|---|
| PV | `td.trackPageview(pvTable)` | `td.trackEvent('events', { event_name: 'page_view' })` | Personalization 用は公式が `trackEvent` を指定。`trackPageview` は残るが既定 table は `pageviews`（bundle） |
| 任意イベント | `td.trackEvent(table, record)` | `td.trackEvent('events', record)` | RT Entry Criteria の入力は `events`（公式） |
| クリック計測 | `td.trackClicks({ tableName })` | 同じ（既定 `clicks` / `td-ignore`） | bundle 確認 |
| 広告 Cookie | `td.collectTags({ vendors })` | 同じ | bundle 確認。13ベンダーのキーは一部のみ確認 |
| SSC | `sscDomain` / `sscServer` / `useServerSideCookie` / `startInSignedMode` / `fetchServerCookie` | `sscDomain` / `useServerSideCookie` / `setSignedMode()` の後に `fetchServerCookie` | `sscServer` は公式に記載なし（bundle では参照あり）。web は `setSignedMode()` が前提（公式） |
| SSC の ID 反映 | `td.set('$global', { td_ssc_id: ssc })` で手動セット | 不要。成功後のイベントに自動付与（公式） | 移行時は手動セットを削除 |
| 同意 | `setSignedMode` / `setAnonymousMode` / `blockEvents` / `unblockEvents` | 同じ | 公式 |
| 識別子（クライアント） | `td.client.track.uuid` | `td.getUUID()` | bundle 確認。`td_client_id` と同じ値か、ブラウザで要確認 |
| 接続先ホスト | `td.client.host` | `td.config.host` | bundle 確認 |
| 書き込みキー | `td.client.writeKey` | `td.getWriteKey()` | bundle 確認 |
| global ID | `td.set('$global','td_global_id','td_global_id')` + `fetchGlobalID` | `fetchGlobalID` は signed mode と global id の有効化が必要（bundle）。`td_global_id` の手動セットは公式に記載なし | 移行確認事項 #3 |
| PAPI | `td.fetchUserSegments(args, ok, ng)` | 同じ。内部に 10 秒のタイムアウト（bundle） | 本スキルの `PAPI_TIMEOUT_MS`（既定 2000ms）は別途保持 |
| PAPI取得セグメント → TikTok | `syncTikTokSegments(segIds)` → `ttq.track` | 同じ（TD SDK の内部APIに依存しない） | `audience-sync/SKILL.md` の共通処理を使う。Pixel準備・同意・イベント名は設定時に確認。6件分割は実装方針で、ベンダー上限ではない |
| パーソナライズ | なし | `fetchPersonalization(config, data, ok, ng)`（bundle） / `personalization` 設定で `trackEvent` の送信先が RT に変わる | 公式。W2・W4 |
| 自動付与項目 | 手動 | `td_*` が自動付与（`web-sdk/SKILL.md` §8-5） | 公式 |
| セッション | 自前（`session-management/SKILL.md`） | 自前。`td_session_id` は将来版で付与と公式に記載 | 既存の仕組みを流用 |
| stub のメソッド | v4: 16（collectTags・fetchPersonalization 含む） | 16（`set` `trackEvent` `trackPageview` `trackClicks` `addRecord` `setSignedMode` `setAnonymousMode` `blockEvents` `unblockEvents` `fetchGlobalID` `fetchServerCookie` `fetchUserSegments` `fetchPersonalization` `resetUUID` `collectTags` `ready`） | 公式の `s` 配列 |

## 3. コードの差し替え

### 3-1. 初期化

```javascript
// js 版
var td = new Treasure({
  host: 'ap01.records.in.treasuredata.com',
  cdpHost: 'cdp-tokyo.in.treasuredata.com',
  writeKey: 'YOUR_API_KEY',
  database: 'DATABASE',
  startInSignedMode: true,
  sscDomain: 'YOUR_DOMAIN',
  sscServer: 'YOUR_SSC_DOMAIN',
  useServerSideCookie: true
});

// web 版（`web-sdk/SKILL.md` §3）
var td = new Treasure({
  writeKey: 'YOUR_WRITE_KEY',
  database: 'YOUR_DATABASE',
  host: 'YOUR_REGION_HOST',
  startInSignedMode: true,
  useServerSideCookie: true,
  sscDomain: 'YOUR_DOMAIN',
  personalization: { endpoint: 'YOUR_P13N_ENDPOINT', token: 'YOUR_WP13N_TOKEN' }
});
```

- `cdpHost` は web の公式設定に無い。Profiles API は `fetchUserSegments` の内部で `cdpHost`（既定 `cdp.in.treasuredata.com`）を使う（bundle）。リージョンが Tokyo 以外なら、移行時に確認する
- `sscServer` は web の公式設定に無い。SSC の構成を確認するまで省く

### 3-2. PV

```javascript
// js 版
td.trackPageview(pvTable);

// web 版（Personalization 用）
td.trackEvent('events', { event_name: 'page_view' });
```

- 既存の分析が `pageviews` を使っている場合は、W7 で両方を残すかを決める。両方を残すと PV は2回送られるため、片方だけにする設計にする

### 3-3. 識別子

| 旧（js） | 新（web） |
|---|---|
| `td.client.track.uuid` | `td.getUUID()` |
| `td.client.host` | `td.config.host` |
| `td.client.writeKey` | `td.getWriteKey()` |
| `getCookieByName('_td_ssc_id')` | `tdSscId`（`fetchServerCookie` の成功時に保持） |
| `getCookieByName('_td')` | `getTdClientId()`（= `td.getUUID()`） |

### 3-4. SSC

```javascript
// js 版（SSC あり）
var td = new Treasure({ ..., useServerSideCookie: true, sscDomain: 'x', sscServer: 'y' });
td.ready(function () {
  if (td.inSignedMode()) {
    td.set('$global', 'td_global_id', 'td_global_id');
    td.fetchServerCookie(fetchSscSuccessCallback, fetchSscErrorCallback);
  } else { fireEvent(); }
});
function fetchSscSuccessCallback(ssc) { td.set('$global', { td_ssc_id: ssc }); fireEvent(); }

// web 版
td.ready(function () {
  td.setSignedMode();
  td.fetchServerCookie(
    function (sscId) { tdSscId = sscId; firePageviewOnce(); }, // td_ssc_id は以降のイベントに自動付与
    function () { firePageviewOnce(); }
  );
});
```

## 4. 移行で残すもの・変えるもの・削除するもの

**残す**（設計はそのまま。API の差し替えだけ行う）
- ID 連携の送信ロジック（`id-sync` の各 sync 関数・`execIdSync`・`safeRun`）
- オーディエンス連携の保存と再利用（`loadStoredSegments` / `saveStoredSegments` / `sendStoredSegmentsFallback`）、1ページ1回の送信、PAPI の時間切れ処理
- クリック計測（`startClickTracking`）と広告 Cookie 収集（`collectTags`）
- 同意の分岐（`setSignedMode` / `setAnonymousMode` / `blockEvents`）
- セッション管理（`session-management` の `tdStorage*`）

**変える**
- ローダー（URL と stub の配列）
- 初期化（`cdpHost` / `sscServer` / `pvTable` を外す。`personalization` を足す）
- PV（`trackPageview` → `trackEvent('events', page_view)`）
- 識別子の取得（`td.client.*` → 公開 API）
- SSC の ID 反映（手動 `td.set` → 自動付与）

**削除する**
- `td.set('$global', { td_ssc_id: ssc })`（自動付与のため）
- `td.set('$global','td_global_id','td_global_id')`（移行確認事項 #3 の結果に従う。残す場合は web 版の挙動を確認してから）
- `td.ready` の中の `inSignedMode()` による分岐（web 版は `setSignedMode()` を SSC の前に呼ぶ）
- 旧 js 版の `fireEvent` / `papi_fireEvent` 等、生成元の分岐関数（`web-sdk/SKILL.md` の実行部分に統合）

## 5. 移行で変わらないもの（本スキルの既存ルール）

- 同一サイトに td-js-sdk と td-web-sdk を併用しない。併用するとPVが二重送信になる（移行期間中も同じ）
- Tapad は生成しない（連携解除済み）。
- 固定 write key は、Google DDP 用の TD 仕様値（`GOOGLE_DDP_WRITE_KEY`）だけ使う。それ以外は `td.getWriteKey()`
- ID 連携の `account` の接頭辞（`aws-us-` / `aws-tokyo-` / `idcf-`）は、v4 と web で正しいかを TD 側に確認する（既存の未確認事項）
- 第三者へのピクセル・セグメント送信は、同意の後にだけ行う

## 6. 移行時の確認事項（ユーザー・CSM に確認してから実装する）

1. **イベントの取り込み先（W4）**: `personalization` を設定すると、イベントは RT Personalization API に送られ、公式ドキュメントでは TD DB に書き込まれないと書かれている。既存の分析（DB のイベントテーブル）を維持するなら、デュアルパスの可否を CSM に確認する
2. **同意と `startInSignedMode`（W6）**: 公式の既定は匿名モード（`startInSignedMode` は既定 false）。本スキルは既定で `true`。同意設計を移行時に見直す
3. **`td_global_id`**: js 版は `td.set('$global','td_global_id','td_global_id')` を使っていた。web の公式ドキュメントには記載がない。残す必要があるかを、既存分析の利用状況で決める
4. **`td.getUUID()` の値**: `td_client_id` と同じ値かをブラウザで確認する。js 版の `_td` Cookie と比べる
5. **SSC の構成**: `sscServer` が必要かを確認する（公式に記載なし）
6. **PV の送り先（W7）**: `events` と `pageviews` のどちらを使うか。既存分析の参照先に合わせる
7. **Beta の扱い**: Web SDK は Beta。本番利用の可否と、サポート範囲を担当に確認する
8. **接続情報（W2）**: P13N endpoint と WP13n-Token は、CSM から受け取る（リージョン依存）
9. **ID 連携・オーディエンス連携の要否**: Personalization Studio の移行で、既存の広告ピクセル（Google DDP など）を残すかを決める。残す場合は、この表の差し替えを適用して動作を確認する
10. **Snapchat の取得キー**: collectTags の `snapchat` が取得するキーの値を、実機で確認する（既存の未確認事項）

## 7. 移行手順（チェックリスト）

1. Step −1 で「Personalization Studio を使う」を選ぶ。既存タグがあれば、ユーザーに貼ってもらう（W3）
2. 既存タグから、残す機能（ID 連携・オーディエンス連携・クリック・収集・同意・セッション）を洗い出す。ユーザーに確認する
3. §6 の確認事項を、先に回答してもらう
4. `web-sdk/SKILL.md` の手順で、web 版のタグを組む（ローダー・初期化・識別子・PV）
5. §3 の差し替えを、残す機能に適用する
6. 出荷前チェック（`web-sdk/SKILL.md` §10）
7. 同じサイトから td-js-sdk のローダーと `td.trackPageview` を外してから、web 版を公開する（併用させない）
8. 検証: DevTools の Network で、`ingest` と P13N の両方へのリクエストを確認。PV が1ページ1回であること。Console の `[td-debug]`
