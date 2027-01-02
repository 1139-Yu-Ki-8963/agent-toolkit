#!/usr/bin/env node
// 目的: 聞き取りの記録の結果の JSON の欄「聞き取りの内容」を、聞き取りの記録.md に書く中身として一時フォルダの書く中身/ の下に作り、書くパスと一時フォルダの中のパスと末尾の改行の有無の組の一覧を出す。聞き取りの記録.md そのものは、次の step でファイルを書くツールが書く
// 引数: "<聞き取りの記録の結果の JSON>" "<要件定義書の出力先のフォルダ>" "<一時フォルダのパス>"
// 読むもの: <聞き取りの記録の結果の JSON>、このスクリプトの 1 つ上の references/聞き取りの記録の結果.schema.jsonと、共通の 確かめる.mjs
// 書くもの: <一時フォルダのパス>/書く中身/聞き取りの記録.md(前の書く中身/ は消してから作る)。標準出力に、書く中身の一覧の JSON(欄「書くパス」、欄「一時フォルダの中のパス」、欄「末尾の改行」(「あり」か「なし」)の組の配列)
// 終了コード: 0 は書く中身を作った。1 は結果の JSON が形に外れるか、書く中身を作れない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runShape as checkShape } from '../../共通/scripts/shared/確かめる.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [json, folder, tmp, ...extra] = process.argv.slice(2);
if (!json || !folder || !tmp || extra.length > 0) {
  stop(2, 'prepare-interview-record.mjs の引数が、結果の JSON のパスと要件定義書の出力先のフォルダと一時フォルダのパスの 3 つでない。', 'スキルの step のとおりに引数を渡して、もう一度実行する。');
}

const schema = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '聞き取りの記録の結果.schema.json');
const shape = checkShape(schema, json);
if (shape.code !== 0) {
  stop(1, `聞き取りの記録の結果 ${json} が形と違う(${shape.lines.join('。')})。`, '外れの行を確かめてから、もう一度実行する。');
}
const text = JSON.parse(fs.readFileSync(json, 'utf8'))['聞き取りの内容'];

// 書く中身/ は、step ごとに今回書くファイルだけを持つ。前の step の書く中身を残すと、書いたあとの確かめが前の step のファイルも比べるので、消してから作る。
// 渡されたフォルダの末尾の / を除き、出すパスに // が入らないようにする
const dir = `${tmp.replace(/\/+$/, '')}/書く中身`;
const inTmp = `${dir}/聞き取りの記録.md`;
try {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(inTmp, text);
} catch {
  stop(1, `${inTmp} を作れない。`, '一時フォルダに書けるかを確かめてから、もう一度実行する。');
}
// ファイルを読むツールは末尾の改行の有無を見せないので、書く step が欄「末尾の改行」で改行を付けるかを決める。フォルダの末尾の / は、出すパスに // を入れないために除く
const list = [{ 書くパス: `${folder.replace(/\/+$/, '')}/聞き取りの記録.md`, 一時フォルダの中のパス: inTmp, 末尾の改行: text.endsWith('\n') ? 'あり' : 'なし' }];
process.stdout.write(`${JSON.stringify(list)}\n`);
