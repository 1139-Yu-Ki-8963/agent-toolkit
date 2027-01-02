#!/usr/bin/env node
// 目的: content-hash.mjs が、スキルの中身が同じなら同じ 12 文字の値を出し、中身か名前が変わると違う値を出し、案内と作業の成果物で値を変えず、SKILL.md がないフォルダで 2 を出すかを確かめる
// 引数: なし
// 読むもの: なし(架空のスキルのフォルダを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'content-hash.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'content-hash-test-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const write = (rel, text) => {
  fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
  fs.writeFileSync(path.join(tmp, rel), text);
};
const hash = () => run(path.join(tmp, 'memo')).stdout.trim();
try {
  write('memo/SKILL.md', 'a\n');
  write('memo/references/決まり.md', 'b\n');
  const first = hash();
  assert.match(first, /^[0-9a-f]{12}$/);
  for (const rel of ['guide.html', 'assets/guide/認定.json', 'tests/x.md', '構成の案.md', '依頼の一覧.md', '.tools/package.json', '.DS_Store', 'node_modules/a/index.js', 'scripts/__pycache__/a.pyc']) write(`memo/${rel}`, 'x');
  assert.equal(hash(), first, '案内、認定、作業の成果物、入れたツールでは値が変わらない');
  write('memo/scripts/tests/a.test.mjs', 'x');
  assert.notEqual(hash(), first, 'scripts/tests/ のファイルを追加すると変わる');
  fs.rmSync(path.join(tmp, 'memo/scripts/tests'), { recursive: true });
  assert.equal(hash(), first, '元に戻すと同じ値に戻る');
  fs.renameSync(path.join(tmp, 'memo/references/決まり.md'), path.join(tmp, 'memo/references/決め事.md'));
  assert.notEqual(hash(), first, '名前だけが変わっても変わる');
  fs.mkdirSync(path.join(tmp, 'empty'));
  assert.equal(run(path.join(tmp, 'empty')).status, 2, 'SKILL.md がないときは 2');
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('content-hash.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
