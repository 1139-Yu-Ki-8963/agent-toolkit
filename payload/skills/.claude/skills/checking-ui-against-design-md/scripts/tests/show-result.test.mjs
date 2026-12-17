#!/usr/bin/env node
// 目的: show-result.mjs が、最初の照合の指摘が 1 件以上のとき、0 件のとき、調べ直しのときの調べ終わりの文を、一覧の JSON と一覧の Markdown と突き合わせた結果から出すことと、確定した入力がないときに終了コード 2 と標準エラーの 2 行で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-result.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-result.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-result-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
let n = 0;
const make = (input, files) => {
  const root = path.join(base, `c${++n}`);
  const tmp = path.join(root, 'tmp');
  fs.mkdirSync(tmp, { recursive: true });
  const res = path.join(root, 'r');
  fs.mkdirSync(path.join(res, '調べ直し-2'), { recursive: true });
  fs.writeFileSync(path.join(tmp, '確定した入力.json'), JSON.stringify({ 結果のフォルダ: res, 書く先のフォルダ: path.join(res, '調べ直し-2'), ...input }));
  for (const [p, v] of Object.entries(files)) fs.writeFileSync(path.join(p.startsWith('tmp/') ? root : res, p), typeof v === 'string' ? v : JSON.stringify(v));
  return { tmp, res };
};
const MD = '# 指摘の一覧\n\n## 決めてもらうこと\n\n**2. 文字の色**\n- 案 1: `color: var(--text);`\n- 案 2: `color: #1A1A1C;`\n- 勧める案と理由: 案 1。(a) 定義のある CSS の変数だけを使う。\n\n## 画面で確かめていない規則\n\n- Motion-01: 動き\n\n## 直し方の案を出せなかった箇所\n\nなし\n\n## DESIGN.md の形に合わない点\n\n- ## Do\'s and Don\'ts の節がある\n';

test('最初の照合で指摘が 1 件以上のときは、重さごとの行と決めてもらうことと件数を出す', () => {
  const c = make({ 調べ直しか: '最初の照合' }, { '指摘の一覧.json': [{ number: 1, weight: '直す', file: 'a.css', line: 3, problem: 'p1' }, { number: 2, weight: 'できれば直す', file: 'b.css', line: 5, problem: 'p2' }], '指摘の一覧.md': MD });
  const r = run(c.tmp);
  assert.equal(r.status, 0, r.stderr);
  const l = r.stdout.trim().split('\n');
  assert.equal(l[0], `調べ終わりました。指摘は 2 件です。一覧のファイル: ${path.join(c.res, '指摘の一覧.html')}`);
  assert.deepEqual(l.slice(1, 6), ['直す(1 件)', '1. a.css:3 p1', 'できれば直す(1 件)', '2. b.css:5 p2', '決めてもらうこと']);
  assert.equal(l[6], '2. 案 1: `color: var(--text);`。案 2: `color: #1A1A1C;`。おすすめ: 案 1((a) 定義のある CSS の変数だけを使う。)');
  assert.deepEqual(l.slice(7, 11), ['画面で確かめていない規則: 1 件', '直し方の案を出せなかった箇所: 0 件', 'DESIGN.md の形に合わない点: 1 件', '直すときは、指摘の一覧の HTML の「直す指摘を選ぶ」で選び、「選んだ結果を保存」で同じフォルダに保存してから「直して」と頼むか、「全部直して」「1、3 を直して。9 は案 2」「4 は直さない(理由)」のように書いてください。']);
});

test('最初の照合で指摘が 0 件のときは、3 行だけを出す', () => {
  const c = make({ 調べ直しか: '最初の照合' }, { '指摘の一覧.json': [], '指摘の一覧.md': MD });
  const l = run(c.tmp).stdout.trim().split('\n');
  assert.equal(l.length, 3);
  assert.match(l[0], /^調べ終わりました。範囲の中に、DESIGN.md の規則に合わない箇所はありませんでした。一覧のファイル: /);
});

test('調べ直しのときは、突き合わせた結果の番号と新しく出た指摘と残りの件数を出す', () => {
  const c = make({ 調べ直しか: '調べ直し' }, { '調べ直し-2/調べ直しの結果.json': [], '調べ直し-2/調べ直しの結果.md': MD, 'tmp/突き合わせた結果.json': { fixed: [{ number: 1 }, { number: 3 }], out_of_range: [], not_fix: [{ number: 4 }], not_fix_other_rule: [{ number: 6 }], rule_removed: [], remaining: [{ number: 2 }], new: [{ number: 5, file: 'a.css', line: 9, problem: 'p5' }] } });
  const r = run(c.tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `調べ直しました。結果の HTML: ${path.join(c.res, '調べ直し-2', '調べ直しの結果.html')}\n直った: 1、3\n直ったに入れなかった: 範囲の外 なし、直さないと決めた 4、規則が消えた なし\n直さないと決めた箇所への、別の決まりの指摘: 6\n新しく出た(直しで書き換えた行): なし\n新しく出た(書き換えていない行): 5. a.css:9 p5\n残り: 2 件\n続けて直すときは、調べ直しの結果の HTML の「直す指摘を選ぶ」で選んで保存してから「直して」と頼むか、番号を書いてください。\n`);
});

test('新しく出た指摘は、fixed_line が true のものと false のものを 2 つの行に分け、書き換えた行を先に出す', () => {
  const c = make({ 調べ直しか: '調べ直し' }, { '調べ直し-2/調べ直しの結果.json': [], '調べ直し-2/調べ直しの結果.md': MD, 'tmp/突き合わせた結果.json': { fixed: [], out_of_range: [], not_fix: [], rule_removed: [], remaining: [], new: [{ number: 5, file: 'a.css', line: 9, problem: 'p5', fixed_line: false }, { number: 6, file: 'b.css', line: 3, problem: 'p6', fixed_line: true }] } });
  const r = run(c.tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes('新しく出た(直しで書き換えた行): 6. b.css:3 p6\n新しく出た(書き換えていない行): 5. a.css:9 p5\n残り: 2 件'), r.stdout);
});

test('分かれた指摘とまとめた指摘は、前の回の番号との対応を出す', () => {
  const c = make({ 調べ直しか: '調べ直し' }, { '調べ直し-2/調べ直しの結果.json': [], '調べ直し-2/調べ直しの結果.md': MD, 'tmp/突き合わせた結果.json': { fixed: [], out_of_range: [], not_fix: [], rule_removed: [], remaining: [{ number: 1, previous_numbers: [2] }, { number: 5, split_from: 1 }], new: [] } });
  const r = run(c.tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes('まとめた: 1 に前の回の 2\n分かれた: 5 は前の回の 1 から\n残り: 2 件'), r.stdout);
});

test('確定した入力がないときは 2、一覧を読めないときは 1 で、標準エラーに 2 行', () => {
  let r = run(path.join(base, 'ない'));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  const c = make({ 調べ直しか: '最初の照合' }, {});
  r = run(c.tmp);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});
