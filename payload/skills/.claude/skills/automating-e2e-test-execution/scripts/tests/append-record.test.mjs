#!/usr/bin/env node
// 目的: append-record.mjs が、記録.md の今の中身の末尾に節を追加した全文を作り、compare で 記録の全文.md に書いて 0、3、4 を返し、write で記録.md に書いて 0 を返し、読めない記録.md と書けない記録.md を 1 で、引数の誤りと読めない節のファイルと書けない 記録の全文.md を 2 で断って「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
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
// テストごとに、作業フォルダと、その下の e2e のフォルダと、節のファイルを置く一時フォルダを分ける。
const setup = (section = '## E2E テストの作成と実行\n\n### 手順ごとの時刻\n') => {
  const work = path.join(tmp, `w${++n}`);
  fs.mkdirSync(path.join(work, 'e2e'), { recursive: true });
  fs.mkdirSync(path.join(work, 'tmp'), { recursive: true });
  fs.writeFileSync(path.join(work, 'tmp', '節.md'), section);
  return { work, record: path.join(work, 'e2e', 'cases', '結合', '記録.md'), out: path.join(work, 'tmp', '記録の全文.md') };
};
const putRecord = (w, text) => { fs.mkdirSync(path.dirname(w.record), { recursive: true }); fs.writeFileSync(w.record, text); };
const run = (w, mode, ...rest) => spawnSync(process.execPath, [script, mode, ...(rest.length ? rest : ['e2e', '結合', 'tmp/節.md'])], { encoding: 'utf8', cwd: w.work });
const twoLines = (r, reason, next) => {
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
  if (reason) assert.ok(r.stderr.includes(`理由: ${reason}\n`), r.stderr);
  if (next) assert.ok(r.stderr.includes(`ユーザーが次にすること: ${next}\n`), r.stderr);
};

test('compare: 記録.md がないときは、節の全文を 記録の全文.md に書いて 0 で終わり、記録.md を書かない', () => {
  const w = setup();
  const r = run(w, 'compare');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `記録の全文: ${w.out}\n`);
  assert.equal(fs.readFileSync(w.out, 'utf8'), '## E2E テストの作成と実行\n\n### 手順ごとの時刻\n');
  assert.equal(fs.existsSync(w.record), false);
});

test('compare: 記録.md があり中身が違うときは、末尾の改行をそろえて空行 1 つのあとに節を追加した全文を書いて 3 で終わり、記録.md を変えない', () => {
  const w = setup();
  putRecord(w, '## 前の節\n\n本文\n\n\n');
  const r = run(w, 'compare');
  assert.equal(r.status, 3, r.stderr);
  assert.equal(r.stdout, `記録の全文: ${w.out}\n`);
  assert.equal(fs.readFileSync(w.out, 'utf8'), '## 前の節\n\n本文\n\n## E2E テストの作成と実行\n\n### 手順ごとの時刻\n');
  assert.equal(fs.readFileSync(w.record, 'utf8'), '## 前の節\n\n本文\n\n\n');
});

test('compare: 末尾に改行のない記録.md にも、空行 1 つのあとに節を追加する', () => {
  const w = setup('## 節\n');
  putRecord(w, '## 前の節');
  assert.equal(run(w, 'compare').status, 3);
  assert.equal(fs.readFileSync(w.out, 'utf8'), '## 前の節\n\n## 節\n');
});

test('compare: 記録.md の中身が空のときは、節の全文を書く全文にし、記録.md があるので 3 で終わる', () => {
  const w = setup('## 節\n');
  putRecord(w, '');
  assert.equal(run(w, 'compare').status, 3);
  assert.equal(fs.readFileSync(w.out, 'utf8'), '## 節\n');
});

test('compare: 記録.md の今の中身と書く全文が同じときは 4 で終わる', () => {
  const w = setup('');
  putRecord(w, '## 前の節\n\n');
  const r = run(w, 'compare');
  assert.equal(r.status, 4, r.stderr);
  assert.equal(r.stdout, `記録の全文: ${w.out}\n`);
  assert.equal(fs.readFileSync(w.out, 'utf8'), '## 前の節\n\n');
});

test('write: 記録.md がなく cases/<工程>/ もないときは、フォルダを作って節の全文を書いて 0 で終わる', () => {
  const w = setup();
  const r = run(w, 'write');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(w.record, 'utf8'), '## E2E テストの作成と実行\n\n### 手順ごとの時刻\n');
  assert.match(r.stdout, /^書いた: .*記録\.md$/m);
});

test('write: 記録.md があるときは、compare と同じ全文を記録.md に書いて 0 で終わる', () => {
  const w = setup();
  putRecord(w, '## 前の節\n');
  assert.equal(run(w, 'compare').status, 3);
  const r = run(w, 'write');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(w.record, 'utf8'), fs.readFileSync(w.out, 'utf8'));
  assert.equal(fs.readFileSync(w.record, 'utf8'), '## 前の節\n\n## E2E テストの作成と実行\n\n### 手順ごとの時刻\n');
});

test('記録.md があるのに読めないときは、compare も write も 1 で、2 行を出す', () => {
  const w = setup();
  // 記録.md の名前のフォルダを置き、あるのに読めない記録.md にする。
  fs.mkdirSync(w.record, { recursive: true });
  for (const mode of ['compare', 'write']) {
    const r = run(w, mode);
    assert.equal(r.status, 1, mode);
    twoLines(r, `${path.join('e2e', 'cases', '結合', '記録.md')} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。');
  }
});

test('write: 記録.md を書けないときは 1 で、2 行を出す', () => {
  const w = setup();
  // cases/結合 の名前のファイルを置き、記録.md を書くフォルダを作れなくする。
  fs.mkdirSync(path.join(w.work, 'e2e', 'cases'), { recursive: true });
  fs.writeFileSync(path.join(w.work, 'e2e', 'cases', '結合'), 'x');
  const r = run(w, 'write');
  assert.equal(r.status, 1);
  twoLines(r, `${path.join('e2e', 'cases', '結合', '記録.md')} を書けない。`, 'フォルダの権限を確かめてから、もう一度実行する。');
});

test('節のファイルを読めないときと、記録の全文.md を書けないときは 2 で、2 行を出す', () => {
  const w = setup();
  let r = run(w, 'compare', 'e2e', '結合', 'tmp/ない節.md');
  assert.equal(r.status, 2);
  twoLines(r);
  assert.ok(r.stderr.includes('tmp/ない節.md'));
  fs.mkdirSync(w.out);
  r = run(w, 'compare');
  assert.equal(r.status, 2);
  twoLines(r);
  assert.ok(r.stderr.includes(w.out));
});

test('引数の誤りは 2 で、2 行を出し、何も書かない', () => {
  const w = setup();
  for (const args of [['append', 'e2e', '結合', 'tmp/節.md'], ['write', 'e2e', '結合'], ['write', 'e2e', '../x', 'tmp/節.md'], ['write', 'e2e', '.結合', 'tmp/節.md'], ['compare', 'e2e', '結合', 'tmp/節.md', '余り']]) {
    const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: w.work });
    assert.equal(r.status, 2, args.join(' '));
    twoLines(r);
  }
  assert.equal(fs.existsSync(path.join(w.work, 'e2e', 'cases')), false);
  assert.equal(fs.existsSync(w.out), false);
});
