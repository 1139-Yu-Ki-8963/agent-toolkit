#!/usr/bin/env node
// 目的: write-list-md.mjs が、一時フォルダのファイルから一覧の中身.md を書いて雛形の確かめに通し、標準出力の最後の行に {"指摘の数","決めてもらうことの数"} を出して終了コード 0 になることと、勧める案.json に決めてもらう指摘の番号がないとき、読めないファイルがあるとき、引数がないときも終了コード 2 と標準エラーの 2 行になることを確かめる(例の値は架空)
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-list-md.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-list-md.mjs');
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-list-md-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const TWO = /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/;
let n = 0;
const make = ({ ranks }) => {
  const root = path.join(base, `c${++n}`);
  const tmp = path.join(root, 'tmp');
  fs.mkdirSync(tmp, { recursive: true });
  const w = (name, v) => fs.writeFileSync(path.join(tmp, name), JSON.stringify(v));
  w('確定した入力.json', { 調べ直しか: '最初の照合', 'DESIGN.md のパス': '/work/app/DESIGN.md', 'DESIGN.md の版': 'abc', 調べる範囲: 'src/', 入口のファイルか: '入口のファイルでない', '画面の URL の一覧': [], プロジェクトのフォルダ: '/work/app', 結果のフォルダ: root, 書く先のフォルダ: root });
  w('画面のファイルと当てる節の組.json', [{ file: '/work/app/src/a.css', sections: ['Colors'] }]);
  w('DESIGN.mdの規則の一覧.json', { rules: [{ id: 'Colors-01', section: 'Colors', where: 'コード', text: '色の比', pass_example: 'a', fail_example: 'b' }], tokens: {}, mismatches: [] });
  w('外した指摘.json', []);
  w('勧める案.json', ranks);
  const f = { number: 1, weight: '直す', single: false, rule_id: 'Colors-01', rule_line: 5, rule_viewpoint: 'Colors-01: 色の比', rule_quote: '色の比', file: 'src/a.css', line: 2, quote: 'color: #999;', problem: '比が低い。', fix_before: 'color: #999;', fix_after: ['color: #111;', 'color: #000;'], fix_reason: '理由', decision_needed: true, checked_by: ['code'], kind: 'replace' };
  fs.writeFileSync(path.join(root, '指摘の一覧.json'), JSON.stringify([f]));
  return tmp;
};

test('一覧の中身.md を書き、最後の行に件数の JSON を出して終了コード 0', () => {
  const tmp = make({ ranks: [{ number: 1, recommended: 2, options: [{ option: 1, uses_known_values: true, changes_design_md: false, ratio: null, ratio_ok: null }, { option: 2, uses_known_values: true, changes_design_md: false, ratio: 8, ratio_ok: true }] }] });
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout.trim().split('\n').at(-1)), { 指摘の数: 1, 決めてもらうことの数: 1 });
  assert.ok(fs.readFileSync(path.join(tmp, '一覧の中身.md'), 'utf8').includes('- 勧める案と理由: 案 2。'));
});

test('勧める案.json に決めてもらう指摘の番号がないときと、読めないファイルがあるときは、終了コード 2 と標準エラーの 2 行', () => {
  let r = run(make({ ranks: [] }));
  assert.equal(r.status, 2);
  assert.match(r.stderr, TWO);
  const tmp = make({ ranks: [] });
  fs.rmSync(path.join(tmp, '外した指摘.json'));
  r = run(tmp);
  assert.equal(r.status, 2);
  assert.match(r.stderr, TWO);
});

test('引数がないときは、終了コード 2 と標準エラーの 2 行', () => {
  const r = run();
  assert.equal(r.status, 2);
  assert.match(r.stderr, TWO);
});
