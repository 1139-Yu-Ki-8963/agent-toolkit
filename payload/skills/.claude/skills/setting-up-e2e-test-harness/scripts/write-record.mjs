#!/usr/bin/env node
// 目的: 実行者が一時フォルダに書いた記録の節(JSON 1 つ)を、工程「なし」の記録 {工程, 節: [節]} にして、check-sort-record-json.mjs の記録の検査と同じ検査を通し、記録のパス <e2e のフォルダ>/info/記録.json の今の中身と比べて、中身が違うかないときだけ書く
// 引数: "<記録の節のファイルのパス>" "<e2e のフォルダ>"
// 読むもの: <記録の節のファイルのパス>(references/記録と準備の検査.md の章「記録の雛形」の形の節 1 つの JSON)、記録のパスの今の中身
// 書くもの: 記録のパス(中身が同じときは書かない)。標準出力に「同じ: <記録のパス>」「違う: <記録のパス>」「ない: <記録のパス>」の 1 行
// 終了コード: 0 は書いたか、中身が同じで書かなかった。1 は節の JSON が記録の節の形に合わない(直す箇所を標準エラーに 1 行 1 件で出す)。2 は呼び出しの誤りか、読めないか書けない(標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
import fs from 'node:fs';
import path from 'node:path';
import { validateRecordFile } from './check-sort-record-json.mjs';

const abort = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};
const [sectionFile, e2e, ...extra] = process.argv.slice(2);
if (!sectionFile || !e2e || extra.length > 0) abort('write-record.mjs の引数が足りないか多い', '"<記録の節のファイルのパス>" "<e2e のフォルダ>" を渡して、もう一度実行する。');
let section;
try {
  section = JSON.parse(fs.readFileSync(sectionFile, 'utf8'));
} catch (e) {
  abort(`${sectionFile} を JSON として読めない(${e.code ?? e.message})`, '記録の節の JSON を一時フォルダに書いてから、もう一度実行する。');
}
const full = { 工程: 'なし', 節: [section] };
const errors = validateRecordFile(full);
if (errors.length > 0) {
  for (const m of errors) console.error(`記録の節が記録の形に合わない: ${m}。references/記録と準備の検査.md の章「記録の雛形」の形で書き直す。`);
  process.exit(1);
}
const text = `${JSON.stringify(full, null, 2)}\n`;
const target = path.join(e2e, 'info', '記録.json');
let state = 'ない';
if (fs.existsSync(target)) {
  try {
    state = fs.readFileSync(target, 'utf8') === text ? '同じ' : '違う';
  } catch {
    abort(`${target} を読めない`, `${target} の読み取りの権限を確かめてから、もう一度依頼する。`);
  }
}
if (state !== '同じ') {
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  } catch {
    abort(`${target} を書けない`, `${e2e}/ に書けるかを確かめてから、もう一度依頼する。`);
  }
}
console.log(`${state}: ${target}`);
process.exit(0);
