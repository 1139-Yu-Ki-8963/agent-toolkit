#!/usr/bin/env node
// 目的: 結果のフォルダを作り、直下に `*` の 1 行の .gitignore を書いて、結果のフォルダをプロジェクトの git の追跡の外に置く
// 引数: "<結果のフォルダ>"
// 読むもの: <結果のフォルダ>/.gitignore(あるときだけ。中身が同じなら書かない)
// 書くもの: <結果のフォルダ>/ と <結果のフォルダ>/.gitignore。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は結果のフォルダを作った。2 は呼び出しの誤りか、結果のフォルダを作れない
import fs from 'node:fs';
import path from 'node:path';

const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const args = process.argv.slice(2);
if (args.length !== 1 || !args[0]) stop('結果のフォルダが渡されていない。', 'node scripts/make-result-folder.mjs "<結果のフォルダ>" の形で、もう一度実行する。');
const dir = args[0];
const file = path.join(dir, '.gitignore');
try {
  fs.mkdirSync(dir, { recursive: true });
  // 前の実行で同じ中身を書いたファイルを書き直さないため、中身が違うときだけ書く。
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== '*\n') fs.writeFileSync(file, '*\n');
} catch (e) {
  stop(`結果のフォルダ ${dir} を作れない(${e.code ?? e.message})。`, 'フォルダの権限を確かめてから、もう一度依頼する。');
}
console.log(JSON.stringify({ 結果のフォルダ: dir }));
