# td-js-sdk-creator

Treasure Data のWeb計測タグを、ヒアリングとサイト調査に基づいて作成・更新するSkillです。スキル名は `td-js-sdk-creator` のまま、**td-js-sdk と td-web-sdk の両方**を扱います。

## 最初にSDKを選択

起動時に、Personalization Studio（Webコンテンツ最適化・In-Browser Messaging）を使うか確認します。

| 回答 | 採用するSDK | 手順 |
|---|---|---|
| 使う | td-web-sdk | [Web SDK](web-sdk/SKILL.md)。既存タグからの移行は[差分表](web-sdk/migration-from-js-sdk.md)も参照 |
| 使わない | td-js-sdk | [SKILL.md](SKILL.md) のStep 0以降。特殊な指定がなければ、新規・更新とも確認した最新版を使用 |

両SDKは異なる配布物です。td-js-sdkの `fetchPersonalization` が存在することと、Personalization StudioのWeb SDKが必要なことは別です。移行時は既存ローダー・トリガーを棚卸しし、重複ロードや同じPVの二重送信を防ぎます。

## 対応機能

- PlaywrightによるCookie・dataLayer・会員ID・ページ構造の読み取り調査
- SDKローダー、リージョン別初期化、PV、クリック計測 `trackClicks`
- 広告Cookie・パラメータの `collectTags`（td-js-sdk v4 / td-web-sdk。td-js-sdk v3では使わない）
- sessionStorageを使ったセッション管理。ストレージが使えない場合でもPVは継続
- ID Sync — Google DDP / Criteo / The Trade Desk / Amazon DSP / LiveRamp / DigitalGarage
- Profiles APIで取得したセグメントをGTM / Meta / TikTok / DLPO / GAMへ渡す
- PAPIは1PV目から各PVで呼び、結果をsessionStorageに格納・更新。エラー・時間切れ時は保存済みの値を使用
- 各ページのセグメント集合の配信は1回。遅れたPAPI応答では保存のみ更新し、旧値と新値を重複送信しない
- Meta / TikTokは1回の配信処理内で6件ずつ分割。これは実装上の方針で、TikTok公式の上限ではない
- Personalization Studioへの移行時のローダー・初期化・ID取得・PV記法の差し替え

ID Sync、PAPI連携、クリック計測などはヒアリングで選んだものだけを生成します。タグの設置・GTMの公開・広告キャンペーンの開始は自動で行いません。

## 導入

### GitHub URLから利用する

このフォルダのURLを対応環境へ渡し、`SKILL.md` と関連ファイルを読み込んで導入するよう依頼します。PR確認中は、URLの `main` をPRブランチ名またはコミットSHAへ置き換えてください。

```text
https://github.com/tsukaharakazuki/td_tas_skill_extension/tree/main/td-js-sdk-creator
```

### Skillフォルダとして配置する

フォルダ全体を `.claude/skills/td-js-sdk-creator/` へ配置します。`web-sdk/`、各サブリファレンス、`scripts/` を省かないでください。

Treasure WorkではSkillの導入機能を使えます。別のSkill対応環境では、利用可能なファイル読込・質問・ブラウザ・Web取得ツールへ読み替えます。Playwrightがない場合の調査手順は `cookie-analysis/SKILL.md` を参照してください。

### プラグインとして登録する

このリポジトリの `.claude-plugin/marketplace.json` に、他のSkillと同じ形式で登録しています。[marketplace-entry.json](marketplace-entry.json) は同じ登録内容の断片です。別marketplaceへ追加するときは `plugins` 配列へ追記し、既存の登録全体を置換しないでください。

## 依頼例

```text
TDのGTMタグを作りたい。最初にPersonalization Studioを使うか確認して、
SDKと必要な計測・連携機能を選んでください。
```

```text
既存のtd-js-sdkタグをPersonalization Studio用のtd-web-sdkへ移行したい。
いきなり設置せず、記法と送信先の差分・残す機能・同意設定を先に整理してください。
```

```text
PAPIのセグメントをGTMとTikTokへ渡したい。
1PV目から取得してsessionStorageを更新し、2PV目以降も二重送信しない構成にしてください。
```

## 同梱物

```text
td-js-sdk-creator/
  SKILL.md                     # 入口・SDK選択・JS SDK経路
  README.md
  NOTICE.md                    # 出典・公開キーの例外・境界
  VALIDATION.md                # 検証範囲と既知の制約
  marketplace-entry.json
  cookie-analysis/SKILL.md
  datalayer/SKILL.md
  session-management/SKILL.md
  collect-tags/SKILL.md
  track-clicks/SKILL.md
  event-tracking/SKILL.md
  endpoints/SKILL.md
  id-sync/SKILL.md
  audience-sync/SKILL.md
  web-sdk/
    SKILL.md
    migration-from-js-sdk.md
  scripts/
    test-audience-sync.cjs     # 両SDK経路・共通セグメント連携のオフラインテスト
```

## テスト

Node.js 18以降を使います。追加パッケージは不要です。

```bash
node <skill_dir>/scripts/test-audience-sync.cjs
```

現在のMarkdownのコード例から両経路を組み立て、32件のモック検証を行います。SDK・広告ベンダー・TDへのネットワーク送信はありません。成功したモック検証を、実サイト・SDK本体・広告ベンダーの受信成功としては扱いません。

## 公開パッケージに含めないもの

顧客・案件のタグ、APIキー、Audience Token、WP13n-Token、アカウントID、会員情報、サイトのCookie、録画・スクリーンショット、ローカル絶対パス、会話履歴は含めません。

例外として、Google DDP連携には元の公開ジェネレーターが使う共通の公開write keyが必要で、`id-sync/SKILL.md` に仕様値として含みます。顧客のwrite keyとは別です。詳細は [NOTICE.md](NOTICE.md) を参照してください。

## 制約

Web SDKは参照時点でBetaです。接続先・対応機能・取り込み経路・同意設計は、対象環境と最新の公式資料で確認します。Personalization設定時のDB取り込み、SSC、広告側のパートナーID、GAMの初回広告タイミングなどの確認事項は [VALIDATION.md](VALIDATION.md) にまとめています。

作成支援: Treasure Work
