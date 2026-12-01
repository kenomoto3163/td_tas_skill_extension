---
name: engage-creative-test-send
description: Use when the user wants to test-send an Engage Studio creative (email HTML with profile merge tags such as {{profile.first_name}} or {% if profile.x %}) through a Treasure Data workflow, filling the variables with one sample row from a parent segment's customers table. Covers scanning merge tags, mapping them to parent-segment columns, string-builder SQL, or literal test values, generating a disabled Digdag project, and dry-run plus explicit approval before any export. Triggers on「テストメールをWFで送る」「クリエイティブのテスト配信」「EngageStudio テスト送信」「profile変数の確認送信」「メールのテスト配信WF」, test send engage creative, engage-creative-test-send.
---

# EngageStudio クリエイティブのテスト配信 Workflow

Engage Studio で作ったメールクリエイティブ（HTML 内に `profile.<name>` の変数を含むもの）を、親セグメントの実データ1件で変数を埋めて、**承認済みのテスト宛先にだけ**送る Digdag Workflow を生成し、運用する。

このスキルは、既存の `cart-browser-abandonment-workflow` の安全設計（既定で無効、承認、テスト宛先の allowlist、本番と分離した Campaign、`job_retry: 0`）を引き継いでいる。

## 安全ルール（必ず守る）

1. **生成物は無効で出力する**（`enabled: false`、`approved: false`）。承認前に TD の読み取りも export も行わない。
2. **宛先は `test.allowlist` のテスト宛先だけ。** export の email 列は `VALUES` で指定したテスト宛先から作る。顧客のメールアドレス列は使わない。
3. **テスト専用の Always-On Campaign と接続を使う。** 本番の Campaign・接続・Workspace と同じ ID にしない。
4. **変数の値はテスト宛先の受信メールに表示される。** 実顧客の属性値を使う場合は、どの会員の値かを示し、明示的な承認を得る。既定は合成値（`literal`）にする。
5. **送信は生成された Workflow の `tdx wf run` だけで行う。** tdx CLI にテスト送信機能はない。`tdx engage campaign launch` / `resume` など、送信を開始・再開する Engage CLI コマンドを、テスト送信や本番送信の手段として使わない。`tdx wf push` は無効状態のプロジェクトを登録するだけで、送信はしない。
6. **スケジュールは作らない。** 実行は `tdx wf run --dry-run` の結果を説明し、承認後に行う。`-p` は使わず、`config/params.yml` を編集して切り替える。
7. **生成プロジェクトは公開リポジトリの外に出す。** 会員キー、PS ID、Campaign ID を含むため。`scripts/build_project.py` は、このパッケージ内の `--out` を拒否する。

## 手順

### 1. ヒアリング（推測で埋めない）

- **クリエイティブ**: Engage の URL、または HTML ファイル。`tdx engage template pull` / `tdx engage campaign pull` で取得する。
- **親セグメント**: Console の URL（`/app/ps/<PS_ID>/...`）から PS_ID を取る。DB 名は `cdp_audience_<PS_ID>`。`tdx ps` のコマンドには PS **名** が必要なので、名前も確認する（ID から名前を推測しない）。
- **変数の対応**: HTML の各 `profile.<name>` を、次のどれにするか決める。
  - `column`: 親セグメントの列をそのまま使う
  - `expression`: 文字列ビルダー（アクティベーション設定）の値を SQL 式にしたもの
  - `literal`: 固定の合成値（テスト用の既定）
- **サンプル会員**: 一意なキー列と値（例: `cdp_customer_id`）。実値を使うか、合成値にするか。
- **テスト資産**: 社内のテスト宛先、テスト専用の `connection`、`workspace_id`、`always_on_campaign_id`。

### 2. HTML の変数を抽出する

```bash
python3 -I scripts/extract_variables.py <creative.html> [<subject.txt>]
```

Liquid タグの中の `profile.<name>` だけを数える。URL の `profile.html` などは拾わない。`profile["x"]` 形式は未対応として警告する。

### 3. 親セグメントの列を確認する

```bash
tdx describe cdp_audience_<PS_ID>.customers
tdx ps desc "<PS名>" -o          # 列と non-null 率
```

- **変数に対応する列が無い場合は停止する。** 次のどれかを確認してから進める: 属性が出力されていない、別の PS を見ている、別のアカウントの PS。
- 文字列ビルダーの値は SQL 式に変換し、`expression` にする。式は列名を直接書く（`email` という列名は使わないこと）。
- 配列型の列（`array(...)`）は `CAST` で文字列にできないため、式で文字列化する。
- null が多い列には `default` を設定する（Engage の `default_value` と同じ考え方）。

### 4. 設定 JSON を作る

`creative_test.example.json` をコピーし、`REPLACE_` で始まる値をすべて置き換える。残っている間、生成は拒否される。

### 5. プロジェクトを生成し、ローカルで検証する

```bash
python3 -I scripts/build_project.py --spec <my-creative.json> --html <creative.html> --out <private-dir>
python3 -I tests/test_build_project.py
python3 -I scripts/check_package.py      # パッケージ側を編集した場合
```

生成時に、HTML の全 `profile.<name>` にマッピングがなければ失敗する。生成されるのは次のファイル。

| ファイル | 内容 |
|---|---|
| `config/params.yml` | `enabled: false` と `approved: false`、宛先、資産 ID |
| `queries/guard.sql` | 行数、宛先ごとの重複、サンプル一致数を返す |
| `queries/payload.sql` | export される行（email と変数の列だけ） |
| `engage_creative_test_send.dig` | 無効化・承認ガード・件数ガード・テスト export |

### 6. TD への反映（承認前は実行しない）

1. `tdx wf --help` で対応コマンドを確認する。`validate` があればそれを使う。
2. 無効のままプロジェクトを反映する（`tdx wf push`）。これは送信を行わない。
3. `tdx wf run <workflow> --dry-run` を実行し、結果を説明する。

### 7. 承認後の実行

1. 承認サマリを提示する。
   - 宛先（allowlist のアドレス）と件数（宛先数 = 送信数）
   - テスト用 Campaign ID と接続
   - 変数ごとの値の出所（列 / 式 / 合成値）
   - サンプル会員の扱い（実値か合成値か、どの会員か）
2. 明示的な承認を得てから、`config/params.yml` の `enabled: true` と `approved: true` に変更して反映する。
3. `tdx wf run` で実行する。
4. テスト受信箱で確認する: 変数が埋まっているか、空欄や `{{` が残っていないか、リンク先が正しいか。

## 既知の未検証事項

- **`treasure_engage_v1`（Always-On）で流した列が、テンプレートの `{{profile.<name>}}` として解決されるかは、実機のテスト送信で初めて確認できる。** 初回は必ず社内宛先で1通確認する。
- ローカルの SQL 検証は SQLite で行う（スキーマは `ATTACH` で模擬）。Trino 上の実行結果や、Digdag の実行結果は確認していない。
- 式の SQL は利用者が書く。ツールは `;`、`--`、`$`、DDL/DML 語、括弧と引用符の釣り合いだけを検査する。
- One-Off キャンペーン（`campaign_model: one_off`）は対象外。テストを繰り返せる Always-On のみ対応している。

## 報告の形式

1. **設定**: 変数の対応表、サンプルキーの扱い、テスト資産
2. **生成物**: 出力先（公開リポジトリの外）と、ローカル検証の結果
3. **未実行・未承認**: 送信・export が行われていないこと、承認待ちの内容
4. **未検証**: 上の既知事項。TD 上の実行とメール表示は、実機で確認するまで「確認済み」と書かない
