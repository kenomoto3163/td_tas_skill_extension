# Cookie自動探索・分析リファレンス

## Playwrightによる自動Cookie探索

### 探索手順

1. **`mcp__playwright__browser_navigate`** で対象サイトのトップページを開く
2. **`mcp__playwright__browser_evaluate`** で以下を実行しCookie一覧を取得:

   ```javascript
   (() => {
     return JSON.stringify(
       document.cookie.split('; ').filter(c => c).reduce((a, c) => {
         const p = c.split('=');
         a[p[0]] = p.slice(1).join('=');
         return a;
       }, {}),
       null, 2
     );
   })()
   ```

3. 主要なサブページ（商品詳細、カート、マイページ等）にも `browser_navigate` で遷移し、同じ `browser_evaluate` でCookieを取得。**最低2-3ページ**で確認する
4. 取得した全Cookie JSONをマージして分析する

### Playwrightが利用できない場合のフォールバック

AskUserQuestionで以下を提示：

> 対象サイトをブラウザで開き、デベロッパーツールのコンソールで以下を実行して、結果を貼り付けてください：

```javascript
JSON.stringify(document.cookie.split('; ').reduce(function(a, c) { var p = c.split('='); a[p[0]] = p.slice(1).join('='); return a; }, {}), null, 2);
```

## Cookie分析ルール

### 分析対象外（自動除外）

以下はTD JS SDKが自動管理するため、分析・提案の対象外とする：

- `_td` — ユーザー識別用Cookie（SDK自動発行）
- `_td_ssc_id` — SSC Cookie（SSC機能で自動発行）

### 3カテゴリ分類

残りのCookieを以下に分類してユーザーに提示する：

#### 1. collectTags対応Cookie（自動収集される）

`collect-tags/SKILL.md` の13ベンダーリファレンスと照合し、一致するCookieをリストアップ。`collectTags()` で自動取得されるため追加コード不要。

#### 2. collectTags対象外だが取得を推奨するCookie

以下のパターンに該当するCookieを発見した場合、`getCookieByName` + `td.set('$global', ...)` または `collectTags` の `cookies` オプションでの取得を提案する：

| パターン | Cookie例 | 用途 |
|---------|---------|------|
| アクセス解析ツール | `_gid`, `_ga_*`（GA4ストリームID）, `_clck`, `_clsk`（Microsoft Clarity）, `ajs_*`（Segment） | GA4セッション、Clarity、Segment等のID連携 |
| A/Bテスト・最適化 | `_vis_opt_*`（VWO）, `_optimizely*`, `ab.storage.*`（Amplitude） | テストバリアント情報 |
| チャット・CRM | `hubspotutk`, `__hs*`（HubSpot）, `intercom-*`, `_BEAMER_*` | CRMリード紐付け |
| CDP・DMP | `_scid`（Salesforce CDP）, `_dmd*`（Adobe）, `_bm*`（BlueKai） | 他CDPとのID連携 |
| ECプラットフォーム | `cart_*`, `_shopify*`, `ec_*`, `recent_*` | カート・購買状態 |
| 同意管理 | `_consent*`, `euconsent-v2`（IAB TCF）, `OptanonConsent`（OneTrust） | 同意状態の記録 |
| 自社独自Cookie | `member_id`, `user_*`, `session_*`, `login_*` | 会員ID・ログイン状態 |
| 広告（collectTags未対応） | `_uetsid`, `_uetvid`（Microsoft Ads）, `_rdt_uuid`（Reddit）, `li_sugr`（LinkedIn） | collectTags未対応の広告プラットフォーム |

各Cookieについて以下を説明する：
- **何のために取得するか**（用途）
- **TDでどう活用できるか**（分析・セグメント・連携等）
- 取得する/しないはユーザーに選んでもらう

#### 3. 取得不要なCookie

ブラウザ内部・フレームワーク技術用（`JSESSIONID`, `csrf_*`, `__cf_bm` 等）。分類だけ示し取得不要である旨を簡潔に伝える。

## collectTags cookiesオプション活用

collectTags対象外のCookieのうち、単純に値を取得するだけで良いものは `collectTags` の `cookies` オプションで追加取得可能：

```javascript
td.collectTags({
  vendors: ['meta', 'google_ads'],
  cookies: ['hubspotutk', '_gid', '_clck']
});
```

用途を考慮して `cookies` オプションと `getCookieByName` のどちらが適切か判断する。
