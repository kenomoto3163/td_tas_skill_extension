# RT 2.0 クライアント直接連携（Public Personalization API）

ブラウザから `fetch` で RT 2.0 の Public API を呼び、独自の画面ロジックで `offers` を使う経路。**Personalization Studio のキャンペーン自動描画・Web SDK の代替ではない。** 実装前に用途を確認し、Studio の配信・自動描画には `../web-sdk/SKILL.md`、サーバーで秘密やPIIを扱う場合は `../server-side/SKILL.md` を使う。

出典: [公式クライアント側ガイド](https://docs.treasure.ai/products/customer-data-platform/real-time/real-time-personalization-2-0-client-side-use-case-guide#introduction-and-overview)（確認日 2026-12-03）。資料には「将来のSDK対応」の記述もあるため、HTTP仕様とSDK対応状況を混同しない。

## 1. 方式の違い

| 項目 | ブラウザ直接 | サーバー間 |
|---|---|---|
| 宛先 | `https://{region}.p13n.in.treasuredata.com/public/{DB}/{table}` | 同ホストの `/{DB}/{table}` |
| サービス・トークン | **Publicのみ** | Private等、接続先の設定に従う |
| Origin / CORS | TD側の許可Origin・Publicトークンで検証 | ブラウザCORSは不要。中継APIのCORSは別途設定 |
| IP制限 | Publicサービスには設定不可 | Privateサービスは設定可 |
| 入力 | **非機密・非PIIのみ**。ハッシュ化PIIも送らない | 認証・権限・同意を確認したサーバー側で扱う |
| 応答 | Sensitive属性を1つでも含む**セクション全体が `{}`** | 認可次第でSensitive属性を含み得る。ブラウザへの中継時は別途出力制限が必要 |

`fetchUserSegments`（RT 1.0 / Profiles API）のGET・lookup・セグメント配列とは異なる。`offers` を `audience-sync` の `values` として渡さない。必要なら明示的に変換設計する。

## 2. ヒアリング（AskUserQuestion）

- **C1 用途**: Studioの自動描画か、独自のテキスト差し替え等か。既存SDK・GTM・サーバーの送信/描画担当も確認する
- **C2 接続先**: リージョン、DB、イベントテーブル、Publicサービス、許可Origin。本番・検証環境を分離する。US / Tokyo / EU01の既知ホストは下記。AP02は資料に載っていないため確認前に推定しない
- **C3 資格情報**: Public `WP13n-Token`（`ACCOUNT/REACTOR/TOKEN`）と、Write-Only（書き込み専用）APIキー。Write-Onlyキーはブラウザに配置してよい仕様として確認済みなので、公開可否は再質問しない。キーの権限種別と接続先は確認し、管理・読取キーやPrivateトークンは使わない。案件固有の実値を汎用SkillやGitに保存しない
- **C4 IDと入力**: 同意後に使える非PIIの匿名IDと、転送フィールドを確定する。メール、電話番号、住所、ハッシュ化PII、生の顧客データ・機密ルールは除外する。一般計測用の `$global` / collectTags / dataLayer を丸ごと流用しない
- **C5 表示契約**: offer名、属性alias、競合時の優先順位、既定表示、タイムアウト（例500msは実装側の初期値。SLAではない）。`innerHTML` を使わず、許可したaliasを `textContent` に反映する
- **C6 実行点**: ページ/SPAルート/業務イベントごとに1回。SDK・直接fetch・サーバーの同じ論理イベントを重複送信しない。別テーブルでも二重評価やカウンター加算になり得る

**資格情報の確定方針**: 公式例の `Authorization: TD1 <WRITE API KEY>` に従い、Write-Onlyキーのブラウザ配置は可能として扱う（ユーザー確認済み）。資料の一般的なキー非公開の注意と区別し、管理・読取キーやサーバー専用キーは出さない。キー文字列だけでは権限やトークン種別を判定できないため、種別は設定元で確認する。

## 3. Console準備

1. RT 2.0全体とM2クライアント側機能の有効化・権限をアカウント担当に確認する。UIが無ければ旗の変更を推測で行わない
2. Parent Segment → Personalization Configuration → **Publicサービス**を作成。サービスのPublic/Private型は作成後に変更不可。既存Privateサービスを転用せず、Public用を別作成する
   - ここでいうサービスはConsole上のRTパーソナライズサービスで、TDのAPIキーではない。Public/Privateはサービス作成時に決まり、配下にその種類のトークンを発行する。既存Publicサービスが適合すれば再利用し、Privateしか無い場合はPublicサービスとそのトークンを別途作る。既存Privateサービスは削除・変更しない。
3. Publicトークンを追加。PublicではAllowed IPsを設定しない（Privateのみ）。上限は資料時点でサービス50・Parent Segment200。許可Originも対象環境で確認する
4. イベントテーブル・フィルタ・ID Stitchingを設定。キーは非PII、一意で安定したもの。変更/再起動/Workflow実行は影響確認と個別承認を得る
5. Single/List/Imported BatchのSensitivityを設定。CounterはNon-Sensitive。Public向けpayloadの全属性を確認する。`offers['section'] = {}` はSensitiveによる伏せ字の可能性があるので、解除せず設計を見直す
6. 本文にメール等が出る公式例でも、本スキルの非PII原則に反する入力/出力はコピーしない。属性をNon-Sensitiveに変えて伏せ字を回避しない

## 4. クライアントライブラリ例（独自画面向け）

同意が確定した経路で生成・呼び出しを行う。以下の `confirmed` はコード上の承認スイッチにすぎず、TD側の認可・CORSを代替しない。未設定・未承認・不正入力ではHTTP送信しない。

```javascript
function createRtPublicClient(config) {
  var allowedHosts = [
    'us01.p13n.in.treasuredata.com',
    'ap01.p13n.in.treasuredata.com',
    'eu01.p13n.in.treasuredata.com'
  ];
  var allowedFields = [
    'td_client_id', 'td_url', 'td_path', 'product_name',
    'product_category', 'product_list', 'category_list'
  ]; // C4で値の意味も確認。許可名でもURLクエリ等にPIIが入らないこと
  var placeholder = /PLACEHOLDER|YOUR_|<[^>]+>/;
  var inflight = Object.create(null);

  function configured() {
    try {
      var u = new URL(config.baseUrl);
      return config.confirmed === true &&
        config.tokenType === 'public' && config.keyType === 'write-only' &&
        allowedHosts.indexOf(u.hostname) !== -1 && u.protocol === 'https:' &&
        !u.username && !u.password && !u.port &&
        (u.pathname === '/' || u.pathname === '') && !u.search && !u.hash &&
        /^[A-Za-z0-9_]+$/.test(config.database || '') &&
        /^[A-Za-z0-9_]+$/.test(config.table || '') &&
        typeof config.writeKey === 'string' && config.writeKey.trim().length > 0 &&
        typeof config.token === 'string' && /^\d+\/\d+\/[^\s/]+$/.test(config.token) &&
        !placeholder.test([config.baseUrl, config.database, config.table, config.writeKey, config.token].join(' ')) &&
        typeof config.timeoutMs === 'number' && isFinite(config.timeoutMs) && config.timeoutMs > 0;
    } catch (e) { return false; }
  }

  return function requestOffers(eventKey, payload) {
    // 同一ページ/ルートの同じ論理イベントは再送しない。キーは呼び出し側で固定する
    if (typeof eventKey !== 'string' || !eventKey) return Promise.resolve({});
    if (Object.prototype.hasOwnProperty.call(inflight, eventKey)) return inflight[eventKey];
    inflight[eventKey] = Promise.resolve().then(function () {
      if (!configured() || !payload || Array.isArray(payload) || typeof payload !== 'object') return {};
      if (typeof payload.td_client_id !== 'string' || !payload.td_client_id.trim() || payload.td_client_id.length > 128) return {};
      var body = {};
      var keys = Object.keys(payload);
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i], value = payload[key];
        if (allowedFields.indexOf(key) === -1) return {}; // 未許可フィールド混入は送信自体を拒否
        if (typeof value === 'string' && value.length <= 2048) body[key] = value;
        else if (Array.isArray(value) && value.length <= 100 && value.every(function (v) {
          return typeof v === 'string' && v.length <= 512;
        })) body[key] = value;
        else return {};
      }
      return new Promise(function (resolve) {
        var settled = false;
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var timer;
        function finish(offers) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(offers || {});
        }
        timer = setTimeout(function () {
          finish({});
          if (controller) controller.abort();
        }, config.timeoutMs);
        var endpoint = config.baseUrl.replace(/\/$/, '') + '/public/' +
          encodeURIComponent(config.database) + '/' + encodeURIComponent(config.table);
        Promise.resolve().then(function () {
          return fetch(endpoint, {
            method: 'POST', mode: 'cors', credentials: 'omit',
            headers: {
              'Content-Type': 'application/vnd.treasuredata.v1+json',
              'Authorization': 'TD1 ' + config.writeKey,
              'WP13n-Token': config.token
            },
            body: JSON.stringify(body),
            signal: controller ? controller.signal : undefined
          });
        }).then(function (res) {
          if (!res.ok) throw new Error('request failed');
          return res.json();
        }).then(function (data) {
          var offers = data && data.offers;
          finish(offers && typeof offers === 'object' && !Array.isArray(offers) ? offers : {});
        }).catch(function () { finish({}); }); // 4xx/CORS/JSONエラーは既定表示。秘密・応答をログに出さない
      });
    });
    return inflight[eventKey];
  };
}
```

呼び出し例（ライブラリの読み込みと同意確定後、SDKのIDが必要なら `ready` 後）:

```javascript
var requestRtOffers = createRtPublicClient({
  confirmed: false, // C2〜C5確認後にtrue。未確認ではfalseのまま
  baseUrl: 'https://us01.p13n.in.treasuredata.com',
  database: 'YOUR_DB', table: 'YOUR_TABLE',
  writeKey: 'YOUR_BROWSER_WRITE_ONLY_KEY',
  token: 'YOUR_PUBLIC_WP13N_TOKEN', tokenType: 'public', keyType: 'write-only',
  timeoutMs: 500
});
// getNonPiiVisitorId はC4の確定した取得処理に置き換える。メール/ハッシュPIIは使わない
requestRtOffers('page_view:initial', {
  td_client_id: getNonPiiVisitorId(),
  td_url: location.origin + location.pathname, // 個人情報を含むURLならこれも送らない
  td_path: location.pathname
}).then(function (offers) {
  var attrs = offers['Welcome Banner'] && offers['Welcome Banner'].attributes;
  var node = document.getElementById('welcome-message');
  if (node && attrs && typeof attrs.welcome_message === 'string') {
    node.textContent = attrs.welcome_message; // 特定offer・aliasだけ。空/伏せ字は元の表示を維持
  }
});
```

- 同じPromiseへの複数の `.then` は複数回実行される。描画側の呼び出しも1箇所に置く。SPAでは実際のナビゲーションIDごとにeventKeyを変える（毎回ランダムにはしない）。長寿命SPAは重複キーの保持期間も設計する
- 同一論理イベントを別SDK/サーバーで送るとガード対象外。既存タグ停止・計測経路の棚卸しが必要
- P13NのPOSTは取り込みを伴う。実サービスへ「確認のため」送らず、イベント数や評価影響を説明して明示承認後に最小限の実接続テストを行う

## 5. 検証と切り分け

- `node scripts/test-client-side.cjs` — 実HTTP送信なし。Publicパス/ヘッダ・ガード・重複・タイムアウト・空/伏せ字を確認する
- ブラウザ実機: 許可Origin、Publicサービス、最小権限キーを確認し、非PIIのダミーイベントでNetworkを確認。HTTP POSTはイベントを追加するため事前承認する
- 401/403/No CORS: Publicサービス/トークン、Origin、リージョン、`/public/` を確認。CORS無効化や `no-cors` で回避しない。PublicにIP whitelistを付けない
- セクションが `{}`: マッチしない条件・Sensitive属性・同期状況を調べる。`{}` は機密を外して再返却する根拠ではない
- 公式の100ms表記はAPI条件付きの目安/契約確認事項。500msタイマー・ネットワーク往復・DOM描画全体の保証ではない

作成支援: Treasure Work
