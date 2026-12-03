# collectTags 13ベンダーリファレンス

> v4 のみ。v3 では使えない（`endpoints/SKILL.md` の「SDK メソッド一覧」を参照）。

## 使い方

```javascript
// 全ベンダー一括収集
td.collectTags();

// 特定ベンダーのみ
td.collectTags({
  vendors: ['meta', 'google_ads', 'google_ga', 'yahoojp_ads', 'line', 'x']
});

// ベンダー + カスタムCookie/パラメータ追加
td.collectTags({
  vendors: ['meta', 'google_ads'],
  cookies: ['_custom_cookie'],
  params: ['custom_param']
});
```

## 13ベンダーの取得項目一覧

| ベンダー名 | Cookie | URLパラメータ | カラム名 |
|-----------|--------|-------------|---------|
| **google_ads** | — | `gclid`, `wbraid` | gclid, wbraid |
| **google_ga** | `_ga` | — | _ga |
| **google_mp** | `_gcl*`（prefix一致） | — | _gcl_aw, _gcl_dc 等 |
| **meta** | `_fbp`, `_fbc` | `fbclid` | _fbp, _fbc, fbclid |
| **instagram** | `shbts`, `shbid`, `ds_user_id`, `ig_did` | — | shbts, shbid, ds_user_id, ig_did |
| **yahoojp_ads** | `_ycl_yjad`, `_yjr_yjad`, `_yjsu_yjad`, `_ly_c`, `_ly_r`, `_ly_su` | `yclid`, `yj_r`, `_ly_c` | _ycl_yjad, _yjr_yjad, _yjsu_yjad, ly_c, ly_r, ly_su, yclid, yj_r |
| **line** | `__lt__cid`, `__lt__sid` | `ldtag_cl` | __lt_cid, __lt_sid, ldtag_cl |
| **x** | `_twclid` | `twclid` | _twclid, twclid |
| **pinterest** | `_epik` | `epik` | _epik, epik |
| **snapchat** | — | `ScCid` | ScCid |
| **tiktok** | `_ttp` | — | _ttp |
| **marketo** | `_mkto_trk` | — | _mkto_trk |
| **tealium** | `utag_main` | — | utag_main |

## 動作の仕組み

- `collectTags` は内部で各ベンダーのCookieとURLパラメータを取得し、`td.set('$global', key, value)` で自動セット
- セットされた値は `trackPageview` や `trackEvent` 送信時に自動付与
- 値が空（null/undefined）のキーはフィルタリングされ送信されない
- 引数なしで全13ベンダーのタグを一括収集
- **配置位置**: `td.set('$global', ...)` の後、`td.ready()` の前

## タグ生成テンプレート（v4 のみ）

既定は13ベンダーすべてを収集する。除外するベンダーは配列から削除する。

```javascript
// ---- 広告Cookie / パラメータ収集（collectTags） ----
// 既定は13ベンダーすべて。除外するベンダーは配列から削除する
var TD_COLLECT_VENDORS = [
  'google_ads', 'google_ga', 'google_mp', 'meta', 'instagram', 'yahoojp_ads', 'line',
  'x', 'pinterest', 'snapchat', 'tiktok', 'marketo', 'tealium'
];

td.collectTags({ vendors: TD_COLLECT_VENDORS });
```

- **配置**: `td.set('$global', ...)` の後、`td.ready()` の前。SDK 読み込み前は stub にキューされ、この順で実行される（`SKILL.md` の「実行」セクション参照）
- **対象外のCookie・パラメータを追加する場合**: `td.collectTags({ vendors: TD_COLLECT_VENDORS, cookies: ['_custom_cookie'], params: ['custom_param'] })`（SDK 4.4 の引数は `vendors` / `cookies` / `params`）
- **引数なし**（`td.collectTags()`）は13ベンダーすべてを収集する（SDK 4.4 の既定動作）
- **値が空のキー**は送信されない
- **v3 では使えない**。v3 の場合は、このセクションを出力しない
- **Snapchat の取得キー**: 上の表は `ScCid` だが、SDK 4.4 の内部関数名は `sccid` を示す。本番前に実機で値が入るか確認する
