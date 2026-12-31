#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/返り値を書き分ける.sql が、受け取りのファイルを返り値ごとに分けて 判定-<url か bug>-<番号>.md に番号の続きから書き、受け取りのファイルを消して 0 で終わり、返り値のない受け取りと書けない一時フォルダを 1 で、引数の誤りを 2 で断って「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 決まり/まとめ.sql/返り値を書き分ける.sql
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

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'save-judge-returns-'));
const locked = [];
after(() => { for (const d of locked) fs.chmodSync(d, 0o700); fs.rmSync(tmp, { recursive: true, force: true }); });
let n = 0;
const dir = () => { const d = path.join(tmp, `t${++n}`); fs.mkdirSync(d); return d; };
// 呼び方: 種類:=<url か bug> 一時:=<フォルダ>。3 つ目からの引数は、そのまま渡す(呼び出しの誤りの場合)
const run = (...a) => spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/shared', '書き出す.mjs'), path.join(scripts, '決まり/まとめ.sql/返り値を書き分ける.sql'), '--事実', 'e2e-facts.mjs', ...a.map((x, i) => (i === 0 ? `種類:=${x}` : i === 1 ? `一時:=${x}` : x))], { encoding: 'utf8' });
const twoLines = (r, reason, next) => {
  // 標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行が続けて出ることを確かめる
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
  if (reason) assert.ok(r.stderr.includes(`理由: ${reason}\n`), r.stderr);
  if (next) assert.ok(r.stderr.includes(`ユーザーが次にすること: ${next}\n`), r.stderr);
};
const R1 = '| ID | 答え | 根拠 |\n|---|---|---|\n| TC-003 | はい | src/orders/cancel.ts:40 |';
const R2 = '| ID | 答え | 根拠 |\n|---|---|---|\n| TC-003 | いいえ | docs/設計/注文.md:12 |';
const NO_RETURNS_NEXT = '判定者の返り値を、リファレンス references/判定の委任の指示文.md の「返り値を受け取るファイルの形」の章の形で書いてから、もう一度実行する。';

test('返り値ごとに 判定-bug-<番号>.md を 1 から書き、パスを順に出し、受け取りのファイルを消す', () => {
  const d = dir();
  fs.writeFileSync(path.join(d, '判定-bug-受け取り.md'), `=== 返り値 ===\n${R1}\n=== 返り値 ===\n\n${R2}\n\n`);
  const r = run('bug', d);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${path.join(d, '判定-bug-1.md')}\n${path.join(d, '判定-bug-2.md')}\n`);
  assert.equal(fs.readFileSync(path.join(d, '判定-bug-1.md'), 'utf8'), `${R1}\n`);
  assert.equal(fs.readFileSync(path.join(d, '判定-bug-2.md'), 'utf8'), `${R2}\n`);
  assert.equal(fs.existsSync(path.join(d, '判定-bug-受け取り.md')), false);
});

test('一時フォルダに同じ種類のファイルがあるときは、最も大きい番号の次から振り、ほかの種類の番号は数えない', () => {
  const d = dir();
  fs.writeFileSync(path.join(d, '判定-url-1.md'), 'x');
  fs.writeFileSync(path.join(d, '判定-url-2.md'), 'x');
  fs.writeFileSync(path.join(d, '判定-bug-7.md'), 'x');
  fs.writeFileSync(path.join(d, '判定-url-受け取り.md'), `判定者の前置きの文\n=== 返り値 ===\n${R1.replace('ID', 'ファイル')}\n`);
  const r = run('url', d);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${path.join(d, '判定-url-3.md')}\n`);
  assert.equal(fs.readFileSync(path.join(d, '判定-url-3.md'), 'utf8'), `${R1.replace('ID', 'ファイル')}\n`);
  assert.equal(fs.readFileSync(path.join(d, '判定-url-1.md'), 'utf8'), 'x');
});

test('受け取りのファイルがないときと、返り値が 0 件か空の返り値を持つときは 1 で、2 行を出し、何も書かない', () => {
  const d = dir();
  const receipt = path.join(d, '判定-bug-受け取り.md');
  let r = run('bug', d);
  assert.equal(r.status, 1);
  twoLines(r, `判定者の返り値を受け取るファイル ${receipt} がないか、返り値を持たない。`, NO_RETURNS_NEXT);
  for (const text of [R1, '=== 返り値 ===\n\n', `=== 返り値 ===\n${R1}\n=== 返り値 ===\n=== 返り値 ===\n${R2}\n`]) {
    fs.writeFileSync(receipt, text);
    r = run('bug', d);
    assert.equal(r.status, 1, text);
    twoLines(r, `判定者の返り値を受け取るファイル ${receipt} がないか、返り値を持たない。`, NO_RETURNS_NEXT);
    assert.equal(fs.existsSync(receipt), true);
  }
  assert.deepEqual(fs.readdirSync(d), ['判定-bug-受け取り.md']);
});

test('書けないときは 1 で、2 行を出し、受け取りのファイルを残す', { skip: process.getuid?.() === 0 }, () => {
  const d = dir();
  fs.writeFileSync(path.join(d, '判定-bug-受け取り.md'), `=== 返り値 ===\n${R1}\n`);
  // 一時フォルダを読むだけにして、返り値のファイルを書けなくする。
  fs.chmodSync(d, 0o500);
  locked.push(d);
  const r = run('bug', d);
  assert.equal(r.status, 1);
  twoLines(r, `${path.join(d, '判定-bug-1.md')} に書けない。`, `${d} に書けるかを確かめてから、もう一度実行する。`);
  assert.equal(fs.existsSync(path.join(d, '判定-bug-受け取り.md')), true);
});

test('引数の誤りは 2 で、2 行を出す', () => {
  const d = dir();
  for (const args of [[], ['bug'], ['all', d], ['url', d, '余り']]) {
    const r = run(...args);
    assert.equal(r.status, 2, args.join(' '));
    twoLines(r);
  }
});

test('受け取りのファイルがリンクかフォルダのときは、何も書かず何も消さずに断る', () => {
  const d = dir();
  const outside = dir();
  const receipt = path.join(d, '判定-bug-受け取り.md');
  fs.writeFileSync(path.join(outside, '外.md'), `=== 返り値 ===\n${R1}\n`);
  fs.symlinkSync(path.join(outside, '外.md'), receipt);
  let r = run('bug', d);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  twoLines(r);
  assert.deepEqual(fs.readdirSync(d), ['判定-bug-受け取り.md']);
  assert.equal(fs.existsSync(path.join(outside, '外.md')), true);
  fs.unlinkSync(receipt);
  fs.mkdirSync(receipt);
  r = run('bug', d);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.deepEqual(fs.readdirSync(d), ['判定-bug-受け取り.md']);
});
