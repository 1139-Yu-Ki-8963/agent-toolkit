#!/usr/bin/env node
// 目的: 記録 cases/<工程>/記録.json の今の中身の欄「節」の末尾に、実行者が書いた節を追加した全文を作り、今の中身と比べるか(compare)、記録.json に書く(write)(step 2-12、2-14、7-2、7-4)
// 引数: <compare か write> "<e2e のフォルダ>" <工程> "<節のファイル>"(作業フォルダで実行する。節のファイルは、実行者が一時フォルダに書いた、リファレンス references/書くファイルの形.md の「記録の雛形」の章の形の節 1 つの JSON)
// 読むもの: <節のファイル>、<e2e のフォルダ>/cases/<工程>/記録.json(あるときだけ)、このスクリプトの 1 つ上の assets/e2e-layout.json
// 書くもの: compare のときは、節のファイルと同じフォルダの 記録の全文.json に書く全文を書き、標準出力に「記録の全文: <記録の全文.json のパス>」の 1 行を出す。write のときは、書く全文を <e2e のフォルダ>/cases/<工程>/記録.json に書き(cases/<工程>/ がないときは作る)、標準出力に「書いた: <記録.json のパス>」の 1 行を出す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す
// 終了コード: compare は、0 は記録.json がない、3 は記録.json があり今の中身と書く全文が違う、4 は記録.json があり今の中身と書く全文が同じ。write は、0 は書けた。どちらも、1 は記録.json があるのに読めないか形が違うか、記録.json を書けない。2 は呼び出しの誤りか、節のファイルを読めないか形が違うか、記録の全文.json を書けない
import fs from 'node:fs';
import path from 'node:path';
import { e2ePath } from './e2e-layout.mjs';
import { RECORD_KEYS, validateRecordSection, validateRecord } from './test-cases.mjs';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [mode, e2e, stage, sectionFile, ...extra] = process.argv.slice(2);
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを読み書きしないため。
if (!['compare', 'write'].includes(mode) || !e2e || !stage || !sectionFile || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) {
  stop(2, '記録に節を追加するスクリプトの呼び出しが誤っている(引数が <compare か write> と "<e2e のフォルダ>" と <工程> と "<節のファイル>" の 4 つでない)。', 'node "<SKILL.md があるフォルダ>/scripts/append-record.mjs" <compare か write> "<e2e のフォルダ>" <工程> "<節のファイル>" の形で、作業フォルダで、もう一度実行する。');
}
const NEXT_SECTION = '記録に追加する節を、リファレンス references/書くファイルの形.md の「記録の雛形」の章の形の JSON で節のファイルに書いてから、もう一度実行する。';
let section;
try { section = JSON.parse(fs.readFileSync(sectionFile, 'utf8')); } catch (e) {
  stop(2, `記録に追加する節のファイル ${sectionFile} を JSON として読めない(${e.code ?? e.message})。`, NEXT_SECTION);
}
const bad = validateRecordSection(section);
if (bad.length > 0) stop(2, `記録に追加する節のファイル ${sectionFile} が、記録の節の形に合わない(${bad.slice(0, 5).join('、')}${bad.length > 5 ? `、ほか ${bad.length - 5} 件` : ''})。`, NEXT_SECTION);
const record = e2ePath(e2e, 'cases/<工程>/記録.json', { 工程: stage });
let currentText = null;
try { currentText = fs.readFileSync(record, 'utf8'); } catch (e) {
  // 親のパスがファイルのとき(ENOTDIR)も、記録.json はないとする。ほかの読めない理由は、あるのに読めないとする。
  if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') stop(1, `${record} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。');
}
let current = { 工程: stage, [RECORD_KEYS.sections]: [] };
if (currentText !== null) {
  try { current = JSON.parse(currentText); } catch { stop(1, `${record} を JSON として読めない。`, '記録.json を直すか別の場所に写してから、もう一度実行する。'); }
  const badRecord = validateRecord(current);
  if (badRecord.length > 0) stop(1, `${record} が記録の形に合わない(${badRecord.slice(0, 5).join('、')})。`, '記録.json を直すか別の場所に写してから、もう一度実行する。');
}
const fullObj = { ...current, [RECORD_KEYS.sections]: [...current[RECORD_KEYS.sections], section] };
const full = `${JSON.stringify(fullObj, null, 2)}\n`;

if (mode === 'compare') {
  const out = path.resolve(path.dirname(sectionFile), '記録の全文.json');
  try { fs.writeFileSync(out, full); } catch (e) {
    stop(2, `${out} を書けない(${e.code ?? e.message})。`, `${path.dirname(out)} に書けるかを確かめてから、もう一度実行する。`);
  }
  console.log(`記録の全文: ${out}`);
  // 今の記録.json の節の並びの末尾に、同じ節がもう入っているときが「同じ」(同じ節を 2 回追加しない)
  const last = current[RECORD_KEYS.sections].at(-1);
  process.exit(currentText === null ? 0 : last !== undefined && JSON.stringify(last) === JSON.stringify(section) ? 4 : 3);
}
try {
  fs.mkdirSync(e2ePath(e2e, 'cases/<工程>/', { 工程: stage }), { recursive: true });
  fs.writeFileSync(record, full);
} catch {
  stop(1, `${record} を書けない。`, 'フォルダの権限を確かめてから、もう一度実行する。');
}
console.log(`書いた: ${record}`);
process.exit(0);
