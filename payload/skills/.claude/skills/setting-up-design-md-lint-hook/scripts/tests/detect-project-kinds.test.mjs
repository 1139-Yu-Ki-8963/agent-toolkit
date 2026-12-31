#!/usr/bin/env node
// 目的: 決まり/detect-project-kinds.sql が、拡張子と package.json から種類と Tailwind の版を決めることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/決まり/detect-project-kinds.sql、../共通/scripts/shared/書き出す.mjs
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');
const call = (d, out) => spawnSync(process.execPath, [SCRIPT, '決まり/detect-project-kinds.sql', `プロジェクト:=${d}`, `出力:=${out}`], { encoding: 'utf8' });
const detect = (d) => {
  const r = call(d, path.join(d, 'o.json'));
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(fs.readFileSync(path.join(d, 'o.json'), 'utf8'));
};
const mk = (files, pkg) => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'dk-'));
  for (const [n, b] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, n)), { recursive: true }); fs.writeFileSync(path.join(d, n), b); }
  if (pkg) fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify(pkg));
  return d;
};

test('種類の件数を数え、node_modules の下を数えない', { skip: AJV_SKIP }, (t) => {
  const d = mk({ 'a.css': '', 'b.scss': '', 'c.html': '', 'node_modules/x/y.css': '', 'DESIGN.md': '' });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const r = detect(d);
  assert.deepEqual(r.種類.map((k) => `${k.名前}:${k.件数}`), ['css:1', 'html:1', 'scss:1']);
});

test('Tailwind v4 と entry の CSS を決める', { skip: AJV_SKIP }, (t) => {
  const d = mk({ 'src/app.css': '@import "tailwindcss";', 'src/a.tsx': '', 'DESIGN.md': '' }, { devDependencies: { tailwindcss: '^4.1.0' } });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const r = detect(d);
  assert.equal(r.tailwind.版, '4');
  assert.equal(r.tailwind.entryのCSS, 'src/app.css');
  assert.deepEqual(r.対応外, []);
});

test('Tailwind がない TSX は対応外に出す', { skip: AJV_SKIP }, (t) => {
  const d = mk({ 'a.tsx': '', 'DESIGN.md': '' }, { dependencies: { react: '18.0.0' } });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const r = detect(d);
  assert.equal(r.対応外[0].種類, 'jsx-tsx');
});

test('DESIGN.md がないとき、終了コード 1 と理由を標準エラーに出す', { skip: AJV_SKIP }, (t) => {
  const d = mk({ 'a.css': '' });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const r = call(d, path.join(d, 'o.json'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: /);
  assert.match(r.stderr, /ユーザーが次にすること: /);
});

test('package.json が JSON でないとき、終了コード 1 で、ファイルの名前を持つ中止の 2 行を出す', { skip: AJV_SKIP }, (t) => {
  const d = mk({ 'a.css': '', 'DESIGN.md': '', 'package.json': '{ 壊れた' });
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const r = call(d, path.join(d, 'o.json'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*package\.json を JSON として読めない.*\nユーザーが次にすること: .+\n$/);
});
