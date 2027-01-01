#!/usr/bin/env node
// 目的: write-skill-files.mjs が、出力先のフォルダに書かずに、既にあるスキルのファイルがないときに書くファイルの一覧(絶対パスの組)を出して 0 で、あるときに --overwrite なしで 1 と中身が違うファイルの一覧を、--overwrite で中身が同じファイルを除いた一覧を出して 0 で、SKILL.md がないときと引数の誤りで 2 で終わるかを確かめる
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-skill-files.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-skill-files-')));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
// 出力先のフォルダの、相対パスと中身の組の一覧(ないときは null)
const snapshot = (dir) => {
  if (!fs.existsSync(dir)) return null;
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  return walk(dir).sort().map((f) => [path.relative(dir, f), fs.readFileSync(f, 'utf8')]);
};
try {
  const draft = path.join(tmp, '書く中身');
  put(path.join(draft, 'SKILL.md'), '# a\n');
  put(path.join(draft, 'references', 'r.md'), '# r\n');
  put(path.join(draft, 'scripts', 'tests', 't.test.mjs'), 'x\n');
  const out = path.join(tmp, 'skills', 'a');
  let r = run(draft, out);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(snapshot(out), null, '出力先のフォルダに書かない');
  let j = JSON.parse(r.stdout);
  assert.deepEqual(j.中身が同じファイルの一覧, []);
  assert.deepEqual(j.書くファイルの一覧, ['SKILL.md', 'references/r.md', 'scripts/tests/t.test.mjs'].map((rel) => ({ 書く先: `${out}/${rel}`, 一時フォルダの中のパス: `${draft}/${rel}` })));

  put(path.join(out, 'SKILL.md'), '# a\n');
  put(path.join(out, 'references', 'r.md'), '# r\n');
  put(path.join(out, 'scripts', 'tests', 't.test.mjs'), 'x\n');
  put(path.join(draft, 'SKILL.md'), '# a2\n');
  put(path.join(out, 'scripts', 'old.mjs'), 'old\n');
  const before = snapshot(out);
  r = run(draft, out);
  assert.equal(r.status, 1, '既にあるスキルのファイルがあり --overwrite がないときは 1');
  assert.deepEqual(JSON.parse(r.stdout).中身が違うファイルのパスの一覧.sort(), [`${out}/SKILL.md`, `${out}/scripts/old.mjs`]);
  assert.deepEqual(snapshot(out), before, '1 のときは出力先のフォルダに書かない');

  r = run(draft, out, '--overwrite');
  assert.equal(r.status, 0, r.stderr);
  j = JSON.parse(r.stdout);
  assert.deepEqual(j.書くファイルの一覧, [{ 書く先: `${out}/SKILL.md`, 一時フォルダの中のパス: `${draft}/SKILL.md` }]);
  assert.deepEqual(j.中身が同じファイルの一覧, [`${out}/references/r.md`, `${out}/scripts/tests/t.test.mjs`]);
  assert.deepEqual(snapshot(out), before, '--overwrite でも出力先のフォルダに書かない');

  const noSkill = path.join(tmp, 'SKILL.md のない書く中身');
  put(path.join(noSkill, 'references', 'r.md'), '# r\n');
  r = run(noSkill, path.join(tmp, 'skills', 'b'));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .*SKILL.md がない。\nユーザーが次にすること: /);
  assert.equal(run(path.join(tmp, 'ない'), out).status, 2, '書く中身のフォルダがないときは 2');
  assert.equal(run(draft).status, 2, '引数が足りないときは 2');
  console.log('write-skill-files.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
