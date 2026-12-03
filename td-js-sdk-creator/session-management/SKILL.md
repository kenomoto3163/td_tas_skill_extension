# セッション管理リファレンス

TD JS SDKにはセッション管理機能がないため、sessionStorageを使ってクライアントサイドで管理する。

## カラム仕様

| カラム名 | 型 | 説明 |
|---------|---|------|
| `td_session_id_js` | string | セッション単位のユニークID。タブ/ウィンドウを閉じるまで維持 |
| `td_session_number` | int | セッション内のページ遷移連番。1から始まりインクリメント |
| `is_landing` | int | 初回流入判定。`1` = ランディングページ、`0` = 2ページ目以降 |
| `landing_referrer` | string | 初回流入時の `document.referrer`。セッション中保持 |
| `landing_utm_source` | string | 初回流入時の `utm_source`。セッション中保持 |
| `landing_utm_medium` | string | 初回流用時の `utm_medium`。セッション中保持 |
| `landing_utm_campaign` | string | 初回流入時の `utm_campaign`。セッション中保持 |

## 動作ルール

- **セッションID**: sessionStorageに `_td_session_id` が存在しなければ新規生成（UUID v4形式）、存在すれば再利用
- **セッション番号**: sessionStorageに `_td_session_number` が存在しなければ `1` を設定、存在すれば +1
- **初回流入フラグ**: `td_session_number === 1` なら `1`、それ以外は `0`
- **UTMパラメータ・リファラ**: 初回流入時のみ取得しsessionStorageに保存。2ページ目以降はsessionStorageから読み出し
- sessionStorageはタブ/ウィンドウ単位で独立。閉じると消えるため自然にセッション切れ
- **sessionStorage が使えない場合**（ブラウザ設定で無効、アクセス時に例外など）: セッション項目（`td_session_id_js` / `td_session_number` / `is_landing` / `landing_*`）はすべて空文字にし、タグは止めずにPVを送る。sessionStorage には必ず `tdStorageGet` / `tdStorageSet` / `tdStorageRemove` を通してアクセスし、直接呼ばない

## SDKのUTM自動収集との関係

TD JS SDK 4.4+はページロード時にURLにUTMパラメータがあれば自動収集する。ただし**そのページのURL**にUTMがある場合のみで、セッション中保持はしない。

| カラム | 動作 | 用途 |
|-------|------|------|
| SDK自動収集の `utm_source` 等 | URLにある時だけ付与 | 各ページのUTMパラメータ（リアルタイム） |
| `landing_utm_source` 等 | セッション中ずっと保持 | 初回流入のアトリビューション分析 |

## 実装コード

```javascript
var generateUUID = function () {
  var d = new Date().getTime();
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    d += performance.now();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    var r = (d + Math.random() * 16) % 16 | 0;
    d = Math.floor(d / 16);
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
};

var getUrlParam = function (name) {
  var params = new URLSearchParams(window.location.search);
  return params.get(name) || '';
};

// sessionStorage が使えるか確認する（無効・例外の環境では null）
var tdStorage = (function () {
  try {
    var testKey = '__td_storage_test__';
    window.sessionStorage.setItem(testKey, '1');
    window.sessionStorage.removeItem(testKey);
    return window.sessionStorage;
  } catch (e) {
    return null;
  }
})();

function tdStorageGet(key) {
  if (!tdStorage) return null;
  try { return tdStorage.getItem(key); } catch (e) { return null; }
}

function tdStorageSet(key, value) {
  if (!tdStorage) return;
  try { tdStorage.setItem(key, value); } catch (e) {}
}

function tdStorageRemove(key) {
  if (!tdStorage) return;
  try { tdStorage.removeItem(key); } catch (e) {}
}

// sessionStorage が使えない場合、セッション項目はすべて空にする（PVは送る）
var tdSessionId = '';
var tdSessionNumber = '';
var isLanding = '';
var landingReferrer = '';
var landingUtmSource = '';
var landingUtmMedium = '';
var landingUtmCampaign = '';

if (tdStorage) {
  tdSessionId = tdStorageGet('_td_session_id');
  if (!tdSessionId) {
    tdSessionId = generateUUID();
    tdStorageSet('_td_session_id', tdSessionId);
  }

  tdSessionNumber = parseInt(tdStorageGet('_td_session_number') || '0', 10) + 1;
  tdStorageSet('_td_session_number', String(tdSessionNumber));

  isLanding = (tdSessionNumber === 1) ? 1 : 0;

  if (isLanding === 1) {
    tdStorageSet('_td_landing_referrer', document.referrer || '');
    tdStorageSet('_td_landing_utm_source', getUrlParam('utm_source'));
    tdStorageSet('_td_landing_utm_medium', getUrlParam('utm_medium'));
    tdStorageSet('_td_landing_utm_campaign', getUrlParam('utm_campaign'));
  }

  landingReferrer = tdStorageGet('_td_landing_referrer') || '';
  landingUtmSource = tdStorageGet('_td_landing_utm_source') || '';
  landingUtmMedium = tdStorageGet('_td_landing_utm_medium') || '';
  landingUtmCampaign = tdStorageGet('_td_landing_utm_campaign') || '';
}
```

> **注意**: TDに送信するカラム名は `td_session_id_js`。sessionStorage内部のキー `_td_session_id` は変更しない。
