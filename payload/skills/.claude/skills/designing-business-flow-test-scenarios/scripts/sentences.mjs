#!/usr/bin/env node
// 目的: シナリオ文と欄「要素」が assets/シナリオ文の書き方.json の決まりに合うかを確かめる部品(checkSentence)を、ほかのスクリプトに渡す
// 引数: なし(import して使う部品。直接実行しても何もしない)
// 読むもの: assets/シナリオ文の書き方.json
// 書くもの: なし
// 終了コード: 0 は読み込めた。読み込みの失敗は、例外で終わる
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rules = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'シナリオ文の書き方.json'), 'utf8'));

// 同じ語を続けて、か「の」をはさんで重ねた並び(漢字かカタカナの 2 字以上)
const REPEAT = /([\p{Script=Han}\p{Script=Katakana}ー]{2,})の?\1/u;

// 文の外れを、{内容, 直し方} の配列で返す。stage は「総合」か「結合」
export function checkSentence(sentence, scenario = {}, stage) {
  const out = [];
  const add = (内容, 直し方) => out.push({ 内容, 直し方 });
  // 仮に決めた点の参照は、最後の「。」のあとだけに置く
  const body = String(sentence).replace(/(?:【[^【】]*】)+$/, '');
  if (body.includes('【')) add('仮に決めた点の参照が文の中にある', '【<key>】は、最後の「。」のあとに付ける');

  if (!body.endsWith('。')) add('文が「。」で終わらない', '文を「。」で終える');
  else if (body.slice(0, -1).includes('。')) add('2 文以上ある', 'シナリオ文は 1 文にする');
  if (body.length > rules.字数の上限) add(`${body.length} 字で、上限 ${rules.字数の上限} 字を超える`, '要素の語句を短くする');
  const commas = body.split('、').length - 1;
  if (commas > rules.読点の上限) add(`読点が ${commas} 個で、上限 ${rules.読点の上限} 個を超える`, '読点を減らす');
  for (const c of rules.禁止の文字) if (body.includes(c)) add(`コロン「${c}」がある`, '「<項目>が<値>」のように言葉でつなぐ');
  const dup = body.match(REPEAT);
  if (dup) add(`同じ語「${dup[1]}」が重なっている`, '重なった語を 1 つにする');
  for (const seq of rules.重なりの並び) if (body.includes(seq)) add(`並び「${seq}」がある`, '重なった字を 1 つにする');
  for (const p of rules.資料にない言い方) if (body.includes(p)) add(`資料にない言い方「${p}」がある`, '資料が書く開始条件か条件の値を書く');

  const names = rules.要素の欄[stage] || [];
  const parts = scenario.要素 || {};
  for (const k of names) {
    const v = typeof parts[k] === 'string' ? parts[k].trim() : '';
    if (!v) add(`欄 要素 の ${k} が空`, `要素の ${k} を短い語句で書く`);
    else if (!body.includes(v)) add(`要素の ${k}「${v}」が文にない`, '要素の語句を、1 字も変えずに文に入れる');
  }

  if (stage === '総合') {
    if (!body.endsWith(rules.総合の文末)) add(`文が「${rules.総合の文末}」で終わらない`, 'どの業務の結果まで確かめるかを、「まで。」で終える');
    // 全角の英字も、業務の言葉でない語として見つける
    const alpha = body.match(/[A-Za-zＡ-Ｚａ-ｚ]+/);
    if (alpha) add(`英字「${alpha[0]}」がある`, '業務の言葉に置き換える');
    for (const w of rules.総合で禁止の語) if (body.includes(w)) add(`語「${w}」がある`, '画面名、項目名、表の名前を、業務の言葉に置き換える');
    for (const st of scenario.流れ || []) if (st?.種類 === '画面' && st.名前 && body.includes(st.名前)) add(`画面名「${st.名前}」がある`, '業務の言葉に置き換える');
    // 要素を、ほかの欄に写した値と同じにする
    same('担い手', scenario.担い手, parts.誰が);
    same('始まりの状態', scenario.始まりの状態, parts.状態);
    same('期待する業務の結果', scenario.期待する業務の結果, parts.結果まで);
  }
  if (stage === '結合') {
    const end = String(parts.渡った先 || '').trim();
    if (end && !body.endsWith(`${end}。`)) add('文が、要素の「渡った先」で終わらない', '渡った先の結果で文を終える');
    if (end && parts.どこへ && end.includes(parts.どこへ)) add('「渡った先」が「どこへ」を繰り返している', '渡った先には、そこで何が登録・表示・更新されるかを書く');
    same('期待する業務の結果', scenario.期待する業務の結果, parts.渡った先);
    if (parts.データ && scenario.受け渡すデータ && !scenario.受け渡すデータ.includes(parts.データ)) add('欄 受け渡すデータ が、要素の「データ」を持たない', '受け渡すデータに、要素の「データ」の語句を入れる');
  }
  return out;

  function same(field, value, part) {
    if (value !== undefined && part && value !== part) add(`欄 ${field} が、要素の語句「${part}」と違う`, `欄 ${field} に要素の語句を写す`);
  }
}
