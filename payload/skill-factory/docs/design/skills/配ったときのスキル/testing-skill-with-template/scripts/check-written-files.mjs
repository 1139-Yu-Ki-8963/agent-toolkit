#!/usr/bin/env node
// 目的: 書く一覧の 1 件ごとに、実行者がファイルを書くツールで書いた書くパスの中身が、一時フォルダの中のパスの中身と 1 字も違わないかを確かめ、すべて同じなら、書く一覧の欄「中断の基準に当たった」で終了コードを分ける(step 5-6、6-6、6-12、6-16)
// 引数: "<書く一覧のファイル>" <step の番号>(このスクリプトを実行する step の番号。違うファイルがあるときの理由に出す)。書く一覧のファイルは、<一時フォルダのパス>/書く一覧.json(record-run.mjs、save-answers.mjs、write-judgment-record.mjs が書く)
// 読むもの: <書く一覧のファイル>、その欄「書く一覧」の書くパスと一時フォルダの中のパス
// 書くもの: なし。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべて同じ(書く一覧が 0 件のときを含む)。3 はすべて同じで、欄「中断の基準に当たった」が true。1 は書くパスがないか、中身が違う。2 は引数の誤りか、書く一覧のファイルを読めないか、一時フォルダの中のパスを読めない
import fs from 'node:fs';

const stop = (code, reason, next) => {
  process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`);
  process.exit(code);
};

const STEPS = ['5-6', '6-6', '6-12', '6-16'];
const [listFile, step, ...extra] = process.argv.slice(2);
if (!listFile || !STEPS.includes(step) || extra.length > 0) {
  stop(2, '書いたファイルを比べるスクリプトの引数が、"<書く一覧のファイル>" と step の番号(5-6、6-6、6-12、6-16 のどれか)の 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-written-files.mjs" "<一時フォルダのパス>/書く一覧.json" <step の番号> の形で、もう一度実行する。');
}

let data;
try {
  data = JSON.parse(fs.readFileSync(listFile, 'utf8'));
  const list = data['書く一覧'];
  if (!Array.isArray(list) || list.some((x) => typeof x?.['書くパス'] !== 'string' || typeof x?.['一時フォルダの中のパス'] !== 'string')) throw new Error('欄「書く一覧」の形が違う');
} catch (e) {
  stop(2, `書く一覧のファイル ${listFile} を読めない(${e.code ?? e.message})。`, '書く中身を作った step のスクリプトが終了コード 0 か 3 で終わったかを確かめてから、もう一度実行する。');
}

const bad = [];
for (const { 書くパス: target, 一時フォルダの中のパス: staged } of data['書く一覧']) {
  let want;
  try { want = fs.readFileSync(staged); } catch {
    stop(2, `一時フォルダの中のパス ${staged} を読めない。`, '一時フォルダが残っているかを確かめてから、もう一度実行する。');
  }
  // 中身はバイトの並びで比べる。行末の改行や文字の欠けも違いとして見つける
  if (!fs.existsSync(target)) bad.push(`${target}(ない)`);
  else if (!fs.readFileSync(target).equals(want)) bad.push(`${target}(${staged} と中身が違う)`);
}
if (bad.length > 0) {
  stop(1, `step ${step} で確かめた、ファイルを書くツールで書いた中身が、書く中身と違う: ${bad.join('、')}。`, '書くパスのファイルと、それを書いたファイルを書くツールの結果を確かめてから、もう一度実行する。');
}
process.exit(data['中断の基準に当たった'] === true ? 3 : 0);
