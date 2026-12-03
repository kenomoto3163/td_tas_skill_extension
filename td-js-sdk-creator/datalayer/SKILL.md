# dataLayer探索・GA4 eコマースイベントリファレンス

## Playwrightによるサイト構造・dataLayer探索

### サイト基本構造の確認

1. `mcp__playwright__browser_snapshot` でページ構造（ナビゲーション、主要リンク、フォーム要素）を把握
2. `mcp__playwright__browser_evaluate` で以下のメタ情報を取得:

   ```javascript
   (() => {
     const metas = {};
     document.querySelectorAll('meta').forEach(m => {
       const key = m.getAttribute('name') || m.getAttribute('property') || m.getAttribute('http-equiv');
       if (key) metas[key] = m.getAttribute('content');
     });
     return JSON.stringify({ title: document.title, metas }, null, 2);
   })()
   ```

3. 提案対象：
   - 取得推奨meta tag（keywords, description, og:title等）
   - 有用なclass名やdata属性
   - ページタイプ判別に使えるURL構造やDOM要素

### dataLayer変数の探索

1. `mcp__playwright__browser_evaluate` で以下を実行:

   ```javascript
   (() => {
     if (typeof dataLayer !== 'undefined' && Array.isArray(dataLayer)) {
       return JSON.stringify(dataLayer, null, 2);
     }
     return 'dataLayer is not defined';
   })()
   ```

2. dataLayerが存在する場合、以下を分析してユーザーに提示：
   - **ECイベント**: GA4 eコマースイベント（下記リファレンス参照）
   - **ページ情報**: `pageType`, `pageCategory`, `contentGroup` 等
   - **ユーザー情報**: `userId`, `memberRank`, `loginStatus` 等
   - **カスタムイベント**: サイト独自のイベント

3. 複数ページタイプで確認（トップ、商品一覧、商品詳細、カート）

4. 有用な変数は GTM dataLayer変数として `td.set` でTDに送信するコードを提案

### ネットワークリクエストの確認（オプション）

`mcp__playwright__browser_network_requests`（`filter: "treasuredata|google-analytics|facebook|doubleclick"` 等）で既存トラッキング発火状況を確認。

### Playwrightフォールバック

Playwrightが利用できない場合、WebFetchでHTML取得 + AskUserQuestionでコンソール実行を依頼：

```javascript
JSON.stringify(typeof dataLayer !== 'undefined' ? dataLayer : 'dataLayer is not defined', null, 2);
```

---

## GA4 eコマースdataLayerイベントリファレンス

**ECサイトではこれらのイベントが `dataLayer.push()` で発火している場合が多い。検出された場合はTDへの取得を積極的に推奨すること。**

### イベント一覧

| イベント名 | タイミング | 主要パラメータ |
|-----------|----------|--------------|
| `view_item_list` | 商品一覧/カテゴリページ表示 | `item_list_id`, `item_list_name`, `items[]` |
| `select_item` | 一覧から商品をクリック | `item_list_id`, `item_list_name`, `items[]` |
| `view_item` | 商品詳細ページ表示 | `currency`, `value`, `items[]` |
| `add_to_wishlist` | お気に入り/ほしいものリストに追加 | `currency`, `value`, `items[]` |
| `add_to_cart` | カートに商品追加 | `currency`, `value`, `items[]` |
| `remove_from_cart` | カートから商品削除 | `currency`, `value`, `items[]` |
| `view_cart` | カートページ表示 | `currency`, `value`, `items[]` |
| `begin_checkout` | 購入手続き開始 | `currency`, `value`, `coupon`, `items[]` |
| `add_shipping_info` | 配送情報入力完了 | `currency`, `value`, `coupon`, `shipping_tier`, `items[]` |
| `add_payment_info` | 支払い情報入力完了 | `currency`, `value`, `coupon`, `payment_type`, `items[]` |
| `purchase` | 購入完了 | `transaction_id`, `value`, `tax`, `shipping`, `currency`, `coupon`, `items[]` |
| `refund` | 返品・返金 | `transaction_id`, `value`, `currency`, `items[]` |
| `view_promotion` | プロモーション表示 | `items[]`（promotion_id, promotion_name, creative_name, creative_slot） |
| `select_promotion` | プロモーションクリック | `items[]`（promotion_id, promotion_name） |

### items[] 配列の共通パラメータ

| パラメータ | 型 | 説明 |
|-----------|---|------|
| `item_id` | string | 商品ID（SKU等） |
| `item_name` | string | 商品名 |
| `affiliation` | string | 店舗/ブランド |
| `coupon` | string | 適用クーポン |
| `discount` | number | 割引額 |
| `index` | number | リスト内の位置 |
| `item_brand` | string | ブランド名 |
| `item_category` | string | カテゴリ（第1階層） |
| `item_category2` | string | カテゴリ（第2階層） |
| `item_category3` | string | カテゴリ（第3階層） |
| `item_category4` | string | カテゴリ（第4階層） |
| `item_category5` | string | カテゴリ（第5階層） |
| `item_list_id` | string | 表示元リストID |
| `item_list_name` | string | 表示元リスト名 |
| `item_variant` | string | バリエーション（色/サイズ等） |
| `location_id` | string | 場所ID |
| `price` | number | 単価 |
| `quantity` | number | 数量 |

### dataLayer.push() のサンプル構造

**view_item（商品詳細表示）:**
```javascript
dataLayer.push({
  event: 'view_item',
  ecommerce: {
    currency: 'JPY',
    value: 12800,
    items: [{
      item_id: 'SKU-001',
      item_name: 'スニーカーA',
      item_brand: 'BrandX',
      item_category: 'シューズ',
      item_category2: 'スニーカー',
      price: 12800,
      quantity: 1
    }]
  }
});
```

**add_to_cart（カート追加）:**
```javascript
dataLayer.push({
  event: 'add_to_cart',
  ecommerce: {
    currency: 'JPY',
    value: 12800,
    items: [{
      item_id: 'SKU-001',
      item_name: 'スニーカーA',
      item_brand: 'BrandX',
      item_category: 'シューズ',
      price: 12800,
      quantity: 1
    }]
  }
});
```

**purchase（購入完了）:**
```javascript
dataLayer.push({
  event: 'purchase',
  ecommerce: {
    transaction_id: 'T_12345',
    value: 25600,
    tax: 2327,
    shipping: 500,
    currency: 'JPY',
    coupon: 'SUMMER_SALE',
    items: [
      {
        item_id: 'SKU-001',
        item_name: 'スニーカーA',
        price: 12800,
        quantity: 1
      },
      {
        item_id: 'SKU-002',
        item_name: 'ジャケットB',
        price: 12800,
        quantity: 1
      }
    ]
  }
});
```

### Playwright探索時のGA4イベント検出スクリプト

dataLayer内のGA4 eコマースイベントを一括検出する：

```javascript
(() => {
  if (typeof dataLayer === 'undefined') return 'dataLayer is not defined';
  const ecEvents = ['view_item_list','select_item','view_item','add_to_wishlist',
    'add_to_cart','remove_from_cart','view_cart','begin_checkout',
    'add_shipping_info','add_payment_info','purchase','refund',
    'view_promotion','select_promotion'];
  const found = dataLayer.filter(e => ecEvents.includes(e.event));
  return JSON.stringify({
    detected_events: [...new Set(found.map(e => e.event))],
    details: found
  }, null, 2);
})()
```

### TDへの送信時のカラムマッピング推奨

GA4 eコマースイベントをTDに送信する際は、`ecommerce` オブジェクト内のネストを**フラット化**してTDカラムにマッピングする：

| GA4パス | TDカラム名（推奨） | 型 |
|---------|-------------------|---|
| `event` | `td_event_name` | string |
| `ecommerce.transaction_id` | `transaction_id` | string |
| `ecommerce.value` | `revenue` | float |
| `ecommerce.tax` | `tax` | float |
| `ecommerce.shipping` | `shipping` | float |
| `ecommerce.currency` | `currency` | string |
| `ecommerce.coupon` | `coupon` | string |
| `ecommerce.shipping_tier` | `shipping_tier` | string |
| `ecommerce.payment_type` | `payment_type` | string |
| `ecommerce.items[0].item_id` | `product_id` | string |
| `ecommerce.items[0].item_name` | `product_name` | string |
| `ecommerce.items[0].item_brand` | `product_brand` | string |
| `ecommerce.items[0].item_category` | `product_category` | string |
| `ecommerce.items[0].price` | `product_price` | float |
| `ecommerce.items[0].quantity` | `product_quantity` | int |
| `ecommerce.items[0].item_variant` | `product_variant` | string |
| `ecommerce.items[0].discount` | `product_discount` | float |
| `ecommerce.items[0].coupon` | `product_coupon` | string |

**注意**: `items[]` が複数商品を含む場合（purchase等）、1商品1レコードに展開するか、JSON文字列として1レコードに格納するかをユーザーに確認する。推奨は**1商品1レコード展開**（後のSQL分析が容易）。

---

## 会員ID（ログインID）探索

ログイン機能があるサイトでは会員IDが必ず存在する。以下の3箇所を順に探索する。

### 探索手順

**1. Cookie内の会員ID**

`cookie-analysis/SKILL.md` の探索で以下のパターンに該当するCookieがないか確認する：
- `member_id`, `user_id`, `customer_id`, `login_id`, `uid`
- `_logged_in_*`, `auth_*`, `session_user_*`

**2. dataLayer内の会員ID**

`mcp__playwright__browser_evaluate` で以下を実行：

```javascript
(() => {
  if (typeof dataLayer === 'undefined') return 'dataLayer not defined';
  const userKeys = ['userId', 'user_id', 'customerId', 'customer_id',
    'memberId', 'member_id', 'loginId', 'login_id', 'uid',
    'userID', 'customerID', 'memberID'];
  const found = {};
  dataLayer.forEach(entry => {
    userKeys.forEach(key => {
      if (entry[key] !== undefined) found[key] = entry[key];
    });
    // GA4 user_id
    if (entry.user_properties) {
      Object.keys(entry.user_properties).forEach(k => {
        if (k.toLowerCase().includes('id') || k.toLowerCase().includes('member')) {
          found['user_properties.' + k] = entry.user_properties[k];
        }
      });
    }
  });
  return Object.keys(found).length > 0
    ? JSON.stringify(found, null, 2)
    : 'No user ID found in dataLayer';
})()
```

**3. HTMLソース内の会員ID**

`mcp__playwright__browser_evaluate` で以下を実行：

```javascript
(() => {
  // JavaScript変数として埋め込まれているケース
  const candidates = ['userId', 'user_id', 'customerId', 'customer_id',
    'memberId', 'member_id', 'loginId', 'uid', 'USER_ID', 'MEMBER_ID'];
  const found = {};
  candidates.forEach(name => {
    try {
      const val = eval(name);
      if (val !== undefined && val !== null && val !== '') found[name] = val;
    } catch(e) {}
  });
  // data-user-id 等のdata属性
  const els = document.querySelectorAll('[data-user-id],[data-member-id],[data-customer-id],[data-uid]');
  els.forEach(el => {
    Array.from(el.attributes).forEach(attr => {
      if (attr.name.startsWith('data-') && attr.name.includes('id')) {
        found[attr.name] = attr.value;
      }
    });
  });
  // meta tag
  const metaUser = document.querySelector('meta[name="user-id"],meta[name="member-id"],meta[name="customer-id"]');
  if (metaUser) found['meta:' + metaUser.getAttribute('name')] = metaUser.getAttribute('content');

  return Object.keys(found).length > 0
    ? JSON.stringify(found, null, 2)
    : 'No user ID found in HTML source';
})()
```

### 見つからなかった場合

上記3箇所すべてで会員IDが見つからない場合、**AskUserQuestionで以下を問い合わせる**：

> ログイン機能があるサイトのようですが、会員ID（ユーザーID）の取得方法が特定できませんでした。以下を教えてください：
> 1. 会員IDはどこに格納されていますか？（Cookie名、JavaScript変数名、API等）
> 2. 会員IDの形式は？（数値、メールアドレス、UUID等）
> 3. 非ログイン時はどう扱いますか？（空欄/ゲストID等）

### TDへの送信

会員IDは `td.set('$global', 'member_id', value)` でグローバルに設定し、PVタグ・イベントタグの全レコードに自動付与されるようにする。

---

## ハッシュ化PII（Email/電話番号）の取得

### 検出対象

購買イベント（`purchase`）やログインイベントのdataLayerに、以下のようなハッシュ化されたPIIが含まれる場合がある：

| dataLayerキー例 | 内容 |
|----------------|------|
| `user_data.email_address` / `user_data.sha256_email_address` | ハッシュ化メールアドレス |
| `user_data.phone_number` / `user_data.sha256_phone_number` | ハッシュ化電話番号 |
| `enhanced_conversions.email` | Google Enhanced Conversions用ハッシュ |
| `hashed_email`, `em` | Meta CAPI用ハッシュ |
| `hashed_phone`, `ph` | Meta CAPI用ハッシュ |

### Playwright検出スクリプト

```javascript
(() => {
  if (typeof dataLayer === 'undefined') return 'dataLayer not defined';
  const piiKeys = ['email', 'phone', 'em', 'ph', 'hashed_email', 'hashed_phone',
    'sha256_email', 'sha256_phone', 'email_address', 'phone_number'];
  const found = [];
  const searchObj = (obj, path) => {
    if (!obj || typeof obj !== 'object') return;
    Object.keys(obj).forEach(key => {
      const lk = key.toLowerCase();
      if (piiKeys.some(p => lk.includes(p))) {
        found.push({ path: path + '.' + key, value: obj[key] });
      }
      if (typeof obj[key] === 'object') searchObj(obj[key], path + '.' + key);
    });
  };
  dataLayer.forEach((entry, i) => searchObj(entry, 'dataLayer[' + i + ']'));
  return found.length > 0 ? JSON.stringify(found, null, 2) : 'No hashed PII found';
})()
```

### 取得提案

ハッシュ化PIIが検出された場合、以下の理由とともにTDへの取得を提案する：

- **広告コンバージョン連携**: Google Enhanced Conversions、Meta CAPI、LINE Tag等でハッシュ化Email/電話番号が必要。TDに蓄積しておくことで、Activation経由で広告プラットフォームに送信可能
- **ID連携・名寄せ**: ハッシュ化Emailをキーとしてオフラインデータ（CRM/POS）との突合が可能
- **プライバシー**: ハッシュ化済みのため、TDに格納してもPII原文は保持しない

TDカラム名推奨：
- `hashed_email` — SHA-256ハッシュ化メールアドレス
- `hashed_phone` — SHA-256ハッシュ化電話番号
