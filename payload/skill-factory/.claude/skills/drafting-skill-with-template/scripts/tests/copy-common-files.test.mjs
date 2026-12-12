#!/usr/bin/env node
// 目的: copy-common-files.mjs が、3 本をこのスキルと同じ中身で写して終了コード 0 で終わるかと、引数がないときに 2 で終わるかを確かめる。
// 引数: なし
// 読むもの: このスキルの references/全スキル共通の決まり.md、scripts/check-final-outputs.mjs、scripts/tests/check-final-outputs.test.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'copy-common-files.mjs');
const skillDir = path.join(here, '..', '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'copy-common-files-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
try {
  const r = run(tmp);
  assert.equal(r.status, 0, `写せるときは 0(${r.stderr})`);
  for (const rel of ['references/全スキル共通の決まり.md', 'scripts/check-final-outputs.mjs', 'scripts/tests/check-final-outputs.test.mjs']) {
    assert.equal(fs.readFileSync(path.join(tmp, rel), 'utf8'), fs.readFileSync(path.join(skillDir, rel), 'utf8'), `${rel} がこのスキルと同じ中身`);
  }
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('copy-common-files.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
