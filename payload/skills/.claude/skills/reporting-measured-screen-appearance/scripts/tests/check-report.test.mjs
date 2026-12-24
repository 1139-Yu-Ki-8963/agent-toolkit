#!/usr/bin/env node
// 目的: check-report.mjs が、報告の HTML と .gitignore がないとき、空のとき、HTML が途中で切れているときに、終了コード 1 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-report.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-report.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-report-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('書いたファイルがそろうと通り、ない、空、途中までの HTML は終了コード 1 で止まる', () => {
  const html = path.join(D, '画面の見た目の現状調査結果.html');
  const none = run(D);
  assert.equal(none.status, 1);
  assert.match(none.stderr, /^理由: .*\.gitignore がない。.*画面の見た目の現状調査結果\.html がない.*\nユーザーが次にすること: .+\n$/);
  fs.writeFileSync(path.join(D, '.gitignore'), '*\n');
  fs.writeFileSync(html, '');
  assert.match(run(D).stderr, /html が空である/);
  fs.writeFileSync(html, '<!doctype html><html><body>');
  assert.match(run(D).stderr, /最後の <\/html> まで書かれていない/);
  fs.writeFileSync(html, '<!doctype html><html><body></body></html>\n');
  const ok = run(D);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, `確かめた: ${html}\n`);
  assert.equal(run().status, 2);
});
