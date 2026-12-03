# イベントトラッキング設計リファレンス

## 5-1. Playwrightによるイベント探索

特殊イベント（カート追加、購入、お気に入り登録等）がヒアリングで挙がった場合、またはdataLayer分析でECイベントが検出された場合に実行する。

### カートイベントの探索例

1. `mcp__playwright__browser_navigate` で商品詳細ページを開く
2. `mcp__playwright__browser_snapshot` でページ構造を確認し、「カートに追加」ボタンを特定
3. `mcp__playwright__browser_click` で「カートに追加」ボタンをクリック
4. クリック後の変化を確認：
   - `mcp__playwright__browser_evaluate` でdataLayer変化を確認:
     ```javascript
     (() => {
       if (typeof dataLayer !== 'undefined') {
         const recent = dataLayer.filter(e =>
           e.event === 'add_to_cart' || e.event === 'addToCart' ||
           (e.ecommerce && e.ecommerce.add)
         );
         return JSON.stringify(recent, null, 2);
       }
       return 'No dataLayer events found';
     })()
     ```
   - `mcp__playwright__browser_snapshot` でクリック後のUI変化（モーダル、カート数バッジ等）を確認
   - `mcp__playwright__browser_network_requests`（`filter: "treasuredata|google-analytics|collect"` 等）でネットワークリクエストを確認

### 探索対象イベント

| イベント | 操作シミュレーション | 確認ポイント |
|---------|-------------------|------------|
| カート追加 | 商品詳細→「カートに追加」クリック | dataLayer `add_to_cart`、商品ID/名前/価格/数量 |
| カート削除 | カートページ→「削除」クリック | dataLayer `remove_from_cart`、商品ID |
| 購入完了 | チェックアウトフロー確認（到達可能な範囲で） | dataLayer `purchase`、注文ID/合計金額/商品リスト |
| お気に入り登録 | 商品詳細→「お気に入り」ボタンクリック | dataLayer `add_to_wishlist`、商品ID |
| 検索 | 検索フォーム→キーワード入力→検索実行 | 検索キーワード、検索結果数 |
| 会員登録/ログイン | フォームページの構造確認（実行はしない） | フォームフィールド、リダイレクト先 |

### 安全ルール
- 購入やログイン等、不可逆な操作は**ページ構造とdataLayerの確認のみ**に留める
- カート追加やお気に入り等の副作用が小さい操作は実際にクリックして挙動を確認してよい
- Playwrightで到達できないページ（要ログイン等）はAskUserQuestionでユーザーにスクリーンショットやdataLayerの共有を依頼する

---

## 5-2. テーブル設計の提案（Pattern A / Pattern B）

AskUserQuestionで以下を提示し選択してもらう：

> イベントデータのテーブル設計について、2つのパターンがあります。どちらを採用しますか？
>
> **Pattern A: イベント別テーブル**（個別テーブル方式）
> イベントの種類ごとに専用テーブルを作成。各テーブルのカラムがイベントに最適化され、テーブル名でデータの内容が明確。
>
> **Pattern B: 統合テーブル**（シングルテーブル方式）
> 全イベントを1つのテーブル（例: `web_events`）に集約し、`td_event_name` カラムでイベント種別を区別。JOINなしでイベント横断分析が可能。
>
> **推奨を聞きたい** — サイト規模やイベント数に応じた推奨を提示します。

`mcp__work__render_react` でサンプルデータを視覚的に表示する。利用できない場合はマークダウンテーブルで代替。

### Pattern A サンプルデータ

テーブル: `cart_events`

| time | td_client_id | td_session_id | action | product_id | product_name | price | quantity | td_url |
|------|-------------|---------------|--------|-----------|-------------|-------|----------|--------|
| 1713500000 | abc-123 | sess-001 | add_to_cart | P001 | スニーカーA | 12800 | 1 | /product/P001 |
| 1713500100 | abc-123 | sess-001 | remove_from_cart | P001 | スニーカーA | 12800 | 1 | /cart |

テーブル: `purchase_events`

| time | td_client_id | td_session_id | order_id | total_amount | item_count | payment_method | td_url |
|------|-------------|---------------|----------|-------------|------------|---------------|--------|
| 1713500200 | abc-123 | sess-001 | ORD-123 | 12800 | 1 | credit_card | /checkout/complete |

テーブル: `favorite_events`

| time | td_client_id | td_session_id | action | product_id | product_name | td_url |
|------|-------------|---------------|--------|-----------|-------------|--------|
| 1713500300 | def-456 | sess-002 | add_favorite | P002 | ジャケットB | /product/P002 |

### Pattern B サンプルデータ

テーブル: `web_events`

| time | td_client_id | td_session_id | td_event_name | event_action | product_id | product_name | price | quantity | order_id | total_amount | td_url |
|------|-------------|---------------|--------------|-------------|-----------|-------------|-------|----------|----------|-------------|--------|
| 1713500000 | abc-123 | sess-001 | add_to_cart | add | P001 | スニーカーA | 12800 | 1 | | | /product/P001 |
| 1713500200 | abc-123 | sess-001 | purchase | complete | | | | | ORD-123 | 12800 | /checkout/complete |
| 1713500300 | def-456 | sess-002 | add_favorite | add | P002 | ジャケットB | | | | | /product/P002 |

### 推奨基準

- イベント種類が **3種類以下** → Pattern B（統合テーブル）推奨。管理が簡単
- イベント種類が **4種類以上** かつ各イベントの **カラムが大きく異なる** → Pattern A 推奨
- 迷う場合は **Pattern B** 推奨（後からイベント追加が容易、`WHERE td_event_name = 'xxx'` でフィルタ可能）

---

## 5-3. イベントタグの生成

### Pattern A の場合

イベントごとに別テーブルへ送信：

```javascript
// カート追加イベント（GTMカスタムHTML: トリガー=カート追加クリック）
td.set('cart_events', {
  action: 'add_to_cart',
  product_id: '{{product_id}}',
  product_name: '{{product_name}}',
  price: {{price}},
  quantity: {{quantity}}
});
td.trackPageview('cart_events');
```

### Pattern B の場合

全イベントを統合テーブルへ送信し `td_event_name` で区別：

```javascript
// カート追加イベント（GTMカスタムHTML: トリガー=カート追加クリック）
td.set('web_events', {
  td_event_name: 'add_to_cart',
  event_action: 'add',
  product_id: '{{product_id}}',
  product_name: '{{product_name}}',
  price: {{price}},
  quantity: {{quantity}}
});
td.trackPageview('web_events');

// 購入完了イベント（GTMカスタムHTML: トリガー=購入完了ページ）
td.set('web_events', {
  td_event_name: 'purchase',
  event_action: 'complete',
  order_id: '{{order_id}}',
  total_amount: {{total_amount}},
  item_count: {{item_count}},
  payment_method: '{{payment_method}}'
});
td.trackPageview('web_events');
```

### 共通ルール（Pattern A/B 共通）

- SDK Loaderは不要（PVタグで既に読み込み済み）
- `td` インスタンスはPVタグで初期化済みのものを使用
- `collectTags` もPVタグで実行済みなので不要
- セッション管理カラムはPVタグで `$global` にセット済みなので自動付与
- データ送信は **`trackPageview`** を使用（`trackEvent` は使わない）
- `trackPageview` の第2・第3引数は成功・失敗コールバックであり、通常は省略する。空の `function () {}` を付けず、コールバックから別の送信メソッドを呼ばない
- 1回のイベント発火につき `trackPageview` は1回だけ呼ぶ。GTMで同じイベントタグに重複トリガーを設定しない
- GTMトリガーをイベントに合わせて設定する旨をユーザーに説明
- dataLayerから取得する値は `{{GTM変数名}}` 形式でプレースホルダを記述し、GTM側でdataLayer変数を設定するよう案内
- PVタグの `firePageviewOnce` ガードをイベントタグへそのまま流用しない。イベントタグは実際のイベント発生ごとに1レコード送るが、1回のトリガー実行内では1回だけ送信する
- GTMプレビューで1回のクリック/dataLayerイベントにつきTD送信リクエストが1件であることを確認する
