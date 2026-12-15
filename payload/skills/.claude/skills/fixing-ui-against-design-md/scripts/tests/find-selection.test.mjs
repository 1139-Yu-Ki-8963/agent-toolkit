#!/usr/bin/env node
// 目的: find-selection.mjs が、直す対象の一覧と同じフォルダの 直す指摘の選択.json を探し、一覧の版と確かめの印が合えばパスを出し(0)、合わなければ 1、ないときは終わり方が「修正まで」なら 1、ほかは 3、引数の誤りは 2 で終わることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の find-selection.mjs と reply-mark.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(HERE, '..', 'find-selection.mjs');
const { listVersion, selectionKey, fnv } = createRequire(import.meta.url)('../reply-mark.js');
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-selection-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
// 例(login 画面): 結果のフォルダに、指摘 2 件の一覧と、終わり方を持つ照合の記録を置く
const make = (end) => {
  const d = fs.mkdtempSync(path.join(base, 'result-'));
  fs.writeFileSync(path.join(d, '指摘の一覧.json'), JSON.stringify([{ number: 1 }, { number: 2 }]));
  fs.mkdirSync(path.join(d, '照合の記録'));
  fs.writeFileSync(path.join(d, '照合の記録', '確定した入力.json'), JSON.stringify({ 終わり方: end }));
  return d;
};
const select = (d, over = {}) => {
  const fix = [1], skip = [{ number: 2, reason: '独自の表示のため' }], plans = {};
  const sel = { 一覧: '指摘の一覧.json', 一覧の版: listVersion(fs.readFileSync(path.join(d, '指摘の一覧.json'))), fix, skip, plans, 確かめの印: fnv(selectionKey(fix, [2], plans)), ...over };
  fs.writeFileSync(path.join(d, '直す指摘の選択.json'), JSON.stringify(sel));
};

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

test('一覧の版と確かめの印が合うと、選択のファイルの絶対パスを出して 0 になる', () => {
  const d = make('修正まで');
  select(d);
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${path.join(d, '直す指摘の選択.json')}\n`);
});

test('印が違うと 1 になり、版が違っても 1 になる', () => {
  const d = make('報告まで');
  select(d, { 確かめの印: '00000000' });
  const r = run(d);
  assert.equal(r.status, 1);
  twoLines(r);
  select(d, { 一覧の版: 'aaaaaaaaaaaa' });
  assert.equal(run(d).status, 1);
});

test('最も大きい回の調べ直しの結果.json と同じフォルダの選択のファイルを探す(回は数で比べる)', () => {
  const d = make('報告まで');
  for (const n of [9, 10]) { fs.mkdirSync(path.join(d, `調べ直し-${n}`)); fs.writeFileSync(path.join(d, `調べ直し-${n}`, '調べ直しの結果.json'), JSON.stringify([{ number: n }])); }
  const r10 = path.join(d, '調べ直し-10');
  const fix = [10];
  fs.writeFileSync(path.join(r10, '直す指摘の選択.json'), JSON.stringify({ 一覧: '調べ直しの結果.json', 一覧の版: listVersion(fs.readFileSync(path.join(r10, '調べ直しの結果.json'))), fix, skip: [], plans: {}, 確かめの印: fnv(selectionKey(fix, [], {})) }));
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
