#!/usr/bin/env node
// 目的: 仮ごとの材料の件数から聞き方を決め、使う人に出す質問の文を作る
// 引数: <一時フォルダのパス>
// 読むもの: <一時フォルダ>/仮ごとの材料の一覧.json
// 書くもの: なし(標準出力に聞き方、件数、質問の文の JSON)
// 終了コード: 0 正常、1 材料が読めない、2 引数の誤り

import { fail, readJson } from './hash-provisional.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) fail('引数が足りない', '<一時フォルダ> を渡す', 2);

const materials = readJson(`${tmp}/仮ごとの材料の一覧.json`)['材料'];
if (!Array.isArray(materials)) fail('材料の一覧に「材料」の配列がない', '材料の一覧を作り直す');

const n = materials.length;
const mode = n <= 4 ? '4件まで' : n <= 10 ? '5件から10件' : '11件以上';

const blocks = materials.map((m) => {
  const ids = m['使うテストケースの ID'].length ? m['使うテストケースの ID'].join('、') : 'なし';
  return [
    `**仮-${m['仮の番号']}**`,
    `- テストベースのどこが読めなかったか: ${m['テストベースのどこが読めなかったか']}`,
    `- 今の仮に決めた中身: ${m['仮に決めた中身']}`,
    `- 確かめる相手: ${m['確かめる相手']}`,
    `- 使うテストケース: ${ids}`,
  ].join('\n');
});

const guide = [
  '答えの書き方:',
  '- 1 行に 1 つ、「仮-<番号>: <決めた値>」の形で書く。',
  '- 今は決めない仮は、「仮-<番号>: 今は決めない」と書く。すべて今は決めないときは、「すべて今は決めない」の 1 行でよい。',
  '- 決めた人の名前を残すときは、「決めた人: <名前>」の 1 行を足す。',
  '- 上のすべての仮に、答えを書く。',
].join('\n');

const question = [`決めてほしい仮が ${n} 件あります。`, '', blocks.join('\n\n'), '', guide].join('\n');
process.stdout.write(JSON.stringify({ '聞き方': mode, '件数': n, '質問の文': question }) + '\n');
