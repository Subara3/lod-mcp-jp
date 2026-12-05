// ChatGPT（OpenAIのResponses API）に質問し、リモートMCPとしてこのサーバーのツールを使わせる。
// ブラウザのページで、利用者自身のOpenAI APIキーを使うときに使う。画面に渡すイベントは src/chat.js の runChat と同じ形にする
//   {type:'tool', name, input} {type:'result', error, text, cut} {type:'text', text} {type:'error', text}
import { SYSTEM } from './chat.js';

// 100万トークンあたりの米ドル [入力, 出力]（キャッシュの割引は考えないので、実際より少し高めになる）
export const OPENAI_PRICE = { 'gpt-6.2-astra': [8, 40], 'gpt-6.2-sol': [2, 10], 'gpt-6-luna': [0.1, 0.5] };
export const openaiCostOf = (model, u) => { const p = OPENAI_PRICE[model] || OPENAI_PRICE['gpt-6.2-sol']; return ((u.input_tokens || 0) * p[0] + (u.output_tokens || 0) * p[1]) / 1e6; };

const parse = s => { try { return s ? JSON.parse(s) : {}; } catch { return { raw: s }; } };

// 戻り値は、応答したモデル、トークン数（runChatと同じ項目名）、利用額（米ドル）
export async function runOpenAI({ apiKey, model = 'gpt-6.2-sol', mcpUrl, messages, send, fetch: f = globalThis.fetch.bind(globalThis) }) {
  const tokens = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  let served = model;
  try {
    const res = await f('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
      body: JSON.stringify({
        model, stream: true, instructions: SYSTEM,
        tools: [{ type: 'mcp', server_label: 'lod', server_url: mcpUrl, require_approval: 'never' }],
        input: messages.map(m => ({ role: m.role, content: m.content })),
      }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({})), m = j.error?.message || '';
      await send({ type: 'error', text: res.status === 401 ? 'APIキーが無効です' : res.status === 429 ? `利用上限に達したか、混み合っています${m ? '：' + m : ''}` : `OpenAI APIがエラーを返しました（${res.status}）${m ? '：' + m : ''}` });
      return { model: served, tokens, usd: 0 };
    }
    const reader = res.body.getReader(), dec = new TextDecoder(); let buf = '';
    const handle = async ev => {
      if (ev.type === 'response.output_text.delta') await send({ type: 'text', text: ev.delta });
      else if (ev.type === 'response.output_item.done') {
        const it = ev.item || {};
        if (it.type === 'mcp_call') {
          await send({ type: 'tool', name: it.name, input: parse(it.arguments) });
          const err = it.error ? (typeof it.error === 'string' ? it.error : JSON.stringify(it.error)) : '';
          const text = err || (typeof it.output === 'string' ? it.output : JSON.stringify(it.output ?? ''));
          await send({ type: 'result', error: !!err, text: text.slice(0, 6000), cut: text.length > 6000 });
        } else if (it.type === 'mcp_list_tools' && it.error) await send({ type: 'error', text: 'MCPサーバーに接続できませんでした：' + JSON.stringify(it.error) });
      } else if (ev.type === 'response.completed' || ev.type === 'response.incomplete' || ev.type === 'response.failed') {
        const r = ev.response || {}, u = r.usage || {};
        served = r.model || served;
        tokens.input_tokens = (u.input_tokens || 0) - (u.input_tokens_details?.cached_tokens || 0);
        tokens.cache_read_input_tokens = u.input_tokens_details?.cached_tokens || 0;
        tokens.output_tokens = u.output_tokens || 0;
        if (ev.type === 'response.incomplete') await send({ type: 'error', text: r.incomplete_details?.reason === 'max_output_tokens' ? '回答が長くなり、途中で切れました' : '回答が途中で終わりました' });
        if (ev.type === 'response.failed') await send({ type: 'error', text: '失敗しました：' + (r.error?.message || '') });
      } else if (ev.type === 'error') await send({ type: 'error', text: '失敗しました：' + (ev.message || ev.error?.message || '') });
    };
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i; while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        const data = block.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n');
        if (data && data !== '[DONE]') await handle(JSON.parse(data));
      }
    }
  } catch (e) {
    await send({ type: 'error', text: `失敗しました：${e.message}` });
  }
  // キャッシュから読んだ入力も入力として数える
  return { model: served, tokens, usd: openaiCostOf(model, { input_tokens: tokens.input_tokens + tokens.cache_read_input_tokens, output_tokens: tokens.output_tokens }) };
}
