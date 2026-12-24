#!/usr/bin/env node
// 目的: find-selection.mjs が、直す対象の一覧と同じフォルダの 直す指摘の選択.json を探し、形とつながりに合い、一覧の版が今の一覧と合う最後の承認があればパスを出し(0)、合う承認がないか、形かつながりに外れれば 1、ないときは終わり方が「修正まで」なら 1、ほかは 3、引数の誤りは 2 になるかと、承認の確かめに使う一時フォルダが残らないかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の find-selection.mjs と sarif-findings.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(HERE, '..', 'find-selection.mjs');
const require = createRequire(import.meta.url);
const { listVersion } = require('../sarif-findings.js');
const { toSarif, legacyItem } = require('./sarif-fixture.js');
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-selection-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
const list = (numbers) => JSON.stringify(toSarif(numbers.map((n) => legacyItem(n, '直す'))));
// 例(login 画面): 結果のフォルダに、指摘 2 件の一覧と、終わり方を持つ照合の記録を置く
const make = (end) => {
  const d = fs.mkdtempSync(path.join(base, 'result-'));
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), list([1, 2]));
  fs.mkdirSync(path.join(d, '照合の記録'));
  fs.writeFileSync(path.join(d, '照合の記録', '確定した入力.json'), JSON.stringify({ 終わり方: end }));
  return d;
};
// 承認 1 件の既定は、番号 1 を直し、番号 2 を直さない。old があるときは、前の一覧の版の承認を先頭に置く
const approval = (d, over = {}, file = '指摘の一覧.json') => ({ 一覧: file, 一覧の版: listVersion(fs.readFileSync(path.join(d, file))), 承認した日: '2026-12-17', fix: [{ number: 1 }], skip: [{ number: 2, reason: '独自の表示のため' }], ...over });
const select = (d, over = {}, extra = [], file = '指摘の一覧.json') => fs.writeFileSync(path.join(d, '直す指摘の選択.json'), JSON.stringify({ 承認: [...extra, approval(d, over, file)] }));

test('「報告まで」で選択のファイルがないと 3 になる', () => {
  assert.equal(run(make('報告まで')).status, 3);
});

test('「修正まで」で選択のファイルがないと 1 になり、HTML で保存する手順を出す', () => {
  const d = make('修正まで');
  const r = run(d);
  assert.equal(r.status, 1);
  twoLines(r);
  assert.ok(r.stderr.includes(path.join(d, '指摘の一覧.html')) && r.stderr.includes('選んだ結果を保存'), r.stderr);
});

test('一覧の版が合う承認があると、選択のファイルの絶対パスを出して 0 になる', { skip: AJV_SKIP }, () => {
  const d = make('修正まで');
  select(d);
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${path.join(d, '直す指摘の選択.json')}\n`);
});

test('承認の一覧の版が今の一覧と違うと、承認を使わずに 1 になる', { skip: AJV_SKIP }, () => {
  const d = make('報告まで');
  select(d, { 一覧の版: 'a'.repeat(64) });
  const r = run(d);
  assert.equal(r.status, 1);
  twoLines(r);
  assert.match(r.stderr, /一覧の版が、今の一覧/);
});

test('前の一覧の版の承認があとにあっても、一覧の版が合う承認があれば 0 になる。合う承認がないと 1 になる', { skip: AJV_SKIP }, () => {
  const d = make('報告まで');
  const old = approval(d, { 一覧の版: 'b'.repeat(64) });
  select(d, {}, [old]);
  assert.equal(run(d).status, 0);
  fs.writeFileSync(path.join(d, '直す指摘の選択.json'), JSON.stringify({ 承認: [approval(d), old] }));
  assert.equal(run(d).status, 0, '一覧の版が合う承認が先にあっても、合う承認があれば使う');
  fs.writeFileSync(path.join(d, '直す指摘の選択.json'), JSON.stringify({ 承認: [old] }));
  assert.equal(run(d).status, 1);
});

test('選択のファイルが形に合わないと(旧い形、欄の抜け、書いていない欄)、外れの行を出して 1 になる', { skip: AJV_SKIP }, () => {
  const d = make('報告まで');
  const sel = path.join(d, '直す指摘の選択.json');
  for (const body of [{ 一覧: '指摘の一覧.json', 一覧の版: 'a1', fix: [1], skip: [], plans: {}, 確かめの印: 'x' }, { 承認: [] }, { 承認: [{ ...approval(d), 余分: 1 }] }, { 承認: [{ ...approval(d), 承認した日: '12/17' }] }]) {
    fs.writeFileSync(sel, JSON.stringify(body));
    const r = run(d);
    assert.equal(r.status, 1, JSON.stringify(body));
    twoLines(r);
    assert.match(r.stderr, /^\/.*: /m, '欄の場所を持つ外れの行');
  }
  fs.writeFileSync(sel, '{');
  assert.equal(run(d).status, 1);
});

test('承認の番号が一覧にないと、つながりの確かめに外れて 1 になる', { skip: AJV_SKIP }, () => {
  const d = make('報告まで');
  select(d, { fix: [{ number: 1 }, { number: 9 }] });
  const r = run(d);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /\/fix\/1\/number: 値 9 が/);
  select(d, { skip: [{ number: 8, reason: '理由' }] });
  const r2 = run(d);
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /\/skip\/0\/number: 値 8 が/);
});

test('承認の番号が一覧にあってもなくても、終わったあとに一時フォルダが残らない', { skip: AJV_SKIP }, () => {
  for (const [fix, code] of [[[{ number: 1 }], 0], [[{ number: 9 }], 1]]) {
    const d = make('報告まで');
    select(d, { fix });
    const TMPDIR = fs.mkdtempSync(path.join(base, 'tmpdir-'));
    const r = spawnSync(process.execPath, [script, d], { encoding: 'utf8', env: { ...process.env, TMPDIR } });
    assert.equal(r.status, code, r.stderr);
    if (code === 1) assert.match(r.stderr, /承認が、指摘の一覧にない番号を指す/);
    assert.deepEqual(fs.readdirSync(TMPDIR), []);
  }
});

test('最も大きい回の調べ直しの結果.json と同じフォルダの選択のファイルを探す(回は数で比べる)', { skip: AJV_SKIP }, () => {
  const d = make('報告まで');
  for (const n of [9, 10]) { fs.mkdirSync(path.join(d, `調べ直し-${n}`)); fs.writeFileSync(path.join(d, `調べ直し-${n}`, '調べ直しの結果.json'), list([n])); }
  const r10 = path.join(d, '調べ直し-10');
  select(r10, { fix: [{ number: 10 }], skip: [] }, [], '調べ直しの結果.json');
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${path.join(r10, '直す指摘の選択.json')}\n`);
});

test('引数がないか、一覧を読めないフォルダのときは 2 になる', () => {
  const r = run();
  assert.equal(r.status, 2);
  twoLines(r);
  const r2 = run(path.join(base, 'ない'));
  assert.equal(r2.status, 2);
  twoLines(r2);
});
