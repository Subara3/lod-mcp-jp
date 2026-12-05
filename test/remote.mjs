// 動いているWorker（手元の wrangler dev か、公開したもの）のMCPを、本物のクライアントから呼ぶ
//   node test/remote.mjs http://127.0.0.1:8799
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const base = process.argv[2] || 'http://127.0.0.1:8799';
let ng = 0;
const check = (name, ok, note = '') => { if (!ok) ng++; console.log(`${ok ? 'OK ' : 'NG '} ${name} ${String(note).slice(0, 200)}`); };
const client = new Client({ name: 'test', version: '0' });
// X-Lod-Test を付けた呼び出しは、ツールの実行回数に数えない
await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), { requestInit: { headers: { 'X-Lod-Test': '1' } } }));
check('initialize', !!client.getServerVersion(), JSON.stringify(client.getServerVersion()));
const { tools } = await client.listTools();
check('tools/list', tools.length === 7, tools.map(t => t.name).join(' '));
for (const [name, args, want] of [
  ['list_datasets', {}, '教科書LOD'],
  ['search', { text: 'ごんぎつね', dataset: 'textbook', limit: 2 }, 'ごんぎつね'],
  ['find_links', { dataset: 'jps', uri: 'chname:葛飾北斎' }, 'wikidata'],
  ['sparql', { dataset: 'ndla', query: 'SELECT ?s ?label WHERE { ?s rdfs:label ?label . ?label bif:contains "\'夏目漱石\'" } LIMIT 3' }, '夏目'],
]) {
  const t = Date.now(), r = await client.callTool({ name, arguments: args });
  check(`${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`, !r.isError && r.content[0].text.includes(want), r.content[0].text.split('\n').slice(0, 2).join(' ｜ '));
}
await client.close();
const u = await fetch(base + '/usage');
check('/usage はパスワードなしで401', u.status === 401);
console.log(ng ? `失敗 ${ng}` : 'すべて通った');
process.exit(ng ? 1 : 0);
