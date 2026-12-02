# 添付画像のEngage DAMアップロード

チャットに添付された画像、または利用者が指定したローカル画像を、Engage DAMへ1枚ずつアップロードし、メールHTMLの`<img>`で使えるようにする。公式の`tdx engage media`コマンドを使う。

## 公式で確認できること・できないこと

| 項目 | 状態 |
|---|---|
| 対応形式 | JPEG、PNG、GIF（SVGは非対応）。公式に記載あり |
| 構文 | `tdx engage media upload <file> [--path <folder>] [--conflict ask\|replace\|keep]` |
| 既定の衝突動作 | `ask`。同名があるとHTTP 409で失敗 |
| `keep` | 自動的にリネームする（例: `image_20240427103045.jpg`） |
| `replace` | 既存ファイルを上書きする |
| サイズ上限 | **記載なし** |
| アップロード後に表示される値 | 公式には記載なし。ただし`ls --json`の各項目に`publicUrl`があることを確認済み（手順6を参照） |
| workspace指定 | `media`コマンドには無い。アカウント単位の領域と考えられるが、未確認 |

記載がない点は推測で埋めない。アップロード後のURLは、`ls`の結果または`upload`の出力から得た値だけを使う。

## 禁止事項

- **`--conflict replace`は使わない。** 既存の画像を上書きすると、他のメールで使われている画像も変わるため。
- `rm`、`rmdir`、既存ファイルの移動・名前変更はしない。
- 承認のない`upload`・`mkdir`はしない。
- 複数ファイルの一括アップロードや、ループでの実行はしない。1枚ずつ承認を取る。
- 画像に写っている人物、未公開の情報、社外に出せない内容を、利用者の確認なしにアップロードしない。DAMの画像はメールで公開される可能性がある。

## 手順

### 1. 対象画像を特定する

- 添付は `[Attached: <path>]` の形で渡される。そのパスをそのまま使う。
- `(inline)`の注記がある画像は、チャット上で既に見えている。`Read`で開き直さない。
- パス以外の場所から画像を探さない。

### 2. 形式と名前を検査し、案件フォルダにコピーする

```bash
python3 -I "$SKILL_DIR/scripts/check_image.py" "<添付パス>" --copy-to "$CASE_DIR/assets"
```

- 拡張子ではなく中身で形式を判定する。JPEG・PNG・GIF以外（WebP、HEIC、SVGなど）は停止する。変換はこのSkillでは行わない。利用者にJPEG、PNG、GIFでの再提供を依頼する。
- 非ASCIIの名前は英数字に置き換わる。警告を利用者に見せ、名前を確認する。
- 元の添付は変更しない。アップロードはコピー（`$CASE_DIR/assets/`）から行う。
- 警告（拡張子の不一致、サイズ超過の可能性など）は、承認の文面に含める。

### 3. 配置先と既存の状況を読み取りで確認する

```bash
tdx engage media ls --json                         # ルートの構成
tdx engage media ls "<folder>" --json              # 配置先の既存ファイル
tdx engage media ls "<folder>" --name "<名前の一部>" --node-type media_file --json
```

- 配置先フォルダを利用者に確認する（例: `campaigns/images`）。フォルダがなければ、`mkdir`の承認も同時に得る。
- 同名、または似た名前の既存ファイルを確認する。見つかったら、名前の変更を提案する。

### 4. 承認を取る

次を提示し、**明示的な承認**を待つ。

> 次の1枚をEngage DAMにアップロードしてよいですか？
> - アップロード元: `<ファイル名>`（JPEG/PNG/GIF、<サイズ>）
> - 配置先: `<folder>`（新規フォルダ作成: あり/なし）
> - 名前: `<suggested_name>`
> - 衝突時の動作: 既存を残して自動リネーム（`keep`）または失敗（`ask`）。上書きはしない
> - 既存ファイルは変更・削除しない。メールにはまだ使わない
> - 画像の公開範囲（人物・未公開情報が含まれないこと）を確認済みか

「おk」だけでは、画像の内容と配置先を確認したことにならない。配置先と名前を言い直してもらう。

### 5. 承認後に1枚だけアップロードする

```bash
tdx engage media upload "$CASE_DIR/assets/<suggested_name>" --path "<folder>" --conflict keep
```

- 既定の`ask`でもよい。どちらでも`replace`は使わない。
- 失敗した場合は、同じコマンドを黙って再実行しない。出力とエラーを利用者に見せ、判断を仰ぐ。HTTP 409の場合は名前を変えるかを相談する。

### 6. 登録されたアセットを特定し、値を記録する

```bash
tdx engage media ls "<folder>" --name "<stem>" --node-type media_file --sort=-updatedAt --json
```

- 一覧から、今回アップロードしたものを一意に特定する。`keep`で名前が変わっている場合がある。一致が0件または2件以上なら停止して確認する。
- URLは一覧の`items[].publicUrl`から取る（確認済みの項目）。`path`、`id`、`size`も`review.md`に記録する。
- `publicUrl`が取れない場合は、HTMLの画像をまだ差し替えない。利用者にConsoleでURLを確認してもらう。

```bash
tdx engage media ls "<folder>" --name "<stem>" --node-type media_file --sort=-updatedAt --json 2>/dev/null \
  | python3 -I -c 'import json,sys; items=[i for r in json.load(sys.stdin) for i in r["items"]]; print(json.dumps([{"name":i["name"],"path":i["path"],"publicUrl":i["publicUrl"]} for i in items], ensure_ascii=False, indent=2))'
```

URLを自分で組み立てない。既存メールにも同じ形式（`engage-dam.<site>.treasuredata.com/_media/...`）が見られるが、一覧で取得した値をそのまま使う。

### 7. HTMLに反映する

```html
<img src="<取得したURL>" alt="<内容を説明する文>" width="<幅>" style="display:block;border:0;max-width:100%;height:auto;">
```

- 絶対HTTPSのURLを使い、`alt`を必ず書く。
- 画像の変更はHTMLの変更なので、[メール定義とQA](template-and-qa.md)の検証と、登録の承認に含める。
- 表示確認は`preview_engage_template`で行う。画像が表示されなければ、URLの取得方法を見直す。

## 出力フォーマット

- 状態 — 検査済み／承認待ち／アップロード済み（URL取得済み）／URL未取得。
- ファイル — 元の添付名、`suggested_name`、サイズ、SHA-256。
- 配置 — DAM内のパス、衝突時の動作、実際の名前。
- 記録 — 取得したURL（取得できた場合）と、それを確認した出力。
- 残課題 — サイズ上限の確認、表示確認、画像の公開範囲。
- **既存の画像は変更・削除していません。メールは送信していません。**

## 例

**入力** 「この画像をEngage DAMにアップロードして、メールで使えるようにして」（添付: `hero.png`）

**動作** `check_image.py`で形式確認 → 配置先と既存の同名を読み取りで確認 → 配置先・名前・衝突時の動作を提示して承認を待つ → 承認後に1枚だけ`upload` → `ls --json`で特定し、URLを記録 → HTMLに反映するのは、次の承認の範囲で行う。

**入力** 「WebP画像をアップロードして」

**動作** 形式が対応外のため停止。JPEG、PNG、GIFでの再提供を依頼する。
