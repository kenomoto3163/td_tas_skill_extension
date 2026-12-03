# サーバーサイド（RT 2.0 Personalization API）リファレンス

Real-Time Personalization 2.0（RT 2.0）を**サーバー間（server-to-server）**で使う構成のリファレンス。自社バックエンドの中継API、ブラウザからの呼び出し、Console 設定の順に作る。`SKILL.md` のStep −1で、Studio利用の有無とは別に独自RT 2.0の「サーバー経由」を選んだ場合に読む。Publicブラウザ直接は `../client-side/SKILL.md`、Studio自動描画は `../web-sdk/SKILL.md` を使う。

公式手順: [RT 2.0 サーバーサイド ユースケースガイド](https://docs.treasure.ai/products/customer-data-platform/real-time/real-time-personalization-2-0-server-side-use-case-guide#how-to-configure-real-time-personalization-20)

## 0. 基本の考え方

```
ブラウザ ──POST──▶ 自社API（API Gateway / Lambda など）──POST──▶ TD Personalization API（p13n）
   ▲                  │ TD_API_KEY・Private トークンはここだけ        │
   └──── offers ◀─────┴────────────── offers ◀──────────────────────┘
```

- **このサーバー経由ではブラウザはTDを直接呼ばない**。サーバー専用APIキーとPrivateトークンは、自社サーバーの環境変数にだけ置く。別経路としてPublicのブラウザ直接APIは利用可能（`../client-side/SKILL.md`）。両者を混同しない
- **1回の呼び出しで取り込みと評価を同時に行う**。Ingest API はイベントを保存するだけで、評価結果（offers）は返さない
- **RT 1.0（Profiles API）とは別物**。GET + lookup keyではなくイベントをPOSTする。ガイドの100ms表記はAPIの条件・契約範囲を確認し、ブラウザ往復や300/500msタイマーの保証と説明しない
- 有効化は CSM が行う。Parent Segment ID・AWS インスタンス名・環境名を伝え、Reactor Instance 設定（例: `a11874n4`）を受け取る

## 1. 確認事項（AskUserQuestion）

| ID | 質問 | 理由 |
|---|---|---|
| SS1 | リージョン（US / EU / Tokyo / AP02） | P13N endpoint は公式ガイドで us01・eu01・ap01 を確認。**AP02 は記載がないため CSM に確認** |
| SS2 | 中継先（AWS Lambda + API Gateway / 自社サーバー） | 本ドキュメントの例は Lambda。他の環境では同じロジックを移す |
| SS3 | 呼び出すイベントとテーブル名（streaming event table） | テーブル名は許可リストに入れる |
| SS4 | 応答の使い道（ページ内の要素差し替え / アプリ描画 / Web SDK の Content Spot） | Web SDK の Content Spot と併用すると二重に描画される。経路を1つに決める |
| SS5 | `td_client_id` の取得元（Web SDK の `td.getUUID()` / js-sdk の `_td` / SSC の `td_ssc_id`） | ID Stitching のキーと一致させる |
| SS6 | 送る属性の一覧と PII の扱い | 既定はホワイトリスト。メールなどはブラウザから受け取らず、認証済みのサーバー側セッションから取る |
| SS7 | TD 側のキー（中継用 API キーの権限）と Personalization トークンの種類（Public / Private・IP 制限） | CSM に発行方針を確認 |
| SS8 | ブラウザ側のタイムアウトと既定表示 | 既定 500ms（サーバー SLA 100ms ＋ 通信時間）。時間切れは既定コンテンツを表示 |

## 2. Console 設定（公式ガイド Step 2〜5 の要点）

| 項目 | 設定 | 制約・注意 |
|---|---|---|
| パーソナライズサービス | Parent Segment → Configuration Options → Personalization Configuration → **Privateサービス**を選択/作成（サーバー経路） | 適合する既存サービスは再利用。Public/Private型は作成後変更不可 |
| トークン | サーバー用Privateサービス配下で「+ Add token」。形式 `ACCOUNT/REACTOR/TOKEN`。ヘッダ `WP13n-Token` | **PrivateサービスはIP制限可能**。1サービス最大50、Parent Segment最大200 |
| 用途の分離 | ブラウザは別の**Publicサービス**と配下トークンを使用。同一サービス内のトークンで型を切り替える意味ではない | 環境（staging / production）ごとにも分ける。既存Privateの型変更/削除は不要 |
| イベント | Real-Time Configuration にストリーミングのイベントテーブルを追加。フィルタは正規表現（例: `^/retail/./product/.`） | — |
| 属性 Single | 直近の値を保持 | 機密・非機密を選べる |
| 属性 List | 最大 100 件、60 日で失効。Sum / Min / Max は数値のみ | バッチ backfill 不可 |
| 属性 Counter | sliding（ローリング・sub-duration 最大 20）/ total（最大 60 日） | **非機密のみ** |
| 属性 Imported Batch | バッチ値を参照する。RT イベントでは更新されない | Parent Segment の再実行で更新 |
| 機密属性 | **Public応答はSensitiveを含むセクション全体が `{}`**。サーバー間は認可次第でSensitiveを含み得る | サーバー応答を無加工でブラウザへ返さない。下記の公開offer/alias許可リストを使用 |
| ID Stitching | stitching key（最大 200）。primary key は**一意かつ安定**。設定後に再起動 | 変更は再実行が必要。重複時は最古の ID が primary |
| Audience Studio の payload | 10KB 未満、属性 20 件以下（100ms SLA の目安） | バッチ属性・セグメントを変えたら Parent Segment の WF を再実行 |
| P13N endpoint | `https://{region}.p13n.in.treasuredata.com/{DB}/{table}` | us01 / eu01 / ap01。AP02 は SS1 で確認 |

## 3. リクエストヘッダ

```
Content-Type: application/vnd.treasuredata.v1+json
Authorization: TD1 <TD API キー>               ← サーバーの環境変数のみ
WP13n-Token: <ACCOUNT>/<REACTOR>/<TOKEN>      ← サーバーの環境変数のみ（Private 推奨）
```

## 4. ブラウザ側（自社APIだけを呼ぶ）

```javascript
// ---- ブラウザ → 自社API（TD の P13N API は直接呼ばない） ----
var PERSONALIZE_API_URL = 'PERSONALIZE_API_URL_PLACEHOLDER'; // 自社API（API Gateway）のURL。出荷前に設定する
var PERSONALIZE_TIMEOUT_MS = 500; // サーバーSLA 100ms ＋ 通信時間の上限（要調整）

function fetchServerOffers(tableName, payload, onOffers) {
  var settled = false;
  var timer = null;
  var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;

  function settle(offers) {
    if (settled) return; // 1回だけ呼ぶ（時間切れ後の応答は捨てる）
    settled = true;
    clearTimeout(timer);
    onOffers(offers || {});
  }

  timer = setTimeout(function () {
    if (controller) controller.abort();
    settle({}); // 時間切れは既定コンテンツ
  }, PERSONALIZE_TIMEOUT_MS);

  fetch(PERSONALIZE_API_URL + '/' + encodeURIComponent(tableName), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: controller ? controller.signal : undefined
  })
    .then(function (res) { return res.ok ? res.json() : {}; })
    .then(function (data) { settle(data && data.offers); })
    .catch(function () { settle({}); });
}

// offers の attributes を、data-td-attr で指定された要素へ textContent として入れる（HTMLとして解釈しない）
function applyOffers(offers) {
  var values = {};
  Object.keys(offers || {}).forEach(function (offerName) {
    var attrs = (offers[offerName] && offers[offerName].attributes) || {};
    Object.keys(attrs).forEach(function (alias) {
      var v = attrs[alias];
      if (typeof v === 'string' || typeof v === 'number') values[alias] = String(v);
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-td-attr]'), function (el) {
    var key = el.getAttribute('data-td-attr');
    if (Object.prototype.hasOwnProperty.call(values, key)) el.textContent = values[key];
  });
}

```

呼び出し（ページ表示ごとに1回。`td_client_id` は SS5 の取得元）:

```javascript
fetchServerOffers('events', {
  td_client_id: getTdClientId(), // Web SDK: td.getUUID() / js-sdk: _td の値
  td_url: location.href,
  td_path: location.pathname
}, applyOffers);
```

- 描画先は `data-td-attr="属性のalias"` を付けた要素。`innerHTML` は使わない
- `PERSONALIZE_API_URL_PLACEHOLDER` のまま出荷しない（出荷前チェック参照）

## 5. サーバー側（中継API・Lambda / Node.js 18 以降）

```javascript
// ---- サーバー（Lambda / Node.js 18+）: RT 2.0 Personalization API の中継 ----
// 環境変数: P13N_BASE_URL / TD_DATABASE / TD_API_KEY / PERSONALIZATION_TOKEN
//          ALLOWED_TABLES（任意・既定 events） / ALLOWED_ORIGIN（任意） / P13N_TIMEOUT_MS（任意・既定 300）
//          PUBLIC_RESPONSE_FIELDS（ブラウザへ返してよいoffer/aliasのJSON。未設定ではoffersは空）
// 転送するフィールドを明示する。ここに無い値（email などのPIIや任意の値）は TD へ送らない
const ALLOWED_FIELDS = ['td_client_id', 'td_url', 'td_path', 'td_referrer', 'td_title', 'product_name', 'product_category', 'product_list', 'category_list'];

function reply(statusCode, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.ALLOWED_ORIGIN) {
    headers['Access-Control-Allow-Origin'] = process.env.ALLOWED_ORIGIN;
    headers['Vary'] = 'Origin';
  }
  return { statusCode, headers, body: JSON.stringify(body) };
}

function isCleanValue(v) {
  if (typeof v === 'string') return v.length <= 2048;
  if (typeof v === 'number' || typeof v === 'boolean') return true;
  if (Array.isArray(v)) return v.length <= 100 && v.every((x) => typeof x === 'string' && x.length <= 512);
  return false;
}

// Private応答には機密値が含まれ得る。ブラウザへは承認した非機密aliasだけ返す
function publicOffers(offers) {
  let allowed;
  try { allowed = JSON.parse(process.env.PUBLIC_RESPONSE_FIELDS || '{}'); } catch (e) { return {}; }
  if (!allowed || typeof allowed !== 'object' || Array.isArray(allowed)) return {};
  const result = Object.create(null);
  for (const name of Object.keys(allowed)) {
    if (!Array.isArray(allowed[name]) || !offers || !Object.prototype.hasOwnProperty.call(offers, name)) continue;
    const attributes = offers[name] && offers[name].attributes;
    if (!attributes || typeof attributes !== 'object' || Array.isArray(attributes)) continue;
    const selected = Object.create(null);
    for (const alias of allowed[name]) {
      if (typeof alias !== 'string' || !Object.prototype.hasOwnProperty.call(attributes, alias)) continue;
      const value = attributes[alias];
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') selected[alias] = value;
    }
    if (Object.keys(selected).length) result[name] = { attributes: selected };
  }
  return result;
}

exports.handler = async (event) => {
  const env = process.env;
  if (!env.P13N_BASE_URL || !env.TD_DATABASE || !env.TD_API_KEY || !env.PERSONALIZATION_TOKEN) {
    console.error('config missing');
    return reply(500, { error: 'server misconfigured' });
  }
  const method = event.httpMethod || (event.requestContext && event.requestContext.http && event.requestContext.http.method);
  if (method && method !== 'POST') return reply(405, { error: 'method not allowed' });

  const allowedTables = (env.ALLOWED_TABLES || 'events').split(',').map((s) => s.trim()).filter(Boolean);
  const table = (event.pathParameters && event.pathParameters.tableName) || '';
  if (!allowedTables.includes(table)) return reply(400, { error: 'invalid table' });

  let input;
  try { input = JSON.parse(event.body || '{}'); } catch (e) { return reply(400, { error: 'invalid json' }); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return reply(400, { error: 'invalid body' });
  if (typeof input.td_client_id !== 'string' || !/^[A-Za-z0-9._-]{8,128}$/.test(input.td_client_id)) {
    return reply(400, { error: 'invalid td_client_id' });
  }

  const body = {};
  for (const key of ALLOWED_FIELDS) {
    if (input[key] === undefined) continue;
    if (!isCleanValue(input[key])) return reply(400, { error: 'invalid value' }); // 項目名は返さない
    body[key] = input[key];
  }

  const timeoutMs = Number(env.P13N_TIMEOUT_MS || 300);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `${env.P13N_BASE_URL}/${encodeURIComponent(env.TD_DATABASE)}/${encodeURIComponent(table)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/vnd.treasuredata.v1+json',
        'Authorization': `TD1 ${env.TD_API_KEY}`,
        'WP13n-Token': env.PERSONALIZATION_TOKEN
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    if (!res.ok) {
      console.error('p13n status', res.status); // トークン・本文はログに出さない
      return reply(200, { offers: {} });          // 既定コンテンツを表示させる。TDの応答本文は返さない
    }
    const data = await res.json();
    return reply(200, { offers: publicOffers(data && data.offers) });
  } catch (e) {
    console.error('p13n request failed', e && e.name);
    return reply(200, { offers: {} });
  } finally {
    clearTimeout(timer);
  }
};
```

### 環境変数

| 名前 | 内容 | 管理 |
|---|---|---|
| `P13N_BASE_URL` | リージョンの P13N 基底URL（例: `https://us01.p13n.in.treasuredata.com`） | 設定 |
| `TD_DATABASE` | ストリーミングイベントのDB名 | 設定 |
| `TD_API_KEY` | `Authorization: TD1` 用の API キー | **秘密**。Secrets Manager 等で管理 |
| `PERSONALIZATION_TOKEN` | `WP13n-Token`（ACCOUNT/REACTOR/TOKEN） | **秘密**。Private 推奨 |
| `ALLOWED_TABLES` | 呼び出しを許可するテーブル（カンマ区切り） | 設定 |
| `ALLOWED_ORIGIN` | ブラウザからの CORS 許可オリジン（本番ドメインのみ） | 設定 |
| `P13N_TIMEOUT_MS` | 中継のタイムアウト（既定 300ms） | 設定 |
| `PUBLIC_RESPONSE_FIELDS` | 例 `{"Welcome":["welcome_message"]}`。公開承認済み非機密offer/aliasのみ。未設定/不正JSONは空応答 | 出力許可リスト |

### デプロイ

1. Lambda に上のハンドラを配置し、環境変数を設定する（秘密は直書きしない）
2. API Gateway に `POST /personalize/{tableName}` を作り、Lambda を統合する
3. API Gateway の CORS で `ALLOWED_ORIGIN` と同じオリジンだけを許可する（プリフライトは API Gateway 側で処理する）
4. **CORSは認証ではない**。本番公開前に利用者/セッションの認証・IDの所有確認・認可・レート制限を別途実装する。この例だけで機密属性を公開してよいAPIにはならない。公開aliasもその値自体が非機密と確認する
5. デプロイ・実API試験・Workflow起動は取り込み/評価を伴うため、範囲と影響を説明して個別に承認を得る。設定確認のみで実行しない

## 6. 公式ガイドの例からの変更点

| 項目 | 公式ガイドの例 | このテンプレート | 理由 |
|---|---|---|---|
| 転送内容 | リクエストの body をそのまま TD へ送る | `ALLOWED_FIELDS` の項目だけを転送する | ブラウザから任意の値を TD へ送らせない・PII の混入を防ぐ |
| テーブル名 | パスの値をそのまま URL に使う | `ALLOWED_TABLES` で許可したものだけ使う | 想定外のテーブルへの書き込みを防ぐ |
| 入力検証 | `td_client_id` の存在だけ確認 | 型・長さ・形式を検証する | 不正入力の拒否 |
| 失敗時 | HTTP 500 と `error.message` を返す | 200 と空の `offers` を返す | ブラウザが既定コンテンツを表示できる。TD の内部情報を返さない |
| タイムアウト | なし | `P13N_TIMEOUT_MS` で中断する | 100ms SLA の前提で、遅延を上限内に抑える |
| 依存 | `node-fetch` | Node.js 18 以降の標準 `fetch` | 依存を減らす |
| 環境変数 | `TD_API_KEY` / `PERSONALIZATION_TOKEN` | 上記に `P13N_BASE_URL` / `TD_DATABASE` / `ALLOWED_*` を追加 | 地域・DB・許可の設定を分離する |
| CORS | 記載なし | `ALLOWED_ORIGIN` のときだけ付与する | 許可していないオリジンからの読み取りを防ぐ |

## 7. 重複・整合の注意

- **同じイベントを二重に送らない**: Web SDK の `td.trackEvent('events', {event_name: 'page_view'})` と、サーバーからの P13N 呼び出しを**同じテーブルに両方送らない**。PV が二重に計上される。片方に統一する
- **`td_client_id` を揃える**: ブラウザから送る値は ID Stitching のキーと一致させる（SS5）
- **1ページ1回**: 呼び出しは `fetchServerOffers` を1箇所から、ページ表示ごとに1回だけ行う
- **秘密の所在**: `TD_API_KEY` と Private トークンはサーバーの環境変数だけ。ブラウザのコード・リポジトリ・ログに出さない。別経路のPublic API/Web SDKではブラウザ配置可能なWrite-OnlyキーとPublicトークンを使う。サーバー専用キーと区別する
- **PII**: メールなどの個人情報は、認証済みのサーバー側セッションから取り、`ALLOWED_FIELDS` に入れる場合は事前に承認を取る。ブラウザの入力を信用しない
- **同意**: 個人に紐づく属性を使う場合は、対象サイトの同意に従う。`td_client_id` の扱いは Web SDK の同意設定（`setSignedMode` / `setAnonymousMode`）と整合させる

## 8. 検証

### オフライン（このスキル内）

```bash
node <skill_dir>/scripts/test-server-side.cjs
```

中継の入力検証、許可リスト、失敗時の既定表示、秘密情報がレスポンス・ログに出ないこと、ブラウザ側のタイムアウトと1回だけの呼び出し、`applyOffers` の安全な描画を確認する。外部への通信は行わない。

### 実環境（手動・ダミー値で1件だけ）

```bash
curl -sS -X POST "https://us01.p13n.in.treasuredata.com/YOUR_DB/events" \
  -H "Content-Type: application/vnd.treasuredata.v1+json" \
  -H "Authorization: TD1 $TD_API_KEY" \
  -H "WP13n-Token: $PERSONALIZATION_TOKEN" \
  -d '{"td_client_id":"test-client-0001","td_url":"https://example.com/","td_path":"/"}'
```

このPOSTはイベントを追加・評価する。テスト専用環境・最小件数について明示承認を得てから実施する。確認項目は `offers` の形・サーバー側の認可・ブラウザ中継時の公開alias制限・応答時間。Private応答の機密値をチャットや公開ログへ出さない。

オフラインテストでは、実際の P13N 応答・SLA・属性の反映は確認できない。

## 9. 出荷前チェック

- 必須の接続用環境変数が設定されている（未設定は500）。ブラウザへ応答を返すなら `PUBLIC_RESPONSE_FIELDS` を承認済みoffer/aliasで設定し、未許可・機密属性が返らないことを確認する
- `ALLOWED_TABLES` と `ALLOWED_FIELDS` が、実際のイベントテーブルと属性名に一致している
- ブラウザ側のコードに `TD_API_KEY`・Private トークン・TD の P13N 直接 URL が無い
- `PERSONALIZE_API_URL_PLACEHOLDER` を本番の API URL に置換した
- `ALLOWED_ORIGIN` が本番ドメインだけになっている
- 同じイベントを Web SDK と サーバーの両方から送っていない
- タイムアウトの既定表示を確認した（API を止めた状態でも既定コンテンツが出る）
