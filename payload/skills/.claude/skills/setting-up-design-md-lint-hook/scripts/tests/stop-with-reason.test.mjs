#!/usr/bin/env node
// 目的: stop-with-reason.mjs の stop が 2 行と渡した終了コードで終わり、runMain が受け止めていない誤りを 2 行と終了コード 1 にすることと、引数を受け取るスクリプトのすべてが、リンクを通ったパスで実行しても動くことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/ の下のスクリプト
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODULE = path.join(SKILL, 'scripts', 'stop-with-reason.mjs');
const run = (code) => spawnSync(process.execPath, ['--input-type=module', '-e', `import { stop, runMain } from ${JSON.stringify(MODULE)}; ${code}`], { encoding: 'utf8' });

test('stop は、2 行を標準エラーに出し、渡した終了コードで終わる', () => {
  const r = run("stop(5, '紙がない', '紙を入れる');");
  assert.equal(r.status, 5);
  assert.equal(r.stderr, '理由: 紙がない。\nユーザーが次にすること: 紙を入れる。\n');
});

test('runMain は、受け止めていない誤りを 2 行にして、終了コード 1 で終わる', () => {
  const r = run("runMain(() => { throw new Error('書けない'); }, '書けるかを確かめる');");
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: 処理の途中で止まった(書けない)。\nユーザーが次にすること: 書けるかを確かめる。\n');
});

test('リンクを通ったパスで実行しても、引数がないときに終了コード 2 と 2 行で止まる', (t) => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'sr-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.symlinkSync(SKILL, path.join(d, 'link'));
  for (const name of ['detect-project-kinds', 'plan-lint', 'extract-design-tokens', 'check-mapping-result', 'generate-lint-config', 'register-hook', 'verify-hook', 'compare-drafts', 'check-written', 'make-report', 'make-sample']) {
    const r = spawnSync(process.execPath, [path.join(d, 'link', 'scripts', `${name}.mjs`)], { encoding: 'utf8' });
    assert.equal(r.status, 2, name);
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/, name);
  }
});
