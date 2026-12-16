#!/usr/bin/env node
// 目的: decide-input.mjs が、依頼の文面のフォルダ、git の最上位のフォルダ、作業フォルダの順にプロジェクトのフォルダを決め、結果のフォルダの名前を日時から作ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の decide-input.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFixture } from '../make-sample.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (name, ...a) => spawnSync(process.execPath, [path.join(HERE, '..', name), ...a], { encoding: 'utf8' });
let n = 0;
const fixture = () => writeFixture(path.join(tmp, 'p' + (++n)));

test('依頼の文面にあるフォルダを、プロジェクトのフォルダにする', () => {
  const p = fixture();
  const r = run('decide-input.mjs', tmp, `画面の見た目の現状を調べて。${p} です。`, '2026-01-15T09:05');
  assert.equal(r.status, 0);
  const j = JSON.parse(r.stdout);
  assert.equal(j.プロジェクトのフォルダ, p);
  assert.equal(j.結果のフォルダ, `${p}/design-inventory-results/2026-01-15-0905`);
  assert.equal(j.開始日時, '2026-01-15T09:05');
});

test('依頼の文面にフォルダがないときは、git の最上位のフォルダにする', () => {
  const p = fixture();
  assert.equal(spawnSync('git', ['init', '-q', p]).status, 0);
  fs.mkdirSync(path.join(p, 'sub'));
  const r = run('decide-input.mjs', path.join(p, 'sub'), '画面の色を洗い出して', '2026-01-15T09:05');
  assert.equal(r.status, 0);
  assert.equal(fs.realpathSync(JSON.parse(r.stdout).プロジェクトのフォルダ), fs.realpathSync(p));
});

test('git の外では、作業フォルダにする', () => {
  const d = path.join(tmp, 'nogit');
  fs.mkdirSync(d);
  const r = run('decide-input.mjs', d, '作って', '2026-01-15T09:05');
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).プロジェクトのフォルダ, d);
});

test('引数が足りないときは、終了コード 2 と標準エラーの 2 行', () => {
  const r = run('decide-input.mjs', tmp);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});

test('依頼の文面から、部品の仕組みのタグの名前を読み取る', () => {
  const p = fixture();
  const r = run('decide-input.mjs', tmp, `${p} の画面の見た目を調べて。部品の仕組みのタグは \`ui_button\` と ui_input と <ui_card> です。`, '2026-01-15T09:05');
  assert.deepEqual([...JSON.parse(r.stdout).部品の仕組みのタグ].sort(), ['ui_button', 'ui_card', 'ui_input']);
  assert.equal(JSON.parse(r.stdout).開発標準の文書, null);
});

test('依頼の文面にタグも文書もないときは、タグが 0 件で、文書が null', () => {
  const j = JSON.parse(run('decide-input.mjs', tmp, `${fixture()} の画面の見た目を調べて。全体は design-inventory の形で。`, '2026-01-15T09:05').stdout);
  assert.deepEqual(j.部品の仕組みのタグ, []);
  assert.equal(j.開発標準の文書, null);
});

test('開発標準の文書のパスを、実在するときは絶対パスで、ないときは書かれたままで読み取る', () => {
  const p = fixture();
  fs.writeFileSync(path.join(p, 'docs', 'std.md'), '独自タグ: `ui_card`\n');
  assert.equal(JSON.parse(run('decide-input.mjs', tmp, `${p} の画面を調べて。開発標準は docs/std.md にある。`, '2026-01-15T09:05').stdout).開発標準の文書, `${p}/docs/std.md`);
  assert.equal(JSON.parse(run('decide-input.mjs', tmp, `${p} の画面を調べて。開発標準は docs/ない.md にある。`, '2026-01-15T09:05').stdout).開発標準の文書, 'docs/ない.md');
  assert.equal(JSON.parse(run('decide-input.mjs', tmp, `${p} の画面を調べて。docs/std.md も見て。`, '2026-01-15T09:05').stdout).開発標準の文書, null);
});
