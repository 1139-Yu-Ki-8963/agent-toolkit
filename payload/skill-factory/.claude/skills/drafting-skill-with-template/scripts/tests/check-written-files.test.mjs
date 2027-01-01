#!/usr/bin/env node
// 目的: check-written-files.mjs が、書く中身のフォルダと出力先のフォルダの中身が 1 字も違わないときに scripts/ の下の全階層のファイルを実行可能にして 0 で、違うかないファイルがあるときに権限を変えずに 1 で、引数の誤りと書く中身のフォルダがないときに 2 で終わるかを確かめる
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-written-files.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-files-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text, { mode: 0o644 }); };
try {
  const draft = path.join(tmp, '書く中身');
  const out = path.join(tmp, 'skills', 'a');
  for (const [rel, text] of [['SKILL.md', '# a\n'], ['scripts/x.mjs', '#!/usr/bin/env node\n'], ['scripts/tests/x.test.mjs', '#!/usr/bin/env node\n']]) {
    put(path.join(draft, rel), text);
    put(path.join(out, rel), text);
  }
  put(path.join(out, 'scripts', 'old.mjs'), '#!/usr/bin/env node\n');

  put(path.join(out, 'SKILL.md'), '# a(途中まで)\n');
  let r = run(draft, out);
  assert.equal(r.status, 1, '中身が違うファイルがあるときは 1');
  assert.match(r.stderr, /^理由: .*SKILL\.md が、書く中身のフォルダの中身と違うか、ない。\nユーザーが次にすること: /);
  assert.equal(fs.statSync(path.join(out, 'scripts', 'x.mjs')).mode & 0o777, 0o644, '1 のときは権限を変えない');

  fs.rmSync(path.join(out, 'SKILL.md'));
  assert.equal(run(draft, out).status, 1, 'ないファイルがあるときは 1');

  put(path.join(out, 'SKILL.md'), '# a\n');
  r = run(draft, out);
  assert.equal(r.status, 0, r.stderr);
  for (const rel of ['scripts/x.mjs', 'scripts/tests/x.test.mjs', 'scripts/old.mjs']) {
    assert.equal(fs.statSync(path.join(out, rel)).mode & 0o777, 0o755, `${rel} を実行可能にする`);
  }

  assert.equal(run(path.join(tmp, 'ない'), out).status, 2, '書く中身のフォルダがないときは 2');
  assert.equal(run(draft).status, 2, '引数が足りないときは 2');
  console.log('check-written-files.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
