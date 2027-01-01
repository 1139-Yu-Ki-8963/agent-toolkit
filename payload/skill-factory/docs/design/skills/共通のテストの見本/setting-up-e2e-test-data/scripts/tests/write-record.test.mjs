#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/write-record.sql が、記録の節 1 つの JSON の形を確かめ、記録.json が「ない」「違う」「同じ」のときに、前の節を残して末尾に追加して書くか書かないかと、終了コード 0、1、2 を確かめ、書いた記録.json が shared/まとめ.sql/記録.sql と validateRecord を通ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/まとめ.sql/write-record.sql と shared/書き出す.mjs と shared/まとめ.sql/記録.sql、同じフォルダの 見本の JSON/記録.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import スキル from '../../../共通/scripts/スキル.js';
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateRecord } from '../../../共通/scripts/test-cases.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/shared', '書き出す.mjs');
const checker = path.join(here, '..', '../../共通/scripts/shared', '書き出す.mjs');
const validateRecordFile = (obj) => validateRecord(obj, 'ファイル');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-record-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (f, dir, stage) => spawnSync(process.execPath, [script, '決まり/まとめ.sql/write-record.sql', `節=${f}`, `フォルダ:=${dir}`, ...(stage === undefined ? [] : [`工程:=${stage}`])], { encoding: 'utf8' });
const sample = JSON.parse(スキル.read(path.join(here, '見本の JSON', '記録.json'), 'utf8'));
const section = (cmd = 'node x') => ({ ...sample.節[0], 実行したコマンド: [{ 時刻: '10:02', コマンド: cmd, サンドボックスの中か外か: '中', 終了コード: '0' }] });
const e2e = path.join(tmp, 'e2e');
const target = path.join(e2e, 'cases', '結合', '記録.json');
const put = (name, obj) => { const f = path.join(tmp, name); fs.writeFileSync(f, JSON.stringify(obj)); return f; };

test('記録.json がないときは作り、違う節は末尾に追加し、同じ節は書かない', () => {
  let r = run(put('a.json', section('node a')), e2e, '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), `ない: ${target}`);
  r = run(put('b.json', section('node b')), e2e, '結合');
  assert.equal(r.stdout.trim(), `違う: ${target}`);
  r = run(put('b2.json', section('node b')), e2e, '結合');
  assert.equal(r.stdout.trim(), `同じ: ${target}`);
  const rec = JSON.parse(スキル.read(target, 'utf8'));
  assert.equal(rec.工程, '結合');
  assert.deepEqual(rec.節.map((s) => s.実行したコマンド[0].コマンド), ['node a', 'node b']);
  assert.deepEqual(validateRecordFile(rec), []);
  const c = spawnSync(process.execPath, [checker, 'shared/まとめ.sql/記録.sql', '単位:=ファイル', `元=${target}`], { encoding: 'utf8' });
  assert.equal(c.status, 0, c.stderr);
});

test('節の形の外(欄の抜け、空の値、空の配列、決まった欄の外)は 1 で、書かない', () => {
  for (const mutate of [(s) => { delete s.判定; }, (s) => { s.スキル = ' '; }, (s) => { s.実行したコマンド = []; }, (s) => { s.余分 = 'x'; }]) {
    const s = section();
    mutate(s);
    const r = run(put('bad.json', s), path.join(tmp, 'e2e2'), '結合');
    assert.equal(r.status, 1, r.stderr);
    // 記録の節の形の外だというエラーが出ることを確かめるため
    assert.match(r.stderr, /記録の節の形の外: /);
  }
  assert.equal(スキル.exists(path.join(tmp, 'e2e2')), false);
});

test('今の記録.json が記録の形に合わないときは 1 で、書き換えない', () => {
  const bad = path.join(tmp, 'e2e3', 'cases', '結合', '記録.json');
  fs.mkdirSync(path.dirname(bad), { recursive: true });
  fs.writeFileSync(bad, JSON.stringify({ 工程: '結合', 節: [{ スキル: 'x' }] }));
  const r = run(put('ok.json', section()), path.join(tmp, 'e2e3'), '結合');
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(スキル.read(bad, 'utf8')).節.length, 1);
});

test('JSON でない節と、引数の誤りは 2 で、理由の行を出す', () => {
  const f = path.join(tmp, 'x.json');
  fs.writeFileSync(f, 'not json');
  let r = run(f, e2e, '結合');
  assert.equal(r.status, 2);
  // 標準エラーに、理由の行が出ることを確かめるため
  assert.match(r.stderr, /^理由: /m);
  // ユーザーが次にすることの行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run(f, e2e).status, 2);
  assert.equal(run(path.join(tmp, 'ない.json'), e2e, '結合').status, 2);
  assert.equal(run(f, e2e, '../外').status, 2);
});

test('見本の記録.json は、検査に通り、工程が違う記録は 1 になる', () => {
  assert.deepEqual(validateRecordFile(sample), []);
  // 工程が決まった値の外だと、エラーが出ることを確かめるため
  assert.match(validateRecordFile({ ...sample, 工程: '全体' }).join('\n'), /工程: 決まった値/);
  // 節の欄がない記録に、節を指すエラーが出ることを確かめるため
  assert.match(validateRecordFile({ 工程: '結合' }).join('\n'), /節/);
});

test('shared/まとめ.sql/記録.sql と test-cases.mjs が、automating-e2e-test-execution の同じ名前のファイルと 1 字も違わない(同じ階層に基準のスキルがあるときだけ)', (t) => {
  const base = path.join(here, '..', '..', '..', 'automating-e2e-test-execution', 'scripts');
  if (!スキル.exists(base)) { t.skip('基準のスキルがない'); return; }
  for (const f of ['shared/まとめ.sql/記録.sql', 'test-cases.mjs']) {
    assert.equal(スキル.read(path.join(here, '..', f), 'utf8'), スキル.read(path.join(base, f), 'utf8'), `${f} が基準と違う`);
  }
});
