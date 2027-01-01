#!/usr/bin/env node
// 目的: list-check-scripts.mjs が、章「## 使用するスクリプト」の表の列「パス」の値を上から順に出し、読めないときと表の行がないときに中止の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の list-check-scripts.mjs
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
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'list-check-scripts-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [path.join(here, '..', 'list-check-scripts.mjs'), ...a], { encoding: 'utf8' });
test('列「パス」の値を、逆引用符を外して上から順に出す', () => {
  const f = path.join(tmp, 'SKILL.md');
  fs.writeFileSync(f, ['# x', '', '## 使用するスクリプト', '', '| パス | 役割 | 使う step |', '|---|---|---|', '| `scripts/a.mjs` | A | 3-5 |', '| `scripts/b.mjs` | B \\| C | 3-5 |', '', '## phase 1', '| パス | x |', ''].join('\n'));
  const r = run(f);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), ['scripts/a.mjs', 'scripts/b.mjs']);
});

test('表の行がないときと、読めないときは、終了コード 1 と中止の 2 行', () => {
  const f = path.join(tmp, 'empty.md');
  fs.writeFileSync(f, '# x\n\n## 使用するスクリプト\n\nなし\n');
  for (const p of [f, path.join(tmp, 'none.md')]) {
    const r = run(p);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^理由: .*を読めないか、「使用するスクリプト」の表の行がない。\nユーザーが次にすること: /);
  }
});

test('引数がないと終了コード 2', () => assert.equal(run().status, 2));
