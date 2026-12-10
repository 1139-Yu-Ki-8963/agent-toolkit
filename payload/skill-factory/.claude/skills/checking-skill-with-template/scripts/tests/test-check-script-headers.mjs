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

  const e = path.join(tmp, 'calls');
  fs.mkdirSync(path.join(e, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(e, 'scripts', 'a.mjs'), HEAD);
  fs.writeFileSync(path.join(e, 'SKILL.md'), '# 架空\n\n`node "<SKILL.md があるフォルダ>/scripts/a.mjs" "<x>"` を実行する。\n\n見本を作るコマンド: `node scripts/a.mjs "<見本のフォルダ>"`\n');
  assert.equal(run(path.join(e, 'SKILL.md')).status, 0, '二重引用符の形と見本を作るコマンドの行は 0');
  fs.appendFileSync(path.join(e, 'SKILL.md'), '`node <SKILL.md があるフォルダ>/scripts/a.mjs` を実行する。\n`node scripts/a.mjs` を実行する。\n');
  const r2 = run(path.join(e, 'SKILL.md'));
  assert.equal(r2.status, 1, '二重引用符のない形と相対パスの形は 1');
  assert.equal(r2.stdout.trim().split('\n').length, 2, '外れは 2 行');
  assert.ok(r2.stdout.includes('SKILL.md:6 |') && r2.stdout.includes('SKILL.md:7 |'));
  fs.appendFileSync(path.join(e, 'SKILL.md'), '```bash\nnode scripts/a.mjs x\n```\n`node --test scripts/*.mjs` を実行する。\n`node scripts/sync-payload.mjs` を配布リポジトリで実行する。\n形は「node scripts/<名前>」とする。\n');
  const r3 = run(path.join(e, 'SKILL.md'));
  assert.equal(r3.stdout.trim().split('\n').length, 4, 'コードブロックの中と node --test も外れにし、同梱していないスクリプトとかぎ括弧の中の説明は外れにしない');
  assert.ok(r3.stdout.includes('SKILL.md:9 |') && r3.stdout.includes('SKILL.md:11 |'));
  fs.appendFileSync(path.join(e, 'SKILL.md'), '`node "scripts/a.mjs"` を実行する。\n');
  assert.equal(run(path.join(e, 'SKILL.md')).stdout.trim().split('\n').length, 5, '二重引用符があっても相対パスの形は外れにする');

  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('test-check-script-headers.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
