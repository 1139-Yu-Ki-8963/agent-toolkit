#!/usr/bin/env node
// 目的: append-skip-list.mjs が、直さないと決めた箇所の一覧の JSON の配列に、まだない件だけを末尾に追加し(前の件を残し、ファイルと引用と規則が同じ件は追加せず、引用の空白の並びは 1 つにそろえて比べる)、一覧がないときは配列を新しく作り、追加する件が 0 件のときは書かず、配列でない一覧は 1、呼び出しの誤りは 2 で、1 と 2 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の append-skip-list.mjs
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
const make = (rows, existing) => {
  const d = fs.mkdtempSync(path.join(tmp, 'case-'));
  const project = path.join(d, 'my-app');
  fs.mkdirSync(project);
  const work = path.join(d, 'work');
  fs.mkdirSync(work);
  fs.writeFileSync(path.join(work, '直しの案.json'), JSON.stringify({ folder: '/r', project, files: [], unresolved: [], skip: rows.map((r) => r.number), no_recommended: [], skip_rows: rows }));
  const list = path.join(project, 'ui-check-results', '直さないと決めた箇所の一覧.json');
  if (existing !== undefined) { fs.mkdirSync(path.dirname(list)); fs.writeFileSync(list, typeof existing === 'string' ? existing : JSON.stringify(existing)); }
  return { work, list };
};
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
const row = (number, quote, rule = 'Accessibility-03') => ({ number, file: 'sample.html', line: 42, quote, rule, reason: '独自の表示を持つため' });
const item = (r) => ({ 指摘の番号: r.number, ファイル: r.file, 行: r.line, 引用: r.quote, 規則: r.rule, 理由: r.reason });

test('一覧がないときは、配列を新しく作り、skip_rows の件を順に入れる', () => {
  const rows = [row(4, 'a | b'), row(5, 'x')];
  const c = make(rows);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), `書いた: ${c.list}`);
  assert.deepEqual(JSON.parse(fs.readFileSync(c.list, 'utf8')), rows.map(item));
});

test('既にある一覧は、前の件を残して、末尾に追加する', () => {
  const old = [{ 指摘の番号: 1, ファイル: 'old.css', 行: 3, 引用: 'old', 規則: 'Colors-01', 理由: '旧い理由' }];
  const c = make([row(4, 'outline: none;')], old);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(c.list, 'utf8')), [...old, item(row(4, 'outline: none;'))]);
});

test('ファイルと引用と規則が同じ件は追加せず、規則が違う件は追加する。引用の空白の並びは 1 つにそろえて比べる', () => {
  const old = [item(row(1, 'outline:  none;\n  border: 0;'))];
  const c = make([row(7, 'outline: none; border: 0;'), row(7, 'outline: none; border: 0;', 'Layout-30')], old);
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(c.list, 'utf8')), [...old, item(row(7, 'outline: none; border: 0;', 'Layout-30'))]);
});

test('追加する件が 0 件のときは書かない', () => {
  const old = [item(row(1, 'x'))];
  const c = make([row(5, 'x')], old);
  const before = fs.readFileSync(c.list, 'utf8');
  const r = run(c.work);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '書かなかった: 追加する件が 0 件');
  assert.equal(fs.readFileSync(c.list, 'utf8'), before);
  const c2 = make([]);
  assert.equal(run(c2.work).stdout.trim(), '書かなかった: 追加する件が 0 件');
  assert.equal(fs.existsSync(c2.list), false);
});

test('JSON の配列でない一覧と、JSON として読めない一覧は 1', () => {
  for (const bad of [{ a: 1 }, '| 引用 | 規則の観点 | 理由 |\n']) {
    const c = make([row(4, 'x')], bad);
    const r = run(c.work);
    assert.equal(r.status, 1);
    twoLines(r);
  }
});

test('引数の誤りと、読めない直しの案は 2', () => {
  const r = run();
  assert.equal(r.status, 2);
  twoLines(r);
  const r2 = run(path.join(tmp, 'none'));
  assert.equal(r2.status, 2);
  twoLines(r2);
});
