# セキュリティ確認記録 — 2026-12-03

作成: Treasure Work

> **履歴資料:** 以下は2026-12-03の初回診断時点。2026-12-04にユーザー承認により修正版依存へ強制移行し、監査0件・ローカル互換性検証合格となった。現在の仕様と結果は [強制移行記録](security-migration-2026-12-04.md) を優先する。以下の「強制移行しない」「停止中」は初回対応の履歴であり、現在の方針ではない。

## 初回診断の対象と結論（2026-12-03）

- 対象: `td-claude2tdx-connect/`。upstream `main` の `183aff74396260d095c813677c4e1518d4c8ddc3` を基準に確認。
- 対象に含めたもの: インストーラー、オフライン一式ビルダー、コマンドガード、curl クライアントと関連手順。
- **更新は必要。** Node.js の最低版が11月のセキュリティ修正前であり、依存監査でも Critical / High を検出。
- **このパッチは「依存の脆弱性をすべて解消した版」ではない。** 検証可能な修正版 Node.js を要求し、監査未通過の新規導入・配布を停止する封じ込めを含む。
- 初回診断完了時点ではローカル作業コピーに適用し、GitHub への commit / push / PR 作成、実アカウントの操作、既存 runtime や配布済み一式の変更は実施していなかった。以後のGitHub反映状況はcommit・branchで確認する。

## 一次情報

| 情報 | 公開日 / 内容 | 確認元 |
|---|---|---|
| Node.js November security releases | 2026-11-11。修正版は 22.23.5 / 24.22.3 / 26.13.1 | https://nodejs.org/en/blog/vulnerability/november-2026-security-releases |
| cross-spawn: Windows batch command injection | 2026-12-01。CVE-2026-137199 / GHSA-ghv9-86vm-4v8m。7.x の修正版は 7.1.0 | https://github.com/advisories/GHSA-ghv9-86vm-4v8m |
| node-tar: nested symlink containment bypass | 2026-12-02。CVE-2026-140244 / GHSA-mhqm-9wj8-w7r4。修正版は 8.0.0 | https://github.com/advisories/GHSA-mhqm-9wj8-w7r4 |
| node-tar: archive resource exhaustion | 2026-12-02。CVE-2026-140240 / GHSA-7c32-79xj-j3jp。修正版は 8.0.2 | https://github.com/advisories/GHSA-7c32-79xj-j3jp |
| tar v8 breaking changes | Node.js 22 以上。callback / Node stream / sync オプション等の互換性変更 | https://github.com/isaacs/node-tar/releases/tag/v8.0.0 |
| tdx registry metadata | 確認時点の latest は 2026.12.0（公開 2026-12-02）。既定版・latest とも tar の指定は ^7.5.21 | https://registry.npmjs.org/@treasuredata%2ftdx |

Node.js の11月修正には、TLS セッションを CA ポリシー間で再利用することによる検証回避（CVE-2026-123877）、プロキシ認証情報のエラーメッセージへの露出（CVE-2026-123871）等が含まれる。サーバー向けの他の CVE も含まれており、そのすべてが tdx のクライアント実行で悪用可能だと断定するものではない。

## 依存監査の再現条件と結果

空の専用ディレクトリで、自作の `package.json` に対して以下を実施。パッケージのコードや install scripts は実行していない。

```bash
npm init -y --ignore-scripts --no-fund --no-audit
npm install --package-lock-only --ignore-scripts --omit=optional --save-exact \
  --before=2026-11-26T23:59:59Z --registry=https://registry.npmjs.org \
  --no-fund --no-audit @treasuredata/tdx@2026.10.10
npm audit --package-lock-only --omit=dev --omit=optional --json \
  --registry=https://registry.npmjs.org
```

7日の公開待機ルールに相当する、上記の明示的なカットオフで解決した。`npm audit` は終了コード 1。

| パッケージ | 解決版 | 深刻度 | 経路 | 対応状況 |
|---|---|---|---|---|
| cross-spawn | 7.0.6 | Critical | @treasuredata/tdx → @modelcontextprotocol/sdk → cross-spawn | 7.1.0 で修正。Windows のバッチ起動経路が対象。既定 Linux セッションで直ちに悪用可能だとは断定しない |
| tar | 7.5.24 | High | @treasuredata/tdx → tar | 指摘全体の修正には 8.0.2 以上が必要。v8 は API 変更を伴う |

監査の集計は **Critical 1 / High 1 / Moderate 0 / Low 0 / Info 0（脆弱なパッケージ単位）**。tar に対する advisory は複数あり、上表は代表例。これは既定版を今回解決した結果で、すべての配布済み lockfile や既存インストールの調査結果ではない。

### 強制アップグレードしなかった理由

- `tdx@2026.12.0` の metadata も `tar@^7.5.21` を要求しており、単純な tdx の版上げで tar v8 になる根拠がない。
- `tar@8` は破壊的変更があり、`overrides` や `npm audit fix --force` で差し替えて CLI / Workflow の互換性を保証することはできない。
- 新しい修正版を取り込むために `NPM_MIN_AGE_DAYS=0` を自動で設定しない。公開待機ルールと脆弱性検査は両方通過する必要がある。

## パッチの内容

### Node.js の最低版

- setup / 実行ガード / ビルダーの要件を 22.23.5 / 24.22.3 / 26.13.1 へ更新。
- 同一 LTS 系列内の安定版のみ許可する。未知の新系列を「大きな番号だから安全」と許可しない。rc / nightly 等も拒否。
- README / SKILL / トラブルシューティング / 顧客キットの手順を更新。

### 導入・配布前の fail-closed 化

- A / B はグローバルインストールから作業フォルダ内のローカルインストールへ変更し、package-lock.json を保存。
- ガードを公開する前にレジストリ署名検証と `npm audit --audit-level=high` を必須化。監査 API のエラーも失敗扱い。
- 初回導入の失敗時は未検証 runtime を削除。既存 runtime がある場合は元へ戻す。
- ビルダーも署名失敗・High / Critical・監査不能・SBOM 生成失敗時に配布物を生成しない。署名検証スキップも拒否。
- npm レジストリは HTTPS のみ、認証情報を含む URL は拒否。tdx の指定は完全固定の安定版のみ。
- ガード配置失敗を成功扱いにしない。検証用 curl クライアント呼び出しの `eval` を配列呼び出しに置換。

### 操作ガードと curl クライアント

- SQL のコメント削除によって、引用文字列の後ろの書き込み語が消える判定を修正。曖昧な SQL・複文は保守的に write とする。
- 引数終端 `--` より後ろの `--help` / `--dry-run` を、実行回避用のオプションだと誤認しない。
- 汎用 GET は既知の参照 API ルートの allowlist に限定。専用コマンドのパス成分も検証し、別の管理系ルートに変化させない。
- 監査ログを書けない場合は実行しない。macOS 標準 Bash 3.2 の複合コマンドのリダイレクト失敗もテストで確認して修正。
- curl の URL glob を無効化し、API キーを設定構文へ注入できる不正形式を拒否。curl 以外の子プロセスへキー環境変数を継承しない。
- JSON 整形用の Python を `python3 -I` にし、作業ディレクトリの同名モジュールを読み込まない。
- ログ等の新規ファイルに `umask 077` を適用。verify は TLS / Node.js / 接続前提に失敗したら認証へ進まない。

## 検証方法

**実行結果: 全22テストメソッド合格**（ガード10、インストーラー12。版・SQL・失敗条件はサブテストで複数パターンを確認）。Bash 3.2 / zsh での source 対応、全5本の shell script の `bash -n`、`git diff --check` も合格。実サービスへの疎通・実 tdx の再導入は未実施。

`tests/test_install_security.py` と `tests/test_guards.py` は標準ライブラリのみを使うオフライン回帰テスト。偽の API キー、模擬 node / npm / curl を利用する。実 TD API への接続や配信・ワークフロー実行は行わない。

取得済みコードのディレクトリをカレントディレクトリにせず、信頼できる場所から絶対パスで実行する。

```bash
python3 -I /absolute/path/to/td-claude2tdx-connect/tests/test_install_security.py
python3 -I /absolute/path/to/td-claude2tdx-connect/tests/test_guards.py
```

テストはローカルの分岐と遮断動作の検証であり、実 npm ミラーでの署名検証や実 tdx と tar v8 の動作検証を済ませたことは意味しない。

## 残る対応と安全な再開条件

1. 上流 tdx が修正済み依存を採用した版、または別途互換性検証済みの依存構成を準備する。
2. 対応 LTS の修正版 Node.js を用意する。Treasure Work 等に同梱された読み取り専用ランタイムは直接改変せず、アプリ提供元の更新を利用する。
3. 署名検証・High 以上の依存監査・SBOM 出力を通し、実 CLI の参照系と主要操作の dry-run を検証する。実データ更新・配信をテストしない。
4. C の一式と顧客キットは更新したビルダーで作り直す。既存一式や runtime の依存は、今回のスクリプト更新だけでは修正されない。
5. 配布済みスクリプトを使っている作業フォルダでは setup / guard / td-api をセットで更新し、install / verify をやり直す。依存監査が通るまでは新規導入・再配布を再開しない。

### 制限

- `tdx_policy.conf` は同一ユーザーが編集可能。ガードは誤操作防止であり、最終的な権限境界は Treasure Data 側の Policies。
- オフライン C のインストールは、その場でオンラインの最新 advisory を照会しない。SHA-256 は転送時の整合性であり、配布元の真正性や脆弱性不在の証明ではない。信頼した管理者が監査を通して作った新しい一式と、別経路で確認したハッシュを使う。
- 今回は配布済み bundle、顧客端末、実 API キー、実 TD アカウントの棚卸しを行っていない。
