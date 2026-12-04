# 修正版依存への強制移行 — 2026-12-04

作成: Treasure Work

## 結論

ユーザーの強制移行指示に基づき、既定の `tdx@2026.10.10` を次の依存構成に変更した。

| パッケージ | 初回診断時 | 移行後の完全固定版 |
|---|---:|---:|
| tar | 7.5.24（High） | **8.1.2** |
| cross-spawn | 7.0.6（Critical） | **7.1.0** |

**移行後の実依存監査は0件。179パッケージのレジストリ署名検証、実 tdx のローカル互換性検証、A / B / C の試験導入、オフラインbundle・顧客キットの生成を確認した。** 実TD API・本番ワークフロー・配信は実行していない。

12月3日の [初回診断](security-review-2026-12-03.md) にあった「上流修正まで停止する」という暫定方針を、この強制移行に置き換える。今後も監査・署名・互換性検証に失敗すれば停止する。

## 実装

### 完全固定の overrides

`tdx-runtime-package.json` を、オンライン導入とオフラインビルドの共通マニフェストとして使う。

```json
{
  "overrides": {
    "tar": "8.1.2",
    "cross-spawn": "7.1.0"
  }
}
```

- `npm install` の前に `runtime/package.json` へコピーし、上流tdxの `tar@^7.5.21` 指定より優先させる。
- `--save-exact --ignore-scripts --omit=optional` は維持。結果を `package-lock.json` に保存する。
- 一括の `npm audit fix --force` は使わない。無関係な依存のメジャー更新は行わない。
- `cross-spawn` は指摘を修正した7.1.0を採用し、不要な8.xへのメジャー更新は避ける。

### 公開待機ルールの限定例外

修正版の公開直後でも移行するため、完全固定した **tar / cross-spawn の2パッケージ名だけ** を次のオプションで例外化する。

```text
--before=<7日前の日時>
--min-release-age-exclude=tar
--min-release-age-exclude=cross-spawn
```

ほかの依存・例外パッケージの推移依存には7日の待機ルールを残す。全体を `NPM_MIN_AGE_DAYS=0` にしない。例外指定に対応しないnpmは、先に更新を求めて停止する。

この例外は同梱マニフェストの完全固定版に対する緊急対応であり、今後の任意の最新版を無条件で許可するものではない。署名検証、最新advisoryによる依存監査、互換性検証は省略しない。

### 互換性を導入条件にする

新しい `verify-tdx-runtime.mjs` を以下で必須にした。

- プランA / B: npm署名・脆弱性監査の後、ガード公開前。
- プランC: SHA-256照合と展開の後、ガード公開前。tar 7の旧bundleは固定版検証で拒否される。
- Cのビルダー: 配布物を梱包する前。

検証内容:

1. rootと実際のtdx / MCP SDKの解決元で、tar / cross-spawnが固定版かを確認。
2. 実tdx SDKで、ローカル `.dig` / SQL をアーカイブ化する。
3. upload / downloadクライアントだけをローカルコピーに置き換え、比較・展開後の内容を照合する。
4. tar v8の一覧APIを確認する。
5. cross-spawnでローカルNodeを起動する。
6. 実tdx CLIの `--version`、トップレベル / wf / sg / journey / engage のhelpを確認する。

SDK検証とCLI子プロセスではネットワークAPIを無効化する。SDKのHOME・認証環境も試験用に分離し、実アカウントや設定を使わない。

## tar v8の互換性について

v8はcallback、Node streams、`sync`オプション等に破壊的変更がある。しかし今回の **tdx@2026.10.10のワークフロー作成・比較・展開で使う経路は、実行したローカル往復テストで通過した**。この対象に限ってはtdx配布JavaScriptを書き換える互換アダプターは不要だった。

`overrides`を適用しただけで互換性を推測したのではない。実SDKの対象処理を必須ゲートにし、tdxの版変更等で壊れた場合は導入を失敗させる。ただし全コマンド・全オプションの互換性を保証するものではない。

## 実検証結果

環境: macOS arm64、分離した公式Node.js **v24.23.0**、同梱npm **11.21.3**。Nodeアーカイブは公式HTTPS配布と公式SHASUMSのSHA-256照合を実施。Treasure Work同梱Node、HomebrewのNode、グローバル設定は変更していない。

| 検証 | 結果 |
|---|---|
| 実依存監査（npm audit） | **0 vulnerabilities**（Critical / High / Moderate / Low / Infoすべて0） |
| npm audit signatures | **179 packages have verified registry signatures**。46 attestationsも検証 |
| 実SDKのローカルアーカイブ作成・比較・展開 / tar v8一覧 | 合格 |
| cross-spawnによるNode起動 | 合格 |
| 実CLIの版・5種のhelp（通信禁止） | 合格 |
| A導入 | 合格。偽キー・TD証明書プローブはローカルmock |
| B導入 | 合格。ミラーURL指定の経路を公開npm URLで検証。顧客固有ミラーは未検証 |
| C導入 | 実生成bundleを照合・展開し、固定版・互換性ゲート・ガード配置まで合格 |
| オフラインbundle作成 | 合格。lockfile / SBOM / audit / signatures / compatibilityを出力 |
| 顧客キット作成 | 合格。マニフェスト・検証スクリプト・compatibility記録の同梱、空のキーファイルを確認 |
| オフライン回帰テスト | **24テストメソッド合格**（installer 14 / guard 10） |
| bash -n / Node --check / git diff --check | 合格 |

### 再実行例

修正版Node.jsと必要なnpmをPATHに置いて、信頼できる作業ディレクトリから実行する。既存顧客の作業フォルダではなく試験専用フォルダを使う。

```bash
# インストーラー / ガードのオフライン回帰テスト
python3 -I /absolute/path/td-claude2tdx-connect/tests/test_install_security.py
python3 -I /absolute/path/td-claude2tdx-connect/tests/test_guards.py

# 実npmによる署名・脆弱性監査とローカル互換性検証を含むbundle作成
bash /absolute/path/td-claude2tdx-connect/scripts/build-tdx-bundle.sh 2026.10.10 /test-output

# 既に試験導入したruntimeのローカル互換性検証
node /absolute/path/td-claude2tdx-connect/verify-tdx-runtime.mjs /test/runtime 2026.10.10
```

## 使い始める際の注意

- setup / guard / td-apiに加え、**tdx-runtime-package.json / verify-tdx-runtime.mjsの5ファイル**をセットで配置する。顧客キットは自動で同梱する。
- 既存runtimeや配布済みbundleの中身は、リポジトリの修正だけでは更新されない。新しい手順で再導入・再作成する。
- 検証ではソースと試験用成果物のみを変更し、実TDアカウントは更新していない。GitHubへの反映状況はcommit・branch・PRで確認し、実環境への導入状況と分けて管理する。
- Windows / Linux実機、本番API、認証必須の全コマンド、顧客固有プロキシ・npmミラーは未検証。
- 「監査0件」は確認時点のadvisory・今回の解決グラフに対する結果であり、将来の脆弱性不在を保証しない。

## 参照

- tar配布メタデータ（8.1.2は2026-12-03公開）: https://registry.npmjs.org/tar
- cross-spawn配布メタデータ（7.1.0は2026-11-28公開）: https://registry.npmjs.org/cross-spawn
- tar v8破壊的変更: https://github.com/isaacs/node-tar/releases/tag/v8.0.0
- cross-spawn advisory: https://github.com/advisories/GHSA-ghv9-86vm-4v8m
- npm公開待機・例外設定: https://docs.npmjs.com/cli/v11/using-npm/config#min-release-age-exclude
