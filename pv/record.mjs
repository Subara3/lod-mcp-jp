// 紹介動画の場面を、公開しているページを操作して録画する（パソコンの画面は写さない）
//   node pv/record.mjs            … すべての場面
//   node pv/record.mjs chat eval  … 指定した場面だけ
// 手元のChromeをPlaywrightで動かし、ページの中だけを 1280x720 で pv/clips/<場面>.webm に録る。
// 録画にはマウスが写らないので、ページの上に矢印を重ねて動かす。
// 「AIに質問する」の場面は、pv/chat_events.json（capture_chat.mjs で記録した本物の回答）を、記録した間合いで再生する。
// パスワードやAPIキーは入力しない（送信先の通信をこの再生に差し替えるので、どこにも送られない）
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, unlinkSync, rmdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const URL0 = 'https://lod-mcp-jp.subara3.workers.dev/';
const CLIPS = new URL('clips/', import.meta.url), TMP = new URL('clips/_tmp/', import.meta.url);
// ページは1.2倍に拡大して録る（CSSの大きさ 1067x600 → 動画は 1280x720）
const W = 1067, H = 600, OW = 1280, OH = 720, ZOOM = OW / W;
const CHAT = JSON.parse(readFileSync(new URL('chat_events.json', import.meta.url), 'utf8'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ページに重ねる矢印。mousemove に合わせて動き、クリックで小さく波紋を出す
const CURSOR = `
addEventListener('DOMContentLoaded', () => {
  const c = document.createElement('div');
  c.innerHTML = '<svg width="26" height="30" viewBox="0 0 26 30"><path d="M2 2 L2 24 L8 18.5 L12.5 28 L16.5 26.2 L12 16.8 L20 16.8 Z" fill="#111" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  Object.assign(c.style, { position: 'fixed', left: '-40px', top: '-40px', zIndex: 2147483647, pointerEvents: 'none', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.35))' });
  document.body.append(c);
  addEventListener('mousemove', e => { c.style.left = e.clientX - 2 + 'px'; c.style.top = e.clientY - 2 + 'px'; }, true);
  window.__clicks = [];
  addEventListener('mousedown', e => {
    window.__clicks.push(Date.now() / 1000);
    const r = document.createElement('div');
    Object.assign(r.style, { position: 'fixed', left: e.clientX - 18 + 'px', top: e.clientY - 18 + 'px', width: '36px', height: '36px', borderRadius: '50%', border: '3px solid rgba(42,138,74,.8)', zIndex: 2147483646, pointerEvents: 'none', transition: 'transform .45s ease-out, opacity .45s ease-out' });
    document.body.append(r); requestAnimationFrame(() => { r.style.transform = 'scale(1.8)'; r.style.opacity = '0'; }); setTimeout(() => r.remove(), 500);
  }, true);
});`;

// /chat への送信を、記録した回答の再生に差し替える（speed 倍で再生。ツールの待ち時間は短くする）
function REPLAY(EV) {
  const real = window.fetch.bind(window);
  window.fetch = (u, init) => {
    if (!String(u).endsWith('/chat')) return real(u, init);
    const enc = new TextEncoder();
    const body = new ReadableStream({ async start(ctl) {
      let last = 0;
      for (const { ms, ev } of EV) {
        // 文字が届く間は記録どおり、ツールの実行を待つ間は短く（最大0.9秒）
        const gap = Math.min(ms - last, ev.type === 'text' ? 120 : 900); last = ms;
        await new Promise(r => setTimeout(r, gap));
        ctl.enqueue(enc.encode('data: ' + JSON.stringify(ev) + String.fromCharCode(10, 10)));
      }
      ctl.close();
    } });
    return Promise.resolve(new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }));
  };
}

let mouse = { x: W / 2, y: H / 2 };
async function moveTo(page, x, y, ms = 600) {
  const steps = Math.max(8, Math.round(ms / 16));
  await page.mouse.move(x, y, { steps }); mouse = { x, y };
}
async function moveToEl(page, sel, ms = 700) {
  const b = await page.locator(sel).first().boundingBox();
  await moveTo(page, b.x + b.width / 2, b.y + b.height / 2, ms);
}
async function clickEl(page, sel) {
  const bb = await page.locator(sel).first().boundingBox();
  if (!bb || bb.y < 0 || bb.y + bb.height > H) await scrollToEl(page, sel, 300, 800); await moveToEl(page, sel); await sleep(200); await page.mouse.down(); await sleep(60); await page.mouse.up(); }
// なめらかにスクロールする（to：要素の上端を画面の上から何pxに置くか）
async function scrollToEl(page, sel, to = 90, ms = 1400) {
  if (!(await page.locator(sel).count())) throw new Error('見つからない: ' + sel + ' / ' + (await page.locator('#talk').innerText().catch(() => '')).slice(0, 300));
  await page.evaluate(([sel, to, ms]) => new Promise(res => {
    const el = document.querySelector(sel), y0 = scrollY, y1 = Math.max(0, el.getBoundingClientRect().top + scrollY - to), t0 = performance.now();
    const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const step = now => { const t = Math.min(1, (now - t0) / ms); scrollTo(0, y0 + (y1 - y0) * ease(t)); t < 1 ? requestAnimationFrame(step) : res(); };
    requestAnimationFrame(step);
  }), [sel, to, ms]);
}
async function scrollBy(page, dy, ms = 1600) {
  await page.evaluate(([dy, ms]) => new Promise(res => {
    const y0 = scrollY, t0 = performance.now(), ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const step = now => { const t = Math.min(1, (now - t0) / ms); scrollTo(0, y0 + dy * ease(t)); t < 1 ? requestAnimationFrame(step) : res(); };
    requestAnimationFrame(step);
  }), [dy, ms]);
}

// 場面。ページを開いたところから始まる
const SCENES = {
  // 冒頭：題名と、公開中のMCPサーバーのURL
  async top(page) {
    await sleep(1500);
    await moveToEl(page, '#hurl', 1200); await sleep(800);
    await clickEl(page, '[data-copy="hurl"]'); await sleep(2500);
    await moveToEl(page, '.live-t a[href="#use"]', 900); await sleep(3000);
  },
  // カルーセル：検索の流れ（自動で進むのを見せる）
  async carousel(page) {
    await scrollToEl(page, '#demo', 40, 1200);
    await moveTo(page, W - 80, H - 60, 400);
    await page.evaluate(() => document.querySelector('#dots button').click());
    await page.evaluate(() => { if (!document.getElementById('demo').classList.contains('auto')) document.getElementById('play').click(); });
    await sleep(42000);
  },
  // AIに質問する：審査用の窓口で、北斎の教材を聞く（記録した回答を再生）
  async chat(page) {
    await page.evaluate(REPLAY, CHAT.events);
    await scrollToEl(page, '#chat', 70, 1300); await sleep(600);
    await moveToEl(page, 'input[name=auth][value=pw]'); await sleep(300);
    // パスワードの欄には、表示用の値を入れる（送信は再生に差し替えてあり、どこにも送られない）
    await moveToEl(page, '#pw'); await page.locator('#pw').fill('••••••••'); await sleep(500);
    const ex = page.locator('#qex button', { hasText: '授業の教材' });
    const b = await ex.boundingBox(); await moveTo(page, b.x + 40, b.y + b.height / 2, 800); await sleep(200);
    await ex.click(); await sleep(700);
    await scrollToEl(page, '#ask', 330, 900); await sleep(300);
    await clickEl(page, '#send'); await sleep(1200);
    // 回答が伸びるのに合わせて、画面を少しずつ下げる
    const end = Date.now() + 70000;
    while (Date.now() < end) {
      const done = await page.evaluate(() => !!document.querySelector('#talk .meta') && !document.querySelector('#talk p.meta')?.textContent.includes('検索しています') && document.getElementById('send').disabled === false);
      await page.evaluate(() => { const t = document.getElementById('talk'), r = t.getBoundingClientRect(); const over = r.bottom - innerHeight + 60; if (over > 0) scrollBy({ top: Math.min(over, 26), behavior: 'instant' }); });
      if (done) break;
      await sleep(140);
    }
    await sleep(800);
    // ツールの1つを開いて、AIが受け取った結果を見せる
    await scrollToEl(page, '#talk details.tc', 160, 1500);
    await clickEl(page, '#talk details.tc summary'); await sleep(3500);
    await scrollBy(page, 520, 2600); await sleep(2500);
  },
  // MCPのあり・なしの比較
  async eval(page) {
    await scrollToEl(page, '#eval', 50, 1300); await sleep(1200);
    await moveToEl(page, '.cmp tbody tr:nth-child(1) td:nth-child(2) b', 1200); await sleep(2500);
    await moveToEl(page, '.cmp tbody tr:nth-child(1) td:nth-child(3)', 1200); await sleep(2500);
    await moveToEl(page, '.cmp tbody tr:nth-child(3) td:nth-child(2)', 1200); await sleep(2000);
    await moveToEl(page, '.cmp tbody tr:nth-child(5) td:nth-child(3)', 1500); await sleep(3000);
  },
  // キーワードで検索して、つながりをたどる
  async search(page) {
    await scrollToEl(page, '#try', 50, 1300); await sleep(500);
    const ex = page.locator('#sex button', { hasText: '葛飾北斎' });
    const b = await ex.boundingBox(); await moveTo(page, b.x + b.width / 2, b.y + b.height / 2, 800); await sleep(200);
    await ex.click();
    await page.waitForSelector('#sres button.hit', { timeout: 60000 }).catch(() => {}); await sleep(5000);
    await scrollToEl(page, '#smap', 60, 1200); await sleep(1500);
    const first = page.locator('#sres button.hit').first();
    if (await first.count()) { const fb = await first.boundingBox(); if (fb) { await moveTo(page, fb.x + 30, fb.y + fb.height / 2, 900); await first.click(); } }
    await sleep(6000);
  },
  // AIと同じツールを試す
  async tools(page) {
    await scrollToEl(page, '#dev', 50, 1300); await sleep(1500);
    const ex = page.locator('#ex button', { hasText: '学習指導要領の細目から、対応する教科書の単元を調べる' });
    if (await ex.count()) { const b = await ex.boundingBox(); await moveTo(page, b.x + b.width / 2, b.y + b.height / 2, 900); await ex.click(); }
    await sleep(7000); await scrollBy(page, 360, 1800); await sleep(2500);
  },
  // 対応データとステータス
  async data(page) {
    await scrollToEl(page, '#data', 50, 1300); await sleep(2000);
    await moveToEl(page, '#st-sukilam', 1300); await sleep(1500);
    await scrollBy(page, 420, 2200); await sleep(2500);
  },
  // ClaudeやChatGPTで使う
  async use(page) {
    await scrollToEl(page, '#use', 50, 1300); await sleep(1500);
    await moveToEl(page, '#murl', 1000); await sleep(1500);
    await scrollBy(page, 380, 2000); await sleep(3000);
  },
};

// Chromeの画面の書き出し（スクリーンキャスト）でコマを集め、時刻どおりに並べて、手元のffmpegで動画にする
import { execFileSync } from 'node:child_process';
import { writeFileSync, existsSync } from 'node:fs';
import { globSync } from 'node:fs';
const FFMPEG = (() => { const base = process.env.LOCALAPPDATA + '/Microsoft/WinGet/Packages'; const g = globSync('**/ffmpeg.exe', { cwd: base }); return base + '/' + g[0]; })();

async function record(name, browser) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: ZOOM, locale: 'ja-JP' });
  await ctx.addInitScript(CURSOR);
  const page = await ctx.newPage();
  await page.goto(URL0, { waitUntil: 'networkidle' }); await sleep(800);
  await page.mouse.move(W / 2, H / 2);
  const cdp = await ctx.newCDPSession(page), frames = [];
  cdp.on('Page.screencastFrame', async f => { frames.push({ t: f.metadata.timestamp, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: OW, maxHeight: OH, everyNthFrame: 1 });
  await sleep(300);
  await SCENES[name](page);
  await sleep(300);
  const tEnd = Date.now() / 1000;
  const clicks = await page.evaluate(() => window.__clicks || []);
  await cdp.send('Page.stopScreencast'); await ctx.close();
  const dir = fileURLToPath(new URL(name + '/', TMP)); mkdirSync(dir, { recursive: true });
  let list = '';
  frames.forEach((f, k) => {
    const fn = `f${String(k).padStart(5, '0')}.jpg`; writeFileSync(dir + fn, Buffer.from(f.data, 'base64'));
    const next = k + 1 < frames.length ? frames[k + 1].t : f.t + 0.5;
    list += `file '${fn}'
duration ${Math.max(0.001, next - f.t).toFixed(4)}
`;
  });
  list += `file 'f${String(frames.length - 1).padStart(5, '0')}.jpg'
`;
  writeFileSync(dir + 'list.txt', list);
  const out = fileURLToPath(new URL(name + '.mp4', CLIPS));
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', dir + 'list.txt', '-vf', `fps=30,scale=${OW}:${OH}:force_original_aspect_ratio=decrease,pad=${OW}:${OH}:(ow-iw)/2:(oh-ih)/2:color=white,format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', out]);
  // フォルダごとの削除（rmSync の recursive）は、この環境では処理ごと止まるので、1つずつ消す
  for (const f of readdirSync(dir)) unlinkSync(dir + f);
  rmdirSync(dir);
  // クリックした時刻（動画の頭からの秒）。edit.py が効果音を置く
  writeFileSync(fileURLToPath(new URL(name + '.clicks.json', CLIPS)), JSON.stringify(clicks.map(c => +(c - frames[0].t).toFixed(3))));
  console.log('clock check', (Date.now() / 1000 - tEnd).toFixed(2), (frames.at(-1).t - tEnd).toFixed(2));
  console.log('recorded', name, frames.length, 'frames', (frames.at(-1).t - frames[0].t).toFixed(1) + 's');
}

const pick = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES);
mkdirSync(TMP, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
for (const name of pick) await record(name, browser);
await browser.close();
