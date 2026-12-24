#!/usr/bin/env node
// 目的: append-record.mjs が、記録.json の欄「節」の末尾に節を追加した全文を作り、compare で 記録の全文.json に書いて 0、3、4 を返し、write で記録.json に書いて 0 を返し、読めない記録.json と書けないフォルダを 1、形の違う節と読めない節のファイルと引数の誤りを 2 で断るかを確かめる(step 2-12、2-14、7-2、7-4)
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の append-record.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'append-record.mjs');
// 作業フォルダのパスはリンクをたどった実体のパスになるので、比べるパスもそろえる。
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'append-record-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
// 架空の節(図書の貸し出しと返却)。スキルの名前と、4 つの配列を持つ。
const SECTION = (extra = {}) => ({
  スキル: 'automating-e2e-test-execution',
  手順ごとの時刻: [{ 段: 'step 2-1', 始めた時刻: '10:00', 終えた時刻: '10:01' }],
  実行したコマンド: [{ 時刻: '10:02', コマンド: 'node run-e2e-tests.mjs 結合', サンドボックスの中か外か: '外', 終了コード: '1' }],
  判定: [],
  手順書で進められなかった点: [],
  ...extra,
});
// テストごとに、作業フォルダと、その下の e2e のフォルダと、節のファイルを置く一時フォルダを分ける。
const setup = (section = SECTION()) => {
  const work = path.join(tmp, `w${++n}`);
  fs.mkdirSync(path.join(work, 'e2e'), { recursive: true });
  fs.mkdirSync(path.join(work, 'tmp'), { recursive: true });
  fs.writeFileSync(path.join(work, 'tmp', '節.json'), typeof section === 'string' ? section : JSON.stringify(section));
  return { work, record: path.join(work, 'e2e', 'cases', '結合', '記録.json'), out: path.join(work, 'tmp', '記録の全文.json') };
};
const putRecord = (w, obj) => { fs.mkdirSync(path.dirname(w.record), { recursive: true }); fs.writeFileSync(w.record, typeof obj === 'string' ? obj : JSON.stringify(obj)); };
const run = (w, mode, ...rest) => spawnSync(process.execPath, [script, mode, ...(rest.length ? rest : ['e2e', '結合', 'tmp/節.json'])], { encoding: 'utf8', cwd: w.work });
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const twoLines = (r, reason, next) => {
  // 標準エラーに、理由とユーザーが次にすることの 2 行が続けて出ることを確かめるため
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
  if (reason) assert.ok(r.stderr.includes(`理由: ${reason}\n`), r.stderr);
  if (next) assert.ok(r.stderr.includes(`ユーザーが次にすること: ${next}\n`), r.stderr);
};
const OLD = { 工程: '結合', 節: [SECTION({ スキル: 'setting-up-e2e-test-data' })] };

test('compare: 記録.json がないときは、節 1 つの全文を 記録の全文.json に書いて 0 で終わり、記録.json を書かない', () => {
  const w = setup();
  const r = run(w, 'compare');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `記録の全文: ${w.out}\n`);
  assert.deepEqual(read(w.out), { 工程: '結合', 節: [SECTION()] });
  assert.equal(fs.existsSync(w.record), false);
});

test('compare: 記録.json があり末尾の節が違うときは、前の節を残して節を末尾に追加した全文を書いて 4 で終わり、記録.json を変えない', () => {
  const w = setup();
  putRecord(w, OLD);
  const r = run(w, 'compare');
  assert.equal(r.status, 4, r.stderr);
  assert.deepEqual(read(w.out), { 工程: '結合', 節: [OLD.節[0], SECTION()] });
  assert.deepEqual(read(w.record), OLD);
});

test('compare: 記録.json の節が 0 件でも、節を追加した全文を書いて 4 で終わる', () => {
  const w = setup();
  putRecord(w, { 工程: '結合', 節: [] });
  assert.equal(run(w, 'compare').status, 4);
  assert.deepEqual(read(w.out).節, [SECTION()]);
});

test('compare: 記録.json の末尾の節が追加する節と同じときは 3 で終わる(同じ節を 2 回追加しない)', () => {
  const w = setup();
  putRecord(w, { 工程: '結合', 節: [SECTION()] });
  const r = run(w, 'compare');
  assert.equal(r.status, 3, r.stderr);
  assert.equal(r.stdout, `記録の全文: ${w.out}\n`);
});

test('write: 記録.json がなく cases/<工程>/ もないときは、フォルダを作って節の全文を書いて 0 で終わる', () => {
  const w = setup();
  const r = run(w, 'write');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(read(w.record), { 工程: '結合', 節: [SECTION()] });
  // 標準出力の行「書いた: …記録.json」が、書いた先を持って出ることを確かめるため
  assert.match(r.stdout, /^書いた: .*記録\.json$/m);
});

test('write: 記録.json があるときは、compare と同じ全文を記録.json に書いて 0 で終わる', () => {
  const w = setup();
  putRecord(w, OLD);
  assert.equal(run(w, 'compare').status, 4);
  const r = run(w, 'write');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(w.record, 'utf8'), fs.readFileSync(w.out, 'utf8'));
  assert.equal(read(w.record).節.length, 2);
});

test('記録.json があるのに読めないか、JSON でないか、形が違うときは、compare も write も 1 で、2 行を出す', () => {
  const w = setup();
  // 記録.json の名前のフォルダを置き、あるのに読めない記録.json にする。
  fs.mkdirSync(w.record, { recursive: true });
  for (const mode of ['compare', 'write']) {
    const r = run(w, mode);
    assert.equal(r.status, 1, mode);
    twoLines(r, `${path.join('e2e', 'cases', '結合', '記録.json')} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。');
  }
  fs.rmSync(w.record, { recursive: true });
  putRecord(w, '{ 壊れた');
  assert.equal(run(w, 'write').status, 1);
  putRecord(w, { 工程: '結合', 節: [{ スキル: 'x' }] });
  const r = run(w, 'compare');
  assert.equal(r.status, 1);
  // 標準エラーに、記録の形に合わないという理由が出ることを確かめるため
  assert.match(r.stderr, /記録の形に合わない/);
});

test('write: 記録.json を書けないときは 1 で、2 行を出す', () => {
  const w = setup();
  // cases/結合 の名前のファイルを置き、記録.json を書くフォルダを作れなくする。
  fs.mkdirSync(path.join(w.work, 'e2e', 'cases'), { recursive: true });
  fs.writeFileSync(path.join(w.work, 'e2e', 'cases', '結合'), 'x');
  const r = run(w, 'write');
  assert.equal(r.status, 1);
  twoLines(r, `${path.join('e2e', 'cases', '結合', '記録.json')} を書けない。`, 'フォルダの権限を確かめてから、もう一度実行する。');
});

test('節のファイルを読めないときと、節の形が違うときと、記録の全文.json を書けないときは 2 で、2 行を出し、何も書かない', () => {
  let w = setup();
  let r = run(w, 'compare', 'e2e', '結合', 'tmp/ない節.json');
  assert.equal(r.status, 2);
  twoLines(r);
  assert.ok(r.stderr.includes('tmp/ない節.json'));
  for (const bad of ['{ 壊れた', SECTION({ 手順ごとの時刻: [] }), SECTION({ 余分: 1 }), SECTION({ 判定: [{ ID: 'TC-001', 判定者ごとの答え: '', 多数の答え: 'はい' }] }), { スキル: 'x' }]) {
    w = setup(bad);
    r = run(w, 'write');
    assert.equal(r.status, 2, JSON.stringify(bad));
    twoLines(r);
    assert.equal(fs.existsSync(w.record), false);
  }
  w = setup();
  fs.mkdirSync(w.out);
  r = run(w, 'compare');
  assert.equal(r.status, 2);
  twoLines(r);
  assert.ok(r.stderr.includes(w.out));
});

test('引数の誤りは 2 で、2 行を出し、何も書かない', () => {
  const w = setup();
  for (const args of [['append', 'e2e', '結合', 'tmp/節.json'], ['write', 'e2e', '結合'], ['write', 'e2e', '../x', 'tmp/節.json'], ['write', 'e2e', '.結合', 'tmp/節.json'], ['compare', 'e2e', '結合', 'tmp/節.json', '余り']]) {
    const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: w.work });
    assert.equal(r.status, 2, args.join(' '));
    twoLines(r);
  }
  assert.equal(fs.existsSync(path.join(w.work, 'e2e', 'cases')), false);
  assert.equal(fs.existsSync(w.out), false);
});
