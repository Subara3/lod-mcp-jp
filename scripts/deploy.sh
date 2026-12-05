#!/usr/bin/env bash
# Cloudflare Workersへ公開する。先に npx wrangler login を済ませておく
# 日本語のパスからだとwranglerが落ちるので、仮のドライブ名X:を通して動かす
set -e
cd "$(dirname "$0")/.."
[ -f .secrets ] || { echo ".secrets がありません。.secrets.example をコピーして値を入力してください"; exit 1; }
# X: がこのフォルダを指していなければ割り当て直す（フォルダ名を変えたあとや、別のフォルダに割り当てていたとき）
if ! cmp -s /x/scripts/deploy.sh scripts/deploy.sh || ! cmp -s /x/wrangler.toml wrangler.toml; then
  powershell -NoProfile -Command 'subst X: /D' >/dev/null 2>&1 || true
  powershell -NoProfile -Command 'subst X: $PWD.Path'
fi
cd /x
export WRANGLER_SEND_METRICS=false
# 利用額を記録するKVを、まだなければ作る
if grep -q REPLACE_WITH_KV_ID wrangler.toml; then
  id=$(npx wrangler kv namespace create USAGE | grep -o '[0-9a-f]\{32\}' | head -1)
  [ -n "$id" ] || { echo "KVを作れませんでした"; exit 1; }
  sed -i "s/REPLACE_WITH_KV_ID/$id/" wrangler.toml
fi
# Workerから配るページを組み立てる
node scripts/build-site.mjs
# wrangler deployは、公開できていても0以外の終了コードを返すことがある。出力の行で成否を見る
out=$(npx wrangler deploy 2>&1 | tee /dev/stderr) || true
echo "$out" | grep -q "Current Version ID" || { echo "公開できませんでした"; exit 1; }
npx wrangler secret bulk .secrets
# 登録された秘密の値の名前（値は出ない）
npx wrangler secret list
