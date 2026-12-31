#!/usr/bin/env node
// 目的: 決まり/順に動かす.json の行 render-test-spec が、結果入りのテストケースの JSON から reports/テスト仕様書-<工程>-<番号>.html を HTMLを作る.mjs で書き(番号は JSON の名前の番号)、同じ名前の HTML を上書きせず、失敗と呼び出しの誤りを断るかを確かめる。本物の HTMLを作る.mjs と、差し替えた偽の HTMLを作る.mjs の両方で確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の決まり/順に動かす.json と shared/HTMLを作る.mjs と shared/まとめ.sql/テストケース.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeCaseSet } from './case-fixture.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '順に動かす.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-test-spec-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const ROW = '| TC-001 | 画面：注文の一覧 | 観点 | こと | 技法 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 値 | 1. 押す。 | 1. 出る。 |  |  |  |  |  |';
let n = 0;
// 結果入りのテストケースの JSON を、e2e のフォルダの cases/結合/ に書く。
function setup(num = 1) {
  const e2e = path.join(tmp, `e2e-${++n}`);
  const src = writeCaseSet(e2e, [ROW]);
  const obj = JSON.parse(fs.readFileSync(src, 'utf8'));
  obj.テストケース[0].結果 = { 結果: '合格', 実際の結果: ['期待結果「出る」のとおりになった'], 判定: '期待どおり', 実施日: '2026-12-05', 実施者: 'AI', 実施した環境: 'chromium 120.0 / e2e 1.2.3', 証跡: [], 保留の理由: '', 修正の提案: [] };
  const json = `cases/結合/テストケース-結果-${num}.json`;
  fs.writeFileSync(path.join(e2e, json), JSON.stringify(obj));
  return { e2e, json };
}
const run = (cwd, env, ...a) => spawnSync(process.execPath, [script, 'render-test-spec', ...a], { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
// 中止のときの「理由: 」と「ユーザーが次にすること: 」の連続する 2 行を見分ける
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);

test('本物の HTMLを作る.mjs で、reports/テスト仕様書-<工程>-<番号>.html を書き、1 行目に相対パスを出す', () => {
  const { e2e, json } = setup(3);
  const r = run(e2e, {}, '結合', json);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'reports/テスト仕様書-結合-3.html');
  const html = fs.readFileSync(path.join(e2e, 'reports/テスト仕様書-結合-3.html'), 'utf8');
  // 書いたファイルが HTML の文書であることを確かめる
  assert.match(html, /<html/);
  // 行の ID TC-001 が HTML に出ることを確かめる
  assert.match(html, /TC-001/);
});

test('同じ名前の HTML があるときは、上書きせずに 1 で止まる', () => {
  const { e2e, json } = setup(1);
  fs.mkdirSync(path.join(e2e, 'reports'), { recursive: true });
  fs.writeFileSync(path.join(e2e, 'reports/テスト仕様書-結合-1.html'), '前の HTML');
  const r = run(e2e, {}, '結合', json);
  assert.equal(r.status, 1);
  twoLines(r);
  assert.equal(fs.readFileSync(path.join(e2e, 'reports/テスト仕様書-結合-1.html'), 'utf8'), '前の HTML');
});

test('環境変数で差し替えた HTMLを作る.mjs を、画面の定義と JSON のパスと HTML のパスの順の引数で呼ぶ。失敗と空の出力は 1', () => {
  const { e2e, json } = setup(2);
  const fake = path.join(tmp, 'fake-render.js');
  fs.writeFileSync(fake, "require('fs').writeFileSync(process.argv[4], '<html>' + process.argv[3] + '</html>');\n");
  let r = run(e2e, { AUTOMATING_E2E_TEST_EXECUTION_RENDER_HTML: fake }, '結合', json);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(e2e, 'reports/テスト仕様書-結合-2.html'), 'utf8'), `<html>${json}</html>`);
  fs.rmSync(path.join(e2e, 'reports/テスト仕様書-結合-2.html'));
  fs.writeFileSync(fake, 'process.exit(1);\n');
  r = run(e2e, { AUTOMATING_E2E_TEST_EXECUTION_RENDER_HTML: fake }, '結合', json);
  assert.equal(r.status, 1);
  twoLines(r);
  fs.writeFileSync(fake, "require('fs').writeFileSync(process.argv[4], '');\n");
  fs.rmSync(path.join(e2e, 'reports/テスト仕様書-結合-2.html'), { force: true });
  r = run(e2e, { AUTOMATING_E2E_TEST_EXECUTION_RENDER_HTML: fake }, '結合', json);
  assert.equal(r.status, 1);
  // 空の HTML を書く描画では、空だという理由が出ることを確かめる
  assert.match(r.stderr, /空/);
});

test('引数の誤りと、JSON の名前の形の誤りと、JSON がないときは 2 で、2 行を出す', () => {
  const { e2e, json } = setup(1);
  for (const args of [[], ['結合'], ['../x', json], ['結合', 'cases/結合/結果.json'], ['結合', 'cases/結合/テストケース-結果-9.json'], ['結合', json, '余り']]) {
    const r = run(e2e, {}, ...args);
    assert.equal(r.status, 2, args.join(' '));
    twoLines(r);
  }
});
