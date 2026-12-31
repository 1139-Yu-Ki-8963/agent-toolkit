#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/write-record.sql が、記録の節の JSON を工程「なし」の記録にして記録の検査に通し、info/記録.json が「ない」「同じ」「違う」のときに正しく書くか書かないかと、終了コード 0、1、2 を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/まとめ.sql/write-record.sql と shared/書き出す.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-record-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (f, dir, ...more) => spawnSync(process.execPath, [script, '決まり/まとめ.sql/write-record.sql', ...(f === undefined ? [] : [`節=${f}`]), ...(dir === undefined ? [] : [`フォルダ:=${dir}`]), ...more], { encoding: 'utf8' });
const section = (extra = []) => ({
  スキル: 'setting-up-e2e-test-harness',
  手順ごとの時刻: [{ 段: 'phase 2 入力の確定', 始めた時刻: '10:00', 終えた時刻: '10:05' }],
  実行したコマンド: [{ 時刻: '10:01', コマンド: 'node check.mjs', サンドボックスの中か外か: '中', 終了コード: '0' }],
  判定: [],
  手順書で進められなかった点: extra,
});
const e2e = path.join(tmp, 'e2e');
const target = path.join(e2e, 'info', '記録.json');
const draft = path.join(tmp, '節.json');
const put = (o) => fs.writeFileSync(draft, JSON.stringify(o));

test('記録が、ないときは書き、同じときは書かず、違うときは書き直す。工程は「なし」', () => {
  put(section());
  let r = run(draft, e2e);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), `ない: ${target}`);
  const rec = JSON.parse(fs.readFileSync(target, 'utf8'));
  assert.equal(rec.工程, 'なし');
  assert.deepEqual(rec.節, [section()]);
  const before = fs.statSync(target).mtimeMs;
  r = run(draft, e2e);
  assert.equal(r.stdout.trim(), `同じ: ${target}`);
  assert.equal(fs.statSync(target).mtimeMs, before);
  const extra = [{ 段: 'step 4-2', 起きたこと: 'x', どう進めたか: 'y' }];
  put(section(extra));
  r = run(draft, e2e);
  assert.equal(r.stdout.trim(), `違う: ${target}`);
  assert.deepEqual(JSON.parse(fs.readFileSync(target, 'utf8')).節[0].手順書で進められなかった点, extra);
});

test('記録の形に合わない節は 1 で、直す箇所を標準エラーに出し、書かない', () => {
  const e2e2 = path.join(tmp, 'e2e2');
  const bad = section();
  bad.実行したコマンド = [];
  put(bad);
  const r = run(draft, e2e2);
  assert.equal(r.status, 1);
  // 実行したコマンドが空の配列であることが、理由に出るのを確かめるため
  assert.match(r.stderr, /実行したコマンド: 空の配列/);
  assert.equal(fs.existsSync(path.join(e2e2, 'info', '記録.json')), false);
});

test('引数が足りないときと、節のファイルを読めないときは 2 で、理由を出す', () => {
  assert.equal(run().status, 2);
  assert.equal(run(draft, e2e, 'x').status, 2);
  const r = run(path.join(tmp, 'ない.json'), e2e);
  assert.equal(r.status, 2);
  // 「理由: 」の行が出ることを確かめるため
  assert.match(r.stderr, /^理由: /m);
  fs.writeFileSync(draft, '{');
  assert.equal(run(draft, e2e).status, 2);
});
