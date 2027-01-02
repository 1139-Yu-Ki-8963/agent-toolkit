#!/usr/bin/env node
// 目的: wording-diff.mjs が、前の文と後の文の数字、義務と限定、範囲、否定の違いを種類ごとに出し、書き方だけの違いと同じ意味の言い換えを出さず、コマンドとして 2 つのファイルを比べられるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の wording-diff.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { diffNote, wordingDiff } from '../wording-diff.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'wording-diff.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'wording-diff-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const note = (a, b) => diffNote(wordingDiff(a, b));

test('数字、義務と限定、範囲、否定の違いを、種類ごとに出す', () => {
  assert.equal(note('3 回まで試す。', '4 回まで試す。'), '数字(消えた: 3。増えた: 4)');
  assert.equal(note('必ず全文を読む。', '全文を読む。'), '義務と限定(消えた: 必ず)');
  assert.equal(note('10 件以上なら止める。', '10 件以下なら止める。'), '範囲(消えた: 以上。増えた: 以下)');
  assert.equal(note('ファイルを消さない。', 'ファイルを消す。'), '否定(消えた: 打ち消し)');
  assert.equal(note('読まずに、次へ進む。', '読んで、次へ進む。'), '否定(消えた: 打ち消し)');
  assert.equal(note('名前を書かなければならない。', '名前を書いてもよい。'), '義務と限定(消えた: しなければならない。増えた: してよい)');
});

test('書き方だけの違いと、同じ意味の語の言い換えは、出さない', () => {
  for (const [a, b] of [['３件を読む。', '3 件を読む。'], ['二つの表を読む。', '2 つの表を読む。'], ['全ての行を読む。', 'すべての行を読む。'], ['表のみを読む。', '表だけを読む。'], ['1,000 件を読む。', '1000 件を読む。'], ['まず、表を読む。', '最初に、表を読む。'], ['読むはずの表。', '読む予定の表。'], ['結果が少ない表。', '結果がわずかな表。'], ['保存することができます。', '保存できます。']]) assert.equal(note(a, b), 'なし', a);
});

test('コマンドとして、2 つのファイルを比べる', () => {
  const a = path.join(tmp, 'a.txt'); const b = path.join(tmp, 'b.txt'); fs.writeFileSync(a, '必ず読む。'); fs.writeFileSync(b, '読む。');
  const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
  const r = run(a, b); assert.equal(r.status, 0, r.stderr); assert.equal(r.stdout, '義務と限定(消えた: 必ず)\n');
  assert.equal(run(a).status, 2); const e = run(a, path.join(tmp, 'ない.txt')); assert.equal(e.status, 1); assert.match(e.stderr, /理由: /);
});
