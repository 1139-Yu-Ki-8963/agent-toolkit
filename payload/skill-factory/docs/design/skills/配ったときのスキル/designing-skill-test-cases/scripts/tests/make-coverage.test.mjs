#!/usr/bin/env node
// 目的: make-coverage.mjs が、見本の結果から網羅の証明を書き、結論と表 1 と表 2 を数え、実行環境で作れない状況のケースを確かめない理由と規約が求める数に反映するかと、結果を読めないときに中止の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-coverage.mjs、scripts/tests/見本/ の結果のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-coverage-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [path.join(here, '..', 'make-coverage.mjs'), ...a], { encoding: 'utf8' });
const sample = path.join(here, '見本');
let count = 0;
// 見本の結果のファイルを、新しい一時フォルダに写す。change は、ファイルの名前ごとに中身を変える関数
const copy = (change = {}) => {
  const d = path.join(tmp, `case-${++count}`);
  fs.mkdirSync(d);
  for (const n of fs.readdirSync(sample)) {
    const text = fs.readFileSync(path.join(sample, n), 'utf8');
    const f = change[n];
    fs.writeFileSync(path.join(d, n), f ? (n.endsWith('.json') ? JSON.stringify(f(JSON.parse(text)), null, 2) : f(text)) : text);
  }
  return d;
};
test('見本の結果から、網羅の証明を書いて結論を出す', () => {
  const d = copy();
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '対象 6 のうち、ケースあり 6、実行環境で作れない 0、未対応 0');
  const c = JSON.parse(fs.readFileSync(path.join(d, '網羅の証明.json'), 'utf8'));
  assert.deepEqual(c['テストの対象の一覧'].map((t) => t['確かめるケースの番号']), [[4], [3], [6], [7], [5], [2]]);
  assert.deepEqual(c['表 1']['列'], ['入力', '出力', 'phase の合格の条件', '中止', 'スクリプト']);
  assert.deepEqual(c['表 1']['行'].find((x) => x['分類'] === '出力')['セル'], ['該当なし', 'ケース 1 件', 'ケース 2 件', '該当なし', '該当なし']);
  assert.ok(c['表 2'].every((x) => x['一致'] === '一致'));
});

test('実行環境で作れない状況のケースは、確かめない理由と規約が求める数に入る', () => {
  const d = copy({ 'テストケースの表.json': (j) => ({ ...j, テストケース: j['テストケース'].filter((c) => c['番号'] !== 5), 実行環境で作れない状況: [{ ケースの番号: 5, 対象の番号: ['AB-3-1-1'], 理由: '実行の途中でだけ変わる' }] }) });
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '対象 6 のうち、ケースあり 5、実行環境で作れない 1、未対応 0');
  const c = JSON.parse(fs.readFileSync(path.join(d, '網羅の証明.json'), 'utf8'));
  assert.equal(c['テストの対象の一覧'].find((t) => t['対象の番号'] === 'AB-3-1-1')['確かめない理由'], '実行環境で作れない: 実行の途中でだけ変わる');
  assert.deepEqual(c['表 2'].find((x) => x['表の行'] === '中止の理由 1 つ'), { 表の行: '中止の理由 1 つ', 規約が求める数: 0, 作った数: 0, 一致: '一致' });
  assert.equal(c['表 1']['行'].find((x) => x['分類'] === '外部依存')['セル'][3], '作れない');
});

test('結果のファイルがないときは、終了コード 1 と中止の 2 行', () => {
  const r = run(path.join(tmp, 'none'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*を読めない。\nユーザーが次にすること: /);
});

test('引数がないと終了コード 2', () => assert.equal(run().status, 2));
