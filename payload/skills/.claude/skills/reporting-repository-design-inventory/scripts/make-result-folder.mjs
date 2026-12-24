#!/usr/bin/env node
// 目的: step 2-3 で、結果のフォルダを作り、その直下に中身が `*` の .gitignore を置く(結果のフォルダがリポジトリの中にあっても、git status に出ないようにする)。前の実行の結果があるフォルダは、上書きしないように止まる
// 引数: "<結果のフォルダ>"
// 読むもの: <結果のフォルダ>/.gitignore と、前の実行の結果のファイルがあるか
// 書くもの: <結果のフォルダ>、<結果のフォルダ>/.gitignore(ないときだけ)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は作った。1 は作れないか、前の実行の結果のファイルがある。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';

const [results, ...rest] = process.argv.slice(2);
const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
if (!results || rest.length > 0) stop(2, '結果のフォルダを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/make-result-folder.mjs" "<結果のフォルダ>" の形で、もう一度実行する。');
const old = ['画面の見た目の現状調査結果.json', '画面の見た目の現状調査結果.html', '部品の候補の選択.json', '部品の候補の選択.html'].filter((f) => fs.existsSync(path.join(results, f)));
if (old.length > 0) stop(1, `結果のフォルダ ${results} に、前の実行の結果(${old.join('、')})がある。`, '結果のフォルダの名前は開始した分で決まるので、1 分以上待ってから、もう一度依頼する。');
try {
  fs.mkdirSync(results, { recursive: true });
  const g = path.join(results, '.gitignore');
  if (!fs.existsSync(g)) fs.writeFileSync(g, '*\n');
} catch (e) {
  stop(1, `結果のフォルダ ${results} か、.gitignore を作れない(${String(e.message).split('\n')[0]})。`, 'フォルダの権限を確かめてから、もう一度依頼する。');
}
console.log(`作った: ${results}`);
