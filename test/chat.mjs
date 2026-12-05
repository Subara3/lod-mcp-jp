// 質問の処理（src/chat.js）を、偽のクライアントで確かめる。Claude APIには接続しない
import { runChat, costOf } from '../src/chat.js';

let ng = 0;
const check = (name, ok, note = '') => { if (!ok) ng++; console.log(`${ok ? 'OK ' : 'NG '} ${name} ${note}`); };
const fake = rounds => { let n = 0; const seen = []; return { seen, beta: { messages: { stream(req) { seen.push(req); const r = rounds[n++]; if (r.throw) throw r.throw; return { async *[Symbol.asyncIterator]() { yield* r.events; }, finalMessage: async () => r.final }; } } } }; };

// ツールを1回使って回答する流れ。途中で pause_turn が1回入る
const c = fake([
  { events: [
      { type: 'content_block_start', index: 0, content_block: { type: 'mcp_tool_use', name: 'search' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"text":"葛飾' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '北斎"}' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'content_block_start', index: 1, content_block: { type: 'mcp_tool_result', is_error: false, content: [{ type: 'text', text: 'jps\tchname:葛飾北斎' }] } },
    ], final: { model: 'claude-opus-5-5', stop_reason: 'pause_turn', content: [{ type: 'text', text: '' }], usage: { input_tokens: 1000, output_tokens: 100 } } },
  { events: [
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '見つかりました。' } },
      { type: 'content_block_stop', index: 0 },
    ], final: { model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [], usage: { input_tokens: 2000, output_tokens: 200, cache_read_input_tokens: 500 } } },
]);
const got = [];
const r = await runChat(c, { mcpUrl: 'https://example.test/mcp', messages: [{ role: 'user', content: '葛飾北斎は？' }], send: async e => { got.push(e); } });
check('イベントの順', got.map(e => e.type).join(',') === 'tool,result,text', got.map(e => e.type).join(','));
check('ツールの引数', got[0].name === 'search' && got[0].input.text === '葛飾北斎', JSON.stringify(got[0].input));
check('結果の文字', got[1].text.includes('chname:葛飾北斎') && got[1].error === false);
check('pause_turnで続きを送る', c.seen.length === 2 && c.seen[1].messages.length === 2 && c.seen[1].messages[1].role === 'assistant');
check('リクエストの形', c.seen[0].mcp_servers[0].url === 'https://example.test/mcp' && c.seen[0].tools[0].type === 'mcp_toolset' && c.seen[0].model === 'claude-opus-5-5');
check('トークンの合計', r.tokens.input_tokens === 3000 && r.tokens.output_tokens === 300 && r.tokens.cache_read_input_tokens === 500, JSON.stringify(r.tokens));
check('利用額', Math.abs(r.usd - costOf('claude-opus-5-5', r.tokens)) < 1e-12 && Math.abs(r.usd - (3000 * 4 + 300 * 20 + 500 * 0.2) / 1e6) < 1e-12, String(r.usd));

// APIのエラー
for (const [status, want] of [[401, 'APIキーが無効です'], [429, '混み合って'], [400, '（400）']]) {
  const out = []; await runChat(fake([{ throw: Object.assign(new Error('bad'), { status }) }]), { mcpUrl: 'x', messages: [{ role: 'user', content: 'x' }], send: async e => { out.push(e); } });
  check(`エラー${status}`, out.length === 1 && out[0].type === 'error' && out[0].text.includes(want), out[0]?.text);
}
console.log(ng ? `失敗 ${ng}` : 'すべて通った');
process.exit(ng ? 1 : 0);
