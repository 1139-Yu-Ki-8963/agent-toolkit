#!/usr/bin/env node
// 目的: 実行者が一時フォルダに書いた記録の節 1 つの JSON が、記録の節の形(references/記録と準備の検査.md の章「記録の雛形」)を満たすかを確かめ、記録 cases/<工程>/記録.json の欄「節」の末尾に追加した全文を作って、今の中身の末尾の節が同じ節でないときだけ書く
// 引数: "<記録の節のパス>" "<e2e のフォルダ>" <工程>
// 読むもの: <記録の節のパス>、<e2e のフォルダ>/cases/<工程>/記録.json(あるときだけ)、このスクリプトと同じフォルダの test-cases.mjs
// 書くもの: <e2e のフォルダ>/cases/<工程>/記録.json(末尾の節が同じ節のときは書かない。cases/<工程>/ がないときは作る)。標準出力に「同じ: <記録.json のパス>」「違う: <記録.json のパス>」「ない: <記録.json のパス>」の 1 行(「違う」は、記録.json があり、末尾に節を追加して書いたとき)
// 終了コード: 0 は書いたか、末尾の節が同じで書かなかった。1 は節が記録の節の形に合わない(直す箇所を標準エラーに出す)か、今の記録.json が記録の形に合わない。2 は呼び出しの誤りか、読めないか書けない(標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
import fs from 'node:fs';
import path from 'node:path';
import { e2ePath } from './e2e-layout.mjs';
import { RECORD_KEYS, validateRecord, validateRecordSection } from './test-cases.mjs';

const abort = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};
const [sectionFile, e2e, stage, ...extra] = process.argv.slice(2);
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを読み書きしないため。
if (!sectionFile || !e2e || !stage || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) abort('write-record.mjs の引数が足りないか多い', '"<記録の節のパス>" "<e2e のフォルダ>" <工程> を渡して、もう一度実行する。');
let section;
try {
  section = JSON.parse(fs.readFileSync(sectionFile, 'utf8'));
} catch (e) {
  abort(`${sectionFile} を JSON として読めない(${e.code ?? e.message})`, 'references/記録と準備の検査.md の章「記録の雛形」の形の節 1 つの JSON を一時フォルダに書いてから、もう一度実行する。');
}
const bad = validateRecordSection(section);
if (bad.length > 0) {
  for (const m of bad) console.error(`記録の節の形の外: ${m}`);
  console.error('references/記録と準備の検査.md の章「記録の雛形」の形で節を書き直す。');
  process.exit(1);
}
const target = e2ePath(e2e, 'cases/<工程>/記録.json', { 工程: stage });
let state = 'ない';
let current = { 工程: stage, [RECORD_KEYS.sections]: [] };
if (fs.existsSync(target)) {
  state = '違う';
  try {
    current = JSON.parse(fs.readFileSync(target, 'utf8'));
  } catch {
    abort(`${target} を JSON として読めない`, `${target} を直すか別の場所に写してから、もう一度依頼する。`);
  }
  const badRecord = validateRecord(current);
  if (badRecord.length > 0 || current.工程 !== stage) {
    for (const m of badRecord) console.error(`今の記録.json の形の外: ${m}`);
    console.error(`${target} が記録の形に合わない。${target} を直すか別の場所に写してから、もう一度依頼する。`);
    process.exit(1);
  }
}
const sections = current[RECORD_KEYS.sections];
// 同じ節を 2 回追加しないため、末尾の節と比べる。
if (state === '違う' && JSON.stringify(sections.at(-1)) === JSON.stringify(section)) state = '同じ';
if (state !== '同じ') {
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, `${JSON.stringify({ ...current, [RECORD_KEYS.sections]: [...sections, section] }, null, 2)}\n`);
  } catch {
    abort(`${target} を書けない`, `${e2e}/ に書けるかを確かめてから、もう一度依頼する。`);
  }
}
console.log(`${state}: ${target}`);
process.exit(0);
