#!/usr/bin/env node
// 目的: run-skill-tests.mjs が、実行可能なテストがすべて 0 のときに 0、0 でないテストがあるときに「失敗:」の行を持つ理由で 1、実行可能なテストがないときに 1、引数がないときに 2 で終わるかを確かめる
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'run-skill-tests.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-skill-tests-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
try {
  const tests = path.join(tmp, 'scripts', 'tests');
  fs.mkdirSync(tests, { recursive: true });
  assert.equal(run(tmp).status, 1, '実行可能なテストがないときは 1');
  fs.writeFileSync(path.join(tests, 'a.test.mjs'), '#!/usr/bin/env node\nconsole.log("ok");\n', { mode: 0o755 });
  fs.writeFileSync(path.join(tests, 'メモ.txt'), 'x\n', { mode: 0o644 });
  let r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /a\.test\.mjs: 終了コード 0/);
  fs.writeFileSync(path.join(tests, 'b.test.mjs'), '#!/usr/bin/env node\nconsole.log("失敗: 数が違う");\nprocess.exit(1);\n', { mode: 0o755 });
  r = run(tmp);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: テスト .*b\.test\.mjs が失敗した\(失敗: 数が違う\)。\nユーザーが次にすること: スクリプトとテストを確かめてから、もう一度実行する。/);
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('run-skill-tests.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
