#!/usr/bin/env node
// 目的: append-skip-list.mjs が、exists が false の行だけを、既にある一覧の表の末尾に追加するか、一覧がないときはリファレンスの雛形に行を入れたファイルを作り、引用の縦棒を \| にしてバッククォートで囲み、追加する行が 0 件のときは書かず、表のない一覧は 1、呼び出しの誤りは 2 で、1 と 2 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の append-skip-list.mjs と、2 つ上の references/直し方の決まりと書く形.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'append-skip-list.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'append-skip-list-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const VIEW = 'Accessibility-03: フォーカスを受ける部品は、フォーカスの表示を持つ';
const make = (rows, existing) => {
  const d = fs.mkdtempSync(path.join(tmp, 'case-'));
  const project = path.join(d, 'my-app');
  fs.mkdirSync(project);
  const work = path.join(d, 'work');
  fs.mkdirSync(work);
  fs.writeFileSync(path.join(work, '直しの案.json'), JSON.stringify({ folder: '/r', project, files: [], unresolved: [], skip: rows.map((r) => r.number), no_recommended: [], skip_rows: rows }));
  const list = path.join(project, 'ui-check-results', '直さないと決めた箇所の一覧.md');
  if (existing !== undefined) { fs.mkdirSync(path.dirname(list)); fs.writeFileSync(list, existing); }
  return { work, list };
};
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
const row = (n, quote, exists) => ({ number: n, quote, viewpoint: VIEW, reason: '独自の表示を持つため', exists });

test('一覧がないときは、雛形の見出しと表の見出しに、exists が false の行を入れたファイルを作る', () => {
  const c = make([row(4, 'a | b', false), row(5, 'x', true)]);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), `書いた: ${c.list}`);
  assert.equal(fs.readFileSync(c.list, 'utf8'), `# 直さないと決めた箇所の一覧\n\n| 引用 | 規則の観点 | 理由 |\n|---|---|---|\n| \`a \\| b\` | ${VIEW} | 独自の表示を持つため |\n`);
});

test('既にある一覧は、表の末尾に追加し、表のあとの文を残す', () => {
  const c = make([row(4, 'outline: none;', false)], `# 直さないと決めた箇所の一覧\n\n| 引用 | 規則の観点 | 理由 |\n|---|---|---|\n| \`old\` | 旧い観点 | 旧い理由 |\n\nメモ\n`);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(c.list, 'utf8'), `# 直さないと決めた箇所の一覧\n\n| 引用 | 規則の観点 | 理由 |\n|---|---|---|\n| \`old\` | 旧い観点 | 旧い理由 |\n| \`outline: none;\` | ${VIEW} | 独自の表示を持つため |\n\nメモ\n`);
});

test('追加する行が 0 件のときは書かない', () => {
  const c = make([row(5, 'x', true)]);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '書かなかった: 追加する行が 0 件');
  assert.equal(fs.existsSync(c.list), false);
});

test('列「引用」「規則の観点」「理由」の表を持たない一覧は 1', () => {
  const c = make([row(4, 'x', false)], '# 直さないと決めた箇所の一覧\n');
  const r = run(c.work);
  assert.equal(r.status, 1);
  twoLines(r);
});

test('引数の誤りと、読めない直しの案は 2', () => {
  const r = run();
  assert.equal(r.status, 2);
  twoLines(r);
  const r2 = run(path.join(tmp, 'none'));
  assert.equal(r2.status, 2);
  twoLines(r2);
});

test('複数行の引用と観点と理由は、改行を 1 つの空白にして、表の 1 行に書く', () => {
  const { work, list } = make([{ number: 4, quote: 'outline: none;\n  border: 0;', viewpoint: `${VIEW}\nただし例外あり`, reason: '独自の表示を持つ。\r\nbox-shadow で足りる', exists: false }]);
  const r = run(work);
  assert.equal(r.status, 0, r.stderr);
  const row = fs.readFileSync(list, 'utf8').split('\n').find((l) => l.startsWith('| `outline'));
  assert.equal(row, `| \`outline: none;   border: 0;\` | ${VIEW} ただし例外あり | 独自の表示を持つ。 box-shadow で足りる |`);
});
