# クリック計測（trackClicks）リファレンス

ページ内のクリックを自動で計測し、指定したテーブルに送る。`firePageviewOnce` の中で、`td.trackPageview(pvTable);` の直後に1回だけ呼ぶ。

## 前提

- クリックテーブル名（質問5）が無ければ、このセクションは出力しない
- v3 / v4 とも使える（`trackClicks` は両方の stub に含まれる）
- SDK 4.4 の既定値（バンドルで確認済み）
  - `tableName`: `'clicks'`（ここでは質問5の値で上書きする）
  - `ignoreAttribute`: `'td-ignore'`（この属性を付けた要素は計測しない）
  - `element`: `document`
  - `extendClickData`: 計測データに項目を追加する関数（既定は何も追加しない）

## 設定値

```javascript
var CLICK_TABLE = 'CLICK_TABLE_NAME'; // クリックテーブル名。空欄なら計測しない（質問5）
```

## 実装

```javascript
// ---- クリック計測（trackClicks） ----
function startClickTracking() {
  if (!CLICK_TABLE || !isFilled(CLICK_TABLE)) return; // 未設定なら計測しない
  td.trackClicks({ tableName: CLICK_TABLE });
}
```

呼び出し: `firePageviewOnce` の中で、`td.trackPageview(pvTable);` の直後に `safeRun(startClickTracking);` を1回だけ置く。PV を先に送り、クリック計測の失敗で PV を落とさないようにする。

## 注意点

- **1ページ1回**: SDK 4.4 は2回目以降の `trackClicks` を無視する（`_clickTrackingInstalled` で判定）。それでも呼び出しは `firePageviewOnce` の1箇所に限る
- **計測から外す要素**: サイト側で `td-ignore` 属性を付けてもらう。ヒアリングで除外要素が挙がった場合は、サイトの実装を依頼する
- **計測項目の追加**: `extendClickData` で追加できる。既定値のまま出す（必要になったら設計を別途行う）
- **同意**: クリック計測は第一者の計測。同意要否は対象サイトのポリシーで確認する（第三者への送信の同意ルールとは別）
