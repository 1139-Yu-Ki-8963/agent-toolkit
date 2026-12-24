#!/usr/bin/env node
// 目的: check-written-files.mjs が、スクリプトが最終の置き場に書いた一覧のファイル(json と html)を確かめ、どちらもあるときは終了コード 0 と「確かめた: 2 ファイル」を出し、書く先のファイルがないときは終了コード 1 にし、引数がないときと確定した入力がないときは終了コード 2 と標準エラーの 2 行で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-written-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from './ajv-skip.mjs';
import { fullInput } from './helper.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkFiles, main } from '../check-written-files.mjs';

const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-files-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
let n = 0;
// 一時フォルダと、結果のフォルダの 2 つのファイルを作る。recheck のときは、調べ直しの結果の 2 つ
function make(recheck = false) {
  const root = path.join(dir, `c${++n}`);
  const tmp = path.join(root, 'tmp');
  const res = path.join(root, 'res');
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(res, { recursive: true });
  fs.writeFileSync(path.join(tmp, '確定した入力.json'), JSON.stringify(fullInput({ 調べ直しか: recheck ? '調べ直し' : '最初の照合', 結果のフォルダ: res, 書く先のフォルダ: res })));
  for (const e of ['json', 'html']) fs.writeFileSync(path.join(res, `${recheck ? '調べ直しの結果' : '指摘の一覧'}.${e}`), e === 'json' ? '{}' : '<!doctype html>');
  return { tmp, res };
}
// 標準出力と終了コードを集めて main を呼ぶ
const call = (tmp) => {
  const out = [];
  const err = [];
  const so = process.stdout.write.bind(process.stdout);
  const se = process.stderr.write.bind(process.stderr);
  process.stdout.write = (t) => { out.push(t); return true; };
  process.stderr.write = (t) => { err.push(t); return true; };
  try { return { code: main(tmp === undefined ? [] : [tmp]), stdout: out.join(''), stderr: err.join('') }; } finally { process.stdout.write = so; process.stderr.write = se; }
};

test('最初の突き合わせは、指摘の一覧の json と html がどちらもあれば、終了コード 0 と「確かめた: 2 ファイル」を出す', { skip: AJV_SKIP }, () => {
  const r = call(make().tmp);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, '確かめた: 2 ファイル\n');
});

test('調べ直しは、調べ直しの結果の json と html を確かめる', { skip: AJV_SKIP }, () => {
  const c = make(true);
  assert.equal(call(c.tmp).code, 0);
  fs.rmSync(path.join(c.res, '調べ直しの結果.html'));
  const r = call(c.tmp);
  assert.equal(r.code, 1);
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(r.stderr, /調べ直しの結果\.html.*書く先のファイルがある.*ファイルがない/);
});

test('書く先のファイルがないときは終了コード 1 で、md を書く先に数えない', { skip: AJV_SKIP }, () => {
  const missing = make();
  fs.rmSync(path.join(missing.res, '指摘の一覧.html'));
  const m = call(missing.tmp);
  assert.equal(m.code, 1);
  // 止まった理由の文に、外れたファイルと原因が出ることを確かめるため
  assert.match(m.stderr, /^理由: .*指摘の一覧\.html の検査「書く先のファイルがある」に合わない\(ファイルがない\)/);
  assert.equal(checkFiles([path.join(dir, 'ない.json')]).problems.length, 1);
  assert.equal(fs.existsSync(path.join(missing.res, '指摘の一覧.md')), false);
});

test('引数がないときと確定した入力がないときは、終了コード 2 と標準エラーの 2 行', { skip: AJV_SKIP }, () => {
  for (const a of [undefined, path.join(dir, '空')]) {
    const r = call(a);
    assert.equal(r.code, 2);
    // 標準エラーが、理由と次にすることの行を持つことを確かめるため
    assert.match(r.stderr, /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/);
  }
});
