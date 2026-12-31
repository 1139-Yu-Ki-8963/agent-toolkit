#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに、結合と総合のシナリオの HTML を 1 つずつとチャットの報告を書き、引数がないときに終了コード 2 を返し、同じ入力から同じ中身を書くことを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../make-sample.mjs、../../scripts/tests/受注の見本/シナリオ-結合.json、../../scripts/tests/受注の見本/シナリオ-総合.json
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
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('見本のフォルダに、結合と総合の HTML を書き、2 回書いても中身が同じ', { skip: AJV_SKIP }, () => {
  const a = path.join(tmp, 'a');
  const b = path.join(tmp, 'b');
  assert.equal(run(a).status, 0);
  assert.equal(run(b).status, 0);
  for (const stage of ['結合', '総合']) {
    const name = `シナリオ-${stage}.html`;
    assert.ok(fs.existsSync(path.join(a, name)));
    assert.ok(fs.readFileSync(path.join(a, name)).equals(fs.readFileSync(path.join(b, name))), `${name} が実行ごとに違う`);
  }
});

test('チャットの報告の見本を、架空の置き場のパスで書く', { skip: AJV_SKIP }, () => {
  const c = path.join(tmp, 'c');
  assert.equal(run(c).status, 0);
  const report = fs.readFileSync(path.join(c, 'チャットの報告.txt'), 'utf8');
  assert.ok(report.startsWith('シナリオを作りました\n- シナリオの JSON: docs/シナリオ-結合.json\n') && !report.includes(tmp));
});

test('引数がないときは終了コード 2', () => assert.equal(run().status, 2));
