#!/usr/bin/env node
// 目的: スクリプトが結果のフォルダに直接書いたファイルが、書く先にあり、空でないことを確かめる。--page を渡したとき(step 5-2)は .gitignore と 決定の選択.html を、--answer を渡したとき(step 5-5)は 決定の選択.json と 承認の記録.json を確かめ、JSON は形のファイルに合うことも確かめる
// 引数: "<結果のフォルダ>" --page か --answer
// 読むもの: <結果のフォルダ> の直下の、--page のときは .gitignore と 決定の選択.html、--answer のときは 決定の選択.json と 承認の記録.json、references/ の 決定の選択.schema.json と 承認の記録.schema.json(check-data.mjs 経由。--answer のとき)
// 書くもの: なし(標準出力に「確かめたファイル: <件数> 件」の 1 行)。外れたときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべて合う。1 は外れたファイルがある。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMS, shapeLines } from './check-data.mjs';
import { HTML_NAME, SELECTION_NAME } from './choices.mjs';
import { APPROVAL_NAME } from './approval-record.mjs';

const FILES = { '--page': ['.gitignore', HTML_NAME], '--answer': [SELECTION_NAME, APPROVAL_NAME] };
const FORM_OF = { [SELECTION_NAME]: FORMS.selection, [APPROVAL_NAME]: FORMS.approvals };

export function problems(folder, names) {
  return names.flatMap((name) => {
    const file = path.join(folder, name);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return [`${file} がない`];
    if (!fs.readFileSync(file, 'utf8').trim()) return [`${file} が空である`];
    return FORM_OF[name] ? shapeLines(FORM_OF[name], file).slice(0, 5).map((l) => `${name} の ${l}`) : [];
  });
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2 || !argv[0] || !FILES[argv[1]]) return stop(2, 'check-result-files.mjs の引数が、結果のフォルダと、--page か --answer でない。', 'node "<SKILL.md があるフォルダ>/scripts/check-result-files.mjs" "<結果のフォルダ>" --page(か --answer)の形で、もう一度実行する。');
  const [folder, mode] = argv;
  const names = FILES[mode];
  const found = problems(folder, names);
  if (found.length) return stop(1, `結果のフォルダに書いたファイルが、確かめに外れた(${found.join('。')})。`, '結果のフォルダに書けるかと、ディスクの空きを確かめてから、もう一度依頼する。');
  process.stdout.write(`確かめたファイル: ${names.length} 件\n`);
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
