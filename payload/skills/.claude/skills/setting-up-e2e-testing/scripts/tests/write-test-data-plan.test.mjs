#!/usr/bin/env node
// 目的: write-test-data-plan.mjs が、ないときに書き、同じときに書かず、前からあり中身が違うときに終了コード 3 で書かず、--yes とこの実行で書いたファイルでは書き、読めない下書きで中止することを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-test-data-plan.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-test-data-plan.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-test-data-plan-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('ないときは書き、同じときは書かず、この実行で書いたファイルは聞かずに書き直す', () => {
  const e2e = path.join(tmp, 'a', 'e2e'); fs.mkdirSync(e2e, { recursive: true });
  const draft = path.join(tmp, 'a', '計画.md'); const list = path.join(tmp, 'a', 'list.json');
  fs.writeFileSync(draft, '# 計画 1\n');
  let r = run(draft, e2e, '結合', list);
  assert.equal(r.status, 0); assert.match(r.stdout, /書いた: cases\/結合\/テストデータの計画.md/);
  assert.equal(fs.readFileSync(path.join(e2e, 'cases/結合/テストデータの計画.md'), 'utf8'), '# 計画 1\n');
  r = run(draft, e2e, '結合', list);
  assert.equal(r.status, 0); assert.match(r.stdout, /同じ: /);
  fs.writeFileSync(draft, '# 計画 2\n');
  r = run(draft, e2e, '結合', list);
  assert.equal(r.status, 0, 'この実行で書いたファイルは聞かない');
});

test('前からあり中身が違うときは 3 で書かず、--yes で書く', () => {
  const e2e = path.join(tmp, 'b', 'e2e'); fs.mkdirSync(path.join(e2e, 'cases/結合'), { recursive: true });
  fs.writeFileSync(path.join(e2e, 'cases/結合/テストデータの計画.md'), '# 前\n');
  const draft = path.join(tmp, 'b', '計画.md'); const list = path.join(tmp, 'b', 'list.json');
  fs.writeFileSync(draft, '# 新\n');
  let r = run(draft, e2e, '結合', list);
  assert.equal(r.status, 3); assert.match(r.stdout, /上書き: cases\/結合\/テストデータの計画.md/);
  assert.equal(fs.readFileSync(path.join(e2e, 'cases/結合/テストデータの計画.md'), 'utf8'), '# 前\n');
  r = run(draft, e2e, '結合', list, '--yes');
  assert.equal(r.status, 0);
  assert.equal(fs.readFileSync(path.join(e2e, 'cases/結合/テストデータの計画.md'), 'utf8'), '# 新\n');
});

test('下書きを読めないときと引数の誤りは 2 で、理由の行を出す', () => {
  const r = run(path.join(tmp, 'ない.md'), tmp, '結合', path.join(tmp, 'l.json'));
  assert.equal(r.status, 2); assert.match(r.stderr, /^理由: /m); assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run().status, 2);
});
