// 対応データの一覧。エンドポイント・出典の書き方・検索方法・クエリ例をここにまとめる
// search.kind: 'bif'はVirtuosoの全文索引、'contains'は文字列の部分一致、'mwapi'はWikidataの項目検索
// spaceはそのデータのURIの先頭部分。リンク先がどのデータかを判定するのに使う
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#', SCHEMA = 'http://schema.org/';

export const DATASETS = [
  {
    id: 'textbook', name: '教科書LOD', by: '教科書LODプロジェクト', home: 'https://w3id.org/jp-textbook/',
    endpoint: 'https://rdf.edudata.jp/sparql-endpoint/textbook', space: ['https://w3id.org/jp-textbook/'],
    about: '1992年以降の検定教科書およそ9,000タイトルの書誌と、現行の教科書（検定2019〜2025年）の単元。単元は学習指導要領LODの細目にリンクしている',
    license: '書誌はCC0、単元はCC BY 4.0（単元は「教科書編修趣意書」を加工して作成されたもの）',
    prefixes: { textbook: 'https://w3id.org/jp-textbook/', schema: SCHEMA, cs: 'https://w3id.org/jp-cos/', bf: 'http://id.loc.gov/ontologies/bibframe/', dct: 'http://purl.org/dc/terms/', qb: 'http://purl.org/linked-data/cube#' },
    search: { kind: 'contains', label: SCHEMA+'name' },
    notes: [
      '教科書はtextbook:Textbook、単元はtextbook:TeachingUnit。単元名はschema:name、単元から教科書へはschema:workExample/schema:isPartOf、ページはschema:workExample/schema:pagination',
      '単元から学習指導要領の細目へはcs:cosItem（細目の本文は学習指導要領LOD側にある）',
      '教科はtextbook:subjectArea（例<https://w3id.org/jp-textbook/curriculum/小学校/2020/国語>）、学年はtextbook:grade、検定年はtextbook:authorizedYear',
      '学校種はtextbook:school（<https://w3id.org/jp-textbook/school/小学校>のようなURI）。高等学校の単元にはtextbook:gradeがないことが多い。検定年は文字列なので、比べるときはSTR()を使う',
      '作家や作品で探すときは、単元名（schema:name）に作家名や作品名が「坊っちゃん（夏目漱石）」のように入っているので、CONTAINSで絞る。単元名は「章の名前 : 作品名」の形の値と、作品名だけの値（textbook:unit2）の両方がある。同じ教科書の版違い（検定年違い）が別の単元として入っている',
      '作者名は「新美 南吉」のように姓と名の間に空白が入っていることがある。作者で探すときは姓だけか作品名で絞る',
    ],
    examples: [
      { title: '単元名に「ごんぎつね」を含む単元と、掲載している教科書', query: 'SELECT ?unit ?name ?book ?bookName ?pages WHERE {\n  ?unit a textbook:TeachingUnit ; schema:name ?name ; schema:workExample ?w .\n  ?w schema:isPartOf ?book . ?book schema:name ?bookName .\n  OPTIONAL { ?w schema:pagination ?pages }\n  FILTER(CONTAINS(?name, "ごんぎつね"))\n} LIMIT 20' },
      { title: 'ある単元に対応する学習指導要領の細目', query: 'SELECT ?item WHERE { <https://w3id.org/jp-textbook/AA100000008321> cs:cosItem ?item } LIMIT 30' },
      { title: '単元名に「夏目漱石」を含む単元を、学校種・学年・検定年・教科書名つきで（2016年以降の検定）', query: 'SELECT ?school ?grade ?year ?name (SAMPLE(?bn) AS ?book) WHERE {\n  ?u a textbook:TeachingUnit ; schema:name ?name ; textbook:school ?school ; textbook:authorizedYear ?year .\n  OPTIONAL { ?u textbook:grade ?grade }\n  OPTIONAL { ?u schema:workExample/schema:isPartOf/schema:name ?bn }\n  FILTER(CONTAINS(?name, "夏目漱石")) FILTER(STR(?year) >= "2016")\n} GROUP BY ?school ?grade ?year ?name ORDER BY ?school ?grade LIMIT 60' },
    ],
  },
  {
    id: 'jp-cos', name: '学習指導要領LOD', by: '学習指導要領LODプロジェクト', home: 'https://w3id.org/jp-cos/',
    endpoint: 'https://dydra.com/masao/jp-cos/sparql', space: ['https://w3id.org/jp-cos/'],
    about: '文部科学省の学習指導要領・教育要領の細目（コードと本文）。幼稚園から高校、特別支援学校まで、平成元年から平成29〜31年告示の版。学年別漢字配当表の1,026字も1字ずつ収録している',
    license: 'CC BY 4.0（出典：文部科学省「学習指導要領コードのコード表（全体版）について」）',
    prefixes: { cs: 'https://w3id.org/jp-cos/', schema: SCHEMA, dct: 'http://purl.org/dc/terms/', qb: 'http://purl.org/linked-data/cube#' },
    search: { kind: 'contains', label: SCHEMA+'description' },
    notes: [
      '細目はcs:Item。本文はschema:description、節番号を除いた本文はcs:sectionText、上位と下位の関係はschema:hasPart',
      'URIはhttps://w3id.org/jp-cos/に16桁の学習指導要領コードを付けたもの。校種はcs:school、教科はcs:subjectArea、版はcs:courseOfStudy',
    ],
    examples: [
      { title: '本文に「比喩」を含む細目', query: 'SELECT ?item ?text WHERE { ?item a cs:Item ; schema:description ?text FILTER(CONTAINS(?text, "比喩")) } LIMIT 20' },
      { title: '小学3年に配当されている漢字', query: 'SELECT ?item ?kanji WHERE { <https://w3id.org/jp-cos/8210030130000000> schema:hasPart ?item . ?item schema:description ?kanji } LIMIT 300' },
    ],
  },
  {
    id: 'ndla', name: 'Web NDL Authorities（国立国会図書館典拠データ）', by: '国立国会図書館', home: 'https://id.ndl.go.jp/auth/ndla/',
    endpoint: 'https://id.ndl.go.jp/auth/ndla/sparql', space: ['http://id.ndl.go.jp/auth/', 'https://id.ndl.go.jp/auth/'], alias: [['http://id.ndl.go.jp/auth/ndlna/', 'http://id.ndl.go.jp/auth/entity/']],
    about: '国立国会図書館の典拠データ。個人名およそ106万、団体名24万、件名など150万。別名、生没年、上位語・下位語、VIAFやLCSHへのリンクを含む',
    license: '申請なしで利用できる。成果物を公表するときは、Web NDL Authoritiesから取得したデータであることを明示する。氏名・生年などを含むので取扱いに注意する',
    prefixes: { ndlna: 'http://id.ndl.go.jp/auth/ndlna/', ndlsh: 'http://id.ndl.go.jp/auth/ndlsh/', rdfs: RDFS, skos: 'http://www.w3.org/2004/02/skos/core#', xl: 'http://www.w3.org/2008/05/skos-xl#', foaf: 'http://xmlns.com/foaf/0.1/', rda: 'http://RDVocab.info/ElementsGr2/', ndl: 'http://ndl.go.jp/dcndl/terms/', dct: 'http://purl.org/dc/terms/', owl: 'http://www.w3.org/2002/07/owl#' },
    search: { kind: 'bif', label: RDFS+'label' },
    notes: [
      '個人名の見出しは「夏目,漱石, 1867-1916」の形（rdfs:label）。別名はxl:altLabel/xl:literalForm、読みはxl:prefLabel/ndl:transcription',
      '典拠のURI（…/ndlna/00054222）は典拠レコードを表し、人物そのものはfoaf:primaryTopicの先（…/entity/00054222）。生年・没年は人物そのものの側のrda:dateOfBirth・rda:dateOfDeath',
      '件名の上位語・下位語はskos:broader・skos:narrower、ほかのデータへのリンクはskos:exactMatch・skos:closeMatch',
      '1回のクエリで取得できるのは1,000件まで',
    ],
    examples: [
      { title: '名前から個人名典拠を検索する', query: 'SELECT ?s ?label WHERE { ?s rdfs:label ?label . ?label bif:contains "\'夏目漱石\'" } LIMIT 10' },
      { title: '件名「人形劇」の上位語と下位語', query: 'SELECT ?relation ?term ?label WHERE { ?s rdfs:label "人形劇" ; skos:inScheme <http://id.ndl.go.jp/auth#topicalTerms> ; ?relation ?term . ?term rdfs:label ?label FILTER(?relation IN (skos:broader, skos:narrower, skos:related)) } LIMIT 50' },
    ],
  },
  {
    id: 'jps', name: 'ジャパンサーチ', by: '国立国会図書館（システム運用）・デジタルアーカイブジャパン推進委員会', home: 'https://jpsearch.go.jp/',
    endpoint: 'https://jpsearch.go.jp/rdf/sparql/', space: ['https://jpsearch.go.jp/'],
    // クラスの一覧から外すもの（資料ごとに付く提供元・アクセス情報の型と、表示形式の区分）
    hideClasses: /\/term\/type\/(アクセス情報|ソース情報)$|\/term\/nctype\/|iiif\.io/,
    about: '書籍、文化財、美術、標本、放送番組など、国内のデジタルアーカイブのメタデータを集約したもの。図書およそ1,000万、行政文書360万、動物標本・植物標本それぞれ300万など',
    license: 'メタデータは、データベースの紹介ページに条件の記載がなければCC0。出典は「出典：ジャパンサーチ「データベース名（機関名）」のメタデータ」の形で書く。画像などのコンテンツは資料ごとの条件による',
    prefixes: { jps: 'https://jpsearch.go.jp/term/property#', chname: 'https://jpsearch.go.jp/entity/chname/', place: 'https://jpsearch.go.jp/entity/place/', type: 'https://jpsearch.go.jp/term/type/', schema: SCHEMA, rdfs: RDFS, owl: 'http://www.w3.org/2002/07/owl#' },
    search: { kind: 'bif', label: RDFS+'label' },
    notes: [
      '資料のタイトルはrdfs:label、種類はrdf:type（type:絵画、type:図書など）、作者はschema:creator（chname:葛飾北斎 のような正規化された名前）、時代はschema:temporal、場所はschema:spatial',
      '所蔵・提供元はjps:sourceInfo、画像や利用条件はjps:accessInfoの先にある',
      '件数が多いので、種類や作者で絞り込んでLIMITを付ける',
    ],
    examples: [
      { title: '葛飾北斎が作者の資料', query: 'SELECT ?s ?label ?type WHERE { ?s schema:creator chname:葛飾北斎 ; rdfs:label ?label ; a ?type } LIMIT 20' },
      { title: 'タイトルに「富嶽三十六景」を含む資料', query: 'SELECT ?s ?label WHERE { ?s rdfs:label ?label . ?label bif:contains "\'富嶽三十六景\'" } LIMIT 20' },
    ],
  },
  {
    id: 'dbpedia-ja', name: 'DBpedia Japanese', by: 'DBpediaコミュニティ（ホストは国立情報学研究所とLODイニシアティブ）', home: 'https://ja.dbpedia.org/',
    endpoint: 'https://ja.dbpedia.org/sparql', space: ['http://ja.dbpedia.org/resource/'],
    about: 'Wikipedia日本語版から抽出した情報をLODにしたもの（2022年12月のダンプに基づく）。人物、場所、作品、生物など',
    license: 'CC BY-SA 3.0（DBpedia Japanese by DBpedia Community）',
    prefixes: { 'dbpedia-ja': 'http://ja.dbpedia.org/resource/', 'dbo': 'http://dbpedia.org/ontology/', 'prop-ja': 'http://ja.dbpedia.org/property/', rdfs: RDFS, owl: 'http://www.w3.org/2002/07/owl#', foaf: 'http://xmlns.com/foaf/0.1/' },
    search: { kind: 'bif', label: RDFS+'label' },
    notes: [
      '項目のURIはhttp://ja.dbpedia.org/resource/項目名。要約はdbo:abstract、Wikidataなどへのリンクはowl:sameAs',
      'オントロジーに対応づけられたプロパティはdbo:（例dbo:birthPlace）、インフォボックスの項目名そのままのプロパティはprop-ja:（例prop-ja:出生地）',
    ],
    examples: [
      { title: '項目「夏目漱石」の要約', query: 'SELECT ?abstract WHERE { dbpedia-ja:夏目漱石 dbo:abstract ?abstract } LIMIT 1' },
    ],
  },
  {
    id: 'madb', name: 'メディア芸術データベース', by: '文化庁（運用は国立アートリサーチセンター）', home: 'https://mediaarts-db.artmuseums.go.jp/',
    endpoint: 'https://mediaarts-db.artmuseums.go.jp/sparql', space: ['https://mediaarts-db.artmuseums.go.jp/id/'], gap: 2000,
    idLinks: [{ prop: 'https://mediaarts-db.artmuseums.go.jp/data/property#ndla', to: 'ndla', uri: '' }],
    about: 'マンガ、アニメーション、ゲーム、メディアアートの作品と刊行物の目録。マンガ単行本およそ40万冊、マンガ雑誌の号18万、テレビアニメの各話20万、ゲームのパッケージ5万など',
    license: '政府標準利用規約（第2.0版）に準拠し、CC BY 4.0でも利用できる。出典：独立行政法人国立美術館国立アートリサーチセンター「メディア芸術データベース」（https://mediaarts-db.artmuseums.go.jp/）',
    prefixes: { madb: 'https://mediaarts-db.artmuseums.go.jp/id/', class: 'https://mediaarts-db.artmuseums.go.jp/data/class#', ma: 'https://mediaarts-db.artmuseums.go.jp/data/property#', schema: 'https://schema.org/', rdfs: RDFS, dct: 'http://purl.org/dc/terms/' },
    search: { kind: 'contains', label: RDFS+'label' },
    notes: [
      'このデータのschema:はhttps://schema.org/（https）。ほかのデータのhttp://schema.org/とは違う',
      '名前はrdfs:label、読みはschema:nameの2つ目の値、種類はrdf:type（class:MangaBook、class:AnimationTVRegularSeries、class:GamePackageなど）とschema:genre（「マンガ単行本」のような日本語）',
      '短時間に連続してアクセスすると、一時的に制限される。クエリはまとめて少ない回数で送る',
      '人や団体（class:Agent）には、国立国会図書館の典拠の人物URIがma:ndlaに文字列で入っていることがある',
      'テレビアニメのシリーズ（class:AnimationTVRegularSeries）の原作者はma:originalWorkCreatorに「［原作］手塚治虫」のような文字列で入る。放送開始日はschema:startDate、話数はschema:numberOfEpisodes、放送局はschema:publisher',
      '作者はschema:creatorに「[まんが]ひじおか誠」のような文字列で入り、dct:creatorに人や団体のURIが入る。発売日・放送開始日はschema:datePublished、シリーズと各巻・各話はschema:isPartOf',
    ],
    examples: [
      { title: '原作者に「手塚治虫」を含むテレビアニメのシリーズを、放送開始日の順に', query: 'SELECT ?s ?label ?date WHERE {\n  ?s a class:AnimationTVRegularSeries ; rdfs:label ?label ; ma:originalWorkCreator ?c .\n  FILTER(CONTAINS(?c, "手塚治虫"))\n  OPTIONAL { ?s schema:startDate ?date }\n} ORDER BY ?date LIMIT 20' },
      { title: '名前に「ドラえもん」を含むテレビアニメのシリーズと放送開始日', query: 'SELECT ?s ?label ?date WHERE { ?s a class:AnimationTVRegularSeries ; rdfs:label ?label . OPTIONAL { ?s schema:datePublished ?date } FILTER(CONTAINS(?label, "ドラえもん")) } LIMIT 20' },
    ],
  },
  {
    id: 'wikidata', name: 'Wikidata', by: 'ウィキメディア財団', home: 'https://www.wikidata.org/',
    endpoint: 'https://query.wikidata.org/sparql', space: ['http://www.wikidata.org/entity/'], typeProp: 'http://www.wikidata.org/prop/direct/P31', countClasses: false,
    idLinks: [{ prop: 'http://www.wikidata.org/prop/direct/P349', to: 'ndla', uri: 'http://id.ndl.go.jp/auth/ndlna/' }],
    // get_resourceでは、名前・説明・別名と、wdt:のプロパティだけを取得する。外部ID（言語なしの文字列の値）は、国立国会図書館典拠ID・VIAF・読み仮名・号だけ残す
    resourceFilter: 'FILTER(STRSTARTS(STR(?p), "http://www.wikidata.org/prop/direct/") || ?p IN (rdfs:label, schema:description, <http://www.w3.org/2004/02/skos/core#altLabel>)) FILTER(!(isLiteral(?o) && DATATYPE(?o) = xsd:string && LANG(?o) = "" && STRSTARTS(STR(?p), "http://www.wikidata.org/prop/direct/")) || ?p IN (wdt:P349, wdt:P214, wdt:P1814, wdt:P1787))',
    about: 'ウィキメディアの構造化データ。日本のLOD同士をつなぐハブとして使う。国立国会図書館典拠ID（P349）、VIAF（P214）、読み仮名（P1814）などを含む',
    license: 'CC0',
    prefixes: { wd: 'http://www.wikidata.org/entity/', wdt: 'http://www.wikidata.org/prop/direct/', wikibase: 'http://wikiba.se/ontology#', bd: 'http://www.bigdata.com/rdf#', mwapi: 'https://www.mediawiki.org/ontology#API/', schema: SCHEMA, rdfs: RDFS, skos: 'http://www.w3.org/2004/02/skos/core#' },
    search: { kind: 'mwapi', label: RDFS+'label' },
    notes: [
      '項目はwd:Q…、項目の値はwdt:P…。種類はwdt:P31（人はwd:Q5）。日本語の名前はrdfs:labelをFILTER(LANG(?label) = "ja")で絞る',
      '国立国会図書館の典拠とはwdt:P349の値（「00054222」のような番号）で対応づける。Web NDL AuthoritiesのURIはhttp://id.ndl.go.jp/auth/ndlna/にその番号を付けたもの',
      '全件を数えるクエリはタイムアウトする。プロパティやクラスを指定して検索する',
    ],
    examples: [
      { title: '人物の主要作品（wdt:P800）と発表日（wdt:P577）', query: 'SELECT ?work ?label ?date WHERE {\n  wd:Q180903 wdt:P800 ?work . ?work rdfs:label ?label FILTER(LANG(?label) = "ja")\n  OPTIONAL { ?work wdt:P577 ?date }\n} ORDER BY ?date' },
      { title: '国立国会図書館典拠IDから項目を検索する', query: 'SELECT ?item ?label WHERE { ?item wdt:P349 "00054222" ; rdfs:label ?label FILTER(LANG(?label) = "ja") } LIMIT 5' },
      { title: '項目の国立国会図書館典拠ID・VIAF・読み仮名', query: 'SELECT ?ndl ?viaf ?yomi WHERE { OPTIONAL { wd:Q5586 wdt:P349 ?ndl } OPTIONAL { wd:Q5586 wdt:P214 ?viaf } OPTIONAL { wd:Q5586 wdt:P1814 ?yomi } } LIMIT 5' },
    ],
  },
  {
    id: 'sukilam', name: 'S×UKILAM教育メタデータLOD', by: '大井将生・中村覚（東京大学）。LODチャレンジ2023 データ作成部門 優秀賞', home: 'https://sukilam-educational-metadata.github.io/',
    endpoint: 'https://dydra.com/ut-digital-archives/oi/sparql', space: ['https://w3id.org/sukilam-educational-metadata/'],
    about: 'デジタルアーカイブの資料を使った授業の教材114件のメタデータ。教科、学年、学習指導要領コード、時代、地名、キーワード、発問、学習指導案と、使った元資料（ジャパンサーチ・ADEACなど602件）。学習指導要領LODとジャパンサーチにリンクしている',
    license: 'データ全体の利用条件は明記されていない。教材ごとの条件はschema:licenseにある（CC BY-NC 4.0など）。出典は「S×UKILAM（スキラム）教育メタデータLOD（大井将生・中村覚）」と書く。元資料の画像などは資料ごとの条件による',
    prefixes: { sem: 'https://w3id.org/sukilam-educational-metadata/term/property#', sk: 'https://w3id.org/sukilam-educational-metadata/', type: 'https://jpsearch.go.jp/term/type/', chname: 'https://jpsearch.go.jp/entity/chname/', cs: 'https://w3id.org/jp-cos/', schema: SCHEMA, rdfs: RDFS, owl: 'http://www.w3.org/2002/07/owl#', dct: 'http://purl.org/dc/terms/' },
    search: { kind: 'contains', label: RDFS+'label' },
    notes: [
      '教材の内容は教育メタデータ（クラス<https://w3id.org/sukilam-educational-metadata/data/教育メタデータ>）にある。教材の題名はrdfs:label',
      '教育メタデータのプロパティはsem:の下にある日本語名：sem:教科、sem:学年、sem:学校種別、sem:指導要領コード、sem:時代、sem:キーワード、sem:視点、sem:発問、sem:単元、sem:授業場面、sem:学習指導案、sem:教材製作者、sem:地理情報_都道府県 など。値の多くはURIで、名前はそのURIのrdfs:label（例：<https://w3id.org/sukilam-educational-metadata/教科/社会>）',
      'sem:指導要領コードの値は学習指導要領LODの細目のURI（cs:…）そのもの。教科書LODの単元のcs:cosItemと同じ細目を持つ教材を探せば、教科書の単元に合う教材が見つかる（コードをVALUESに入れてsparqlを送る）',
      'キーワードのURIは、rdfs:seeAlsoでジャパンサーチの人物・キーワード（chname:葛飾北斎 など）につながり、人物はowl:sameAsでWikidata・DBpedia・国立国会図書館典拠につながる',
      '教材で使った元資料は、教育メタデータと同じ末尾の教材メタデータ→sem:元資料メタデータ→sem:元資料 とたどる。元資料のタイトルはrdfs:label、所蔵先のページはschema:url、所蔵はsem:元の資料の出典',
    ],
    examples: [
      { title: 'キーワードに「北斎」を含む教材と、その発問', query: 'SELECT ?e ?title ?question WHERE {\n  ?e sem:キーワード ?k ; rdfs:label ?title . ?k rdfs:label ?kl FILTER(CONTAINS(?kl, "北斎"))\n  OPTIONAL { ?e sem:発問 ?question }\n} LIMIT 20' },
      { title: '学習指導要領の細目にリンクしている教材（中学校国語の細目。コード8310で始まる）', query: 'SELECT ?e ?title ?code WHERE {\n  ?e sem:指導要領コード ?code ; rdfs:label ?title\n  FILTER(STRSTARTS(STR(?code), "https://w3id.org/jp-cos/8310"))\n} LIMIT 20' },
      { title: '教科ごとの教材の数', query: 'SELECT ?subject (COUNT(DISTINCT ?e) AS ?n) WHERE {\n  ?e sem:教科 ?s . ?s rdfs:label ?subject\n} GROUP BY ?subject ORDER BY DESC(?n) LIMIT 30' },
      { title: 'ある教材で使った元資料と、所蔵先のページ', query: 'SELECT ?src ?title ?url ?holder WHERE {\n  <https://w3id.org/sukilam-educational-metadata/data/教材メタデータ/sxx-ac1_waseda01> sem:元資料メタデータ/sem:元資料 ?src .\n  ?src rdfs:label ?title ; schema:url ?url . OPTIONAL { ?src sem:元の資料の出典 ?holder }\n} LIMIT 30' },
    ],
  },
];

export const byId = id => DATASETS.find(d => d.id === id);
