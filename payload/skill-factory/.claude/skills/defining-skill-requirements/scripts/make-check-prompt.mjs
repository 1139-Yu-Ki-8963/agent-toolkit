#!/usr/bin/env node
// 目的: 突き合わせの材料の JSON から、リファレンスの「突き合わせの委任の指示文」の章の指示文(突き合わせる観点で 2 つの観点の指示文か観点 1 だけの指示文)の空欄を埋めた全文を作る
// 引数: "<突き合わせの材料の JSON>"
// 読むもの: <突き合わせの材料の JSON>、このスクリプトの 1 つ上の references/突き合わせの材料.schema.json と references/要件定義書の雛形と判定の基準.mdと、共通の 確かめる.mjs
// 書くもの: なし(標準出力に、空欄を埋めた指示文の全文を出す)
// 終了コード: 0 は指示文を出した。1 は材料の JSON かリファレンスの章が形と違う。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runShape as checkShape } from '../../共通/scripts/shared/確かめる.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [json, ...extra] = process.argv.slice(2);
if (!json || extra.length > 0) {
  stop(2, 'make-check-prompt.mjs の引数が、突き合わせの材料の JSON のパスの 1 つでない。', 'スキルの step 8-2 のとおりに引数を渡して、もう一度実行する。');
}

const refs = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
const shape = checkShape(path.join(refs, '突き合わせの材料.schema.json'), json);
if (shape.code !== 0) {
  stop(1, `突き合わせの材料 ${json} が形と違う(${shape.lines.join('。')})。`, '外れの行を確かめてから、もう一度実行する。');
}
const m = JSON.parse(fs.readFileSync(json, 'utf8'));
const both = m['突き合わせる観点'] === '観点 1 と観点 2';
const answers = m['答えの一覧'];

// 指示文は、行「2 つの観点の指示文:」か「観点 1 だけの指示文:」の次の ````text のコードブロックにある
const ref = path.join(refs, '要件定義書の雛形と判定の基準.md');
// 改行の書き方(LF と CRLF)が違う文書でも、行の文字が同じなら同じ行として探せるようにする
const lines = fs.readFileSync(ref, 'utf8').split(/\r?\n/);
const label = both ? '2 つの観点の指示文:' : '観点 1 だけの指示文:';
const at = lines.indexOf(label);
const open = lines.findIndex((l, i) => i > at && l === '````text');
const close = lines.findIndex((l, i) => i > open && l === '````');
if (at < 0 || open < 0 || close < 0) stop(1, `references/要件定義書の雛形と判定の基準.md に「${label}」のコードブロックがない。`, 'スキルを入れ直してから、もう一度実行する。');

// 章 6 は指示文が使わないので、見出し「## 6.」から後ろを除く(章 6 は下書きの最後の章)。末尾の空白と改行は、章 6 があるときもないときも同じ全文にするために除く
const draftLines = m['下書き'].replace(/\s+$/, '').split(/\r?\n/);
const six = draftLines.findIndex((l) => /^## 6\./.test(l));
// 章 6 の見出しの前に残る空行で、指示文に空行を増やさない
const draft = (six < 0 ? draftLines : draftLines.slice(0, six)).join('\n').replace(/\s+$/, '');
const answerText = answers.length === 0 ? 'なし' : answers.map((a) => `${a['番号']}、${a['質問の文']}、${a['答え']}`).join('\n');

// 空欄を関数で置き換える(値の中の $ を置き換えの記号として扱わないため)
let prompt = lines.slice(open + 1, close).join('\n');
prompt = prompt.replace('<要件定義書の下書きの章 6 を除く全文>', () => draft);
prompt = prompt.replace('<答えの一覧(1 行に 1 件、番号、質問の文、答え)>', () => answerText);
// 表の末尾の改行で、指示文に空行を増やさない
if (both) prompt = prompt.replace('<語の定義の表>', () => m['語の定義の表'].replace(/\s+$/, ''));
process.stdout.write(`${prompt}\n`);
