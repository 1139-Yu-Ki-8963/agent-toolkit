// render-test-cases-html.js のテスト。流し方: node scripts/tests/render-test-cases-html.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'render-test-cases-html.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'render-test-'));
const HEAD15 = '| ID | 機能 | 観点 | テスト条件(テスト対象 × テスト観点) | 前提 | 入力 | 手順 | 期待結果 | 使った技法 | 優先度 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |';
const SEP15 = '|' + '---|'.repeat(15);
const md = (head, sep, row) => `# 単体のテストケース\n\n- テストベース: docs/a.md\n- テスト環境:\n\n${head}\n${sep}\n${row}\n\n## 仮に決めた点\n\n| 番号 | テストベースのどこが読めなかったか | 仮に決めた中身 | 確かめる相手 |\n|---|---|---|---|\n`;
const ROW15 = '| TC-001 | 仕様/節 1/入力画面 | 機能性/入力する | 条件 a \\| b | 前提 | 17 | 1. 入れる。 2. 押す。 | 出る | 境界値分析 | 高 | | | | | |';
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
let n = 0;
function test(name, fn) { fn(); n++; console.log('成功: ' + name); }

test('15 列の md から HTML を書き、終了コード 0 を返す', () => {
  fs.writeFileSync(path.join(dir, 'ok.md'), md(HEAD15, SEP15, ROW15));
  const r = run(path.join(dir, 'out.html'), path.join(dir, 'ok.md'));
  assert.strictEqual(r.status, 0, r.stderr);
  const html = fs.readFileSync(path.join(dir, 'out.html'), 'utf8');
  assert.ok(html.includes('"feature":"仕様/節 1/入力画面"'));
  assert.ok(html.includes('"condition":"条件 a | b"'), 'セルの中の \\| を縦棒に戻す');
  assert.ok(html.includes('"stage":"単体"'));
});

test('13 列の md は、終了コード 1 と「失敗:」を返す', () => {
  const head13 = '| ID | テスト条件(テスト対象 × テスト観点) | 前提 | 入力 | 手順 | 期待結果 | 使った技法 | 優先度 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |';
  fs.writeFileSync(path.join(dir, 'old.md'), md(head13, '|' + '---|'.repeat(13), '| TC-001 | a | b | c | d | e | f | 高 | | | | | |'));
  const r = run(path.join(dir, 'x.html'), path.join(dir, 'old.md'));
  assert.strictEqual(r.status, 1);
  assert.ok(r.stderr.startsWith('失敗:'));
});

test('ない md は、終了コード 1 を返す', () => {
  const r = run(path.join(dir, 'y.html'), path.join(dir, 'none.md'));
  assert.strictEqual(r.status, 1);
});

test('引数が足りないと、終了コード 2 を返す', () => {
  assert.strictEqual(run(path.join(dir, 'z.html')).status, 2);
});

test('HTML の中の < は、データの中で \\u003c になる', () => {
  fs.writeFileSync(path.join(dir, 'lt.md'), md(HEAD15, SEP15, ROW15.replace('出る', '</script>が出る')));
  const r = run(path.join(dir, 'lt.html'), path.join(dir, 'lt.md'));
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.readFileSync(path.join(dir, 'lt.html'), 'utf8').includes('\\u003c/script>が出る'));
});

console.log(n + ' 件が成功');
