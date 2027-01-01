#!/usr/bin/env node
// 目的: collect-existing-files.mjs が、ファイルがないときに空の一覧で 0、構成の案のパスがあるときに SKILL.md と references/ と scripts/ の下の全階層のファイルだけを集めて 0、構成の案のパスが「なし」でファイルがあるときに 1 と中止の 2 行、引数の誤りで 2 で終わるかを確かめる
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'collect-existing-files.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'collect-existing-files-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
try {
  const empty = path.join(tmp, 'skills', 'empty');
  let r = run(empty, 'なし');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).既にあるファイルのパスの一覧, []);

  const out = path.join(tmp, 'skills', 'a');
  put(path.join(out, 'SKILL.md'), '# a\n');
  put(path.join(out, 'references', 'r.md'), '# r\n');
  put(path.join(out, 'scripts', 'tests', 't.test.mjs'), 'x\n');
  put(path.join(out, 'assets', 'x.md'), 'x\n');
  put(path.join(out, 'guide.html'), 'x\n');
  r = run(out, 'output/構成の案.md');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).既にあるファイルのパスの一覧, [`${out}/SKILL.md`, `${out}/references/r.md`, `${out}/scripts/tests/t.test.mjs`]);

  r = run(out, 'なし');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*が既にある。\nユーザーが次にすること: 別の名前か出力先を決めてから、もう一度実行する。\n$/);
  assert.equal(run(out).status, 2, '引数が足りないときは 2');
  console.log('collect-existing-files.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
