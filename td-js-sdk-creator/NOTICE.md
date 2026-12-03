# 出典と配布上の注意

## 参照資料

- [TD JS SDK](https://github.com/treasure-data/td-js-sdk)
- [リージョン別エンドポイント](https://docs.treasure.ai/ja/apis/endpoints/endpoints)
- [Personalization Studio](https://docs.treasure.ai/products/marketing-cloud/personalization-studio#personalization-studio)
- [TD Web SDK統合](https://docs.treasure.ai/ja/products/marketing-cloud/engage-studio/experiences/sdk-integration)
- [Web SDKイベントトラッキング](https://docs.treasure.ai/ja/products/marketing-cloud/engage-studio/experiences/event-tracking)
- [Personalization Studio Web SDK Integration](https://docs.treasure.ai/products/marketing-cloud/personalization-studio/web-sdk-integration)
- [RT 2.0 Client-Side Use Case Guide](https://docs.treasure.ai/products/customer-data-platform/real-time/real-time-personalization-2-0-client-side-use-case-guide#introduction-and-overview)
- [RT 2.0 Server-Side Use Case Guide](https://docs.treasure.ai/products/customer-data-platform/real-time/real-time-personalization-2-0-server-side-use-case-guide#how-to-configure-real-time-personalization-20)
- [TD Tag Generator（有志運営の公開ページ）](https://treasureboxes.s3.amazonaws.com/td_tag_generator.html)
- [Google Publisher Tag Reference](https://developers.google.com/publisher-tag/reference)

ID Sync・Profiles APIの連携パターンは、公開TD Tag Generatorを参考に汎用化しています。元ページはTD公式サービスではなく有志運営と記載されています。本パッケージについても、公式製品の保証・サポート契約を追加するものではありません。

## キー・識別子の扱い

- 顧客固有のwrite key、Audience Token、WP13n-Token、アカウントIDはプレースホルダで扱います。生成したタグや案件情報をSkillのフォルダに保存・コミットしないでください。
- Write-Onlyキーはブラウザ配置可能な仕様として扱います。ただし顧客の実値を汎用SkillやGitへ収録することとは別です。管理/読取キー・サーバー専用キー・Privateトークンはブラウザへ出しません。
- Public/PrivateはRTサービスの作成時の種類で、後から変更不可とガイドに記載されています。ブラウザ用Publicとサーバー用Privateは別サービス・配下トークンとして扱い、既存サービスは削除・型変更しません。
- Public RT 2.0には生PIIもハッシュ化PIIも送らず、Sensitive属性を含むセクション全体の伏せ字を回避しません。Private応答をブラウザに返すときは公開offer/aliasに制限します。
- 実接続のP13N POSTはイベントの取り込み・評価を伴います。接続確認だけのつもりで無承認実行せず、テスト環境・件数・影響を説明して個別承認を得ます。
- Google DDP用の `GOOGLE_DDP_WRITE_KEY` は元の公開ページに記載された共通公開値です。仕様値としての利用と本パッケージへの収録は公開依頼者に確認済みです。顧客のキーへ勝手に置き換えないでください。
- ベンダーPIDなどの初期値は、各利用環境の連携契約・設定で適合性を確認します。例示の存在を有効性の保証とは扱いません。
- 第三者へのピクセル・セグメント送信は、対象サイトの同意とプライバシーポリシーに従います。カスタムイベントを送っただけで広告オーディエンスの作成が完了するとは扱いません。

## コード・ドキュメント

SDKのローダーやAPI例は、上記資料に基づく統合例です。SDKのライセンスや各社の利用規約に代わる許諾を与えるものではありません。SDKの実装本体・ダウンロードしたバンドルは同梱していません。

作成支援: Treasure Work
