#!/usr/bin/env node
// 目的: 聞く仮の件数から聞き方を決め、仮を番号の順に 10 件ずつに分けた組ごとに、使う人に出す質問の文を作り、聞いた組を一時フォルダに記録する。聞き方の境は、4 件と 10 件とする(4 件まで、5 件から 10 件、11 件以上)
// 引数: <一時フォルダのパス> [--仮 <聞く仮の番号をコンマで区切った並び>](並びを渡したときは、材料のうちその番号の仮だけを聞き、聞いた組の一覧に組を追加する。渡さないときは、聞いた組の一覧を作り直す)
// 読むもの: <一時フォルダ>/仮ごとの材料の一覧.json(読む直前に ../references/仮ごとの材料の一覧.schema.json で確かめる)、--仮 を渡したときは <一時フォルダ>/聞いた組の一覧.json(あるとき。読む直前に ../references/聞いた組の一覧.schema.json で確かめる)、<一時フォルダ>/決めた値の一覧.json(あるとき。決め直す仮の今回の新しい値を出す。読む直前に形のファイルで確かめる)
// 書くもの: <一時フォルダ>/聞いた組の一覧.json(形は ../references/聞いた組の一覧.schema.json。書いた直後に確かめる)。標準出力に聞き方、件数、質問の文の一覧(組ごとの組の番号と質問の文)の JSON
// 終了コード: 0 正常、1 材料が読めない・形に外れる(Ajv で確かめる)、2 引数の誤り(聞く仮の番号が材料にない場合を含む)

import { existsSync, writeFileSync } from 'node:fs';
import { fail, readJson, checkFileShape } from './hash-provisional.mjs';

const GROUP = 10;
const args = process.argv.slice(2);
let only = null;
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--仮') {
    const v = args[++i] || '';
    // --仮 の値が、番号のコンマ区切り以外(空、記号、小数)のときに止めるため、数字とコンマだけを通す。
    if (!/^[0-9]+(,[0-9]+)*$/.test(v)) fail('--仮 の値が、番号をコンマで区切った並びでない', '--仮 1,3,5 の形で渡す', 2);
    only = new Set(v.split(',').map(Number));
  } else pos.push(args[i]);
}
const [tmp] = pos;
if (!tmp) fail('引数が足りない', '<一時フォルダ> を渡す', 2);

checkFileShape('仮ごとの材料の一覧', `${tmp}/仮ごとの材料の一覧.json`);
const all = readJson(`${tmp}/仮ごとの材料の一覧.json`)['材料'];
if (!Array.isArray(all)) fail('材料の一覧に「材料」の配列がない', '材料の一覧を作り直す');
if (only) {
  const have = new Set(all.map((m) => m['仮の番号']));
  for (const n of only) if (!have.has(n)) fail(`聞く仮の番号 ${n} が、材料の一覧にない`, '直したい点の仮の番号を、材料の一覧の仮の番号から選び直す', 2);
}
// 仮の番号の小さい順に並べるため、数の差で並べ替える。
const materials = (only ? all.filter((m) => only.has(m['仮の番号'])) : all).slice().sort((a, b) => a['仮の番号'] - b['仮の番号']);

const n = materials.length;
const mode = n <= 4 ? '4件まで' : n <= 10 ? '5件から10件' : '11件以上';

// 仮の種類の行。確かめる相手が「テストを行う人」の仮は、テストを行うときに決める値。それ以外は、テストベースに書かれていない仕様
function kind(m) {
  if (m['確かめる相手'] === 'テストを行う人') return '- 仮の種類: テストを行うときに決める具体の値';
  // 節の欄「指摘」の「指摘-<番号>」から番号だけを取り出し、仮の種類の行に入れるため、正規表現で当てる。
  const found = /^指摘-([0-9]+)$/.exec(m['指摘']);
  const remain = found ? `テストベースへの指摘-${found[1]} は残る。` : '';
  return `- 仮の種類: テストベースに書かれていない仕様。決めた値はテストのための値で、${remain}${m['確かめる相手']} に確かめる。`;
}

// 決め直す仮は、前の値と、今回の新しい値(聞き直しのときの、直前の答えの値)の両方を出す
const decidedPath = `${tmp}/決めた値の一覧.json`;
const fresh = new Map();
if (existsSync(decidedPath)) {
  checkFileShape('決めた値の一覧', decidedPath);
  for (const v of readJson(decidedPath)['決めた値']) if (v['由来'] === '今回の答え') fresh.set(v['仮の番号'], v['決めた値']);
}

const block = (m) => {
  const ids = m['使うテストケースの ID'].length ? m['使うテストケースの ID'].join('、') : 'なし';
  return [
    `**仮-${m['仮の番号']}**`,
    `- テストベースのどこが読めなかったか: ${m['テストベースのどこが読めなかったか']}`,
    `- 今の仮に決めた中身: ${m['仮に決めた中身']}`,
    `- 確かめる相手: ${m['確かめる相手']}`,
    kind(m),
    `- 使うテストケース: ${ids}`,
    `- 値が入る文: ${m['値が入る文']}`,
    ...(m['前の決定'] ? [`- 前の回に決めた値: ${m['前の決定']['決めた値']}`, `- 今回の新しい値: ${fresh.get(m['仮の番号']) ?? 'まだない'}`] : []),
  ].join('\n');
};

const guide = [
  '答えの書き方:',
  '- 1 行に 1 つ、「仮-<番号>: <決めた値>」の形で書く。',
  '- 値は、文の「仮-<番号>」の所にそのまま入る語句で書く。',
  '- 今は決めない仮は、「仮-<番号>: 今は決めない」と書く。すべて今は決めないときは、「すべて今は決めない」の 1 行でよい。',
  '- 決めた人の名前を残すときは、「決めた人: <名前>」の 1 行を足す。',
  '- 書かなかった仮は、今は決めない仮になる。',
  ...(materials.some((m) => m['前の決定']) ? ['- 「前の回に決めた値」がある仮は、「今は決めない」と書くか、書かなかったときは、前の回に決めた値のままになる。'] : []),
].join('\n');

const groups = [];
for (let i = 0; i < n; i += GROUP) groups.push(materials.slice(i, i + GROUP));
// 組の番号は、聞き直しのとき(--仮 を渡したとき)は、前に聞いた組の最大の番号の次から振る
const asked = `${tmp}/聞いた組の一覧.json`;
let first = 1;
let previous = [];
if (only && existsSync(asked)) {
  checkFileShape('聞いた組の一覧', asked);
  previous = readJson(asked)['聞いた組'];
  first = previous.reduce((m, g) => Math.max(m, g['組の番号']), 0) + 1;
}
const questions = groups.map((g, i) => {
  const head = groups.length > 1
    ? `決めてほしい仮が ${n} 件あります。${GROUP} 件ずつ聞きます。これは ${i + 1} 組目で、全 ${groups.length} 組です。`
    : `決めてほしい仮が ${n} 件あります。`;
  return { '組の番号': first + i, '質問の文': [head, '', g.map(block).join('\n\n'), '', guide].join('\n') };
});
writeFileSync(asked, JSON.stringify({ '版': '1', '聞いた組': [...previous, ...groups.map((g, i) => ({ '組の番号': first + i, '仮の番号': g.map((m) => m['仮の番号']) }))] }, null, 2) + '\n');
checkFileShape('聞いた組の一覧', asked);
process.stdout.write(JSON.stringify({ '聞き方': mode, '件数': n, '質問の文の一覧': questions }) + '\n');
