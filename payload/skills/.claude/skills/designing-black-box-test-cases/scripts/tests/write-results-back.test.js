#!/usr/bin/env node
// 目的: write-results-back.js が、書く行と書かない行、止める条件、指紋の値のとおりに動くかを確かめる。
// 引数: なし
// 読むもの: ../write-results-back.js と ../make-sample.mjs と、それらが読むもの
// 書くもの: OS の一時フォルダの下の入力と出力(終わりに消す)
// 終了コード: 0 はすべて成功。1 は失敗したテストがある
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'write-results-back.js');
const SAMPLE = path.join(__dirname, '..', 'make-sample.mjs');
// 指紋の値を固定するための、テストケースの md の中身。
const FIXTURE = [
  '# 単体のテストケース',
  '',
  '- テストベース: docs/会員登録の仕様.md',
  '- テスト環境:',
  '',
  '| ID | 確かめること | 結果(合格、不合格、保留) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |',
  '|---|---|---|---|---|---|---|',
  '| TC-001 | 年齢 17 は、エラーになる | | | | | |',
  '',
].join('\n');
const HEAD = '| ID | 結果(合格、不合格、保留) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|\n';

// スクリプトの中の指紋の関数を、同じ中身のまま取り出して使う。
const source = fs.readFileSync(SCRIPT, 'utf8');
const fingerprint = new Function('require', source.slice(source.indexOf('const crypto'), source.indexOf('// ── 指紋の関数、ここまで')) + 'return fingerprint;')(require);

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'write-results-back-'));
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));

// 出力先のフォルダ(見本の 3 つの md とテスト仕様書)と、結果のファイルを置くフォルダを作る。
function setup() {
  const dir = fs.mkdtempSync(path.join(root, 'case-'));
  const docs = path.join(dir, 'docs');
  const cases = path.join(dir, 'cases');
  assert.strictEqual(spawnSync(process.execPath, [SAMPLE, docs]).status, 0);
  fs.mkdirSync(cases);
  return { docs, cases, md: path.join(docs, 'テストケース-単体.md'), result: path.join(cases, '結果-2.md') };
}
const row = (id, v = '合格') => '| ' + [id, v, '期待結果のとおり', '2026-12-16', 'AI(e2e 1.0.0)', '`work/results/all-2/report.json`'].join(' | ') + ' |';
function writeResult(c, rows, { md = c.md, print, env } = {}) {
  const meta = [md && '- テストケース: ' + md, print && '- テストケースの中身の指紋: ' + print, env && '- テスト環境: ' + env].filter(Boolean);
  fs.writeFileSync(c.result, '# 単体の結果\n\n' + meta.join('\n') + '\n\n' + HEAD + rows.join('\n') + '\n');
}
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
const read = (p) => fs.readFileSync(p, 'utf8');
const lineOf = (md, id) => read(md).split('\n').find((l) => l.startsWith('| ' + id + ' |'));
const EMPTY = / \| \| \| \| \| \|$/;

test('指紋は、fixture の中身に対して決まった値になる', () => {
  assert.strictEqual(fingerprint(FIXTURE), '4eaf7404dac392e2');
  assert.strictEqual(fingerprint('\uFEFF' + FIXTURE.replace(/\n/g, '\r\n')), '4eaf7404dac392e2');
});

test('結果のファイルにある ID の行だけに 5 列を書き、指紋は変わらず、HTML を作り直す', () => {
  const c = setup();
  const before = read(c.md);
  writeResult(c, [row('TC-001', '不合格(アプリの不具合の候補)')], { print: fingerprint(before), env: 'chromium 120.0' });
  const r = run(c.result);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(lineOf(c.md, 'TC-001').endsWith('| 不合格(アプリの不具合の候補) | 期待結果のとおり | 2026-12-16 | AI(e2e 1.0.0) | `work/results/all-2/report.json` |'));
  assert.match(lineOf(c.md, 'TC-002'), EMPTY);
  assert.match(read(c.md), /^- テスト環境: chromium 120\.0$/m);
  assert.doesNotMatch(read(c.md), /突き合わせの表/);
  assert.strictEqual(fingerprint(read(c.md)), fingerprint(before));
  const changed = read(c.md).split('\n').filter((l) => !before.split('\n').includes(l));
  assert.strictEqual(changed.length, 2);
  assert.match(read(path.join(c.docs, 'テスト仕様書.html')), /chromium 120\.0/);
  assert.match(r.stdout, /結果を書いた行 1 件\(TC-001\)/);
});

test('5 列のどれかに値がある行は、書き換えない', () => {
  const c = setup();
  const human = lineOf(c.md, 'TC-001').replace(EMPTY, ' | | 画面を見た | | 担当者 | |');
  fs.writeFileSync(c.md, read(c.md).replace(lineOf(c.md, 'TC-001'), () => human));
  writeResult(c, [row('TC-001'), row('TC-002'), row('TC-999')]);
  const r = run(c.result);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(lineOf(c.md, 'TC-001'), human);
  assert.match(lineOf(c.md, 'TC-002'), /\| 合格 \|/);
  assert.match(r.stdout, /書き換えなかった行 1 件\(TC-001\)、md にない ID 1 件\(TC-999\)/);
});

test('指紋が違うときは、書かずに止める', () => {
  const c = setup();
  const before = read(c.md);
  writeResult(c, [row('TC-001')], { print: '0000000000000000', env: 'chromium 120.0' });
  const r = run(c.result);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /指紋/);
  assert.strictEqual(read(c.md), before);
});

test('指紋の行がないときは、比べずに書き、テスト環境の行がないときは、md のテスト環境を変えない', () => {
  const c = setup();
  fs.writeFileSync(c.md, read(c.md).replace(/^- テスト環境:.*$/m, '- テスト環境: webkit 17.0'));
  writeResult(c, [row('TC-001')]);
  assert.strictEqual(run(c.result).status, 0);
  assert.match(read(c.md), /^- テスト環境: webkit 17\.0$/m);
  assert.match(lineOf(c.md, 'TC-001'), /\| 合格 \|/);
});

test('番号の最も大きい md でないときは書かずに止め、--md で最も大きい md を指すと書く', () => {
  const c = setup();
  const newer = path.join(c.docs, 'テストケース-単体-10.md');
  fs.copyFileSync(c.md, newer);
  fs.copyFileSync(c.md, path.join(c.docs, 'テストケース-単体-9.md'));
  const before = read(c.md);
  writeResult(c, [row('TC-001')]);
  const r = run(c.result);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /テストケース-単体-10\.md/);
  assert.strictEqual(read(c.md), before);
  assert.strictEqual(run(c.result, '--md', newer).status, 0);
  assert.match(lineOf(newer, 'TC-001'), /\| 合格 \|/);
  assert.strictEqual(read(c.md), before);
});

test('突き合わせ.md があるときは、頭の行を追加し、あれば置き換える', () => {
  const c = setup();
  const match = path.join(c.cases, '突き合わせ.md');
  fs.writeFileSync(match, '# 突き合わせ\n');
  writeResult(c, [row('TC-001')]);
  const before = read(c.md);
  assert.strictEqual(run(c.result).status, 0);
  assert.ok(read(c.md).includes('\n- 突き合わせの表: ' + match + '\n'));
  assert.ok(read(c.md).indexOf('- 突き合わせの表:') < read(c.md).indexOf('\n| ID |'));
  assert.strictEqual(fingerprint(read(c.md)), fingerprint(before));
  fs.writeFileSync(c.md, read(c.md).replace(match, '/old/突き合わせ.md'));
  assert.strictEqual(run(c.result).status, 0);
  assert.deepStrictEqual(read(c.md).match(/^- 突き合わせの表:.*$/gm), ['- 突き合わせの表: ' + match]);
});

test('CRLF の md は CRLF のまま書き、テスト環境の行がない md には行を追加する', () => {
  const c = setup();
  fs.writeFileSync(c.md, read(c.md).replace(/^- テスト環境:.*\n/m, '').replace(/\n/g, '\r\n'));
  writeResult(c, [row('TC-001')], { env: 'chromium 120.0' });
  assert.strictEqual(run(c.result).status, 0);
  assert.ok(read(c.md).includes('\r\n- テスト環境: chromium 120.0\r\n'));
  assert.doesNotMatch(read(c.md), /[^\r]\n/);
});

test('HTML を作り直せないときは、終了コード 3 で、md は書いてある', () => {
  const c = setup();
  fs.writeFileSync(path.join(c.docs, 'テスト仕様書.html'), '<html></html>');
  writeResult(c, [row('TC-001')]);
  const r = run(c.result);
  assert.strictEqual(r.status, 3);
  assert.match(lineOf(c.md, 'TC-001'), /\| 合格 \|/);
});

test('呼び出しの誤りと、ないファイルは、終了コード 2', () => {
  assert.strictEqual(run().status, 2);
  assert.strictEqual(run(path.join(root, 'none.md')).status, 2);
});
