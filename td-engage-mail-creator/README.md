# td-engage-mail-creator

Engage StudioのHTMLメールテンプレートを、白紙または既存メールから作成する配布用Skillパッケージです。**Beefreeの保存済みHTMLを取得し、HTMLエディタ用の別名テンプレートにする**流れを含みます。

## 対応範囲

| 入力 | 作成物／動作 |
|---|---|
| メールの目的・内容・デザイン指示 | HTML + YAML + プレーンテキスト |
| EngageテンプレートのConsole URL／名前 | 元HTMLを取得し、新しいメールへ編集 |
| Beefree製テンプレート | `.data.attributes.htmlTemplate`から完成HTMLを抽出し、HTML型の下書きを作成 |
| Always-Onメール | `.data.attributes.emailContent.htmlTemplate`から完成HTMLを抽出。キャンペーン自体は変更しない |
| 利用者の登録承認 | `editor_type: grapesjs`の新規テンプレートとして登録し、再取得して照合 |

| チャットに添付した画像 | 形式を検査し、利用者の承認後に1枚ずつDAMへアップロード（`tdx engage media upload`） |

**しないこと**: Beefree JSONの再構築、元Beefreeメールへの型変更上書き、キャンペーンの作成・更新、配信・テスト送信、Journey操作、DAMの削除・移動・上書き（`replace`）、profile・siteの切り替え。

## 構成

```text
td-engage-mail-creator/
  SKILL.md                    # 入口。起動時の確認・境界・手順・出力
  SETUP.md                    # 共有作業フォルダへの初回セットアップ（AI向けの手順）
  README.md
  NOTICE.md                   # 出典と配布上の注意
  VALIDATION.md               # 検証記録（オフライン・1件の実行・残課題）
  .gitignore
  setup/
    manifest.txt              # 配置対象の一覧（テストで完全一致を確認）
    CLAUDE.block.md           # 作業フォルダの CLAUDE.md に入れる管理ブロック
  references/
    source-and-migration.md   # URL・取得・draft・改行・Beefree移行の観察事項
    template-and-qa.md        # YAML・変数・HTML・TXT・QA
    registration.md           # 同名確認・承認文面・push・照合
    dam-images.md             # 添付画像のDAMアップロード（承認・禁止事項・記録）
  scripts/
    extract_email.py          # parse-url / extract / draft / compare（オフライン）
    check_email.py            # 静的QA（オフライン）
    check_image.py            # 画像の形式・名前の検査とコピー（オフライン。アップロードはしない）
    new_case.py               # 担当者・案件フォルダの作成（既存は残す。my は予約語）
    setup_workspace.py        # 配置の検証と CLAUDE.md の管理ブロック更新（バックアップ付き）
  templates/
    email.yaml  email.html  email.txt   # 構造の雛形（REPLACE_*を確定値に置換して使う）
  tests/
    test_tools.py             # 合成データのみ。ネットワーク接続なし
    scenarios.md              # 対話・実環境の受入シナリオ
```

## 使い始める

### 共有の作業フォルダにセットアップする（推奨）

このリポジトリのフォルダを読み込み、[SETUP.md](SETUP.md)の手順に従ってください。

1. [setup/manifest.txt](setup/manifest.txt)のファイルを`WORKSPACE/.claude/skills/td-engage-mail-creator/`に配置する。
2. `scripts/setup_workspace.py --workspace WORKSPACE`で配置を検証し、`CLAUDE.md`の管理ブロックを設定する。既存の内容は変えず、変更前にバックアップを残す。
3. 担当者・案件フォルダは作らない。担当者がチャットを始めたときに、名前を聞いてから`scripts/new_case.py`で作る。

保存先は`WORKSPACE/<担当者名>/<案件名>/`。`my/`は使わない。

### Treasure Work

配布ZIPをSkillとして取り込むか、Skillフォルダ全体をローカルSkillディレクトリに配置してください。`references/`、`scripts/`、`templates/`、`setup/`も保持します。

### 他のSkill対応環境

Skill格納先に`td-engage-mail-creator/`を配置します。例えばworkspaceローカルなら`.claude/skills/td-engage-mail-creator/SKILL.md`が入口です。補助Pythonは3.9以降の標準ライブラリのみを使います。APIへのアクセスを伴う工程には、認証済みのtdx、または権限を持つEngage対応ツールが別途必要です。

利用可能なツールがない環境では、HTML/YAML/TXTの作成と手動インポートの案内までです。

### 依頼例

```text
このEngage StudioのメールURLを元に、次回セミナー用の新しいメールテンプレートを作って。
元のロゴと配色は維持し、日時・本文・申込先を変更したい。
保存先workspaceは「マーケティング」。まずプレビューを見せて。
```

```text
Beefreeで作られたメールをHTMLエディタで編集できる別テンプレートに移行して。
元テンプレートは変更しないで。
```

## スクリプトの使い方

`SKILL_DIR`はSkillのフォルダ、`CASE_DIR`は`new_case.py`が作る案件フォルダです。Skillフォルダ内に、顧客のメール本文やAPIレスポンスを保存しないでください。

```bash
python3 -I "$SKILL_DIR/scripts/new_case.py" --workspace "$WORKSPACE" --operator "担当者名" --project "案件名"
python3 -I "$SKILL_DIR/scripts/setup_workspace.py" --workspace "$WORKSPACE"
```

```bash
# 1. 完全なAPIレスポンス（1件の配列でも可）から、新しい下書きを作る（同名は拒否）
python3 -I "$SKILL_DIR/scripts/extract_email.py" draft "$CASE_DIR/source/response.json" \
  --output-dir "$CASE_DIR/draft" --name "新しい名前" --workspace "WORKSPACE"

# 2. 登録後のテンプレートを元と比較する（終了コード2は必須項目の不一致）
python3 -I "$SKILL_DIR/scripts/extract_email.py" compare "$CASE_DIR/source/response.json" \
  "$CASE_DIR/verification/registered.json" --expect-name "新しい名前" \
  --original-current "$CASE_DIR/verification/original-current.json" \
  --html-diff "$CASE_DIR/verification/html-diff.txt"

# 3. 静的QA
python3 -I "$SKILL_DIR/scripts/check_email.py" --help

# 4. 自動テスト（合成データのみ）
python3 -I "$SKILL_DIR/tests/test_tools.py"
```

`draft`は登録しない。`compare`は読み取りのみで、既存ファイルは上書きしない。

## 安全設計と制約

- 保存は承認済みの単一テンプレートだけ。元メールとキャンペーンは変更しない。
- **同名のpushは既存を更新する。** `draft`は元と同名を拒否し、登録前に`show`で同名がないことを確認する手順にしている。
- `push`には`--workspace`が必要。
- Beefree由来の`templateVariables`は、そのまま使わない。`draft`が`{{profile.*}}`へ揃え、警告を出す。
- 未解決のQAエラーが残るとき、承認は未解決事項を名指しした文に限る。
- 保存時のHTML変化は、必須項目と情報項目に分けて報告する。モバイルメニューの`input`は残ることを確認済み。
- 静的QAはレンダラー、セキュリティ監査、法令確認の代替ではない。
- 配布ZIPには、実アカウントのID、本文、API応答、資格情報、利用者のローカル絶対パスを含めない。

## 出典と検証

2026-12-02に以下を確認して設計している。

- [元Skill td-tas-cjo-engage](https://github.com/tsukaharakazuki/td_tas_skill_extension/tree/main/td-tas-cjo-engage)
- [HTMLメールインポート公式ドキュメント](https://docs.treasure.ai/products/marketing-cloud/engage-studio/channels/email/import-html-templates-into-engage-studio#getting-started)
- [コンテンツ作成公式ドキュメント](https://docs.treasure.ai/products/marketing-cloud/engage-studio/channels/email/engage-content-creation#getting-started)
- [tdx Engageコマンド](https://docs.treasure.ai/treasure-code/commands/engage#email-templates)

オフラインの自動テストは69件成功。共有フォルダへの配置リハーサル（manifestどおりの配置、検証、案件フォルダ作成、CLAUDE.mdの再実行）も確認済み。実アカウントでのデモ1件の登録と照合も1回実施した。DAMへの画像アップロードは、ドキュメントに基づいて手順を追加したが、実アカウントでは未実施。詳細は[VALIDATION.md](VALIDATION.md)を参照。

作成支援: Treasure Work
