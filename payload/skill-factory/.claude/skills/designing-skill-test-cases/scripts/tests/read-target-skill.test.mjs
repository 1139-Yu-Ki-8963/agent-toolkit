#!/usr/bin/env node
// 目的: read-target-skill.mjs が、SKILL.md と assets/合格の条件.md と assets/手順の進め方/ と references/ と scripts/ の下のファイルの一覧と版を出し、名前が . で始まるものを除くかと、SKILL.md がないときと読めないファイルがあるときに中止の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-target-skill.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-target-skill-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [path.join(here, '..', 'read-target-skill.mjs'), ...a], { encoding: 'utf8' });
const skill = (name, files) => {
  const d = path.join(tmp, name);
  for (const [p, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true });
    if (body === null) fs.mkdirSync(path.join(d, p), { recursive: true }); else fs.writeFileSync(path.join(d, p), body);
  }
  return d;
};

test('ファイルの一覧と版を出し、名前が . で始まるものを除く', () => {
  const d = skill('ok', { 'SKILL.md': 'a\n', 'references/r.md': 'b\n', 'scripts/x.mjs': 'c\n', 'scripts/tests/x.test.mjs': 'd\n', 'references/.hidden.md': 'e\n', 'assets/y.md': 'f\n' });
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.deepEqual(o['ファイルの一覧'].map((f) => path.relative(d, f)).sort(), ['SKILL.md', 'references/r.md', 'scripts/tests/x.test.mjs', 'scripts/x.mjs']);
  assert.match(o['版'], /^[0-9a-f]{12}$/);
  assert.equal(JSON.parse(run(d).stdout)['版'], o['版']);
});

test('合格の条件と手順の進め方を集め、中身が変わると版が変わる', () => {
  const files = { 'SKILL.md': 'a\n', 'assets/合格の条件.md': 'b\n', 'assets/手順の進め方/流れ.md': 'c\n', 'assets/guide/構成.md': 'd\n' };
  const d = skill('assets', files);
  const before = JSON.parse(run(d).stdout);
  assert.deepEqual(before['ファイルの一覧'].map((f) => path.relative(d, f)), ['SKILL.md', 'assets/合格の条件.md', 'assets/手順の進め方/流れ.md']);
  fs.writeFileSync(path.join(d, 'assets/合格の条件.md'), 'b2\n');
  assert.notEqual(JSON.parse(run(d).stdout)['版'], before['版']);
});

test('SKILL.md がないときは、終了コード 1 と中止の 2 行', () => {
  const r = run(skill('none', { 'references/r.md': 'b\n' }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*SKILL\.md がないか読めない。\nユーザーが次にすること: /);
});

test('名前が .md で終わるフォルダは読めないファイルとして中止する', () => {
  const r = run(skill('dir', { 'SKILL.md': 'a\n', 'references/r.md': null }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: .*references\/r\.md を読めない。/);
});

test('引数がないと終了コード 2', () => assert.equal(run().status, 2));
