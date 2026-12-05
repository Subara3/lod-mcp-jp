# lod-mcp-jp

日本のLinked Open Dataを、ClaudeなどのLLMから検索するためのMCPサーバーです。SPARQLエンドポイントごとのデータ構造、検索方法、動作確認済みのクエリ例、出典の書き方を収録していて、LLMはそれを参照してからクエリを書きます。

## 対応データ

| id | データ | エンドポイント |
|---|---|---|
| textbook | 教科書LOD | https://rdf.edudata.jp/sparql-endpoint/textbook |
| jp-cos | 学習指導要領LOD | https://dydra.com/masao/jp-cos/sparql |
| ndla | Web NDL Authorities（国立国会図書館典拠データ） | https://id.ndl.go.jp/auth/ndla/sparql |
| jps | ジャパンサーチ | https://jpsearch.go.jp/rdf/sparql/ |
| dbpedia-ja | DBpedia Japanese | https://ja.dbpedia.org/sparql |
| madb | メディア芸術データベース | https://mediaarts-db.artmuseums.go.jp/sparql |
| wikidata | Wikidata | https://query.wikidata.org/sparql |
| sukilam | S×UKILAM教育メタデータLOD（LODチャレンジ2023 データ作成部門 優秀賞） | https://dydra.com/ut-digital-archives/oi/sparql |

データを追加するときは、`src/datasets.js`に1件書き足します。

## ツール

| ツール | 内容 |
|---|---|
| list_datasets | 対応データの一覧と、ライセンス・出典の書き方を返す |
| describe_dataset | 接頭辞、クラスと件数、検索時の注意、クエリ例を返す |
| describe_class | 指定したクラスのプロパティと、値の例を返す |
| search | キーワードで検索する。`dataset`を省略するとすべてのデータを検索する |
| get_resource | URIを1つ指定すると、そのプロパティと値を返す。値がURIのものには名前を付け、空白ノード（別名の表記と読み、掲載ページなど）は内容まで返す |
| find_links | URIを1つ指定すると、ほかのデータへのリンクと、ほかのデータからそのURIを参照しているものを名前付きで返す。WikidataのP349のように、ほかのデータのIDが文字列で入っているものも調べる |
| sparql | SELECTかASKのクエリを1つのデータに送る |

どのツールも読み取り専用で、データを書き換えることはありません。同じクエリの結果は30分間保存して使い回します。

MCPサーバーは、接続したLLMに使い方の説明（`src/tools.js`の`INSTRUCTIONS`）を渡します。質問の内容ごとにどのデータを使うかと、文章の質問を分けて検索する手順、一覧や件数の質問はsparqlの集計で1回にまとめること、データをまたいで突き合わせる方法を書いています。

## 質問の例

次のような質問に、複数のデータを検索して答えます。

- 夏目漱石の作品で、いまの中学・高校の国語の教科書に載っているのはどれ？それぞれ何年に発表された作品？（教科書LOD、Wikidata）
- 小学4年の国語で「ごんぎつね」を学ぶと、学習指導要領ではどんな力を身につけることになっている？（教科書LOD、学習指導要領LOD）
- 手塚治虫が原作のテレビアニメを、放送が始まった順に10作品並べて（メディア芸術データベース）
- ジャパンサーチにある葛飾北斎の版画のうち、制作年が分かるものを古い順に教えて（ジャパンサーチ）
- 国立国会図書館の件名「人形劇」の上位語と下位語を調べて、関連する資料をジャパンサーチで探して（Web NDL Authorities、ジャパンサーチ）
- 葛飾北斎の作品を使った授業の教材を探して。どんな発問をしていて、学習指導要領のどの項目に対応している？（S×UKILAM教育メタデータLOD、学習指導要領LOD）

## 使い方

Node.js 18以上が必要です。

```
git clone https://github.com/Subara3/lod-mcp-jp.git
cd lod-mcp-jp
npm install
```

npmに公開しているので、cloneせずに`npx -y lod-mcp-jp`で起動できます（Claude Codeなら`claude mcp add lod -- npx -y lod-mcp-jp`）。MCPの公式レジストリにも`io.github.Subara3/lod-mcp-jp`として登録しています。

Claude Codeに追加するときは、次のコマンドを実行します。

```
claude mcp add lod -- node /path/to/lod-mcp-jp/src/server.js
```

Claude Desktopに追加するときは、`claude_desktop_config.json`に次の設定を書き足します。

```json
{
  "mcpServers": {
    "lod": { "command": "node", "args": ["/path/to/lod-mcp-jp/src/server.js"] }
  }
}
```

## ブラウザで試すページ

`site/index.html`では、次のことができます。

- AIに質問する。審査用パスワードでClaudeに質問する方法（最初はこれが選ばれています）と、自分のAnthropic APIキーでClaudeに、自分のOpenAI APIキーでChatGPTに質問する方法があります
- キーワードで検索し、結果の内容と、ほかのデータとのリンクをたどる
- 「MCPのツールを試す」で、LLMが使うのと同じツールを引数を指定して実行し、LLMが受け取る結果をそのまま確認する

公開しているページは https://lod-mcp-jp.subara3.workers.dev/ です。手元で開くときは、このフォルダで次のコマンドを実行し、http://localhost:8767/site/ を開きます。

```
python -m http.server 8767
```

自分のAPIキーで質問するときは、ブラウザからClaude APIを直接呼び出します。そのためにAnthropicのSDKを1ファイルにまとめたものを`site/vendor/anthropic.js`に置いています。SDKを更新したときは、次のコマンドで作り直します。

```
npm run vendor
```

ChatGPTに質問するときは、ブラウザからOpenAIのResponses APIを直接呼び出し、このサーバーの`/mcp`をリモートMCPとして渡します（`src/openai-chat.js`）。

## テスト

```
node test/smoke.mjs   # 共通の関数と、クエリ例
node test/mcp.mjs     # MCPのクライアントからツールを実行する
node test/chat.mjs    # Claudeへの質問の処理（Claude APIには接続しない）
node test/openai-chat.mjs  # ChatGPTへの質問の処理（OpenAI APIには接続しない）
node test/endpoints.mjs  # 8つのSPARQLエンドポイントに、各データの最初のクエリ例を送る
```

`smoke.mjs`、`mcp.mjs`、`endpoints.mjs`は、実際のエンドポイントにクエリを送ります。

`.github/workflows/check.yml`は、毎日日本時間の6時に、公開しているMCPサーバー（`test/remote.mjs`）と8つのエンドポイント（`test/endpoints.mjs`）を確かめます。

## リモート版

`worker/index.js`は、同じツールをCloudflare Workersで動かすものです。

| パス | 内容 |
|---|---|
| / | ブラウザで試すページ |
| /mcp | MCPサーバー（Streamable HTTP）。パスワードなしで使える。Claudeのカスタムコネクタや、ChatGPTのカスタムMCPサーバー（認証なし）に、このURLを追加する |
| /chat | 審査用。パスワードを知っている人が、Workerに登録したAPIキーでClaudeに質問できる |
| /usage | 審査用の利用枠の残りを返す（パスワードが必要） |
| /stats | MCPのツールが実行された回数（ツールごと、日ごと）。Durable Objectに記録する。動作確認のテスト（`X-Lod-Test`ヘッダー付き）は数えない |
| /status | 各データのSPARQLエンドポイントが応答するか。10分ごとに確かめ直し、結果をKVに置く |

`/mcp`は、同じIPアドレスから1分間に300回までに制限しています（`wrangler.toml`の`MCP_LIMIT`）。データ提供元のエンドポイントに負荷をかけないためです。ClaudeやChatGPTのサーバーは多くの利用者で同じIPアドレスを使うので、上限は大きめにしています。

`/chat`は、Claude APIのMCPコネクタに`/mcp`のURLを渡して、Claudeにツールを実行させます。利用額と質問の回数をKVに記録し、`wrangler.toml`の`BUDGET_USD`（合計の米ドル）か`DAILY_LIMIT`（1日の質問の回数）に達すると、`/chat`は質問を受け付けなくなります。

デプロイするには、まず次の2つを実行します。

```
npx wrangler login
cp .secrets.example .secrets
```

`.secrets`を開いて`ANTHROPIC_API_KEY`と`JUDGE_PASSWORD`に値を入力してから、次を実行します。

```
bash scripts/deploy.sh
```

共有用の画像（`site/og.png`）とファビコン（`site/favicon.svg`）は、`python scripts/make-og.py`で作ります（Pillowが必要です）。

`deploy.sh`は、`scripts/build-site.mjs`で`site/index.html`と必要なファイルを`dist/`にまとめてから、Workerと一緒に公開します。公開したページは、同じWorkerの`/mcp`と`/chat`を使います。

リモート版のテストは次の2つです。

```
node test/worker.mjs                              # Workerの入口をNodeから実行する
node test/remote.mjs https://（WorkerのURL）       # 動いているWorkerのMCPに接続する
```

## npmとMCPレジストリへの公開

`package.json`の`mcpName`と`server.json`の`name`（`io.github.Subara3/lod-mcp-jp`）は、同じ値にしておく必要があります。版を上げるときは、`package.json`と`server.json`の`version`をそろえます。

```
npm publish --access public
mcp-publisher login github
mcp-publisher publish
```

MCPレジストリには、公開しているURL（remotes）とnpmのパッケージ（packages）の両方を登録しています。

`mcp-publisher`は、MCPレジストリ（https://github.com/modelcontextprotocol/registry ）の公開用のコマンドです。

## ライセンス

このリポジトリのコードは、MIT No Attribution（MIT-0）で公開します。著作権表示を残さずに、自由に使用・改変・再配布できます。全文は`LICENSE`にあります。

`site/vendor/anthropic.js`は、Anthropic SDK（@anthropic-ai/sdk）を1ファイルにまとめたもので、Apache License 2.0に従います（`site/vendor/LICENSE-anthropic-sdk.txt`）。1.0.0より前の版と、それまでに取り込まれた寄稿にはMIT Licenseが適用されます（`site/vendor/LICENSE-MIT-anthropic-sdk.txt`）。

ツールが取得するデータの利用条件は、データごとに異なります。`list_datasets`の結果とページの「対応データ」の表に、それぞれの利用条件と出典の書き方を載せています。
