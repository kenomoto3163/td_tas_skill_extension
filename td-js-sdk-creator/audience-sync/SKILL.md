# オーディエンス連携（Profiles API）リファレンス

Profiles API で取得したセグメントIDを、GTM（dataLayer）・Meta（カスタムオーディエンス）・TikTok（Pixelイベント）・DLPO・Google Ad Manager（GAM）に渡す。セグメントIDは sessionStorage に保存し、同じセッションの他のページでも再利用する。

## 標準仕様（セッション内での再利用）

1. **毎PVで PAPI を呼ぶ**（1ページ目も呼ぶ）。`firePageviewOnce` の中で `td.trackPageview(pvTable);` の後に1回だけ呼ぶ
2. **各連携先への送信は1ページ1回だけ**（二重送信しない）。2PV目以降も毎PV送る
3. **PAPI の結果を確認して保存してから送る**: 値の確認（重複・空要素を除く）→ 保存済みの値を確認 → 既にあれば更新、無ければ格納 → その値を送る
4. **結果が空なら保存を消し、そのページでは送らない**
5. **PAPI を使えないときだけ保存済みの値を送る**: PAPI のエラー、`PAPI_TIMEOUT_MS` 以内に応答が無い、PAPI を呼べない（TD の ID が無い・トークン未設定）のいずれか。時間切れの後に応答が届いた場合は、保存の更新だけ行い送らない（次のページで使う）

**対象外**: Public DMP（aone / im）

## 前提

- audienceToken と lookupKey は、TDコンソールで Profiles API のトークンを発行して取得する（公式: Create a Profiles API Token）
- lookupKey の値は、SSCがONなら `_td_ssc_id`、OFFなら `_td` を使う
- Meta を使う場合は、Meta Pixel のベースコードが `<head>` にあること
- TikTok を選んだ場合は、同意取得後に TikTok Pixel のベースコードを読み込み、`window.ttq.track` が利用できること。イベント名（既定 `event_tracking`）と `td_segment_id` の受信設定を確認する。Pixel の新規設置やキャンペーンの作成は自動で行わない
- DLPO を使う場合は、jQuery が読み込まれていること
- GAM を使う場合は、GPT（`googletag`）のスクリプトがページに読み込まれていること
- `fetchUserSegments` は v3 / v4 とも使用可（確認済み）

## 設定値

```javascript
// ---- オーディエンス連携 設定 ----
var PROFILE_AUDIENCE_TOKEN = 'AUDIENCE_TOKEN'; // 要設定
var PROFILE_LOOKUP_KEY = 'LOOKUP_KEY';         // 要設定（Profilesのキー名）
var GTM_EVENT_NAME = 'EVENT_NAME';             // 要設定（GTMのトリガーと一致させる）
var TIKTOK_EVENT_NAME = 'event_tracking';       // TikTok 選択時のみ。受信側のイベント設定と一致させる
var DLPO_ACCOUNT_ID = 'YOUR_ACCOUNT_ID';       // 要設定
var DLPO_NUMBER = 'NUMBER_ACCORDING_TO_YOUR_ENVIRONMENT'; // 要設定
var SEG_STORAGE_KEY = 'td_segment_ids';        // sessionStorage のキー（JSON配列）
var PAPI_TIMEOUT_MS = 2000;                    // この時間内に応答が無ければ保存済みの値を送る（要調整）
```

## セグメントの保存（sessionStorage）

sessionStorage には `session-management/SKILL.md` の `tdStorageGet` / `tdStorageSet` / `tdStorageRemove` を通してアクセスする（使えない環境でも止まらない）。

```javascript
function loadStoredSegments() {
  try {
    var parsed = JSON.parse(tdStorageGet(SEG_STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return []; // 壊れた値でも止めない
  }
}

function saveStoredSegments(segIds) {
  tdStorageSet(SEG_STORAGE_KEY, JSON.stringify(segIds));
}

function clearStoredSegments() {
  tdStorageRemove(SEG_STORAGE_KEY);
}

// 1ページ1回だけ送る（二重送信の防止）
var tdSegmentsSentThisPage = false;
var tdSegmentsSettled = false;

function sendSegmentsOnce(segIds) {
  if (tdSegmentsSentThisPage || segIds.length === 0) return;
  tdSegmentsSentThisPage = true;
  sendSegments(segIds);
}

// PAPI を使えないとき（エラー・時間切れ・呼べない）に、保存済みの値を送る
function sendStoredSegmentsFallback() {
  if (tdSegmentsSettled) return;
  tdSegmentsSettled = true;
  sendSegmentsOnce(loadStoredSegments());
}
```

## Profile API 本体

`firePageviewOnce` の後に置く。`getCookieByName` / `isFilled` / `safeRun` は共通ユーティリティ（`SKILL.md` Step 4）を使う。

```javascript
// ---- Profiles API ----
var tdPapiTimer = null;

function callProfileApi() {
  // 呼べないときは保存済みの値を送る
  if (!isFilled(PROFILE_AUDIENCE_TOKEN) || !isFilled(PROFILE_LOOKUP_KEY)) { sendStoredSegmentsFallback(); return; }
  var ssc = getCookieByName('_td_ssc_id');
  var lookupValue = ssc !== null ? ssc : getCookieByName('_td');
  if (!lookupValue) { sendStoredSegmentsFallback(); return; }
  var keys = {};
  keys[PROFILE_LOOKUP_KEY] = lookupValue;
  // 時間内に応答が無ければ保存済みの値を送る（後から届いた応答は保存だけ行う）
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

function normalizeSegmentId(seg) {
  var ids = [];
  for (var i = 0; i < seg.length; i++) {
    if (seg[i] && seg[i].values) ids = ids.concat(seg[i].values);
  }
  return ids.filter(function (x, i, self) {
    return x !== undefined && x !== null && x !== '' && self.indexOf(x) === i;
  });
}

function execSegmentSync(seg) {
  clearTimeout(tdPapiTimer);
  var lateResponse = tdSegmentsSettled; // 時間切れで保存済みの値を送った後の応答
  tdSegmentsSettled = true;
  // 1. 値の確認（配列でない・重複・空要素は除く）
  var segIds = normalizeSegmentId(Array.isArray(seg) ? seg : []);
  // 2. 保存済みの値を確認 → 3. 既にあれば更新、無ければ格納（空なら消す）
  var stored = loadStoredSegments();
  if (segIds.length === 0) {
    if (stored.length > 0) clearStoredSegments();
    return; // 空ならこのページでは送らない
  }
  saveStoredSegments(segIds);
  // 4. 送信（1ページ1回だけ。時間切れの後の応答は保存だけで送らない）
  if (!lateResponse) sendSegmentsOnce(segIds);
}

// ヒアリングで選ばれた連携先だけ残す
function sendSegments(segIds) {
  // 連携先ごとに隔離する（1つの失敗で他の連携を止めない）
  safeRun(function () { syncGtmSegments(segIds); });
  safeRun(function () { syncMetaSegments(segIds); });
  safeRun(function () { syncTikTokSegments(segIds); });
  safeRun(function () { syncDlpoSegments(segIds); });
  safeRun(function () { syncGamSegments(segIds); });
}
```

## 連携先別テンプレート

### Google Tag Manager（dataLayer）

```javascript
function syncGtmSegments(segIds) {
  if (!isFilled(GTM_EVENT_NAME)) return;
  var args = { event: GTM_EVENT_NAME, td_segment_id: segIds.join(',') };
  var ssc = getCookieByName('_td_ssc_id');
  if (ssc !== null) {
    args.td_ssc_id = ssc;
  } else {
    args.td_client_id = getCookieByName('_td');
  }
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(args);
}
```

### Meta（カスタムオーディエンス）

```javascript
// 生成元の仕様に合わせて6件ずつに分割して送る
function syncMetaSegments(segIds) {
  if (typeof window.fbq !== 'function') return;
  var LOT = 6;
  for (var i = 0; i < segIds.length; i += LOT) {
    window.fbq('trackCustom', 'event_tracking', {
      td_segment_id: segIds.slice(i, i + LOT).join(',')
    });
  }
}
```

### TikTok（Pixelイベント・td-js-sdk / td-web-sdk 共通）

TD の Profiles API で取得したセグメントを、既存の TikTok Pixel へ渡す。TikTok 自体の PAPI を呼ぶ実装ではない。選択時のみ、設定値・下の関数・`sendSegments` 内の呼び出しを残す。

```javascript
function syncTikTokSegments(segIds) {
  if (!window.ttq || typeof window.ttq.track !== 'function') return;
  if (!TIKTOK_EVENT_NAME || !isFilled(TIKTOK_EVENT_NAME)) return;
  if (!Array.isArray(segIds) || segIds.length === 0) return;
  // 6件は参考実装に合わせた分割方針。TikTok 公式の件数上限を意味しない
  var lot = 6;
  for (var i = 0; i < segIds.length; i += lot) {
    window.ttq.track(TIKTOK_EVENT_NAME, {
      td_segment_id: segIds.slice(i, i + lot).join(',')
    });
  }
}
```

- **送信元は共通処理のみ**: `sendSegmentsOnce` → `sendSegments` → `syncTikTokSegments`。TikTok 専用のPAPI取得・保存キー・リトライを追加しない。PAPI成功・保存値へのフォールバック・遅延応答の二重送信防止は共通処理が担当する
- **1ページ1回の意味**: セグメント集合の配信処理は1回。7件なら6件＋1件の2イベントになり、同じIDは重複させない。1PVで物理的に1イベントだけ必要な案件では、この分割方針を採用せず、受信仕様を確認して別途設計する
- **Pixel 未準備・例外**: `ttq` / `track` が無ければスキップし、自動再送しない。例外は `sendSegments` の `safeRun` で隔離し、GTM・Meta・DLPO・GAM を止めない
- **同意と受信確認**: 広告向け第三者送信なので既存の同意経路に従う。TikTok Events Manager でイベント名と `td_segment_id` を確認する。イベント送信だけで広告オーディエンスの作成が完了するとは説明しない

### DLPO

```javascript
function syncDlpoSegments(segIds) {
  if (typeof window.$ === 'undefined') return; // jQuery が必要
  if (!isFilled(DLPO_ACCOUNT_ID + DLPO_NUMBER)) return;
  window.td_seg_values = '_' + segIds.join('_') + '_';
  window.$.getScript('https://d.adlpo.com/' + DLPO_ACCOUNT_ID + '/' + DLPO_NUMBER + '/js/smartadlpo_gtm.js');
}
```

### Google Ad Manager（GAM）

セグメントIDを GAM のカスタムターゲティング（`td_cdp_segment`）に設定する。他の連携先と同じく、`sendSegments` が渡す `segIds` を使う（保存・再利用は共通処理が行う。GAM 専用の保存キーは作らない）。

```javascript
var GAM_TARGETING_KEY = 'td_cdp_segment'; // GAM 側のカスタムターゲティングキーと一致させる

function syncGamSegments(segIds) {
  window.googletag = window.googletag || { cmd: [] };
  window.googletag.cmd.push(function () {
    window.googletag.pubads().setTargeting(GAM_TARGETING_KEY, segIds.join(','));
    window.googletag.enableServices();
  });
}
```

## オフライン回帰テスト

スキルのルートで `node scripts/test-audience-sync.cjs` を実行する。現在のMarkdownコードから js / web 両経路を組み立て、モックで分割・1PV1配信・キャッシュ更新・エラー・時間切れ後の遅延応答・Pixel未準備・選択しない場合を検証する。実SDKやTikTokへの送信は行わない。実環境の受信成功とは区別して報告する。

## 注意点

- **既定の開始タイミング（両SDK共通）**: PV送信メソッドを呼んだ後、成功コールバックを待たずに PAPI と ID Sync を開始する。PV通信の失敗で連携を抑止しない。PV成功はリアルタイム属性への反映完了を保証しないため、「今のPVが反映されたセグメントを必ず取得できる」とは説明しない。成功待ちが業務要件なら別途設計する
- **呼び出し位置**: `td.trackPageview(pvTable, callProfileApi)` のようにPVのコールバックへ渡さない。親スキルの「通常のPV送信はコールバックを省略する」ルールに従い、`firePageviewOnce` 内で `td.trackPageview(pvTable);` の後に `callProfileApi();` を1回呼ぶ
- **空のセグメント**: PAPI の結果が空なら保存を消し、そのページでは送らない
- **送信回数**: 各連携先へのセグメント集合の配信は1ページ1回だけ（`sendSegmentsOnce`）。値が変わっても旧値と新値の両方は送らない。Meta / TikTok はこの1回の中で6件ずつ分割するため、7件以上なら複数イベントになる（IDの二重送信ではない）。連携先の関数は `sendSegments` 以外から呼ばない
- **送信タイミング**: 通常は PAPI の応答後に送る。応答が遅いと GAM の初回広告に間に合わない場合がある。`PAPI_TIMEOUT_MS`（既定 2000ms）は、広告の表示タイミングとあわせて設定時に確認する
- **保存の範囲**: sessionStorage はタブ単位でセッション中だけ保持される。保存するのはセグメントIDだけにし、個人情報は保存しない
- **GTMのイベント名**: `GTM_EVENT_NAME` を、GTM側のカスタムイベントトリガーと一致させる
- **戻り値の形**: `[{ values: [...] }, ...]` を前提にする（生成元の `normalizeSegmentId` に従う）。実データで形を確認する
- **受信側の確認**: Meta / TikTok Events Manager や DLPO 側の受信確認は各ベンダー側で行う。TDへの記録だけでは受信成功を確認できない
- **設定時に必ず確認**: 次の3点（反映タイミング・enableServices・値の形式）は、GAM 連携の設定時にユーザーへ確認してから実装する（`SKILL.md` ヒアリング14）。既定値のまま黙って出さない
- **GAM の反映タイミング**: Profiles API の応答は非同期。広告リクエストより後に届くと、そのページの初回リクエストには反映されない可能性がある。広告の表示を応答後に行うか、次のリフレッシュで反映させるかをヒアリングで確認する（要確認）
- **GAM の enableServices**: ページで GPT の `enableServices()` が既に呼ばれている場合は、呼び出しを1箇所に一本化する（重複時の挙動は GAM 側で要確認）
- **GAM の値の形式**: `setTargeting` にはカンマ区切りの文字列を1つの値として渡す。個別の値としてマッチさせる場合は配列で渡す形に変える（要確認）
- **失敗の隔離と未置換値**: 各連携先は `safeRun` で包み、1つの失敗が他の連携を止めないようにする。プレースホルダのままの値（`AUDIENCE_TOKEN` / `LOOKUP_KEY` / `EVENT_NAME` / DLPO のID）は `isFilled` で呼び出し・送信を止める
