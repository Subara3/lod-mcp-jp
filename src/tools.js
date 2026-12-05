// MCPのツールの定義。サーバーとブラウザのページが同じ定義を使う（引数の型は単純な形で持ち、サーバー側でzodの型に変換する）
import * as lod from './core.js';
import { DATASETS } from './datasets.js';

const dataset = { type: 'dataset', desc: 'データのid。list_datasetsで一覧を取得できる' };

const fmtDescribe = r => [
  `# ${r.name}（${r.id}）`, r.about, `ライセンス・出典：${r.license}`, `エンドポイント：${r.endpoint}`, '',
  '## 接頭辞（クエリでは宣言しなくても使える）', ...Object.entries(r.prefixes).map(([k, v]) => `${k}: <${v}>`), '',
  '## クラスと件数', ...r.classes.map(c => c.error ? c.error : `${c.class}\t${c.count}`), '',
  '## 検索時の注意', ...r.notes.map(n => '- ' + n), '',
  '## クエリ例', ...r.examples.flatMap(e => [`### ${e.title}`, e.query, '']),
].join('\n');

// 値と、その名前（URIの名前が分かったとき）
const named = x => x.label && !String(x.o ?? x.uri).includes(x.label) ? `${x.o ?? `<${x.uri}>`}（${x.label}）` : (x.o ?? `<${x.uri}>`);

const fmtLinks = r => [
  r.uri + (r.same.length ? `（同じものを表す別のURI：${r.same.map(x => `<${x}>`).join(' ')}）` : ''), '',
  '## このURIからのリンク', r.out.length ? 'データ\tリンクの種類\tURI（名前）' : 'なし', ...r.out.map(x => `${x.dataset || '外部'}\t${x.p}\t${named(x)}`), '',
  '## ほかのデータからこのURIを参照しているもの（データごとに10件まで）', r.incoming.length ? 'データ\tURI（名前）\tリンクの種類' : 'なし', ...r.incoming.map(x => `${x.dataset}\t${named(x)}\t${x.p}`),
].join('\n');

const fmtResource = r => [
  r.uri + (r.name ? `　${r.name}` : ''),
  'プロパティ\t値（URIの値には、分かれば名前を付ける）',
  ...r.properties.map(x => `${x.p}${x.pLabel ? `（${x.pLabel}）` : ''}\t${x.sub ? '[' + x.sub.map(y => `${y.p} ${named(y)}`).join('; ') + ']' : named(x)}`),
  ...(r.referencedBy.length ? ['', 'このURIを参照しているもの（20件まで）', ...r.referencedBy.map(x => `${named({ o: x.s, label: x.label })}\t${x.p}`)] : []),
].join('\n');

export const TOOLS = [
  {
    name: 'list_datasets', title: '対応データの一覧',
    description: 'このサーバーで検索できる日本のLinked Open Dataの一覧（id、名前、概要、ライセンスと出典の書き方）を返す。最初に実行する。',
    input: {},
    run: async () => lod.listDatasets().map(d => `${d.id}\t${d.name}（${d.by}）\n  ${d.about}\n  ライセンス・出典：${d.license}\n  ${d.home}`).join('\n\n'),
  },
  {
    name: 'describe_dataset', title: 'データの構造を確認する',
    description: '1つのデータについて、接頭辞、クラスと件数、検索時の注意、動作確認済みのクエリ例を返す。SPARQLを書く前に実行する。',
    input: { dataset },
    run: async a => fmtDescribe(await lod.describe(a.dataset)),
  },
  {
    name: 'describe_class', title: 'クラスのプロパティを確認する',
    description: '指定したクラスのプロパティと、その件数、値の例を返す。クエリでどのプロパティを使えばよいか分からないときに実行する。',
    input: { dataset, class: { type: 'string', desc: 'クラス。接頭辞つき（例textbook:TeachingUnit）か<URI>' } },
    run: async a => { const r = await lod.describeClass(a.dataset, a.class); return `${r.class}（${r.note}）\n項目\t件数\t値の例\n` + r.properties.map(p => `${p.property}\t${p.count}\t${p.example}`).join('\n'); },
  },
  {
    name: 'search', title: 'キーワードで検索する',
    description: '名前・タイトル・本文にキーワードを含むものを検索し、URIと名前とクラスを返す。人名・作品名・単元名・件名などからURIを調べるときに実行する。datasetを省略するとすべてのデータを検索する。',
    input: { text: { type: 'string', desc: '検索キーワード（日本語のまま）' }, dataset: { ...dataset, optional: true }, type: { type: 'string', optional: true, desc: 'クラスで絞り込むとき。接頭辞つきか<URI>' }, limit: { type: 'int', optional: true, min: 1, max: 50, desc: '件数（省略すると15、すべてのデータを検索するときはデータごとに5）' } },
    run: async a => {
      const one = r => r.error ? `${r.dataset}\t検索できませんでした：${r.error}` : r.count ? r.hits.map(h => `${r.dataset}\t${h.uri}\t${h.label}\t${h.type || ''}`).join('\n') : `${r.dataset}\t0件`;
      if (a.dataset) return 'データ\tURI\t名前\tクラス\n' + one(await lod.search(a.dataset, a.text, { type: a.type, limit: a.limit }));
      return 'データ\tURI\t名前\tクラス\n' + (await lod.searchAll(a.text, { limit: a.limit || 5 })).results.map(one).join('\n');
    },
  },
  {
    name: 'get_resource', title: 'URIの内容を取得する',
    description: 'URIを1つ指定すると、そのプロパティと値、そのURIを参照しているものを返す。値がURIのものには、分かれば名前を付ける。searchで見つけたURIの内容を確認するときに実行する。',
    input: { dataset, uri: { type: 'string', desc: 'URI。接頭辞つき（例ndlna:00054222）か<URI>かそのままのURL' } },
    run: async a => fmtResource(await lod.resource(a.dataset, a.uri)),
  },
  {
    name: 'find_links', title: 'ほかのデータとのリンクを調べる',
    description: 'URIを1つ指定すると、そこからほかのデータへのリンク（同じものを表すURIや、文字列で入っている国立国会図書館典拠IDなど）と、ほかのデータからそのURIを参照しているものを、すべてのデータで調べて名前付きで返す。複数のデータをまたいで調べるときに実行する。返ってきたURIは、そのデータのget_resourceやsparqlに<URI>の形で渡せる。',
    input: { dataset: { ...dataset, desc: 'そのURIが属するデータのid' }, uri: { type: 'string', desc: 'URI。接頭辞つきか<URI>かそのままのURL' } },
    run: async a => fmtLinks(await lod.links(a.dataset, a.uri)),
  },
  {
    name: 'sparql', title: 'SPARQLクエリを実行する',
    description: 'SPARQLのSELECTかASKを1つのデータに送り、結果を表で返す。接頭辞は describe_dataset に出るものなら宣言なしで使える。LIMITがなければ50を付ける。書く前に describe_dataset でクラスとクエリ例を確認すること。複数のデータをまたぐときは、1つ目の結果のURIを VALUES に入れて2つ目に送る。',
    input: { dataset, query: { type: 'string', long: true, desc: 'SPARQLクエリ（SELECT か ASK）' } },
    run: async a => lod.table(await lod.query(a.dataset, a.query)),
  },
];

export const DATASET_IDS = DATASETS.map(d => d.id);
// サーバーの使い方。MCPのinstructionsと、Claudeへのシステムプロンプトに入れる
export const INSTRUCTIONS = `日本のLinked Open Data（${DATASETS.map(d => d.name).join('、')}）を検索する。

質問に合うデータの選び方：
- 教科書に載っている作品や単元、学年、教科書名 → textbook（教科書LOD）
- 学習指導要領の項目、その単元で身につける力 → jp-cos（textbookの単元からcs:cosItemでつながる）
- 人物・団体の正式な名前、生年・没年、別名、件名とその上位語・下位語 → ndla（Web NDL Authorities）
- 美術品、文化財、博物館や図書館の資料、画像 → jps（ジャパンサーチ）
- マンガ、アニメ、ゲームの作品、放送日、原作者 → madb（メディア芸術データベース）
- 作品の発表年、人物の主要作品、外部ID、多言語の名前 → wikidata
- Wikipediaに書かれている一般的な事柄 → dbpedia-ja
- 授業で使える教材、デジタルアーカイブの資料を使った授業案や発問、学習指導要領の細目に合う教材 → sukilam（S×UKILAM教育メタデータLOD。学習指導要領LODの細目とジャパンサーチにリンクしている）

進め方：
- 文章の質問は、どのデータで何を調べるかに分けてから検索する
- 使うデータのdescribe_datasetを先に読み、検索時の注意とクエリ例に合わせてsparqlを書く。一覧・件数・順位・期間で絞る質問は、searchを何度も実行せずsparqlのGROUP BY、ORDER BY、FILTERで1回にまとめる
- 1つの項目のほかのデータでの登録はfind_linksで調べる。複数の項目をデータをまたいで突き合わせるときは、名前やID（WikidataのP349は国立国会図書館の典拠ID）をVALUESやFILTERに入れたsparqlで調べる
- データが応答しない・エラーを返すときは、そのデータを使えなかったことを回答にはっきり書き、記憶で補わない。少し待って1回だけ再実行してよい
- データにないことは推測で補わず、見つからなかったと答える。回答には、使ったデータの名前と根拠のURIを添える`;

// ツールを名前で実行する。失敗したときは、直し方が分かるメッセージを返す
export async function call(name, args) {
  const t = TOOLS.find(x => x.name === name);
  if (!t) return { ok: false, text: `ツール「${name}」はありません` };
  try { return { ok: true, text: await t.run(args || {}) }; }
  catch (e) { return { ok: false, text: e instanceof lod.LodError ? e.message : `失敗しました：${e.message}` }; }
}
