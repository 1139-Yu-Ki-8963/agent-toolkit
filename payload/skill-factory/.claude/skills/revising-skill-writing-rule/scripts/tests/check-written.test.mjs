#!/usr/bin/env node
// 目的: check-written.mjs が、書く先がすべて書く中身と同じときに 0 で、1 バイトでも違うか書く先がないときに 1 と中止の 2 行で、引数がないときに 2 で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-written.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-written.mjs');
const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-')));
after(() => fs.rmSync(root, { recursive: true, force: true }));
let n = 0;
const setup = (destText) => {
  const tmp = path.join(root, `case-${++n}`);
  fs.mkdirSync(path.join(tmp, '書く中身', '001'), { recursive: true });
  const src = path.join(tmp, '書く中身', '001', 'a.md');
  const dest = path.join(tmp, 'a.md');
  fs.writeFileSync(src, '# a\n本文\n');
  if (destText !== null) fs.writeFileSync(dest, destText);
  fs.writeFileSync(path.join(tmp, '書き換えの結果.json'), JSON.stringify({ 書く一覧: [{ 書く先: dest, 中身: src }], 変更なし: [] }));
  return { tmp, dest };
};
const run = (tmp) => spawnSync(process.execPath, [script, tmp], { encoding: 'utf8' });

test('書く先が書く中身と同じときは 0 で終わる', () => {
  assert.equal(run(setup('# a\n本文\n').tmp).status, 0);
});

test('末尾の改行だけが違うときと、書く先がないときは、1 と中止の 2 行で終わる', () => {
  for (const t of ['# a\n本文', null]) {
    const c = setup(t);
    const r = run(c.tmp);
    assert.equal(r.status, 1);
    assert.match(r.stderr, new RegExp(`^理由: ${c.dest.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} の中身が、書く中身と違う。$`, 'm'));
    assert.match(r.stderr, /^ユーザーが次にすること: /m);
  }
});

test('引数がないときは 2 で終わる', () => {
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
