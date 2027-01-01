#!/usr/bin/env node
// 目的: resolve-real-path.mjs が、シンボリックリンクのパスを実体のパスにして 0 で終わるかと、--skill-folder でリンクのままの絶対パスと実体のパスの 2 行を出すかと、ないパスと SKILL.md のないフォルダで 1、引数がないときに 2 で終わるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'resolve-real-path.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'resolve-real-path-')));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
try {
  fs.mkdirSync(path.join(tmp, 'output', 'x'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'output', 'x', 'SKILL.md'), '# x\n');
  fs.mkdirSync(path.join(tmp, 'empty'));
  fs.symlinkSync(path.join(tmp, 'output', 'x'), path.join(tmp, 'link'));
  const r = run(path.join(tmp, 'link', 'SKILL.md'));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${path.join(tmp, 'output', 'x', 'SKILL.md')}\n`);
  const f = run(path.join(tmp, 'link'), '--skill-folder');
  assert.equal(f.status, 0, f.stderr);
  assert.equal(f.stdout, `${path.join(tmp, 'link')}\n${path.join(tmp, 'output', 'x')}\n`, '--skill-folder では、リンクのままの絶対パスと実体のパスの 2 行');
  const missing = run(path.join(tmp, 'ない', 'SKILL.md'));
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /^理由: .* を実体のパスに解決できない。\nユーザーが次にすること: /);
  const noSkill = run(path.join(tmp, 'empty'), '--skill-folder');
  assert.equal(noSkill.status, 1, 'SKILL.md のないフォルダは 1');
  assert.match(noSkill.stderr, /^理由: .*\/SKILL.md がない。\nユーザーが次にすること: /);
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('resolve-real-path.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
