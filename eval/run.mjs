// 同じ質問を、このサーバーのツールを使う場合（MCPあり）と使わない場合（MCPなし）でClaudeに答えさせ、回答を保存する。
//   ANTHROPIC_API_KEY=... node eval/run.mjs [MCPのURL]
// 結果は eval/answers.json に書く。採点は eval/README.md の手順で行う
import Anthropic from '@anthropic-ai/sdk';
import { writeFileSync } from 'node:fs';
import { runChat, costOf } from '../src/chat.js';

export const QUESTIONS = [
  '夏目漱石の作品で、いまの中学・高校の国語の教科書に載っているのはどれ？それぞれ何年に発表された作品？',
  '小学4年の国語で「ごんぎつね」を学ぶと、学習指導要領ではどんな力を身につけることになっている？',
  '手塚治虫が原作のテレビアニメを、放送が始まった順に10作品並べて',
  'ジャパンサーチにある葛飾北斎の版画のうち、制作年が分かるものを古い順に教えて',
  '国立国会図書館の件名「人形劇」の上位語と下位語を調べて、関連する資料をジャパンサーチで探して',
];
const MODEL = 'claude-opus-5-5', mcpUrl = process.argv[2] || 'https://lod-mcp-jp.subara3.workers.dev/mcp';
// MCPなし：ツールを持たせず、回答の形だけをMCPありにそろえる
const PLAIN = '日本語で質問に答えてください。根拠にした出典があれば、回答の最後に示してください。回答は、見出し・表・太字などのMarkdown記法を使わない文章で書いてください。';

const client = new Anthropic();
const out = { model: MODEL, mcpUrl, date: new Date().toISOString(), items: [] };
let total = 0;
for (const q of QUESTIONS) {
  const plain = await client.messages.create({ model: MODEL, max_tokens: 8000, output_config: { effort: 'medium' }, system: PLAIN, messages: [{ role: 'user', content: q }] });
  const plainText = plain.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const plainUsd = costOf(plain.model, plain.usage);

  const tools = [], parts = [];
  const r = await runChat(client, { model: MODEL, mcpUrl, messages: [{ role: 'user', content: q }], send: async ev => {
    if (ev.type === 'tool') tools.push({ name: ev.name, input: ev.input });
    else if (ev.type === 'text') parts.push(ev.text);
    else if (ev.type === 'error') parts.push(`\n[エラー] ${ev.text}`);
  } });
  total += plainUsd + r.usd;
  out.items.push({ question: q, without: { answer: plainText, usd: plainUsd }, with: { answer: parts.join(''), tools, usd: r.usd } });
  console.log(`${q.slice(0, 20)}…　なし ${plainUsd.toFixed(3)}ドル／あり ${r.usd.toFixed(3)}ドル（ツール${tools.length}回）`);
  writeFileSync(new URL('answers.json', import.meta.url), JSON.stringify(out, null, 2));
}
console.log(`合計 ${total.toFixed(3)}ドル`);
