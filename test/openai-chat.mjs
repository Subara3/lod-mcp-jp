// ChatGPTへの質問の処理（src/openai-chat.js）を、偽の応答で確かめる。OpenAI APIには接続しない
import { runOpenAI } from '../src/openai-chat.js';

let ng = 0;
const check = (name, ok, note = '') => { if (!ok) ng++; console.log(`${ok ? 'OK ' : 'NG '} ${name} ${note}`); };
const sse = evs => evs.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
// 応答を細かく区切って返し、イベントが途中で切れても読めるか確かめる
const fakeFetch = (status, body, seen) => async (url, init) => {
  seen.push({ url, body: JSON.parse(init.body) });
  const bytes = new TextEncoder().encode(body);
  let i = 0;
  return { ok: status < 400, status, json: async () => JSON.parse(body), body: { getReader: () => ({ read: async () => i < bytes.length ? { done: false, value: bytes.slice(i, i += 37) } : { done: true } }) } };
};

{
  const seen = [], got = [];
  const body = sse([
    { type: 'response.output_item.done', item: { type: 'mcp_list_tools', server_label: 'lod', tools: [] } },
    { type: 'response.output_item.done', item: { type: 'mcp_call', name: 'search', arguments: '{"text":"葛飾北斎"}', output: 'jps\tchname:葛飾北斎', error: null } },
    { type: 'response.output_text.delta', delta: '見つかり' },
    { type: 'response.output_text.delta', delta: 'ました。' },
    { type: 'response.completed', response: { model: 'gpt-6.2-sol-2026-11-17', usage: { input_tokens: 3000, input_tokens_details: { cached_tokens: 1000 }, output_tokens: 200 } } },
  ]);
  const r = await runOpenAI({ apiKey: 'sk-test', model: 'gpt-6.2-sol', mcpUrl: 'https://example.test/mcp', messages: [{ role: 'user', content: '北斎' }], send: async e => got.push(e), fetch: fakeFetch(200, body, seen) });
  const req = seen[0].body;
  check('MCPツールを渡す', req.tools[0].type === 'mcp' && req.tools[0].server_url === 'https://example.test/mcp' && req.tools[0].require_approval === 'never');
  check('指示と質問を渡す', req.instructions.includes('Linked Open Data') && req.input[0].content === '北斎' && req.stream === true);
  check('ツールの実行', got[0].type === 'tool' && got[0].name === 'search' && got[0].input.text === '葛飾北斎');
  check('ツールの結果', got[1].type === 'result' && !got[1].error && got[1].text.includes('chname'));
  check('回答の文', got.filter(e => e.type === 'text').map(e => e.text).join('') === '見つかりました。');
  check('トークン数', r.tokens.input_tokens === 2000 && r.tokens.cache_read_input_tokens === 1000 && r.tokens.output_tokens === 200);
  check('利用額', Math.abs(r.usd - (3000 * 2 + 200 * 10) / 1e6) < 1e-12, r.usd);
  check('応答したモデル', r.model === 'gpt-6.2-sol-2026-11-17');
}
{
  const got = [];
  await runOpenAI({ apiKey: 'bad', mcpUrl: 'x', messages: [{ role: 'user', content: 'q' }], send: async e => got.push(e), fetch: fakeFetch(401, '{"error":{"message":"Incorrect API key"}}', []) });
  check('キーが無効', got.length === 1 && got[0].type === 'error' && got[0].text === 'APIキーが無効です');
}
{
  const got = [];
  const body = sse([{ type: 'response.output_item.done', item: { type: 'mcp_call', name: 'sparql', arguments: '{}', output: null, error: { message: 'timeout' } } }, { type: 'response.completed', response: { usage: {} } }]);
  await runOpenAI({ apiKey: 'k', mcpUrl: 'x', messages: [{ role: 'user', content: 'q' }], send: async e => got.push(e), fetch: fakeFetch(200, body, []) });
  check('ツールのエラー', got[1].type === 'result' && got[1].error && got[1].text.includes('timeout'));
}
console.log(ng ? `NG ${ng}件` : 'すべてOK'); process.exit(ng ? 1 : 0);
