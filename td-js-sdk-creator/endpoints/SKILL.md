# リージョン別エンドポイント・SDK Loader リファレンス

## SDK Loader テンプレート

`{{SDK_VERSION}}` を実際のバージョン（例: `4.4`）に置換。**スタブ関数 `r` を先に定義し、メソッド名配列 `s` でプロトタイプに登録する形式**を使うこと：

```html
<script type="text/javascript">
!function(t,e){if(void 0===e[t]){e[t]=function(){e[t].clients.push(this),this._init=[Array.prototype.slice.call(arguments)]},e[t].clients=[];for(var r=function(t){return function(){return this["_"+t]=this["_"+t]||[],this["_"+t].push(Array.prototype.slice.call(arguments)),this}},s=["collectTags","addRecord","blockEvents","fetchServerCookie","fetchGlobalID","fetchUserSegments","fetchPersonalization","resetUUID","ready","setSignedMode","setAnonymousMode","set","trackEvent","trackPageview","trackClicks","unblockEvents"],c=0;c<s.length;c++){var o=s[c];e[t].prototype[o]=r(o)}var n=document.createElement("script");n.type="text/javascript",n.async=!0,n.src=("https:"===document.location.protocol?"https:":"http:")+"//cdn.treasuredata.com/sdk/{{SDK_VERSION}}/td.min.js";var i=document.getElementsByTagName("script")[0];i.parentNode.insertBefore(n,i)}}("Treasure",this);
</script>
```

**ルール:**
- SDK Loaderのminifiedコードはスタブ配列とバージョン番号以外は改変しない
- v4 の `s` 配列には `collectTags` と `fetchPersonalization` を必ず含める（v3 には無いので含めない）

## リージョン別エンドポイント

`host` に設定するエンドポイントは、SDKのメジャーバージョンとリージョンで異なる。

### SDK v4.x（推奨）

| リージョン | host | cdpHost |
|-----------|------|---------|
| US | `us01.records.in.treasuredata.com` | `cdp.in.treasuredata.com` |
| Tokyo (JP) | `ap01.records.in.treasuredata.com` | `cdp-tokyo.in.treasuredata.com` |
| EU01 | `eu01.records.in.treasuredata.com` | `cdp-eu01.in.treasuredata.com` |
| AP02 (Korea) | `ap02.records.in.treasuredata.com` | `cdp-ap02.in.treasuredata.com` |

### SDK v3.x（レガシー）

| リージョン | host | cdpHost |
|-----------|------|---------|
| US | `in.treasuredata.com` | `cdp.in.treasuredata.com` |
| Tokyo (JP) | `tokyo.in.treasuredata.com` | `cdp-tokyo.in.treasuredata.com` |
| EU01 | `eu01.in.treasuredata.com` | `cdp-eu01.in.treasuredata.com` |
| AP02 (Korea) | `ap02.in.treasuredata.com` | `cdp-ap02.in.treasuredata.com` |

### エンドポイント選択ルール

- メジャーバージョン `4` → v4.x エンドポイント使用
- メジャーバージョン `3` → v3.x エンドポイント使用
- 特殊な指定がない限り、新規作成も既存タグの更新も最新版（現在は v4 系）で作る。既存タグが v3 系でも、v4 系への変更を提案する。v3 系を維持するのはユーザーが指定した場合のみ
- 公式ドキュメント: https://docs.treasuredata.com/apis/endpoints/endpoints

## Init Parameters テンプレート

SDK Loader の直後に置く。`host` / `cdpHost` は上の表から選ぶ（v4 を推奨）。リージョン別の値は次のとおり。

| リージョン | host（v4） | cdpHost |
|-----------|-----------|---------|
| US | `us01.records.in.treasuredata.com` | `cdp.in.treasuredata.com` |
| Tokyo (JP) | `ap01.records.in.treasuredata.com` | `cdp-tokyo.in.treasuredata.com` |
| EU01 | `eu01.records.in.treasuredata.com` | `cdp-eu01.in.treasuredata.com` |
| AP02 (Korea) | `ap02.records.in.treasuredata.com` | `cdp-ap02.in.treasuredata.com` |

```javascript
var td = new Treasure({
  host: 'us01.records.in.treasuredata.com',
  cdpHost: 'cdp.in.treasuredata.com',
  writeKey: 'YOUR_API_KEY',
  database: 'DATABASE',
  startInSignedMode: true,
  sscDomain: 'YOUR_DOMAIN',
  sscServer: 'YOUR_SSC_DOMAIN',
  useServerSideCookie: true
});
var pvTable = 'PV_TABLE_NAME';
```

- SSC を使わない場合は `sscDomain` / `sscServer` / `useServerSideCookie` を省き、`startInSignedMode: true` の末尾のカンマも外す
- `writeKey` / `database` / `pvTable` は実際の値を埋め込む。未置換のままなら出荷前チェックで止める

## v3 / v4 の違い（両立しない）

SDK の v3 と v4 は、ホスト形式もアカウント識別子の扱いも異なる。1つのタグに混ぜない。既存タグのバージョンに合わせ、新規は v4 を使う。

- **v4**: `*.records.in.treasuredata.com`（docs の「JS SDK：推奨ホスト」）。`in.treasuredata.com` 系は使わない
- **v3.1.x**: `in.treasuredata.com` 系（docs の「JS SDK：別ホスト」）。records ホストも 3.1.x では推奨先として掲載されている
- SDK の CDN パスは `/sdk/3.1/td.min.js`（v3）、`/sdk/4.4/td.min.js`（v4）。メソッドの差分は下の一覧を参照し、SSC の利用可否・オプションは対象 SDK の仕様と利用環境から確認する。

### リージョン判定（v3 / v4 共通）

host の先頭ラベルから region を決める。v3 と v4 の同じ地域は docs の表で対応している（US: `in` ↔ `us01`、Tokyo: `tokyo` ↔ `ap01`）。

```javascript
function getTdRegion(host) {
  var first = String(host).split('.')[0];
  if (first === 'in' || first === 'us01') return 'us';
  if (first === 'tokyo' || first === 'ap01') return 'tokyo';
  if (first === 'eu01') return 'eu01';
  if (first === 'ap02') return 'ap02';
  return null;
}

// Google DDP / TTD の account 文字列の接頭辞（リージョン単位）
var TD_ACCOUNT_PREFIX = { us: 'aws-us-', tokyo: 'aws-tokyo-', eu01: 'idcf-', ap02: 'idcf-' };

function getTdPartnerAccount() {
  var prefix = TD_ACCOUNT_PREFIX[getTdRegion(td.client.host)];
  if (!prefix) return null; // 判定できないホストでは送らない
  return prefix + td.client.writeKey.split('/')[0];
}
```

- 接頭辞（`aws-us-` / `aws-tokyo-` / `idcf-`）は、生成元ページの v3 向けロジックをリージョン単位に移したもの。docs には接頭辞・account 文字列の記載がないため、v4 側の値はリージョンの対応から推定している。本番前にTD側で確認する
- 判定できないホストでは、account を使う連携（Google DDP / TTD）を送らない

## SDK メソッド一覧（v3 / v4）

stub の `s` 配列に入れるメソッド。v3 の基本メソッド一覧（14個）。ユーザーから確認済みのバージョン差分に従い、v3 では `collectTags` / `fetchPersonalization` を使わず、`fetchUserSegments` は使用する。撤回されたサンプルタグは仕様の根拠にしない。

| バージョン | メソッド |
|---|---|
| v3（14個） | addRecord, blockEvents, fetchServerCookie, fetchGlobalID, fetchUserSegments, resetUUID, ready, setSignedMode, setAnonymousMode, set, trackEvent, trackPageview, trackClicks, unblockEvents |
| v4（16個） | v3 の14個 ＋ collectTags, fetchPersonalization |

- **v3 には `collectTags` / `fetchPersonalization` が無いため使わない**（含めない、呼ばない）
- `fetchUserSegments`（Profiles API）は v3 でも使える
- 広告 Cookie の自動収集（`collectTags`）は v4 のみ。v3 では `collect-tags/SKILL.md` を適用しない
