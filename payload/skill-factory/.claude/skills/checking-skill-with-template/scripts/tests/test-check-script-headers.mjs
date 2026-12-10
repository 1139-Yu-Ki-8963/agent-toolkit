#!/usr/bin/env node
// 目的: check-script-headers.mjs が、頭の説明がそろうスクリプトで 0 を、欠けたスクリプトで 1 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: なし(架空のスキルを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-script-headers.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-script-headers-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const HEAD = '#!/usr/bin/env node\n// 目的: 数える。\n// 引数: なし\n// 読むもの: なし\n// 書くもの: なし\n// 終了コード: 0 は数えた\n';
try {
  const d = path.join(tmp, 'skill');
  fs.mkdirSync(path.join(d, 'scripts', 'tests'), { recursive: true });
  fs.writeFileSync(path.join(d, 'SKILL.md'), '# 架空\n');
  fs.writeFileSync(path.join(d, 'scripts', 'a.mjs'), HEAD + 'console.log(1);\n');
  fs.writeFileSync(path.join(d, 'scripts', 'tests', 'a.test.mjs'), HEAD);
  fs.writeFileSync(path.join(d, 'scripts', 'メモ.txt'), 'スクリプトでないファイルは見ない\n');
  assert.equal(run(path.join(d, 'SKILL.md')).status, 0, '頭の説明がそろえば 0');

  fs.writeFileSync(path.join(d, 'scripts', 'tests', 'b.test.mjs'), '#!/usr/bin/env node\n// b を確かめる。\n');
  fs.writeFileSync(path.join(d, 'scripts', 'c.mjs'), HEAD.replace('// 引数: なし\n// 読むもの: なし\n', '// 読むもの: なし\n// 引数: なし\n'));
  const r = run(path.join(d, 'SKILL.md'));
  assert.equal(r.status, 1, '欠けか順の違いがあれば 1');
  assert.equal(r.stdout.trim().split('\n').length, 7, 'b は 5 行、c は 2 行の外れ');
  assert.ok(r.stdout.includes('b.test.mjs:2 | 「// 目的: <値>」の行がない'));
  assert.ok(r.stdout.includes('c.mjs:3 | 「// 引数: <値>」の行がない'));

  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('test-check-script-headers.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
