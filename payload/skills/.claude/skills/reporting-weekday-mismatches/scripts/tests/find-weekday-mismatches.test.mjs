#!/usr/bin/env node
// 目的: find-weekday-mismatches.mjs が、日付と曜日の書き方ごとに食い違いを見つけ、合う日付を出さず、年のない日付の年を決め、文書を変えず、samples/ の見本と同じ報告を出し、誤った引数で決まった終了コードになるかを確かめる
// 引数: なし
// 読むもの: scripts/find-weekday-mismatches.mjs、samples/食い違いの報告.txt、samples/食い違いの報告 0 件.txt
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'find-weekday-mismatches.mjs');
const sample = (name) => fs.readFileSync(path.join(here, '..', '..', 'samples', name), 'utf8');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-weekday-mismatches-'));
const run = (args, env = {}) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
let count = 0;
const make = (files) => {
  count += 1;
  const dir = path.join(tmp, `f${count}`);
  fs.mkdirSync(dir);
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
};
const read = (files) => {
  const r = run([make(files)]);
  assert.equal(r.status, 0, r.stderr);
  // 食い違いの行にある数を件数と読まないように、行の頭の項目の名前から行の終わりまでが決まった形の行だけを見る
  const number = (name) => Number(r.stdout.match(new RegExp(`^- ${name}: (\\d+) 件$`, 'm'))[1]);
  return {
    text: r.stdout,
    documents: number('調べた文書'), dates: number('曜日の付いた日付'), wrong: number('食い違い'), noYear: number('年が決まらない日付'), unread: number('読めない文書'),
    // 報告の行から値だけを取り出すために、行の頭の項目の名前と、行の終わりの記号を除いた部分を取る
    facts: [...r.stdout.matchAll(/^- 暦: (.+)$/gm)].map((m) => m[1]),
    quotes: [...r.stdout.matchAll(/^- 書かれた文字: 「(.+)」$/gm)].map((m) => m[1]),
    places: [...r.stdout.matchAll(/^- 場所: (.+)$/gm)].map((m) => m[1]),
  };
};
const doc = (text) => read({ 'a.md': text });
const ok = (text, dates = 1) => { const r = doc(text); assert.deepEqual([r.dates, r.wrong, r.noYear], [dates, 0, 0], text); };
const ng = (text, fact) => { const r = doc(text); assert.deepEqual([r.dates, r.facts], [1, [fact]], text); return r; };

try {
  // 見本と同じ報告になり、文書を変えない
  const demo = {
    '予定.md': '# 2026年12月の予定\n\n- 12月28日(月) 大掃除\n- 12月30日(火) 納会\n- 1月4日(月) 仕事始め\n',
    '議事録/定例.md': '開催日: 2026/12/24(木)\n次回: 2027年2月29日(月)\n',
    'メモ.txt': '集合は 8/10(月) の朝\n',
    // Shift_JIS で保存した文書(UTF-8 として読めない)
    '古い案内.txt': Buffer.from([0x93, 0xfa, 0x97, 0x6a]),
  };
  const dir = make(demo);
  const first = run([dir]);
  assert.equal(first.stdout, sample('食い違いの報告.txt'), '見本と 1 字も違わない');
  assert.equal(run([dir]).stdout, first.stdout, '同じ文書なら同じ報告になる');
  for (const [name, text] of Object.entries(demo)) assert.ok(fs.readFileSync(path.join(dir, name)).equals(Buffer.from(text)), '中身が変わらない');
  assert.deepEqual(fs.readdirSync(dir, { recursive: true }).sort(), ['予定.md', '議事録', path.join('議事録', '定例.md'), 'メモ.txt', '古い案内.txt'].sort(), '名前が変わらない');
  assert.equal(run([make({ '予定.md': '2026年12月30日(水) 納会\n' })]).stdout, sample('食い違いの報告 0 件.txt'), '0 件の見本と 1 字も違わない');

  // 書き方ごとに、合う曜日を出さず、違う曜日を出す(2026 年 12 月 30 日は水曜日)
  const forms = [
    (w) => `2026年12月30日(${w})`, (w) => `2026年12月30日（${w}）`, (w) => `２０２６年１２月３０日（${w}）`, (w) => `2026/12/30(${w})`, (w) => `2026-12-30 (${w})`, (w) => `2026.12.30 [${w}]`,
    (w) => `2026年12月30日 ${w}曜日`, (w) => `2026年12月30日の${w}曜`, (w) => `2026年12月30日(${w}曜日)`, (w) => `2026年12月30日(${w}・祝)`, (w) => `2026年12月30日(${w}祝)`, (w) => `2026年12月30日(祝・${w})`,
    (w) => `2026年12月30日(${w} 18:00)`, (w) => `令和8年12月30日(${w})`, (w) => `2026年 12月 30日【${w}】`,
  ];
  for (const form of forms) {
    ok(form('水'));
    assert.equal(ng(form('火'), '2026年12月30日は、水曜日').quotes[0], form('火'), '引用が元の文字と同じ');
  }
  for (const w of ['(Wed)', '(wed.)', '(Wednesday)', ' Wed', ' Wednesday']) ok(`2026-12-30${w}`);
  for (const w of ['(Tue)', '(TUE)', '(Tues)', ' Tuesday']) ng(`2026-12-30${w}`, '2026年12月30日は、水曜日');
  ok('平成31年4月30日(火)');
  ok('令和元年5月1日(水)');
  ok('昭和64年1月7日(土)');
  // 1 週間のすべての曜日と、うるう日
  ['月', '火', '水', '木', '金', '土', '日'].forEach((w, i) => ok(`2026年12月${21 + i}日(${w})`));
  ok('2024年2月29日(木)');
  ng('2026年2月30日(月)', '2026年2月30日は、暦にない日付');
  ng('2026年13月1日(月)', '2026年13月1日は、暦にない日付');

  // 曜日でない語と、曜日のない日付を数えない
  for (const text of ['2026年12月30日(祝日)', '2026年12月30日(休日)', '2026年12月30日(月額)', '2026年12月30日', '2026-12-30 Month', '1/2 の量', '令和8年度', '2026年12月30日(日本時間)']) {
    assert.equal(doc(text).dates, 0, text);
  }

  // 年のない日付の年
  ok('# 2026年\n12/30(水)');
  ok('2026年12月28日から\n12月30日(水)');
  ok('2026年12月30日(水)〜1月4日(月)', 2);
  ok('2027年1月4日(月)\n12月30日(水)', 2);
  ok('2026年1月10日(土)\n12月30日(水)', 2);
  ok('2026年度\n4月1日(水)\n1月8日(金)', 2);
  ok('令和8年度\n1月8日(金)');
  ok('2026年12月28日(月)\n2019年に始まった会\n12月30日(水)', 2);
  ok('# 2026年の予定\n前回 2025年3月1日(土)\n12月30日(水)', 2);
  ok('# 2026年\n12月30日(水)\n# 2027年\n6月1日(火)', 2);
  ng('# 2026年\n12/30(火)', '2026年12月30日は、水曜日');
  assert.deepEqual(doc('2026年12月30日(水)\n1月4日(火)').facts, ['2026年1月4日は、日曜日、2027年1月4日は、月曜日'], '候補の年ごとに暦を出す');
  assert.deepEqual([doc('12/30(水)\n').noYear, doc('12/30(水)\n').wrong], [1, 0], '年が決まらない日付を食い違いにしない');
  assert.equal(read({ 'a.md': '2026年', 'b.md': '12/30(水)' }).noYear, 1, 'ほかの文書の年を使わない');

  // 場所と、1 行に 2 つ以上の日付
  const two = doc('x\r\n2026年12月30日(木)と2026年12月31日(金)\r\n');
  assert.deepEqual(two.places, ['a.md の 2 行目', 'a.md の 2 行目']);
  ok('\uFEFF2026年12月30日(水)');

  // 調べる範囲
  const scope = read({ 'a.md': '2026/12/30(水)', 'b.MARKDOWN': '2026/12/30(水)', 'c/d.txt': '2026/12/30(水)', 'e.csv': '2026/12/30(火)', '.f.md': '2026/12/30(火)', '.git/g.md': '2026/12/30(火)', 'node_modules/h.md': '2026/12/30(火)' });
  assert.deepEqual([scope.documents, scope.dates, scope.wrong], [3, 3, 0]);
  const empty = read({});
  assert.deepEqual([empty.documents, empty.wrong], [0, 0]);
  const broken = read({ 'a.md': '2026/12/30(水)', 'b.md': Buffer.from([0x93, 0xfa, 0x97, 0x6a]) });
  assert.deepEqual([broken.documents, broken.unread], [1, 1]);
  assert.ok(broken.text.includes('- b.md(文字コードが UTF-8 でない)'));
  const single = run([path.join(dir, '予定.md')]);
  assert.ok(single.stdout.includes('- 場所: 予定.md の 4 行目') && single.stdout.includes('調べた文書: 1 件'), 'ファイルを 1 つ渡せる');
  assert.ok(read({ 'a.md': '```2026/12/30(火)' }).text.startsWith('```text\n'));
  if (process.platform !== 'win32') {
    const link = make({ 'a.md': '2026/12/30(水)' });
    fs.symlinkSync(path.join(link, 'a.md'), path.join(link, 'b.md'));
    assert.ok(run([link]).stdout.includes('調べた文書: 1 件'), 'シンボリックリンクを調べない');
    assert.ok(read({ 'a\nb```.md': '2026/12/30(火)' }).text.startsWith('````text\n'), '囲みの記号を長くする');
  }

  // 止まる形
  const home = make({ 'docs/a.md': '2026/12/30(水)', 'b.csv': 'x' });
  assert.equal(run([path.join('~', 'docs')], { HOME: home, USERPROFILE: home }).status, 0, '先頭の ~ をホームのフォルダに置き換える');
  for (const [args, code] of [[[], 2], [[''], 2], [['a', 'b'], 2], [[path.join(tmp, 'ない')], 5], [[path.join(home, 'b.csv')], 5]]) {
    const r = run(args);
    assert.equal(r.status, code, args.join(' '));
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/, '理由と、ユーザーが次にすることの 2 行を出す');
    assert.equal(r.stdout, '', '止まるときは報告を出さない');
  }
  console.log('find-weekday-mismatches.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
