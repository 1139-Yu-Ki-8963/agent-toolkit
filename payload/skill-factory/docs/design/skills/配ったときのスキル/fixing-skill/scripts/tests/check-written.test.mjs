#!/usr/bin/env node
// 目的: check-written.mjs が、書く中身か戻す中身のすべてのファイルと書く先のファイルが同じときと、中身のフォルダがないときに終了コード 0 で、1 字でも違うか書く先がないときに中止の 2 行と終了コード 1 で、引数の誤りで終了コード 2 で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-written.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-written.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const setup = (folder, files, skillFiles) => {
  const root = path.join(tmp, `c${++n}`);
  const skill = path.join(root, 'skill');
  const w = path.join(root, 'w');
  for (const [f, t] of Object.entries(skillFiles)) { fs.mkdirSync(path.dirname(path.join(skill, f)), { recursive: true }); fs.writeFileSync(path.join(skill, f), t); }
  for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(w, folder, f)), { recursive: true }); fs.writeFileSync(path.join(w, folder, f), t); }
  fs.mkdirSync(w, { recursive: true });
  return { skill, w };
};
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('すべて同じときと、中身のフォルダがないときは終了コード 0', () => {
  const c = setup('書く中身', { 'SKILL.md': '# A\n', 'references/決まり.md': 'B\n' }, { 'SKILL.md': '# A\n', 'references/決まり.md': 'B\n', 'その他.md': 'C\n' });
  const r = run(c.w, c.skill, '書く中身');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /同じ中身: 2 件/);
  assert.equal(run(c.w, c.skill, '戻す中身').status, 0);
});

test('1 字でも違うときと、書く先がないときは、中止の 2 行と終了コード 1', () => {
  const c = setup('戻す中身', { 'SKILL.md': '# A\n' }, { 'SKILL.md': '# A' });
  const r = run(c.w, c.skill, '戻す中身');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*skill\/SKILL.md の中身が、.*戻す中身 の同じ相対パスのファイルと違う。\nユーザーが次にすること: .*版の記録\(git など\)で元に戻してから、もう一度実行する。\n$/);
  const d = setup('書く中身', { 'ない.md': 'x\n' }, { 'SKILL.md': '# A\n' });
  assert.equal(run(d.w, d.skill, '書く中身').status, 1);
});

test('引数の誤りは終了コード 2', () => {
  assert.equal(run(tmp, tmp).status, 2);
  assert.equal(run(tmp, tmp, 'ほか').status, 2);
});
