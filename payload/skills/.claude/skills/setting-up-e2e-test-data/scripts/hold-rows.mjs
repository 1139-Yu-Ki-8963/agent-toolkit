#!/usr/bin/env node
// 目的: 準備の確かめが直しても通らない行を、テストデータの計画.json の欄「保留にした行」に、ID と理由の組で追加する。残りの行は、そのまま最後まで進める
// 引数: "<e2e のフォルダ>" <工程> "<保留にする行の JSON のパス>"(JSON は [{ "ID": "<行の ID>", "理由": "<保留にする理由>" }, …] の配列)
// 読むもの: <e2e のフォルダ>/cases/<工程>/テストデータの計画.json、保留にする行の JSON
// 書くもの: <e2e のフォルダ>/cases/<工程>/テストデータの計画.json の欄「保留にした行」(同じ ID があれば理由を置き換え、ほかの欄は変えない)。標準出力に「保留にした: <ID>(<理由>)」の行
// 終了コード: 0 は書いた。2 は呼び出しの誤りか、計画を読めないか、行の ID が計画にないか、書けない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)
import fs from 'node:fs';
import path from 'node:path';
import { withHeldRow, HELD_KEY } from './test-cases.mjs';
import { validatePlan } from './check-setup-json.mjs';

const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exitCode = 2; };
function main(args) {
  const [dir, stage, listFile, ...extra] = args;
  if (!dir || !stage || !listFile || extra.length > 0) return stop('hold-rows.mjs の引数の形が違う', 'node hold-rows.mjs "<e2e のフォルダ>" <工程> "<保留にする行の JSON のパス>" の形で実行し直す。');
  const target = path.join(dir, 'cases', stage, 'テストデータの計画.json');
  let plan;
  let rows;
  try { plan = JSON.parse(fs.readFileSync(target, 'utf8')); } catch { return stop(`${target} を JSON として読めない`, 'step 6-4 から 6-7 でテストデータの計画を書いてから、もう一度実行する。'); }
  try { rows = JSON.parse(fs.readFileSync(listFile, 'utf8')); } catch { return stop(`${listFile} を JSON として読めない`, '[{ "ID": "…", "理由": "…" }] の形の JSON を書いてから、もう一度実行する。'); }
  if (!Array.isArray(rows) || rows.length === 0) return stop(`${listFile} が、1 件以上の配列でない`, '保留にする行を、ID と理由の組の配列にしてから、もう一度実行する。');
  const ids = (plan.行 ?? []).map((r) => r.ID);
  for (const r of rows) {
    if (typeof r?.ID !== 'string' || !ids.includes(r.ID)) return stop(`ID「${r?.ID}」が、テストデータの計画の行にない`, `ID を、計画の行の ID(${ids.join('、')})のどれかにしてから、もう一度実行する。`);
    if (typeof r.理由 !== 'string' || r.理由.trim() === '') return stop(`${r.ID} の理由が空`, '理由に、保留にする理由を書いてから、もう一度実行する。');
    plan = withHeldRow(plan, r.ID, r.理由.trim());
  }
  const problems = validatePlan(plan);
  if (problems.length > 0) return stop(`保留にした後の計画が決まった形でない(${problems[0]})`, '計画の欄を確かめてから、もう一度実行する。');
  try { fs.writeFileSync(target, `${JSON.stringify(plan, null, 2)}\n`); } catch { return stop(`${target} を書けない`, `${dir} に書けるかを確かめてから、もう一度実行する。`); }
  for (const r of plan[HELD_KEY].filter((x) => rows.some((y) => y.ID === x.ID))) console.log(`保留にした: ${r.ID}(${r.理由})`);
  return 0;
}
process.exitCode = main(process.argv.slice(2)) ?? process.exitCode;
