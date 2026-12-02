# 初回セットアップ（リポジトリから）

対象（main の版）: `https://github.com/tsukaharakazuki/td_tas_skill_extension/tree/main/td-engage-mail-creator`

このSkillを共有の作業フォルダ（`WORKSPACE`）に配置し、担当者・案件フォルダの運用を有効にする手順です。担当者名は、担当者がチャットを始めたときに聞きます。セットアップ自体には不要です。

## 手順

1. **作業フォルダを確認する。** `WORKSPACE` は `.claude/` を作れる共有フォルダです。場所が分からなければ利用者に確認する。既存の `my/` などのフォルダは作らない、使わない。

2. **配置対象を取得する。** [setup/manifest.txt](setup/manifest.txt) に書かれた全ファイルを、このリポジトリのフォルダから取得し、`WORKSPACE/.claude/skills/td-engage-mail-creator/` に**同じ相対パス**で置く。
   - 取得できないファイルが1つでもあれば、途中で止めて欠けたファイル名を報告する。部分的な配置を完了扱いにしない。
   - 以前の版の配置がある場合は、このリポジトリの最新版で置き換える。

3. **検証とCLAUDE.mdの設定を行う。**

   ```bash
   python3 -I "WORKSPACE/.claude/skills/td-engage-mail-creator/scripts/setup_workspace.py" --workspace "WORKSPACE"
   python3 -I "WORKSPACE/.claude/skills/td-engage-mail-creator/tests/test_tools.py"
   ```

   - `setup_workspace.py` は、manifestの全ファイルの存在と空でないことを確認する。失敗時は `ok: false` と欠けたファイルを返すので、手順2に戻る。
   - `CLAUDE.md` は、`BEGIN`/`END` マーカーの間だけを更新する。既存の内容は変えない。変更前に `.bak-<時刻>` を残す。
   - テストは全件 `OK` であること。

4. **担当者・案件フォルダは作らない。** これらは担当者名と案件名が分かってから、Skillの起動時に `new_case.py` で作る。セットアップの時点で作ると、担当者が誰か分からないまま空フォルダができる。

5. **報告する。** 次を簡潔に伝える。
   - 配置したファイルの数と、欠けたものがないこと
   - `CLAUDE.md` の状態（created / appended / updated / unchanged）と、バックアップのパス
   - テストの結果
   - 次の操作: 担当者がチャットで `/td-engage-mail-creator` と入力する、または「メールを作成したい」と話しかける

## 再実行

同じ手順で再実行できる。Skill のファイルは最新版で置き換わる。`CLAUDE.md` のブロックは置き換わる。担当者・案件フォルダには触れない。

## 利用者が起動したとき

[SKILL.md](SKILL.md) の「起動時」に従い、担当者名、案件名を聞いてから `new_case.py` で案件フォルダを作る。
