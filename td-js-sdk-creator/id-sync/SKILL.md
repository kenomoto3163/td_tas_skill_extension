# ID連携（ID Sync Vendors）リファレンス

ID連携ピクセルを、既存タグの `firePageviewOnce` から呼ばれる `execIdSync()` にまとめて送るためのテンプレート。対象は Google DDP / Criteo / The Trade Desk / Amazon DSP / LiveRamp / DigitalGarage。

**対象外**
- **Tapad**: 連携解除済みのため生成しない
## 対象ベンダー

| ベンダー | 送信方式 | 送信先 | 使うID |
|---|---|---|---|
| Google DDP | 1x1 img | `cm.g.doubleclick.net/pixel` | cid + TD側の固定値（TD担当確認） |
| Criteo | 1x1 img（TD postback を `u` で渡す） | `gum.criteo.com/sync` | cid、writeKey、host |
| The Trade Desk | 1x1 img | `match.adsrvr.org/track/cmf/generic` | アカウント文字列 |
| Amazon DSP | 1x1 img | NA/FE: `s.amazon-adsystem.com/dcm`、EU: `aax-eu.amazon-adsystem.com/s/dcm` | sid / cid / gid |
| LiveRamp | 1x1 img | `idsync.rlcdn.com/{partner}.gif` | sid / cid / gid |
| DigitalGarage | 1x1 img | `bigmining.com/pixel/treasuredata2big.png` | gid |

## ヒアリング項目
- 使うベンダー（複数可）
- ベンダーごとの値: Criteo の database / table、TTD と Amazon の pid、LiveRamp の partner_id
- ID種別（ベンダーごと）: `sid` / `cid` / `gid`
- SSC: `sid` を使う場合はSSCがON必須

## ID連携ヘルパー（共通ユーティリティの後に置く）

`getCookieByName` / `isFilled` / `safeRun` は `SKILL.md` Step 4 の「共通ユーティリティ」を使う（ここでは定義しない）。`getTdPartnerAccount()` は `endpoints/SKILL.md` の「リージョン判定」を使う。

```javascript
// ---- ID連携 共通ヘルパー ----
var GOOGLE_DDP_WRITE_KEY = '8151/fcd628065149d648b80f11448b4083528c0d8a91'; // TD 仕様の固定値（Google DDP 用・公開値。ユーザー確認済み）

function createImage(url) {
  if (!document.body || !isFilled(url)) return; // body 未生成・未置換値は送らない
  var img = document.createElement('img');
  img.src = 'https://' + url;
  img.width = 1;
  img.height = 1;
  img.style.display = 'none';
  document.body.appendChild(img);
}

function buildUrl(base, params) {
  var pairs = [];
  for (var key in params) {
    var val = params[key];
    if (val !== undefined && val !== null && val !== '') {
      pairs.push(key + '=' + encodeURIComponent(val));
    }
  }
  if (pairs.length === 0) return base;
  return base + (base.indexOf('?') === -1 ? '?' : '&') + pairs.join('&');
}

// idType: 'cid' | 'sid' | 'gid'。gid だけ非同期。取得できなければ null を返す
function getTdId(idType, done) {
  if (idType === 'cid') { done(td.client.track.uuid); return; }
  if (idType === 'sid') { done(getCookieByName('_td_ssc_id')); return; }
  td.fetchGlobalID(function (gid) { done(gid); }, function () { done(null); });
}
```

## ベンダー別テンプレート

### Google DDP

```javascript
function syncGoogleDdp() {
  var account = getTdPartnerAccount();
  if (!account) return;
  var url = 'cm.g.doubleclick.net/pixel?google_nid=treasuredata_dmp&google_cm'
    + '&td_write_key=' + encodeURIComponent(GOOGLE_DDP_WRITE_KEY)
    + '&td_global_id=td_global_id'  // 生成元の仕様（TD側の受信仕様を要確認）
    + '&td_client_id=' + encodeURIComponent(td.client.track.uuid)
    + '&td_host=' + encodeURIComponent(document.location.host)
    + '&account=' + encodeURIComponent(account);
  createImage(url);
}
```

### Criteo

```javascript
var CRITEO_DATABASE = 'CRITEO_DATABASE'; // 要設定
var CRITEO_TABLE = 'CRITEO_TABLE';       // 要設定

function syncCriteo() {
  var postbackUrl = buildUrl(
    'https://' + td.client.host + '/postback/v3/event/' + CRITEO_DATABASE + '/' + CRITEO_TABLE + '?criteo_id=@USERID@',
    {
      td_write_key: td.client.writeKey,
      td_global_id: 'td_global_id',   // 生成元の仕様（要確認）
      td_host: document.location.host,
      td_client_id: td.client.track.uuid
    }
  );
  // c=359 は生成元の初期値。契約で確認する
  createImage(buildUrl('gum.criteo.com/sync', { c: 359, r: 1, a: 1, u: postbackUrl }));
}
```

### The Trade Desk

```javascript
var TTD_PID = 'vbyog0i'; // 生成元の初期値。契約で確認する

function syncTtd() {
  var account = getTdPartnerAccount();
  if (!account) return;
  createImage('match.adsrvr.org/track/cmf/generic?ttd_pid=' + TTD_PID
    + '&ttd_tpi=1&ttd_puid=' + encodeURIComponent(account));
}
```

### Amazon DSP

```javascript
var AMAZON_DSP = {
  na_fe: { host: 's.amazon-adsystem.com/dcm', pid: '51dc4e6a-5689-4d4e-a721-7b5b995a650e' },
  eu:    { host: 'aax-eu.amazon-adsystem.com/s/dcm', pid: '5503a758-dd66-4a6f-a7aa-e9add91f2f0d' }
}; // 生成元の初期値。契約で確認する

function syncAmazon(region, idType) { // region: 'na_fe' | 'eu'
  getTdId(idType, function (id) {
    if (!id) return;
    var d = AMAZON_DSP[region];
    createImage(d.host + '?pid=' + d.pid + '&id=' + encodeURIComponent(id));
  });
}
```

### LiveRamp

```javascript
function syncLiveRamp(partnerId, idType) {
  getTdId(idType, function (id) {
    if (!id) return;
    createImage('idsync.rlcdn.com/' + encodeURIComponent(partnerId) + '.gif?partner_uid=' + encodeURIComponent(id));
  });
}
```

### DigitalGarage

```javascript
function syncDigitalGarage() {
  getTdId('gid', function (gid) {
    if (!gid) return;
    createImage('bigmining.com/pixel/treasuredata2big.png?uid=' + encodeURIComponent(gid));
  });
}
```

## 実行関数

ヒアリングで選ばれたベンダーだけを残し、`firePageviewOnce` から呼ぶ。

```javascript
function execIdSync() {
  // 1ベンダーの失敗で他のベンダーを止めない。ID種別・partner_id はヒアリング結果に合わせる
  safeRun(syncGoogleDdp);
  safeRun(syncCriteo);
  safeRun(syncTtd);
  safeRun(function () { syncAmazon('na_fe', 'cid'); });
  safeRun(function () { syncLiveRamp('PARTNER_ID', 'cid'); });
  safeRun(syncDigitalGarage);
}
```

## 注意点

- **アカウント文字列（`getTdPartnerAccount()`）**: 生成元の `retriveAwsAccount()` は v3 ホストしか扱えず、v4 ホストでは全リージョンが `idcf-` になる。このため `getTdRegion()` でリージョンを判定してから接頭辞を付ける。v4 の接頭辞は docs に記載がなく、リージョンの対応から推定している（`endpoints/SKILL.md` 参照）
- **固定 write key**: Google DDP の `GOOGLE_DDP_WRITE_KEY` は TD 仕様の固定値（公開値、ユーザー確認済み）。Criteo を含むそれ以外の送信先は既存タグの `td.client.writeKey` を使う
- **Criteo の writeKey**: postback URL に writeKey を含めて Criteo へ渡す。TD 仕様として確認済み
- **postback の宛先ホスト**: Criteo は `td.client.host` を使う。docs（endpoints）では Postback（Mobile SDK／Postback の行）は POST 専用と注記されている。Criteo の呼び出しが GET の場合、この URL は受けられない可能性があるため、Criteo の呼び出し方式とあわせて確認する
- **未置換値**: `createImage` は `isFilled` で未置換値を含むURLを送らない（Criteo・Google DDP・TTD・LiveRamp が対象）