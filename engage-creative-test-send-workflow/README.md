# EngageStudio クリエイティブ テスト配信 Workflow

Engage Studio で作成したメールクリエイティブ（HTML 内に `{{profile.<name>}}` などの変数を含むもの）を、親セグメントの実データ1件で変数を埋めて、承認済みのテスト宛先にだけ送るための Treasure Data Workflow を生成するツールです。

`cart-browser-abandonment-workflow` から、テスト送信の安全設計だけを切り出しています。予約台帳、頻度キャップ、購入除外、カート/閲覧ロジックは含みません。

## 含むもの

| パス | 役割 |
|---|---|
| [`SKILL.md`](SKILL.md) | 手順と安全ルール。ヒアリング、変数の対応付け、承認までの流れ |
| [`creative_test.example.json`](creative_test.example.json) | 設定の見本。`REPLACE_` の値を実際の値に置き換えて使う |
| [`scripts/extract_variables.py`](scripts/extract_variables.py) | HTML から Liquid の `profile.<name>` を抽出する |
| [`scripts/build_project.py`](scripts/build_project.py) | 設定とクリエイティブから、無効状態の Digdag プロジェクトを生成する |
| [`project/engage_creative_test_send.dig`](project/engage_creative_test_send.dig) | 生成されるワークフロー本体（無効化、承認ガード、件数ガード、テスト export） |
| [`scripts/check_package.py`](scripts/check_package.py) | 公開前の衛生チェック（顧客固有の ID、固定 UUID、実在しそうなメールアドレスなど） |
| [`tests/test_build_project.py`](tests/test_build_project.py) | ローカルテスト（TD・Engage・ネットワークは使わない） |
| [`examples/sample_creative.html`](examples/sample_creative.html) | 変数の使い方を示すダミーのクリエイティブ |

## 使い方（ローカル）

```bash
# 1. HTML の変数を確認する
python3 -I scripts/extract_variables.py examples/sample_creative.html

# 2. 設定を作る（REPLACE_ の値を実際の値に置き換える。実値は公開リポジトリに置かない）
cp creative_test.example.json /tmp/my-creative.json

# 3. 非公開の場所に生成する（このパッケージの中には出力できない）
python3 -I scripts/build_project.py \
  --spec /tmp/my-creative.json \
  --html examples/sample_creative.html \
  --out ~/private/engage-creative-test-send

# 4. テストと衛生チェック
python3 -I tests/test_build_project.py
python3 -I scripts/check_package.py
```

手順 3 は、`REPLACE_` の値が残っていると失敗するのが正常です。`creative_test.example.json` をそのまま渡すと、置き換えが必要な項目が一覧表示されます。

## 生成されるプロジェクトの安全性

- `config/params.yml` は `enabled: false` と `approved: false` で出力されます。承認するまで、TD の読み取りも export も行われません。
- スケジュールは作りません。
- 送信は Workflow の `tdx wf run` だけで行います。tdx CLI にテスト送信機能はなく、`tdx engage campaign launch` / `resume` などの送信系コマンドは使いません。
- 宛先は `test.allowlist` に限定されます。export の email 列は、設定した宛先から作られ、顧客のメールアドレスは使いません。
- 件数ガードは、「宛先ごとに1行」「重複なし」「サンプル会員のキーが一意に一致」を確認してから export します。
- export は `job_retry: 0` で、再試行による二重送信を防ぎます。
- 設定の切り替えは `params.yml` の編集で行い、実行時の `-p` は使いません。

## 検証範囲

| 項目 | 状態 |
|---|---|
| HTML の変数抽出、マッピング漏れ検出、入力検証 | ローカルテストで確認済み |
| 生成 SQL の実行（SQLite、`ATTACH` でスキーマを模擬） | ローカルテストで確認済み。Trino ではない |
| `.dig` と YAML の構文（Ruby/Psych）、条件式の評価（Node） | ローカルテストで確認済み。Digdag 本体ではない |
| Trino 上での SQL 実行、Digdag の実行 | 未検証 |
| `treasure_engage_v1` の列から `{{profile.<name>}}` への解決 | 未検証。実機のテスト宛先で1通確認が必要 |
| 実際のメールの表示内容 | 未検証 |

ローカルテストの成功は、TD 上の実行やメール到達を意味しません。

## 公開リポジトリに関する注意

- 生成されたプロジェクトには、実顧客の会員キー、親セグメント ID、Campaign ID が含まれることがあります。公開リポジトリにコミットしないでください。
- `scripts/check_package.py` は、親セグメント DB 名の数値 ID、コンソールの数値 ID、固定 UUID、例示ドメイン以外のメールアドレスを検出します。完全なシークレットスキャナーではないため、コミット前に差分も確認してください。

## 既知の制約

- Always-On テスト Campaign のみ対応しています（One-Off は非対応）。
- 配列型の列は、式で文字列に変換する必要があります。
- 式は利用者が書く SQL です。ツールが検査するのは、禁止トークン（`;`、`--`、`$`、DDL/DML 語）と括弧・引用符の釣り合いだけです。
- 変数の値はテスト宛先の受信メールに表示されます。実顧客の値を使う場合は、承認を得てください。

---

<img src="https://work.treasure.ai/gem-emoji.svg" width="16" height="16" align="absmiddle" alt=""> Generated with [Treasure Work](https://work.treasure.ai/)
