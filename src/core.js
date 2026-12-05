// SPARQLエンドポイントを検索する共通の関数。Nodeでもブラウザでも同じものを使う（依存はfetchだけ）
import { DATASETS, byId } from './datasets.js';

const UA = 'lod-mcp-jp/0.1';
const COMMON = { rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#', rdfs: 'http://www.w3.org/2000/01/rdf-schema#', xsd: 'http://www.w3.org/2001/XMLSchema#' };

export class LodError extends Error {}
const need = id => { const d = byId(id); if (!d) throw new LodError(`データ「${id}」はありません。使えるのは${DATASETS.map(x => x.id).join('、')}です`); return d; };
export const prefixesOf = d => ({ ...COMMON, ...d.prefixes });
const tp = d => d.typeProp ? `<${d.typeProp}>` : 'a';

// URIを接頭辞つきの短い形にする（LLMに渡す文字数を減らす）
export function shorten(d, uri) {
  let best = null;
  for (const [k, v] of Object.entries(prefixesOf(d))) if (uri.startsWith(v) && (!best || v.length > best[1].length)) best = [k, v];
  if (!best) return `<${uri}>`;
  const local = uri.slice(best[1].length);
  return /^[\p{L}\p{N}_][\p{L}\p{N}_.\-]*$/u.test(local) && !local.endsWith('.') ? `${best[0]}:${local}` : `<${uri}>`;
}
const cell = (d, t, max = 300) => !t ? '' : t.type === 'uri' ? shorten(d, t.value) : t.type === 'bnode' ? '_:' + t.value
  : (t.value.length > max ? t.value.slice(0, max) + '…' : t.value) + (t['xml:lang'] ? '@' + t['xml:lang'] : '');

// 同じエンドポイントへは間隔をあけて送る
const GAP = 300, last = new Map();
const turn = (id, gap = GAP) => { const now = Date.now(), at = Math.max(now, (last.get(id) || 0) + gap); last.set(id, at); return new Promise(r => setTimeout(r, at - now)); };

// 同じクエリの結果は30分間使い回す（エンドポイントへの負荷と待ち時間を減らす）
const CACHE = new Map(), TTL = 30 * 60 * 1000, MAX = 300;
async function fetchJson(d, q, timeout) {
  await turn(d.id, d.gap);
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout);
  let res, text;
  try {
    // 長いクエリはURLに入りきらない（WikidataはHTTP 431を返す）ので、POSTで送る
    const body = new URLSearchParams({ query: q }), headers = { Accept: 'application/sparql-results+json', ...(typeof window === 'undefined' ? { 'User-Agent': UA } : {}) };
    res = body.toString().length > 1800
      ? await fetch(d.endpoint, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: ctl.signal })
      : await fetch(d.endpoint + '?' + body, { headers, signal: ctl.signal });
    text = await res.text();
  } catch (e) {
    throw new LodError(e.name === 'AbortError' ? `${d.name}が${timeout / 1000}秒以内に応答しませんでした。条件を絞るかLIMITを小さくしてください` : `${d.name}に接続できませんでした（${e.message}）`);
  } finally { clearTimeout(timer); }
  if (res.status === 429) { const w = Number(res.headers.get('Retry-After')); throw new LodError(`${d.name}が、短時間に連続してアクセスされたため一時的に制限しています。${w > 0 ? `${w}秒ほど` : 'しばらく'}待ってから実行してください`); }
  if (!res.ok) throw new LodError(`${d.name}がエラーを返しました（HTTP ${res.status}）：${text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 500)}`);
  let j; try { j = JSON.parse(text); } catch { throw new LodError(`${d.name}の応答を解析できませんでした：${text.slice(0, 200)}`); }
  if (j.head?.status === 'error' || (!j.results && !('boolean' in j))) throw new LodError(`${d.name}がエラーを返しました：${String(j.head?.msg || text).slice(0, 400)}`);
  return j;
}

// エンドポイントが応答するかを確かめる（結果は使い回さない）。稼働状況の表示に使う
export async function ping(id, timeout = 10000) {
  const d = need(id), t = Date.now();
  try { await fetchJson(d, 'ASK { ?s ?p ?o }', timeout); return { ok: true, ms: Date.now() - t }; }
  catch (e) { return { ok: false, ms: Date.now() - t, error: e.message }; }
}

// クエリを送る。宣言されていない接頭辞だけ追加する
export async function sparql(id, query, { timeout = 30000, raw = false } = {}) {
  const d = need(id);
  const declared = new Set([...query.matchAll(/PREFIX\s+([\w\-]*):/gi)].map(m => m[1]));
  const head = Object.entries(prefixesOf(d)).filter(([k]) => !declared.has(k)).map(([k, v]) => `PREFIX ${k}: <${v}>`).join('\n');
  const q = head + '\n' + query, key = d.id + '\n' + q, hit = CACHE.get(key);
  let j;
  if (hit && Date.now() - hit.at < TTL) j = hit.j;
  else {
    j = await fetchJson(d, q, timeout);
    CACHE.delete(key); CACHE.set(key, { at: Date.now(), j });
    if (CACHE.size > MAX) CACHE.delete(CACHE.keys().next().value);
  }
  if (raw) return j;
  if ('boolean' in j) return { dataset: d.id, vars: ['ASK'], rows: [[String(j.boolean)]], count: 1 };
  const vars = j.head.vars, rows = j.results.bindings.map(b => vars.map(v => cell(d, b[v])));
  return { dataset: d.id, vars, rows, count: rows.length };
}

// LLMが書いたクエリを送る。読み取り専用のクエリに限定し、LIMITがなければ追加する
export async function query(id, q, { limit = 50 } = {}) {
  // 文字列とURIを除いてからコメントを削除する（URIの中の#をコメントと誤認しないため）
  const body = q.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|<[^>\s]*>/g, ' ').replace(/#[^\n]*/g, ' ');
  if (/\b(INSERT|DELETE|LOAD|CLEAR|DROP|CREATE|COPY|MOVE|ADD)\b/i.test(body)) throw new LodError('読み取り専用のクエリ（SELECT・ASK）を送ってください');
  if (!/\b(SELECT|ASK)\b/i.test(body)) throw new LodError('SELECT か ASK のクエリを送ってください');
  if (/\bSELECT\b/i.test(body) && !/\bLIMIT\s+\d+/i.test(body)) q = q.trimEnd() + `\nLIMIT ${limit}`;
  return sparql(id, q);
}

export function listDatasets() {
  return DATASETS.map(d => ({ id: d.id, name: d.name, by: d.by, about: d.about, license: d.license, home: d.home }));
}

const cache = new Map();
const memo = (k, f) => cache.has(k) ? cache.get(k) : (cache.set(k, f().catch(e => { cache.delete(k); throw e; })), cache.get(k));

// データの構造：クラスと件数、接頭辞、注意、クエリ例
export function describe(id) {
  const d = need(id);
  return memo('describe:' + id, async () => {
    let classes = [];
    if (d.countClasses === false) classes = [{ error: '件数が多いため、クラスの一覧は集計していない。「検索時の注意」とクエリ例を参照する' }];
    else try {
      const r = await sparql(id, 'SELECT ?class (COUNT(*) AS ?n) WHERE { ?s a ?class } GROUP BY ?class ORDER BY DESC(?n) LIMIT 50', { timeout: 40000 });
      classes = r.rows.filter(x => !/^<http:\/\/www\.(w3\.org|openlinksw\.com)/.test(x[0]) && !/^(rdf|rdfs|owl):/.test(x[0]) && !(d.hideClasses && d.hideClasses.test(expand(id, x[0]) || x[0]))).slice(0, 30).map(x => ({ class: x[0], count: Number(x[1]) }));
    } catch (e) { classes = [{ error: e.message }]; }
    return { id: d.id, name: d.name, endpoint: d.endpoint, about: d.about, license: d.license, prefixes: prefixesOf(d), classes, notes: d.notes, examples: d.examples };
  });
}

const iri = (d, s) => {
  s = s.trim();
  if (s.startsWith('<') && s.endsWith('>')) return s;
  if (/^https?:\/\//.test(s)) return `<${s}>`;
  const m = s.match(/^([\w\-]*):(.*)$/), p = m && prefixesOf(d)[m[1]];
  if (!p) throw new LodError(`「${s}」をURIとして解釈できません。<…>の形か、${Object.keys(prefixesOf(d)).join(': ')}:の接頭辞で書いてください`);
  return `<${p}${m[2]}>`;
};

// 指定したクラスのプロパティと、値の例
export function describeClass(id, cls) {
  const d = need(id), c = iri(d, cls);
  return memo(`class:${id}:${c}`, async () => {
    const r = await sparql(id, `SELECT ?p (COUNT(*) AS ?n) (SAMPLE(?o) AS ?example) WHERE { { SELECT ?s WHERE { ?s ${tp(d)} ${c} } LIMIT 2000 } ?s ?p ?o } GROUP BY ?p ORDER BY DESC(?n) LIMIT 60`, { timeout: 40000 });
    return { dataset: id, class: shorten(d, c.slice(1, -1)), note: 'このクラスの2,000件までを対象に集計したプロパティと、値の例', properties: r.rows.map(x => ({ property: x[0], count: Number(x[1]), example: x[2] })) };
  });
}

const lit = s => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ') + '"';

// キーワードで検索する。検索方法はデータごとに違う
export async function search(id, text, { type, limit = 15, timeout = 30000 } = {}) {
  const d = need(id), t = text.trim();
  if (!t) throw new LodError('検索キーワードを入力してください');
  const lp = `<${d.search.label}>`, ty = type ? `?s ${tp(d)} ${iri(d, type)} .` : '';
  const pat = d.search.kind === 'bif' ? `?s ${lp} ?label . ?label bif:contains ${lit("'" + t.replace(/['"]/g, ' ') + "'")} .`
    : d.search.kind === 'mwapi' ? `SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org"; wikibase:api "EntitySearch"; mwapi:search ${lit(t)}; mwapi:language "ja". ?s wikibase:apiOutputItem mwapi:item. } ?s ${lp} ?label . FILTER(LANG(?label) = "ja")`
    : `?s ${lp} ?label . FILTER(CONTAINS(STR(?label), ${lit(t)}))`;
  const n = Math.min(limit, 50), q = p => `SELECT DISTINCT ?s ?label (SAMPLE(?t) AS ?type) WHERE { ${ty} ${p} OPTIONAL { ?s ${tp(d)} ?t FILTER(?t != <http://www.w3.org/2002/07/owl#Thing>) } } GROUP BY ?s ?label LIMIT ${Math.min(n * 3, 60)}`;
  // 完全一致を先に、部分一致をあとに並べる
  const [exact, part] = await Promise.all([
    sparql(id, q(`VALUES ?label { ${lit(t)} ${lit(t)}@ja } ?s ${lp} ?label .`), { raw: true, timeout }).catch(() => ({ results: { bindings: [] } })),
    sparql(id, q(pat), { raw: true, timeout }),
  ]);
  const own = u => d.space.some(x => u.startsWith(x)) && !u.includes('/Category:') ? 0 : 1;
  // このデータの項目の完全一致、部分一致、そのあとにカテゴリやほかのデータのURI（DBpediaのCategory:やwikidata.dbpedia.orgなど）
  const all = [...exact.results.bindings.map(b => [own(b.s.value) * 2, b]), ...part.results.bindings.map(b => [1 + own(b.s.value) * 2, b])].sort((a, b) => a[0] - b[0]);
  const seen = new Set(), hits = [];
  for (const [, b] of all) if (!seen.has(b.s.value) && hits.length < n) { seen.add(b.s.value); hits.push({ uri: cell(d, b.s), label: b.label.type === 'literal' ? b.label.value : cell(d, b.label), type: cell(d, b.type) }); }
  return { dataset: id, text: t, count: hits.length, hits };
}

// URIに名前を付ける。URIが属するデータごとに、1回のクエリでまとめて取得する
const SAFE = u => !/[<>"{}|^`\\\s]/.test(u);
const langRank = b => { const l = b.l['xml:lang'] || ''; return l === 'ja' ? 0 : l === '' ? 1 : l.startsWith('ja') ? 2 : 3; };
export async function labels(uris, { timeout = 10000 } = {}) {
  const want = new Map();
  for (const u of new Set(uris)) {
    const id = u && SAFE(u) && (u.startsWith(WDT) ? 'wikidata' : datasetOf(u)); if (!id) continue;
    const m = want.get(id) || new Map(); want.set(id, m);
    if (!u.startsWith(WDT)) m.set(u, u);
    // 同じものを表す別のURI（国立国会図書館の典拠の人物URIなど）でも探す
    for (const x of DATASETS) for (const [a, b] of x.alias || []) if (u.startsWith(b)) m.set(a + u.slice(b.length), u);
    // Wikidataのプロパティ（wdt:P31）は、プロパティの項目（wd:P31）の名前を使う
    if (id === 'wikidata' && u.startsWith(WDT)) m.set(WD + u.slice(WDT.length), u);
  }
  const out = new Map();
  // 100件ずつに分けて取得する
  const jobs = [...want].flatMap(([id, m]) => { const keys = [...m.keys()], n = []; for (let i = 0; i < keys.length && i < 400; i += 100) n.push([id, m, keys.slice(i, i + 100)]); return n; });
  await Promise.all(jobs.map(async ([id, m, keys]) => {
    const d = byId(id);
    try {
      const j = await sparql(id, `SELECT ?s ?l WHERE { VALUES ?s { ${keys.map(k => `<${k}>`).join(' ')} } ?s <${d.search.label}> ?l FILTER(LANG(?l) IN ("ja", "")) }`, { raw: true, timeout });
      for (const b of [...j.results.bindings].sort((a, c) => langRank(a) - langRank(c))) {
        const o = m.get(b.s.value); if (o && !out.has(o)) out.set(o, b.l.value.length > 80 ? b.l.value.slice(0, 80) + '…' : b.l.value);
      }
    } catch {}
  }));
  return out;
}
const WD = 'http://www.wikidata.org/entity/', WDT = 'http://www.wikidata.org/prop/direct/';
// 文字列の値は、言語なし・日本語（ja-kanaなどの読みを含む）・英語（enだけ）を残す
const keepLang = v => `(!isLiteral(${v}) || LANG(${v}) IN ("", "en") || LANGMATCHES(LANG(${v}), "ja"))`;

// 1つのURIについて、プロパティと値、そのURIを参照しているものを返す。値がURIなら名前も付ける
export async function resource(id, uri, { limit = 100 } = {}) {
  const d = need(id), u = iri(d, uri), full = u.slice(1, -1);
  const [out, bn, inc] = await Promise.all([
    // プロパティ順に並べる（名前・説明が件数の上限で切れないように、http://www.w3.org/ や schema.org が先に来る）
    sparql(id, `SELECT ?p ?o WHERE { ${u} ?p ?o FILTER(${keepLang('?o')}) ${d.resourceFilter || ''} } ORDER BY STR(?p) LIMIT ${limit}`, { raw: true }),
    sparql(id, `SELECT ?p ?b ?bp ?bo WHERE { ${u} ?p ?b FILTER(isBlank(?b)) ?b ?bp ?bo FILTER(${keepLang('?bo')}) } LIMIT 200`, { raw: true }).catch(() => null),
    sparql(id, `SELECT ?s ?p WHERE { ?s ?p ${u} } LIMIT 20`, { raw: true }).catch(() => null),
  ]);
  const rows = out.results.bindings, refs = inc ? inc.results.bindings.filter(b => b.s.type === 'uri' && !/\/(statement|reference)\//.test(b.s.value)) : [];
  if (!rows.length && !refs.length) throw new LodError(`${d.name}に${u}は見つかりませんでした`);
  const val = t => ({ o: cell(d, t), ...(t.type === 'uri' ? { uri: t.value } : {}) });
  // 空白ノードは、プロパティと空白ノードごとにまとめる
  const groups = new Map();
  for (const b of bn ? bn.results.bindings : []) {
    const k = b.p.value + '\n' + b.b.value;
    if (!groups.has(k)) groups.set(k, { p: shorten(d, b.p.value), pUri: b.p.value, sub: [] });
    groups.get(k).sub.push({ p: shorten(d, b.bp.value), ...val(b.bo) });
  }
  const props = [], placed = new Set();
  for (const b of rows) {
    if (b.o.type === 'bnode') {
      if (!bn) props.push({ p: shorten(d, b.p.value), pUri: b.p.value, o: cell(d, b.o) });
      else if (!placed.has(b.p.value)) { placed.add(b.p.value); for (const g of groups.values()) if (g.pUri === b.p.value) props.push(g); }
      continue;
    }
    props.push({ p: shorten(d, b.p.value), pUri: b.p.value, ...val(b.o) });
  }
  for (const g of groups.values()) if (!placed.has(g.pUri)) props.push(g);
  // 名前を付ける
  const names = await labels([...props.flatMap(x => [x.uri, ...(x.sub || []).map(y => y.uri)]), ...refs.map(b => b.s.value), ...(id === 'wikidata' ? props.map(x => x.pUri) : [])]);
  const named = x => names.has(x.uri) ? { ...x, label: names.get(x.uri) } : x;
  const nameProp = rows.filter(b => b.p.value === d.search.label && b.o.type === 'literal').sort((a, c) => langRank({ l: a.o }) - langRank({ l: c.o }))[0];
  return {
    dataset: id, uri: shorten(d, full), full, name: nameProp ? nameProp.o.value : null,
    properties: props.map(x => ({ ...named(x), ...(names.has(x.pUri) ? { pLabel: names.get(x.pUri) } : {}), ...(x.sub ? { sub: x.sub.map(named) } : {}) })),
    referencedBy: refs.map(b => ({ s: shorten(d, b.s.value), uri: b.s.value, p: shorten(d, b.p.value), ...(names.has(b.s.value) ? { label: names.get(b.s.value) } : {}) })),
  };
}

const plain = u => { try { return decodeURI(u); } catch { return u; } };
// どのデータのURIか
// 短い形（接頭辞つき、<…>）をもとのURIに戻す。URIの形でなければnull
export const expand = (id, s) => { try { return iri(need(id), String(s)).slice(1, -1); } catch { return null; } };
export const datasetOf = uri => DATASETS.find(d => d.space.some(s => uri.startsWith(s)))?.id;
const IDENT = ['http://www.w3.org/2002/07/owl#sameAs', 'http://www.w3.org/2004/02/skos/core#exactMatch', 'http://www.w3.org/2004/02/skos/core#closeMatch', 'http://www.w3.org/2000/01/rdf-schema#seeAlso', 'http://schema.org/sameAs', 'https://schema.org/sameAs', 'http://xmlns.com/foaf/0.1/primaryTopic'];

// ほかのデータとのリンク：このURIからのリンクと、ほかのデータからこのURIを参照しているもの
export async function links(id, uri) {
  const d = need(id), u = iri(d, uri), full = u.slice(1, -1);
  // 同じものを表す別のURI（国立国会図書館の典拠には、典拠レコードのURIと、人物そのもののURIの2つがある）
  const same = [full];
  for (const x of DATASETS) for (const [a, b] of x.alias || []) { if (full.startsWith(a)) same.push(b + full.slice(a.length)); if (full.startsWith(b)) same.push(a + full.slice(b.length)); }
  const vals = same.map(x => `<${x}>`).join(' ');
  const outQ = sparql(id, `SELECT ?p ?o WHERE { VALUES ?s { ${vals} } ?s ?p ?o FILTER(isIRI(?o)) } LIMIT 300`, { raw: true });
  // このデータに、ほかのデータのIDや URLが文字列で入っているもの（WikidataのP349、メディア芸術データベースのma:ndlaなど）
  const idQ = (d.idLinks || []).map(l => sparql(id, `SELECT ?v WHERE { ${u} <${l.prop}> ?v } LIMIT 5`, { raw: true }).then(j => j.results.bindings.map(b => ({ p: shorten(d, l.prop), raw: l.uri + b.v.value, dataset: l.to }))).catch(() => []));
  const others = DATASETS.filter(x => x.id !== id);
  const inQ = others.map(x => sparql(x.id, `SELECT ?s ?p WHERE { VALUES ?o { ${vals} } ?s ?p ?o } LIMIT 10`, { raw: true, timeout: 15000 })
    .then(j => j.results.bindings.filter(b => b.s.type === 'uri' && datasetOf(b.s.value) !== id && !/\/(statement|reference)\//.test(b.s.value)).map(b => ({ dataset: x.id, raw: b.s.value, p: shorten(x, b.p.value) }))).catch(() => []));
  // ほかのデータに、このURIのIDやURLが文字列で入っているもの
  const viaQ = others.flatMap(x => (x.idLinks || []).filter(l => l.to === id).map(l => [x, l, same.filter(f => f.startsWith(l.uri)).map(f => lit(f.slice(l.uri.length)))]).filter(([, , v]) => v.length).map(([x, l, v]) =>
    sparql(x.id, `SELECT ?s WHERE { VALUES ?v { ${v.join(' ')} } ?s <${l.prop}> ?v } LIMIT 10`, { raw: true, timeout: 15000 })
      .then(j => j.results.bindings.map(b => ({ dataset: x.id, raw: b.s.value, p: shorten(x, l.prop) }))).catch(() => [])));
  const [o, ids, inc, via] = await Promise.all([outQ, Promise.all(idQ), Promise.all(inQ), Promise.all(viaQ)]);
  const out = [], seen = new Set();
  for (const b of o.results.bindings) {
    const p = b.p.value, t = b.o.value, to = datasetOf(t);
    if ((IDENT.includes(p) || (to && to !== id)) && !same.includes(t) && !seen.has(t)) { seen.add(t); out.push({ p: shorten(d, p), raw: t, dataset: to || null }); }
  }
  for (const x of ids.flat()) { const i = out.findIndex(y => y.raw === x.raw); if (i >= 0) out[i] = x; else out.push(x); }
  const incoming = [], got = new Set();
  for (const x of [...via.flat(), ...inc.flat()]) if (!got.has(x.raw)) { got.add(x.raw); incoming.push(x); }
  const names = await labels([...out, ...incoming].map(x => x.raw));
  const fin = x => ({ dataset: x.dataset, p: x.p, uri: plain(x.raw), raw: x.raw, ...(names.has(x.raw) ? { label: names.get(x.raw) } : {}) });
  return { dataset: id, uri: shorten(d, full), same: same.slice(1), out: out.map(fin), incoming: incoming.map(fin) };
}

// すべてのデータを同じキーワードで検索する
export async function searchAll(text, { limit = 5 } = {}) {
  const rs = await Promise.all(DATASETS.map(d => search(d.id, text, { limit, timeout: 15000 }).catch(e => ({ dataset: d.id, error: e.message }))));
  return { text, results: rs };
}

// 結果をタブ区切りの表にする
export function table(r) {
  if (!r.rows.length) return '0件';
  return [r.vars.join('\t'), ...r.rows.map(x => x.join('\t'))].join('\n') + `\n（${r.count}件）`;
}
