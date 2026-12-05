// Workerの入口をNodeから直接呼んで確かめる（Claudeへの問い合わせは送らない）
// ここで使うパスワードは、このテストの中だけの値
import worker from '../worker/index.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const store = new Map();
const env = { JUDGE_PASSWORD: 'test-only-password', BUDGET_USD: '1', DAILY_LIMIT: '2',
  USAGE: { get: async (k, t) => store.has(k) ? (t === 'json' ? JSON.parse(store.get(k)) : store.get(k)) : null, put: async (k, v) => { store.set(k, v); } } };
// Durable Objectと回数制限の代わり。記録された名前と、制限するかどうかを外から変えられる
const added = [], limiter = { allow: true };
env.STATS = { idFromName: () => 'all', get: () => ({ fetch: async (u, init) => { if (init?.method === 'POST') { added.push(...JSON.parse(init.body)); return new Response('ok'); } return Response.json({ total: added.length, since: null, by_tool: {}, days: [] }); } }) };
env.MCP_LIMIT = { limit: async () => ({ success: limiter.allow }) };
const pending = [];
const ctx = { waitUntil(p) { pending.push(p); } };
const BASE = 'https://worker.test';
const hit = (path, init) => worker.fetch(new Request(BASE + path, init), env, ctx);
let ng = 0;
const check = (name, ok, note = '') => { if (!ok) ng++; console.log(`${ok ? 'OK ' : 'NG '} ${name} ${note}`); };

// MCP：本物のクライアントを、Workerの入口につないで呼ぶ
const client = new Client({ name: 'test', version: '0' });
await client.connect(new StreamableHTTPClientTransport(new URL(BASE + '/mcp'), { fetch: (u, init) => worker.fetch(new Request(u, init), env, ctx) }));
const { tools } = await client.listTools();
check('MCP tools/list', tools.length === 7, tools.map(t => t.name).join(' '));
const r = await client.callTool({ name: 'search', arguments: { text: 'ごんぎつね', dataset: 'textbook', limit: 2 } });
check('MCP tools/call search', !r.isError && r.content[0].text.includes('ごんぎつね'), r.content[0].text.split('\n')[1]?.slice(0, 70));
const e = await client.callTool({ name: 'sparql', arguments: { dataset: 'textbook', query: 'DROP GRAPH <x>' } });
check('MCP 読むだけ', e.isError === true, e.content[0].text);
await client.close();
await Promise.all(pending);
check('ツールの実行回数を記録', added.join(',') === 'search,sparql', added.join(','));
check('/stats', (await (await hit('/stats')).json()).total === 2);
limiter.allow = false;
const lim = await hit('/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
check('回数制限で429', lim.status === 429, (await lim.json()).error?.message);
limiter.allow = true;
const st = await (await hit('/status')).json();
check('/status', Object.keys(st.items).length === 8 && typeof st.items.textbook.ok === 'boolean', Object.entries(st.items).map(([k, v]) => `${k}:${v.ok ? 'OK' : 'NG'}`).join(' '));
check('/status は保存した結果を使う', JSON.parse(store.get('status')).at === st.at);

// 審査用の窓口：パスワードと上限
const post = (pw, body) => hit('/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(pw ? { Authorization: 'Bearer ' + pw } : {}) }, body: JSON.stringify(body) });
check('パスワードなしは401', (await post('', { messages: [{ role: 'user', content: 'x' }] })).status === 401);
check('ちがうパスワードは401', (await post('wrong', { messages: [{ role: 'user', content: 'x' }] })).status === 401);
check('/usage パスワードなしは401', (await hit('/usage')).status === 401);
const u = await (await hit('/usage', { headers: { Authorization: 'Bearer test-only-password' } })).json();
check('/usage', u.budget_usd === 1 && u.used_usd === 0 && u.daily_limit === 2, JSON.stringify(u));
check('APIキーなしは500', (await post('test-only-password', { messages: [{ role: 'user', content: 'x' }] })).status === 500);
env.ANTHROPIC_API_KEY = 'unset';
check('質問なしは400', (await post('test-only-password', { messages: [] })).status === 400);
check('長すぎる質問は400', (await post('test-only-password', { messages: [{ role: 'user', content: 'あ'.repeat(1001) }] })).status === 400);
store.set('usage', JSON.stringify({ usd: 1.2, count: 9, days: {} }));
const over = await post('test-only-password', { messages: [{ role: 'user', content: 'x' }] });
check('枠を使い切ったら429', over.status === 429, (await over.json()).error);
store.set('usage', JSON.stringify({ usd: 0.1, count: 2, days: { [new Date().toISOString().slice(0, 10)]: 2 } }));
const day = await post('test-only-password', { messages: [{ role: 'user', content: 'x' }] });
check('1日の上限で429', day.status === 429, (await day.json()).error);
check('OPTIONS', (await hit('/chat', { method: 'OPTIONS' })).headers.get('Access-Control-Allow-Origin') === '*');
console.log(ng ? `失敗 ${ng}` : 'すべて通った');
process.exit(ng ? 1 : 0);
