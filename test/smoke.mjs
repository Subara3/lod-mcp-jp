// 実際のエンドポイントに問い合わせて、中心の関数が動くか確かめる
import * as lod from '../src/core.js';
import { DATASETS } from '../src/datasets.js';

const cut = (s, n = 260) => { s = typeof s === 'string' ? s : JSON.stringify(s); return s.length > n ? s.slice(0, n) + '…' : s; };
let ng = 0;
const step = async (name, f) => {
  const t = Date.now();
  try { console.log(`OK  ${name} (${((Date.now() - t) / 1000, ((await f.call()) , (Date.now() - t) / 1000)).toFixed(1)}s)`); }
  catch (e) { ng++; console.log(`NG  ${name}: ${cut(e.message)}`); }
};
const show = (label, v) => console.log('    ' + label + ' ' + cut(v));

for (const d of DATASETS) {
  await step(`${d.id} describe`, async () => { const r = await lod.describe(d.id); show('種類', r.classes.slice(0, 5).map(c => `${c.class}:${c.count}`).join(' ')); if (d.countClasses !== false && (!r.classes.length || r.classes[0].error)) throw new Error('種類が取れない ' + JSON.stringify(r.classes[0])); });
  for (const ex of d.examples) await step(`${d.id} 例「${ex.title}」`, async () => { const r = await lod.query(d.id, ex.query); show('', lod.table(r).split('\n').slice(0, 3).join(' ｜ ')); if (!r.count) throw new Error('0件'); });
}
await step('textbook describeClass', async () => { const r = await lod.describeClass('textbook', 'textbook:TeachingUnit'); show('項目', r.properties.slice(0, 6).map(p => `${p.property}:${p.count}`).join(' ')); });
await step('ndla search 夏目漱石', async () => { const r = await lod.search('ndla', '夏目漱石'); show('', r.hits.slice(0, 3)); if (!r.count) throw new Error('0件'); });
await step('jps search 富嶽三十六景', async () => { const r = await lod.search('jps', '富嶽三十六景', { limit: 3 }); show('', r.hits); });
await step('ndla resource', async () => { const r = await lod.resource('ndla', 'ndlna:00054222'); show('', r.properties.slice(0, 6)); });
await step('searchAll 夏目漱石', async () => { const r = await lod.searchAll('夏目漱石', { limit: 2 }); show('', r.results.map(x => `${x.dataset}:${x.error ? 'エラー ' + x.error.slice(0, 60) : x.count}`).join(' ')); });
await step('更新の問い合わせは通さない', async () => { try { await lod.query('textbook', 'DELETE WHERE { ?s ?p ?o }'); } catch (e) { show('', e.message); return; } throw new Error('通ってしまった'); });
await step('ないデータ', async () => { try { await lod.describe('nai'); } catch (e) { show('', e.message); return; } throw new Error('通ってしまった'); });
console.log(ng ? `\n失敗 ${ng}` : '\nすべて通った');
process.exit(ng ? 1 : 0);
