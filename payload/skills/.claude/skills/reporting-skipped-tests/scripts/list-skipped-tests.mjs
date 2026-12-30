#!/usr/bin/env node
// 目的: フォルダの下の Node のテストをすべて流し、飛ばされたテストを理由ごとにまとめて、件数と不合格のテストと一緒に、報告の形で標準出力に出す
// 引数: "<テストのあるフォルダのパス>"
// 読むもの: 環境変数 SKIPPED_TESTS_LIMIT_MS(全体の時間の上限のミリ秒。なければ 9 分)、テストのあるフォルダの下の、名前が .test.mjs、.test.js、.test.cjs で終わるファイル(node_modules と、名前が . で始まるフォルダと、リンクの先を除く)
// 書くもの: なし(流したテストが書くファイルは、テストの中身による)
// 終了コード: 0 は報告を出した(不合格と飛ばしがあっても 0)。2 は引数の誤り。5 はフォルダを読めないか、テストのファイルがない。6 は全体の時間の上限までに終わらない
import fs from 'node:fs';
import path from 'node:path';
import { run } from 'node:test';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

// コマンドを実行するツールの上限(10 分)で打ち切られると理由を出せないので、その前の 9 分で自分から止まる。環境変数は、短い上限でテストするために読む
const LIMIT = Number(process.env.SKIPPED_TESTS_LIMIT_MS) || 540000;

const [folder, ...extra] = process.argv.slice(2);
if (!folder || extra.length) stop(2, '引数の形が違う。', 'node "<SKILL.md があるフォルダ>/scripts/list-skipped-tests.mjs" "<テストのあるフォルダのパス>" の形で実行する。');

function testFiles(dir) {
  // 読む順は OS で違うので、どの OS でも同じ順になるように、名前の順に並べる
  return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' || e.name.startsWith('.') ? [] : testFiles(full);
    // 1 文字の省ける部分で、.test.js、.test.mjs、.test.cjs の 3 つの終わり方をまとめて見る
    return e.isFile() && /\.test\.[mc]?js$/.test(e.name) ? [full] : [];
  });
}

// リンクで置かれたフォルダでも、テストのファイルと同じパスで比べられるように、リンクを解く
let root;
let files;
try {
  root = fs.realpathSync(folder);
  files = testFiles(root);
} catch (e) {
  stop(5, `${folder} を読めない(${e.code})。`, 'フォルダのパスと権限を確かめてから、もう一度実行する。');
}
if (files.length === 0) stop(5, `${folder} の下に、名前が .test.mjs、.test.js、.test.cjs で終わるファイルがない。`, 'テストのあるフォルダのパスを確かめてから、もう一度実行する。');

// ほかのテストの中から実行されたときも、テストを流せるようにする
delete process.env.NODE_TEST_CONTEXT;

// Windows の区切りでも同じ報告になるように、区切りを / にそろえる
const show = (file) => path.relative(root, file).split(path.sep).join('/');
// node:test を使わないファイルと、読み込みで止まったファイルは、ファイルそのものが 1 件のテストになり、名前がファイルのパスになる
const place = (d) => (files.includes(d.name) ? `${show(d.name)} の全体` : `${show(d.file)} の「${oneLine(d.name)}」`);
// 名前か理由に改行があっても、報告の 1 行に収まるように、続く空白と改行を 1 つの空白にする
const oneLine = (s) => String(s).replace(/\s+/g, ' ').trim();
const count = { 合格: 0, 飛ばし: 0, 不合格: 0 };
const skipped = new Map();
const failed = [];

const limit = new AbortController();
const stream = run({ files, concurrency: true, signal: limit.signal });
const timer = setTimeout(() => {
  // 先に、流しているテストの処理を止める。すぐに終わると、その処理が残る
  limit.abort();
  setTimeout(() => stop(6, `${folder} の下のテストが、${LIMIT / 1000} 秒までに終わらない。`, '下のフォルダを 1 つずつ指定して、もう一度実行する。'), 500);
}, LIMIT);
stream.on('test:pass', (d) => {
  if (d.skip === undefined || d.skip === false) {
    // まとまり(describe)は、中のテストだけを数える
    if (d.details?.type !== 'suite') count.合格 += 1;
    return;
  }
  count.飛ばし += 1;
  const reason = typeof d.skip === 'string' && d.skip.trim() ? oneLine(d.skip) : '理由が書かれていない';
  skipped.set(reason, [...(skipped.get(reason) ?? []), place(d)]);
});
stream.on('test:fail', (d) => {
  // 中のテストの不合格で不合格になった親は、中のテストだけを数える
  if (d.details?.error?.failureType === 'subtestsFailed') return;
  count.不合格 += 1;
  failed.push(place(d));
});
for await (const _ of stream);
// 上限で止めたときは、途中までの件数を報告にせず、上の stop が終わらせるのを待つ
if (limit.signal.aborted) await new Promise(() => {});
clearTimeout(timer);

// ファイルを同時に流すので、流すたびに並びが変わらないように、名前の順にそろえる
const lines = ['飛ばされたテストの報告', `- 調べたフォルダ: ${folder}`, `- テストのファイル: ${files.length} 個`, `- 合格: ${count.合格} 件`, `- 飛ばし: ${count.飛ばし} 件`, `- 不合格: ${count.不合格} 件`];
for (const [reason, places] of [...skipped].sort(([a, x], [b, y]) => y.length - x.length || (a < b ? -1 : 1))) {
  lines.push(`- 飛ばした理由「${reason}」: ${places.length} 件`, ...places.sort().map((p) => `  - ${p}`));
}
if (failed.length) lines.push('- 不合格のテスト:', ...failed.sort().map((p) => `  - ${p}`));
console.log(lines.join('\n'));
