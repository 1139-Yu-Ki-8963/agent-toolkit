#!/usr/bin/env node
// 目的: 崩れのレポートの直すところの、測った事実の文(実際の表示、赤い枠が囲んでいる所)を、下書き draft.json の欄 measured(写真の赤い枠の要素の記録から measure-breaks.js が決めた、崩れの向き、量、箱の大きさ、隠れた文字、画面の文字による呼び名)だけから書く。本来の表示の形の候補も、崩れの種類ごとに決める。AI は、この文を書かない。
// 引数: なし(measure-breaks.js と check-report.js が require で読む)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし(ライブラリ)
// 使い方: const { actualOf, frameLabelOf, expectedCandidatesOf } = require('./measured-text.js');
'use strict';

// 崩れの種類ごとの、本来の表示の形の候補。AI は、この中から 1 つを texts.json の expected に、そのままの字で書く。
const EXPECTED = {
  '処理が止まる': ['画面が止まらず、点検用のデータのまま描かれる。'],
  '画面の外に出る': ['画面の幅の中で折り返して、全文が読める。', '横にスクロールして、全文が読める。'],
  '切れる': ['全文が出る。', '行数を決めて、収まらない分は「…」で省く。'],
  '誤った文字': ['入れた文字のまま、欠けず化けずに出る。'],
  '値がないときの文字': ['値がないときは、何も出さない。', '値がないときは、「—」を出す。'],
  '重なる': ['隣の部品と重ならず、全部が読める。'],
  '枠の外に出る': ['枠の中で折り返して、全文が読める。', '枠の中で、収まらない分は「…」で省く。'],
  'つぶれる': ['幅を保って、形が崩れない。'],
  '行の先頭の記号': ['行の先頭に、句点、閉じかぎ、長音の記号が来ない。'],
  '何も出ない': ['0 件のときは、0 件と分かる文が出る。'],
};
const expectedCandidatesOf = kind => (EXPECTED[kind] || ['崩れずに、全文が読める。']).slice();

const px = n => Math.round(n) + 'px';
// 測った事実から、実際の表示の文を書く。向きと量、箱の大きさ、隠れた文字を、持っているものだけ、決まった順に並べる。
function actualOf(fix) {
  const m = fix && fix.measured;
  if (!m) return '';
  const where = m.state + 'の画面(' + m.condition + ')で、';
  const verb = { 切れる: '切れる', つぶれる: '縮む', 画面の外に出る: 'はみ出す' }[m.kind];
  const parts = [m.direction && m.amount > 0 && verb ? m.direction + 'に ' + px(m.amount) + ' ' + verb : m.kind + (m.amount > 0 ? '(量 ' + px(m.amount) + ')' : '')];
  if (m.box) parts.push('箱の大きさは幅 ' + px(m.box.w) + '、高さ ' + px(m.box.h));
  if (m.hidden) parts.push('隠れた文字は「' + m.hidden + '」');
  return where + parts.join('、') + '。';
}
// 赤い枠が囲んでいる所の、画面の文字による呼び名。呼び名がないときは、空の文字列。
const frameLabelOf = fix => (fix && fix.measured && fix.measured.label) || '';

module.exports = { EXPECTED, expectedCandidatesOf, actualOf, frameLabelOf };
