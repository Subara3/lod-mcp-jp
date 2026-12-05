// 8つのSPARQLエンドポイントが動いているかを、各データの最初のクエリ例で確かめる（毎日の動作確認用）
//   node test/endpoints.mjs
import { DATASETS } from '../src/datasets.js';
import { call } from '../src/tools.js';

let ng = 0;
for (const d of DATASETS) {
  const ex = d.examples[0], t = Date.now();
  const r = await call('sparql', { dataset: d.id, query: ex.query });
  const ok = r.ok && !/0件$/.test(r.text.trim());
  if (!ok) ng++;
  console.log(`${ok ? 'OK ' : 'NG '} ${d.id} 「${ex.title}」 (${((Date.now() - t) / 1000).toFixed(1)}s) ${ok ? '' : r.text.slice(0, 200)}`);
}
console.log(ng ? `失敗 ${ng}` : 'すべて通った');
process.exit(ng ? 1 : 0);
