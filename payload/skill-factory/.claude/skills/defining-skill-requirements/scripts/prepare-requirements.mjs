#!/usr/bin/env node
// 目的: 突き合わせを通った下書きのファイルを、要件定義書.md に書く中身として一時フォルダの書く中身/ の下に写し、書くパスと一時フォルダの中のパスと末尾の改行の有無の組の一覧を出す。要件定義書.md そのものは、次の step でファイルを書くツールが書く
// 引数: "<要件定義書の下書きのファイル>" "<要件定義書の出力先のフォルダ>" "<一時フォルダのパス>"
// 読むもの: <要件定義書の下書きのファイル>、<要件定義書の出力先のフォルダ> があるか
// 書くもの: <一時フォルダのパス>/書く中身/要件定義書.md(前の書く中身/ は消してから作る)。標準出力に、書く中身の一覧の JSON(欄「書くパス」、欄「一時フォルダの中のパス」、欄「末尾の改行」(「あり」か「なし」)の組の配列)
// 終了コード: 0 は書く中身を作った。1 は下書きを読めないか、出力先のフォルダがないか、書く中身を作れない。2 は引数の誤り
import fs from 'node:fs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [draft, folder, tmp, ...extra] = process.argv.slice(2);
if (!draft || !folder || !tmp || extra.length > 0) {
  stop(2, 'prepare-requirements.mjs の引数が、下書きのファイルと要件定義書の出力先のフォルダと一時フォルダのパスの 3 つでない。', 'スキルの step 9-8 のとおりに引数を渡して、もう一度実行する。');
}

let text;
try {
  text = fs.readFileSync(draft, 'utf8');
} catch {
  stop(1, `要件定義書の下書き ${draft} を読めない。`, 'スキルをもう一度実行する。');
}

// 出力先のフォルダは、聞き取りの記録.md を書いた step で既にある。ないときは、前の step の書き込みが済んでいないので止める。
// 渡されたフォルダの末尾の / を除き、出すパスに // が入らないようにする
const out = folder.replace(/\/+$/, '');
const file = `${out}/要件定義書.md`;
if (!fs.existsSync(out) || !fs.statSync(out).isDirectory()) {
  stop(1, `${out} がないので、${file} を書けない。`, 'フォルダの権限を確かめてから、もう一度実行する。');
}

// 書く中身/ は、step ごとに今回書くファイルだけを持つ。前の step の書く中身を残すと、書いたあとの確かめが前の step のファイルも比べるので、消してから作る。
// 渡されたフォルダの末尾の / を除き、出すパスに // が入らないようにする
const dir = `${tmp.replace(/\/+$/, '')}/書く中身`;
const inTmp = `${dir}/要件定義書.md`;
try {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(inTmp, text);
} catch {
  stop(1, `${inTmp} を作れない。`, '一時フォルダに書けるかを確かめてから、もう一度実行する。');
}
// ファイルを読むツールは末尾の改行の有無を見せないので、書く step が欄「末尾の改行」で改行を付けるかを決める
process.stdout.write(`${JSON.stringify([{ 書くパス: file, 一時フォルダの中のパス: inTmp, 末尾の改行: text.endsWith('\n') ? 'あり' : 'なし' }])}\n`);
