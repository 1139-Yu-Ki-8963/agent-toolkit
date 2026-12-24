#!/usr/bin/env node
// 目的: approve-proposals.mjs が、使う人が対話で答えた承認(する、しない)を、突き合わせ.json の承認が「未承認」の提案にだけ書き、決まっている承認と、承認以外の欄を書き換えず、答えの形の誤りと突き合わせにない ID を断るかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の approve-proposals.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeMatch } from './case-fixture.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'approve-proposals.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'approve-proposals-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = [
  { ID: 'TC-03', 元の文: '1. 押す。', 直す案: '1. 「返す」を押す。', 根拠: 'docs/設計/返却.md:10', 承認: '未承認' },
  { ID: 'TC-08', 元の文: '2. 別のブラウザで押す。', 直す案: '<決める値: 手順>', 根拠: 'テストケースの手順を、この e2e の道具ではそのまま行えない', 承認: '未承認' },
  { ID: 'TC-09', 元の文: '画面: 返却。', 直す案: '画面: 返却(/returns)。', 根拠: 'テストケースが画面の URL を決めていない', 承認: 'しない' },
];
const make = () => {
  const e2e = fs.mkdtempSync(path.join(tmp, 'e2e-'));
  const file = writeMatch(e2e, '結合', { rows: [{ ID: 'TC-03', 種類: '一致', 扱い: '期待結果のまま書く', アプリの実際: 'なし', 不具合の候補: 'いいえ', つながり: 'なし', 根拠: 'a.ts:1' }], proposals: P });
  return { e2e, file };
};
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

test('ID ごとの答えを、承認が「未承認」の提案にだけ書き、承認以外の欄と行の表を書き換えない', () => {
  const { e2e, file } = make();
  const before = read(file);
  const r = run(e2e, '結合', 'TC-03=する', 'TC-08=しない');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n'), ['承認を書いた: TC-03 = する(1 件)', '承認を書いた: TC-08 = しない(1 件)']);
  const after = read(file);
  assert.deepEqual(after.テストケースの修正の提案.map((p) => p.承認), ['する', 'しない', 'しない']);
  assert.deepEqual(after.行, before.行);
  for (const [i, p] of after.テストケースの修正の提案.entries()) assert.deepEqual({ ...p, 承認: '' }, { ...before.テストケースの修正の提案[i], 承認: '' });
});

test('承認が「する」か「しない」に決まっている提案は、答えが違っても書き換えない', () => {
  const { e2e, file } = make();
  const r = run(e2e, '結合', 'TC-09=する');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '決まっているので書かない: TC-09(しない)');
  assert.equal(read(file).テストケースの修正の提案[2].承認, 'しない');
  // 2 回目の同じ答えは、書かない
  assert.equal(run(e2e, '結合', 'TC-03=する').status, 0);
  const again = run(e2e, '結合', 'TC-03=しない');
  assert.equal(again.stdout.trim(), '決まっているので書かない: TC-03(する)');
  assert.equal(read(file).テストケースの修正の提案[0].承認, 'する');
});

test('--all は、依頼の文に添えた答え(承認しない)を、未承認のすべての提案に書く', () => {
  const { e2e, file } = make();
  const r = run(e2e, '結合', '--all', 'しない');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(read(file).テストケースの修正の提案.map((p) => p.承認), ['しない', 'しない', 'しない']);
  // 出力の行「承認を書いた: …」が、ID と答えと件数を持って出ることを確かめるため
  assert.match(r.stdout, /承認を書いた: TC-03 = しない\(1 件\)/);
  // 決まっている提案は書かないと、ID と今の答えを出すことを確かめるため
  assert.match(r.stdout, /決まっているので書かない: TC-09\(しない\)/);
});

test('書く提案が 0 件のときは、ファイルを書き直さない', () => {
  const { e2e, file } = make();
  run(e2e, '結合', '--all', 'しない');
  const mtime = fs.statSync(file).mtimeMs;
  const text = fs.readFileSync(file, 'utf8');
  const r = run(e2e, '結合', '--all', 'する');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(file, 'utf8'), text);
  assert.equal(fs.statSync(file).mtimeMs, mtime);
});

test('答えが「する」「しない」の外のときと、突き合わせにない ID と、引数の誤りは、終了コード 2 で 2 行を出す', () => {
  const { e2e, file } = make();
  const text = fs.readFileSync(file, 'utf8');
  for (const args of [['結合', 'TC-03=はい'], ['結合', 'TC-03'], ['結合', '--all', '未承認'], ['結合', 'TC-99=する'], ['結合'], ['../x', 'TC-03=する']]) {
    const r = run(e2e, ...args);
    assert.equal(r.status, 2, args.join(' '));
    // 呼び出しの誤りで、理由とユーザーが次にすることの 2 行が出ることを確かめるため
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
  }
  assert.equal(fs.readFileSync(file, 'utf8'), text);
});
