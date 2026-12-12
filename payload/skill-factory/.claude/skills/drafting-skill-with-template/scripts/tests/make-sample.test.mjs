#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに 4 つのファイルを書いて終了コード 0 で終わるかと、引数がないときに 2 で終わるかを確かめる。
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
try {
  const r = run(tmp);
  assert.equal(r.status, 0, `見本を書けるときは 0(${r.stderr})`);
  const target = path.join(tmp, 'skills', 'summarizing-logs');
  for (const f of ['SKILL.md', 'references/全スキル共通の決まり.md', 'scripts/check-final-outputs.mjs', 'scripts/tests/check-final-outputs.test.mjs']) {
    assert.ok(fs.existsSync(path.join(target, f)), `${f} を書く`);
  }
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('make-sample.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
