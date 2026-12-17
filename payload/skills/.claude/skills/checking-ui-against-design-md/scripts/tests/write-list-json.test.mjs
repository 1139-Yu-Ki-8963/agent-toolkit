#!/usr/bin/env node
// 目的: write-list-json.mjs が、first でまとめた指摘の配列をそのまま写し、recheck で残っている指摘と新しく出た指摘を番号の順に並べて書くことと、形の違う入力と呼び出しの誤りで止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-list-json.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-list-json.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-list-json-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const w = (n, v) => { const p = path.join(tmp, n); fs.writeFileSync(p, JSON.stringify(v)); return p; };
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

test('first は配列をそのまま写し、0 件は空の配列', () => {
  const to = path.join(tmp, '指摘の一覧.json');
  assert.equal(run('first', w('m.json', [{ number: 2 }, { number: 1 }]), to).status, 0);
  assert.deepEqual(read(to), [{ number: 2 }, { number: 1 }]);
  assert.equal(run('first', w('e.json', []), to).status, 0);
  assert.deepEqual(read(to), []);
});

test('recheck は残っている指摘と新しく出た指摘を番号の順に並べる', () => {
  const to = path.join(tmp, '調べ直しの結果.json');
  assert.equal(run('recheck', w('c.json', { remaining: [{ number: 3 }], new: [{ number: 1 }], fixed: [{ number: 2 }] }), to).status, 0);
  assert.deepEqual(read(to).map((x) => x.number), [1, 3]);
});

test('recheck は、直さないと決めた箇所への別の決まりの指摘も、番号の順に並べて書き、キーがない結果でも書ける', () => {
  const to = path.join(tmp, '調べ直しの結果.json');
  const other = { number: 2, status: '直さないと決めた箇所への、別の決まりの指摘', not_fix_rule: 'Layout-30' };
  assert.equal(run('recheck', w('c2.json', { remaining: [{ number: 3 }], new: [{ number: 1 }], not_fix_other_rule: [other] }), to).status, 0);
  assert.deepEqual(read(to).map((x) => x.number), [1, 2, 3]);
  assert.equal(read(to)[1].not_fix_rule, 'Layout-30');
});

test('形の違う入力は 1、呼び出しの誤りは 2 で、標準エラーに 2 行', () => {
  let r = run('recheck', w('bad.json', []), path.join(tmp, 'x.json'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  r = run('other', 'a', 'b');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});
