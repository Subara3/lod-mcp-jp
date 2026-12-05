// MCPのクライアントからサーバーを起動して、ツールを順に呼ぶ（LLMが使うときと同じ通り道）
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';

const client = new Client({ name: 'test', version: '0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../src/server.js', import.meta.url))] }));
console.log('instructions:', client.getInstructions()?.slice(0, 60));
const { tools } = await client.listTools();
console.log('tools:', tools.map(t => `${t.name}(${Object.keys(t.inputSchema.properties || {}).join(',')})`).join(' '));
let ng = 0;
const run = async (name, args, expectError = false) => {
  const r = await client.callTool({ name, arguments: args }), text = r.content[0].text;
  const ok = !!r.isError === expectError; if (!ok) ng++;
  console.log(`${ok ? 'OK ' : 'NG '} ${name} ${JSON.stringify(args).slice(0, 90)}\n     ${text.split('\n').slice(0, 4).join(' ｜ ').slice(0, 300)}`);
  return text;
};
await run('list_datasets', {});
await run('describe_dataset', { dataset: 'jp-cos' });
await run('describe_class', { dataset: 'ndla', class: 'foaf:Person' });
await run('search', { text: 'ごんぎつね', dataset: 'textbook', limit: 3 });
await run('search', { text: '夏目漱石', limit: 2 });
await run('get_resource', { dataset: 'jp-cos', uri: 'cs:82102D3118000000' });
// データをまたぐ：単元「ごんぎつね」→ 結ばれた指導要領の細目 → 細目の本文
const t = await run('sparql', { dataset: 'textbook', query: 'SELECT DISTINCT ?item WHERE { ?u a textbook:TeachingUnit ; schema:name "ごんぎつね" ; cs:cosItem ?item } LIMIT 10' });
const items = [...t.matchAll(/cs:(\w{16})/g)].map(m => 'cs:' + m[1]);
await run('sparql', { dataset: 'jp-cos', query: `SELECT ?item ?text WHERE { VALUES ?item { ${items.join(' ')} } ?item schema:description ?text }` });
await run('find_links', { dataset: 'jps', uri: 'chname:葛飾北斎' });
await run('find_links', { dataset: 'ndla', uri: 'ndlna:00270331' });
await run('search', { text: 'ドラえもん', dataset: 'madb', type: 'class:AnimationTVRegularSeries', limit: 3 });
await run('sparql', { dataset: 'wikidata', query: 'SELECT ?item ?label WHERE { ?item wdt:P349 "00054222" ; rdfs:label ?label FILTER(LANG(?label) = "ja") }' });
await run('sparql', { dataset: 'textbook', query: 'DROP GRAPH <x>' }, true);
await run('sparql', { dataset: 'ndla', query: 'SELECT ?s WHERE { ?s ?p }' }, true);
await run('get_resource', { dataset: 'textbook', uri: 'foo:bar' }, true);
await client.close();
console.log(ng ? `失敗 ${ng}` : 'すべて通った');
process.exit(ng ? 1 : 0);
