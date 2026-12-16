#!/usr/bin/env node
// 目的: decide-rule-source.mjs が、ルールの場所の種類(ファイル、フォルダ、URL、デジタル庁デザインシステムの ZIP のファイル、展開したフォルダ、トップの URL)を見分け、雛形の元の ZIP と同じものだけ雛形を使うか作り直さないと決め、違う ZIP とトップの URL では中止し、日付の違う展開したフォルダはほかの文書と同じに読むことを、source-<番号>.json と終了コードで確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の decide-rule-source.mjs と read-existing-design.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decide, kindOf, TEMPLATE } from '../decide-rule-source.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'decide-rule-source.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'decide-source-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const none = { 出典: [] };
const same = { 出典: [{ id: 'S1', title: 'x', location: TEMPLATE.location, version: TEMPLATE.version }] };

test('場所の種類を見分ける', () => {
  fs.mkdirSync(path.join(D, 'dads-markdown-20261127'));
  fs.mkdirSync(path.join(D, 'docs'));
  fs.writeFileSync(path.join(D, 'a.md'), 'x');
  fs.writeFileSync(path.join(D, TEMPLATE.zipName), 'zip');
  assert.equal(kindOf('https://design.digital.go.jp/dads/'), 'トップの URL');
  assert.equal(kindOf('https://design.digital.go.jp/dads'), 'トップの URL');
  assert.equal(kindOf('https://design.digital.go.jp/dads/foundations/'), 'URL');
  assert.equal(kindOf(path.join(D, 'dads-markdown-20261127')), 'ZIP を展開したフォルダ');
  assert.equal(kindOf(path.join(D, TEMPLATE.zipName)), 'ZIP のファイル');
  assert.equal(kindOf(path.join(D, 'docs')), 'フォルダ');
  assert.equal(kindOf(path.join(D, 'a.md')), 'ファイル');
  assert.throws(() => kindOf(path.join(D, 'ない')), (e) => e.code === 1 && /がない/.test(e.reason));
});

test('ZIP のファイルは、名前と sha256 が雛形の元と同じときだけ雛形を使い、既にある出典の行と同じなら作り直さない', async () => {
  const zip = path.join(D, TEMPLATE.zipName);
  const r = await decide(zip, none, { sha: () => TEMPLATE.version });
  assert.deepEqual([r.雛形, r.状態, r.出典の場所, r.version, r.題名], ['使う', '雛形を使う', TEMPLATE.location, TEMPLATE.version, 'デジタル庁デザインシステム']);
  assert.equal((await decide(zip, same, { sha: () => TEMPLATE.version })).雛形, '作り直さない');
  await assert.rejects(() => decide(zip, none, { sha: () => 'ffff' }), (e) => e.code === 1 && /雛形の元の ZIP/.test(e.reason) && /展開/.test(e.next));
});

test('展開したフォルダは、日付が同じときだけ雛形を使い、違うときはほかの文書と同じに読む', async () => {
  assert.equal((await decide(path.join(D, 'dads-markdown-20261127'), none)).雛形, '使う');
  fs.mkdirSync(path.join(D, 'dads-markdown-20270101'));
  const r = await decide(path.join(D, 'dads-markdown-20270101'), none);
  assert.deepEqual([r.雛形, r.種類], ['使わない', 'ZIP を展開したフォルダ']);
});

test('トップの URL は、最新の ZIP の名前が雛形の元と同じときだけ雛形を使い、違うときと読めないときは中止する', async () => {
  const top = 'https://design.digital.go.jp/dads/';
  assert.equal((await decide(top, none, { latest: async () => TEMPLATE.zipName })).雛形, '使う');
  await assert.rejects(() => decide(top, none, { latest: async () => 'dads-markdown-29991231.zip' }), (e) => e.code === 1 && /最新の ZIP/.test(e.reason));
  await assert.rejects(() => decide(top, none, { latest: async () => null }), (e) => e.code === 1 && /読めない/.test(e.reason));
  assert.equal((await decide('https://example.com/rule/', none)).雛形, '使わない');
});

test('コマンドは、source-<番号>.json を書き、雛形を使うときは終了コード 3、使わないときは 0、場所がないときは 1、引数の誤りは 2', () => {
  const tmp = path.join(D, 'tmp');
  fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(tmp, '既にある DESIGN.md.json'), JSON.stringify(none));
  const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
  const plain = run(path.join(D, 'a.md'), tmp, '1');
  assert.equal(plain.status, 0, plain.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'source-1.json'), 'utf8')), { 番号: 1, 場所: path.join(D, 'a.md'), 種類: 'ファイル', 雛形: '使わない' });
  const dir = run(path.join(D, 'dads-markdown-20261127'), tmp, '2');
  assert.equal(dir.status, 3, dir.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'source-2.json'), 'utf8')).状態, '雛形を使う');
  const missing = run(path.join(D, 'ない.md'), tmp, '3');
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  assert.equal(run(D).status, 2);
});
