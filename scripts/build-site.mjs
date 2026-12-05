// Workerから配るページを dist/ に組み立てる。node scripts/build-site.mjs
//   site/index.html を dist/index.html に（読み込むファイルの場所を合わせる）
//   ブラウザで使う src/*.js と site/vendor/ を写す
//   dist/_headers に、読み込める先を絞るヘッダー（Content-Security-Policy など）を書く
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DATASETS } from '../src/datasets.js';

const root = new URL('../', import.meta.url), dist = new URL('dist/', root);
// dist/ は消さずに上書きする。ファイルも1つずつ写す（Windowsでは、Node 24の再帰的な削除・コピー（rmSync・cpSync）がプロセスごと落ちることがあったため）
for (const d of ['src/', 'vendor/']) mkdirSync(new URL(d, dist), { recursive: true });

let html = readFileSync(new URL('site/index.html', root), 'utf8');
const swap = (a, b) => { if (!html.includes(a)) throw new Error(`site/index.html に「${a}」がありません`); html = html.replaceAll(a, b); };
swap("'../src/", "'./src/");
// Workerから配るときは、ページと同じ場所のMCPサーバーと質問の窓口を使う
swap("const REMOTE_DEFAULT = 'https://lod-mcp-jp.subara3.workers.dev';", 'const REMOTE_DEFAULT = location.origin;');
writeFileSync(new URL('index.html', dist), html);
for (const f of ['og.png', 'favicon.svg']) copyFileSync(new URL(`site/${f}`, root), new URL(f, dist));

// ブラウザで使うファイルだけを写す（mcp.js と server.js はNode用）
for (const f of ['core.js', 'tools.js', 'datasets.js', 'chat.js', 'openai-chat.js']) copyFileSync(new URL(`src/${f}`, root), new URL(`src/${f}`, dist));
for (const f of readdirSync(new URL('site/vendor/', root))) copyFileSync(new URL(`site/vendor/${f}`, root), new URL(`vendor/${f}`, dist));

// ページの中のスクリプトはハッシュで許可する。接続先は、SPARQLエンドポイントとClaude API・OpenAI APIとこのWorkerだけにする
const scripts = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
const endpoints = [...new Set(DATASETS.map(d => new URL(d.endpoint).origin))];
const csp = [
  "default-src 'self'",
  `script-src 'self' ${scripts.join(' ')}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  'img-src * data:',
  `connect-src 'self' https://api.anthropic.com https://api.openai.com ${endpoints.join(' ')}`,
  "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'", "object-src 'none'",
].join('; ');
writeFileSync(new URL('_headers', dist), `/*
  Content-Security-Policy: ${csp}
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
`);
console.log(`dist/ を作りました（スクリプト${scripts.length}つ、接続先${endpoints.length + 3}つ）`);
