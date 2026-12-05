// Cloudflare Workers版。
//   /      ブラウザで試すページ（dist/ から配る。scripts/build-site.mjs で作る）
//   /mcp   だれでも使えるMCPサーバー（Streamable HTTP）。ClaudeなどにこのURLを追加して使う
//   /chat  審査用。パスワードを知っている人だけ、Workerに登録したAPIキーでClaudeに質問できる。利用額を記録し、上限に達したら受け付けない
//   /usage 審査用パスワードで、利用枠の残りを返す
import Anthropic from '@anthropic-ai/sdk';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { build } from '../src/mcp.js';
import { runChat } from '../src/chat.js';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID', 'Access-Control-Expose-Headers': 'Mcp-Session-Id' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS } });
const withCors = r => { const h = new Headers(r.headers); for (const [k, v] of Object.entries(CORS)) h.set(k, v); return new Response(r.body, { status: r.status, headers: h }); };

const today = () => new Date().toISOString().slice(0, 10);
const num = (v, d) => Number.isFinite(Number(v)) && v !== undefined && v !== '' ? Number(v) : d;
const limits = env => ({ budget: num(env.BUDGET_USD, 5), daily: num(env.DAILY_LIMIT, 40) });
async function readUsage(env) { return (await env.USAGE.get('usage', 'json')) || { usd: 0, count: 0, days: {} }; }
const remaining = (env, u) => { const l = limits(env); return { budget_usd: l.budget, used_usd: Math.round(u.usd * 1000) / 1000, daily_limit: l.daily, used_today: u.days[today()] || 0, total_questions: u.count }; };

// パスワードの確認（長さや内容で処理時間が変わらないように、ハッシュ同士を比べる）
async function allowed(request, env) {
  if (!env.JUDGE_PASSWORD) return false;
  const given = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const enc = new TextEncoder(), [a, b] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(given)), crypto.subtle.digest('SHA-256', enc.encode(env.JUDGE_PASSWORD))]);
  const x = new Uint8Array(a), y = new Uint8Array(b); let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

async function mcp(request) {
  // ステートレスで動かす。リクエストごとにサーバーを作る
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = build();
  await server.connect(transport);
  return withCors(await transport.handleRequest(request));
}

async function chat(request, env, ctx) {
  if (!(await allowed(request, env))) return json({ error: 'パスワードが違います' }, 401);
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'APIキーが設定されていません' }, 500);
  let body; try { body = await request.json(); } catch { return json({ error: 'JSON形式で送ってください' }, 400); }
  // 履歴は、質問と回答のテキストだけを受け取る。長さと件数に上限を設ける
  const history = (Array.isArray(body.messages) ? body.messages : []).filter(m => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim()).slice(-7).map(m => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (!history.length || history[history.length - 1].role !== 'user') return json({ error: '質問を送ってください' }, 400);
  if (history[history.length - 1].content.length > 1000) return json({ error: '質問は1,000字以内にしてください' }, 400);
  while (history[0].role !== 'user') history.shift();

  const before = await readUsage(env), l = limits(env);
  if (before.usd >= l.budget) return json({ error: '審査用の利用枠を使い切りました', usage: remaining(env, before) }, 429);
  if ((before.days[today()] || 0) >= l.daily) return json({ error: '本日の上限回数に達しました。明日また試してください', usage: remaining(env, before) }, 429);

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const enc = new TextEncoder();
  const { readable, writable } = new TransformStream(), w = writable.getWriter();
  const send = o => w.write(enc.encode(`data: ${JSON.stringify(o)}\n\n`));

  const work = (async () => {
    const r = await runChat(client, { model: env.MODEL || 'claude-opus-5-5', effort: env.EFFORT || 'medium', mcpUrl: env.MCP_URL || new URL('/mcp', request.url).href, messages: history, send });
    // 利用額を加算する（途中で失敗しても、使った分は記録する）
    const u = await readUsage(env);
    u.usd += r.usd; u.count += 1; u.days = { [today()]: (u.days[today()] || 0) + 1 };
    await env.USAGE.put('usage', JSON.stringify(u));
    await send({ type: 'done', model: r.model, tokens: r.tokens, usd: Math.round(r.usd * 10000) / 10000, usage: remaining(env, u) });
    await w.close();
  })();
  ctx.waitUntil(work);
  return new Response(readable, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', ...CORS } });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === '/mcp') return mcp(request);
    if (url.pathname === '/chat' && request.method === 'POST') return chat(request, env, ctx);
    if (url.pathname === '/usage') return (await allowed(request, env)) ? json(remaining(env, await readUsage(env))) : json({ error: 'パスワードが違います' }, 401);
    return json({ error: 'not found' }, 404);
  },
};
