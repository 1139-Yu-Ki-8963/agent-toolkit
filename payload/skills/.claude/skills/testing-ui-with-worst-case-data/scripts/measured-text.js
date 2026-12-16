#!/usr/bin/env node
// 目的: 崩れのレポートの直すところの、スクリプトが組み立てる文(題の頭、本来の表示の頭、本来の表示の言い回しの候補、実際の表示)を、測った事実(下書き draft.json の欄 measured。写真の赤い枠の要素の記録から measure-breaks.js が決めた、画面の文字による呼び名、崩れの向き、横と縦の量、箱の大きさ、隠れた文字の全文と見えている所の組)だけから書く。AI は、題と本来の表示を組み立てず、困りごと trouble と言い回しの選び form だけを書く。題と本来の表示は、check-report.js が、このファイルの assembleTitle と assembleExpected で組み立てる。
// 引数: なし(measure-breaks.js と check-report.js が require で読む)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし(ライブラリ)
// 使い方: const { formsOf, titleHeadOf, expectedHeadOf, actualOf, frameLabelOf, assembleTitle, assembleExpected, FIX_WORDS } = require('./measured-text.js');
'use strict';

// 崩れの種類ごとの、本来の表示の言い回しの候補(「<expectedHead><言い回し>。」の言い回し)。AI は、下書きの forms の中から 1 つを texts.json の form に、そのままの字で書く。
const FORMS = {
  '処理が止まる': ['画面が止まらず、点検用のデータのまま描かれる'],
  '画面の外に出る': ['画面の幅の中で折り返して、全文が読める', '横にスクロールして、全文が読める'],
  '切れる': ['全文が出る', '行数を決めて、収まらない分は「…」で省く'],
  '誤った文字': ['入れた文字のまま、欠けず化けずに出る'],
  '値がないときの文字': ['値がないときは、何も出さない', '値がないときは、「—」を出す'],
  '重なる': ['隣の部品と重ならず、全部が読める'],
  '枠の外に出る': ['枠の中で折り返して、全文が読める', '枠の中で、収まらない分は「…」で省く'],
  'つぶれる': ['幅を保って、形が崩れない'],
  '行の先頭の記号': ['行の先頭に、句点、閉じかぎ、長音の記号が来ない'],
  '何も出ない': ['0 件のときは、0 件と分かる文が出る'],
};
const formsOf = kind => (FORMS[kind] || ['崩れずに、全文が読める']).slice();

// 測った向きを直す語。fix は、測った向きの語を 1 つ以上持つ(英字は大文字と小文字を区別しない)。
const FIX_WORDS = {
  横: ['width', 'white-space', 'overflow-wrap', 'word-break', 'text-overflow', 'overflow-x', '幅', '折り返', '切り詰'],
  縦: ['height', 'overflow-y', 'line-clamp', '高さ', '行数'],
};

const px = n => Math.round(n) + 'px';
const clip = (s, n) => [...String(s)].slice(0, n).join('');

// 赤い枠が囲んでいる所の、画面の文字による呼び名。呼び名がないときは、空の文字列。
const frameLabelOf = fix => (fix && fix.measured && fix.measured.label) || '';
// 題の頭。画面の文字による呼び名があるときは、かぎかっこで引いた呼び名、ないときは、崩れが出た所の名前。
const titleHeadOf = (measured, place) => {
  const label = measured && measured.label;
  return label ? '「' + clip(label, 18) + '」' : clip(place || '画面', 18);
};
// 本来の表示の頭。題の頭に「は、」を続ける。
const expectedHeadOf = head => head + 'は、';

// 題は「<titleHead>、<trouble>」、本来の表示は「<expectedHead><言い回し>。」とする。
const assembleTitle = (titleHead, trouble) => titleHead + '、' + trouble;
const assembleExpected = (expectedHead, form) => expectedHead + form + '。';

// 測った事実から、実際の表示の文を書く。向きと量、箱の大きさ、隠れた文字(全文と見えている所の組)を、持っているものだけ、決まった順に並べる。
// fix: { kind, stateLabel, conditionLabel, measured: { direction, x, y, box, hidden: [{ full, visible }] } }
function actualOf(fix) {
  const m = fix && fix.measured;
  if (!m) return '';
  const where = fix.stateLabel + 'の画面(' + fix.conditionLabel + ')で、';
  const verb = { 切れる: '切れる', つぶれる: '縮む', 画面の外に出る: 'はみ出す' }[fix.kind];
  const amount = m.direction === '縦' ? m.y : m.direction === '横' ? m.x : Math.max(m.x || 0, m.y || 0);
  const parts = [m.direction && amount > 0 && verb ? m.direction + 'に ' + px(amount) + ' ' + verb : fix.kind + (amount > 0 ? '(量 ' + px(amount) + ')' : '')];
  if (m.box) parts.push('箱の大きさは幅 ' + px(m.box.w) + '、高さ ' + px(m.box.h));
  if (Array.isArray(m.hidden) && m.hidden.length) parts.push('隠れた文字は、' + m.hidden.map(h => '全文「' + h.full + '」のうち、見えているのは' + (h.visible ? '「' + h.visible + '」' : 'なし')).join('、'));
  return where + parts.join('、') + '。';
}

module.exports = { FORMS, formsOf, FIX_WORDS, frameLabelOf, titleHeadOf, expectedHeadOf, assembleTitle, assembleExpected, actualOf };
