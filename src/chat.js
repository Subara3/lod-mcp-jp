// Claudeに質問し、MCPコネクタ経由でこのサーバーのツールを使わせる。
// Cloudflare Workers版（審査用パスワード）とブラウザのページ（利用者自身のAPIキー）が同じものを使う
import { INSTRUCTIONS } from './tools.js';

// 100万トークンあたりの米ドル [入力, 出力, キャッシュ書き込み, キャッシュ読み出し]
export const PRICE = { 'claude-opus-5-5': [4, 20, 5, 0.2], 'claude-sonnet-5-5': [2, 10, 2.5, 0.1], 'claude-haiku-5-5': [0.1, 0.5, 0.125, 0.01] };
export const costOf = (model, u) => { const p = PRICE[model] || PRICE['claude-opus-5-5']; return ((u.input_tokens || 0) * p[0] + (u.output_tokens || 0) * p[1] + (u.cache_creation_input_tokens || 0) * p[2] + (u.cache_read_input_tokens || 0) * p[3]) / 1e6; };

export const SYSTEM = `あなたは、日本のLinked Open Dataを検索して質問に答えるアシスタントです。lodのツールで実際にデータを検索し、取得できた内容だけをもとに日本語で答えてください。
${INSTRUCTIONS}
データに見つからなかったことは、見つからなかったと書いてください。回答の最後に、使ったデータの名前と、根拠にしたURIを並べてください。ツールの実行は1つの質問につき12回までを目安にしてください。回答は、見出し・表・太字などのMarkdown記法を使わない文章で書いてください（画面は記号をそのまま表示します）。`;

// clientはAnthropic SDKのクライアント。画面に表示するイベントを、sendに順に渡す
//   {type:'tool', name, input} {type:'result', error, text, cut} {type:'text', text} {type:'error', text}
// 戻り値は、応答したモデル、トークン数、利用額（米ドル）
export async function runChat(client, { model = 'claude-opus-5-5', effort = 'medium', mcpUrl, messages, send }) {
  const msgs = [...messages], tokens = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  let served = model;
  try {
    // サーバー側のツール実行が長引くと pause_turn で返るので、続きをリクエストする
    for (let round = 0; round < 4; round++) {
      const stream = client.beta.messages.stream({
        model, max_tokens: 16000,
        betas: ['mcp-client-2025-11-20', 'server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort },
        cache_control: { type: 'ephemeral' },
        system: SYSTEM,
        mcp_servers: [{ type: 'url', url: mcpUrl, name: 'lod' }],
        tools: [{ type: 'mcp_toolset', mcp_server_name: 'lod' }],
        messages: msgs,
      });
      const blocks = new Map();
      for await (const ev of stream) {
        if (ev.type === 'content_block_start') {
          const b = ev.content_block;
          if (b.type === 'mcp_tool_use') blocks.set(ev.index, { name: b.name, json: '' });
          else if (b.type === 'mcp_tool_result') {
            const text = typeof b.content === 'string' ? b.content : (b.content || []).map(c => c.text || '').join('\n');
            await send({ type: 'result', error: !!b.is_error, text: text.slice(0, 6000), cut: text.length > 6000 });
          }
        } else if (ev.type === 'content_block_delta') {
          if (ev.delta.type === 'text_delta') await send({ type: 'text', text: ev.delta.text });
          else if (ev.delta.type === 'input_json_delta' && blocks.has(ev.index)) blocks.get(ev.index).json += ev.delta.partial_json;
        } else if (ev.type === 'content_block_stop' && blocks.has(ev.index)) {
          const b = blocks.get(ev.index); let input = {};
          try { input = b.json ? JSON.parse(b.json) : {}; } catch { input = { raw: b.json }; }
          await send({ type: 'tool', name: b.name, input });
        }
      }
      const final = await stream.finalMessage();
      served = final.model || served;
      for (const k of Object.keys(tokens)) tokens[k] += final.usage?.[k] || 0;
      if (final.stop_reason === 'pause_turn') { msgs.push({ role: 'assistant', content: final.content }); continue; }
      if (final.stop_reason === 'refusal') await send({ type: 'error', text: 'この質問には回答できませんでした' });
      else if (final.stop_reason === 'max_tokens') await send({ type: 'error', text: '回答が長くなり、途中で切れました' });
      break;
    }
  } catch (e) {
    const text = e.status === 429 ? '現在混み合っています。少し待ってから試してください'
      : e.status === 401 ? 'APIキーが無効です'
      : e.status ? `Claude APIがエラーを返しました（${e.status}）：${e.message}`
      : `失敗しました：${e.message}`;
    await send({ type: 'error', text });
  }
  return { model: served, tokens, usd: costOf(served, tokens) };
}
