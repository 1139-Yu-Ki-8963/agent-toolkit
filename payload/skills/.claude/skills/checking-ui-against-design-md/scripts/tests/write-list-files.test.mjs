#!/usr/bin/env node
// 目的: write-list-files.mjs が、一覧の中身.md を書く先のフォルダに写し(最初の照合は 指摘の一覧.md、調べ直しは 調べ直しの結果.md)、同じフォルダに HTML を書き、「書いた: <パス>」の行を Markdown、HTML の順に出して終了コード 0 になることと、一覧の中身.md がないときと引数がないときは終了コード 2 と標準エラーの 2 行になることを確かめる(例の値は架空)
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-list-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-list-files.mjs');
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-list-files-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const TWO = /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/;
let n = 0;
const make = ({ recheck, md = '# 一覧\n\n## 照合の入力\n\n- 範囲: src/\n' }) => {
  const root = path.join(base, `c${++n}`);
  const tmp = path.join(root, 'tmp');
  const out = recheck ? path.join(root, '調べ直し-2') : root;
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  const w = (dir, name, v) => fs.writeFileSync(path.join(dir, name), typeof v === 'string' ? v : JSON.stringify(v));
  w(tmp, '確定した入力.json', { 調べ直しか: recheck ? '調べ直し' : '最初の照合', 調べ直しの回: recheck ? 2 : null, 'DESIGN.md のパス': '/work/app/DESIGN.md', 'DESIGN.md の版': 'abc', 調べる範囲: 'src/', 入口のファイルか: '入口のファイルでない', '画面の URL の一覧': [], プロジェクトのフォルダ: '/work/app', 結果のフォルダ: root, 書く先のフォルダ: out, 直した画面のファイルの一覧: [], '前の回の一覧の json': 'x' });
  w(tmp, '画面のファイルと当てる節の組.json', []);
  w(tmp, 'DESIGN.mdの規則の一覧.json', { rules: [], tokens: {}, mismatches: [] });
  w(tmp, '外した指摘.json', []);
  w(tmp, '勧める案.json', []);
  if (recheck) w(tmp, '突き合わせた結果.json', { fixed: [], out_of_range: [], not_fix: [], rule_removed: [], remaining: [], new: [] });
  w(out, recheck ? '調べ直しの結果.json' : '指摘の一覧.json', []);
  if (md !== null) w(tmp, '一覧の中身.md', md);
  return { tmp, out };
};

test('最初の照合は、指摘の一覧.md と指摘の一覧.html を書き、書いた行を Markdown、HTML の順に出す', () => {
  const c = make({ recheck: false });
  const r = run(c.tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n'), [`書いた: ${c.out}/指摘の一覧.md`, `書いた: ${c.out}/指摘の一覧.html`]);
  assert.equal(fs.readFileSync(path.join(c.out, '指摘の一覧.md'), 'utf8'), fs.readFileSync(path.join(c.tmp, '一覧の中身.md'), 'utf8'));
  assert.ok(fs.readFileSync(path.join(c.out, '指摘の一覧.html'), 'utf8').startsWith('<!doctype html>'));
});

test('調べ直しは、調べ直しの結果.md と調べ直しの結果.html を書く', () => {
  const c = make({ recheck: true });
  const r = run(c.tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n'), [`書いた: ${c.out}/調べ直しの結果.md`, `書いた: ${c.out}/調べ直しの結果.html`]);
});

test('一覧の中身.md がないときと引数がないときは、終了コード 2 と標準エラーの 2 行', () => {
  let r = run(make({ recheck: false, md: null }).tmp);
  assert.equal(r.status, 2);
  assert.match(r.stderr, TWO);
  r = run();
  assert.equal(r.status, 2);
  assert.match(r.stderr, TWO);
});
