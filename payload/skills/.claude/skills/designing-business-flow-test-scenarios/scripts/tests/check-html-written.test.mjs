#!/usr/bin/env node
// 目的: check-html-written.mjs が、HTML があるとき終了コード 0、ないとき、空のとき、HTML の文書の宣言で始まらないとき終了コード 1、引数の誤りで終了コード 2 を返すことを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../check-html-written.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '確かめる.mjs');
const rules = path.join(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'shared'), '..', '決まり/まとめ.sql/check-html-written.sql');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-html-written-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, rules, ...a.map((p) => 'ファイル:=' + p)], { encoding: 'utf8' });

test('HTML の文書の宣言で始まる HTML は終了コード 0、ない HTML と空の HTML と別の文書は終了コード 1', () => {
  const ok = path.join(tmp, 'ok.html');
  fs.writeFileSync(ok, '<!DOCTYPE html><html></html>');
  assert.equal(run(ok).status, 0);
  assert.equal(run(path.join(tmp, 'ない.html')).status, 1);
  const empty = path.join(tmp, 'empty.html');
  fs.writeFileSync(empty, '');
  assert.equal(run(empty).status, 1);
  const other = path.join(tmp, 'other.html');
  fs.writeFileSync(other, '{"a": 1}');
  const r = run(other);
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.ok(out['合否'] === '不合格' && out['問題'][0]['理由'] && out['問題'][0]['直し方']);
});
test('引数の誤りは終了コード 2 を返す', () => {
  assert.equal(run().status, 2);
});
