// 動画の「AIに質問する」の場面で再生する、本物の回答を記録する。
//   ANTHROPIC_API_KEY=... node pv/capture_chat.mjs
// 審査用の窓口（/chat）と同じ処理（src/chat.js）で、公開しているMCPサーバーを使って答えさせ、
// 画面に送られるイベントを、届いた時刻つきで pv/chat_events.json に書く
import Anthropic from '@anthropic-ai/sdk';
import { writeFileSync } from 'node:fs';
import { runChat } from '../src/chat.js';

const Q = '葛飾北斎の作品を使った授業の教材を探して。どんな発問をしていて、学習指導要領のどの項目に対応している？';
const t0 = Date.now(), events = [];
const send = async ev => { events.push({ ms: Date.now() - t0, ev }); };
const r = await runChat(new Anthropic(), { model: 'claude-opus-5-5', mcpUrl: 'https://lod-mcp-jp.subara3.workers.dev/mcp', messages: [{ role: 'user', content: Q }], send });
events.push({ ms: Date.now() - t0, ev: { type: 'done', model: r.model, tokens: r.tokens, usd: Math.round(r.usd * 10000) / 10000 } });
writeFileSync(new URL('chat_events.json', import.meta.url), JSON.stringify({ question: Q, recorded: new Date().toISOString(), events }, null, 1));
console.log('events', events.length, 'tools', events.filter(e => e.ev.type === 'tool').map(e => e.ev.name).join(','), 'sec', (events.at(-1).ms / 1000).toFixed(0), 'usd', r.usd.toFixed(3));
