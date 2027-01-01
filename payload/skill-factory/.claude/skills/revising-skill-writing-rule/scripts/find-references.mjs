#!/usr/bin/env node
// 目的: 変更の位置から観点の対応表を作り、規約の一式の 4 ファイルとスキルの一式のファイルから、対応表の前の観点の「規則「<前の観点>」」を含むファイルと、消すときは「規則「<消す規則の観点>」」を含む行を集めて、参照の一覧に書く。対応表がなく、消すでもないときは、どちらも「なし」を書く
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/入力の一覧.json、<一時フォルダのパス>/変更の位置.json、規約の一式の 4 ファイル、スキルの一式のファイル
// 書くもの: <一時フォルダのパス>/参照の一覧.json({"観点の対応表": [{"前", "後"}] か "なし", "参照のあるファイルの一覧": [パス] か "なし", "消す規則への参照の一覧": [{"パス", "行の番号", "行"}] か "なし"})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は中止(検索できないファイルがある)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { readJson, viewpointTable, FILE_KEYS } from './lib-change.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) {
  console.error('引数が足りない。node scripts/find-references.mjs "<一時フォルダのパス>" の形で実行してください。');
  process.exit(2);
}

let inputs;
let position;
try {
  inputs = readJson(path.join(tmp, '入力の一覧.json'));
  position = readJson(path.join(tmp, '変更の位置.json'));
} catch (e) {
  console.error(`理由: ${tmp} の入力の一覧.json か変更の位置.json を読めない(${e.message.split('\n')[0]})。`);
  console.error('ユーザーが次にすること: step 2-4 と step 3-3 をやり直してから、もう一度実行する。');
  process.exit(1);
}

const table = viewpointTable(position);
const deleting = position.変更の種類 === '消す';
const targets = [
  ...FILE_KEYS.map((k) => inputs.規約の一式のパス[k]),
  ...inputs.スキルの一式のファイルの一覧.flatMap((s) => s.ファイル),
];

const refFiles = [];
const deleteRefs = [];
const failed = [];
if (table.length > 0 || deleting) {
  for (const file of targets) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { failed.push(file); continue; }
    const lines = text.split(/\r?\n/);
    if (table.some((row) => lines.some((l) => l.includes(`規則「${row.前}」`)))) refFiles.push(file);
    if (deleting) {
      const needle = `規則「${position.観点}」`;
      lines.forEach((l, i) => { if (l.includes(needle)) deleteRefs.push({ パス: file, 行の番号: i + 1, 行: l }); });
    }
  }
}
if (failed.length > 0) {
  console.error(`理由: ${failed.join('、')} を検索できない。`);
  console.error('ユーザーが次にすること: ファイルの権限を確かめてから、もう一度実行する。');
  process.exit(1);
}

const result = {
  観点の対応表: table.length > 0 ? table : 'なし',
  参照のあるファイルの一覧: refFiles.length > 0 ? refFiles : 'なし',
  消す規則への参照の一覧: deleteRefs.length > 0 ? deleteRefs : 'なし',
};
fs.writeFileSync(path.join(tmp, '参照の一覧.json'), JSON.stringify(result, null, 2) + '\n');
console.log(`参照の一覧を書いた: 参照のあるファイル ${refFiles.length} 本、消す規則への参照 ${deleteRefs.length} 行`);
