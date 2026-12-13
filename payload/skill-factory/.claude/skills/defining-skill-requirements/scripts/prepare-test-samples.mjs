#!/usr/bin/env node
// 目的: 書くテストの見本の一覧の JSON(ファイルの名前と全文の組の配列)の 1 件ごとに、テストの見本/<ファイルの名前> に書く中身を一時フォルダの書く中身/ の下に作り、書くパスと一時フォルダの中のパスと末尾の改行の有無の組の一覧を出す。0 件のときは空の一覧を出す。見本のファイルそのものは、次の step でファイルを書くツールが書く(step 9-11)
// 引数: "<書くテストの見本の一覧の JSON>" "<要件定義書の出力先のフォルダ>" "<一時フォルダのパス>"
// 読むもの: <書くテストの見本の一覧の JSON>
// 書くもの: <一時フォルダのパス>/書く中身/テストの見本/<ファイルの名前>(前の書く中身/ は消してから作る。0 件のときは空の書く中身/ だけ)。標準出力に、書く中身の一覧の JSON(欄「書くパス」、欄「一時フォルダの中のパス」、欄「末尾の改行」(「あり」か「なし」)の組の配列)
// 終了コード: 0 は全件の書く中身を作ったか、0 件だった。1 は一覧を読めないか、書く中身を作れない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [json, folder, tmp, ...extra] = process.argv.slice(2);
if (!json || !folder || !tmp || extra.length > 0) {
  stop(2, 'prepare-test-samples.mjs の引数が、書くテストの見本の一覧の JSON と要件定義書の出力先のフォルダと一時フォルダのパスの 3 つでない。', 'スキルの step 9-11 のとおりに引数を渡して、もう一度実行する。');
}

let list;
try {
  list = JSON.parse(fs.readFileSync(json, 'utf8'));
} catch {
  list = undefined;
}
// ファイルの名前は、テストの見本/ の外を指さない名前だけを受ける(絶対パスと「..」の段を持つ名前を外す)
const inside = (name) => !path.isAbsolute(name) && !name.split(/[\\/]/).includes('..');
if (!Array.isArray(list) || !list.every((s) => s && typeof s['ファイルの名前'] === 'string' && s['ファイルの名前'] !== '' && inside(s['ファイルの名前']) && typeof s['全文'] === 'string')) {
  stop(1, `書くテストの見本の一覧 ${json} が、ファイルの名前と全文の組の配列でない。`, 'スキルをもう一度実行する。');
}

// 書く中身/ は、step ごとに今回書くファイルだけを持つ。前の step の書く中身を残すと、書いたあとの確かめが前の step のファイルも比べるので、消してから作る
const dir = `${tmp.replace(/\/+$/, '')}/書く中身`;
const out = `${folder.replace(/\/+$/, '')}/テストの見本`;
const pairs = [];
try {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
} catch {
  stop(1, `${dir} を作れない。`, '一時フォルダに書けるかを確かめてから、もう一度実行する。');
}
for (const sample of list) {
  const inTmp = `${dir}/テストの見本/${sample['ファイルの名前']}`;
  try {
    fs.mkdirSync(path.dirname(inTmp), { recursive: true });
    fs.writeFileSync(inTmp, sample['全文']);
  } catch {
    stop(1, `${inTmp} を作れない。`, '一時フォルダに書けるかを確かめてから、もう一度実行する。');
  }
  // ファイルを読むツールは末尾の改行の有無を見せないので、書く step が欄「末尾の改行」で改行を付けるかを決める
  pairs.push({ 書くパス: `${out}/${sample['ファイルの名前']}`, 一時フォルダの中のパス: inTmp, 末尾の改行: sample['全文'].endsWith('\n') ? 'あり' : 'なし' });
}
process.stdout.write(`${JSON.stringify(pairs)}\n`);
