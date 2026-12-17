#!/usr/bin/env node
// 目的: show-result.mjs が、一覧の JSON(SARIF)と一覧の Markdown から、調べ終わりの文(最初の照合の指摘が 1 件以上と 0 件、調べ直し)を作り、書いたあとの確かめが禁止語の確かめを飛ばしたときに「禁止語の確かめ: 飛ばした(<理由>)」の行を出すことと、確定した入力がないときに終了コード 2、一覧を読めないときに終了コード 1 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-result.mjs、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { world, round, finding, checkAndWrite, renderAll, run } from './helper.mjs';

const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
const mk = () => { const w = world('show-result'); worlds.push(w); return w; };
const TWO_LINES = /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/;

test('最初の照合で指摘が 1 件以上のときは、重さごとの行と決めてもらうことと件数を出す', () => {
  const w = mk();
  const r = round(w);
  assert.equal(checkAndWrite(w, r, [finding(w, 'Colors-01', 3), finding(w, 'Colors-02', 5, { decision_needed: true, fix_after: ['案 1 の文', '案 2 の文'] })]).status, 0);
  assert.equal(renderAll(w, r).status, 0);
  const x = run('show-result.mjs', r.tmp);
  assert.equal(x.status, 0, x.stderr);
  const lines = x.stdout.trim().split('\n');
  assert.match(lines[0], /^調べ終わりました。指摘は 2 件です。一覧のファイル: .*指摘の一覧\.html$/);
  assert.ok(lines.includes('直す(1 件)') && lines.includes('できれば直す(1 件)'));
  assert.ok(lines.includes('1. a.css:3 問題 3'));
  assert.ok(lines.some((l) => /^2\. 案 1: `案 1 の文`。案 2: `案 2 の文`。おすすめ: 案 1\(/.test(l)));
  assert.ok(lines.includes('画面で確かめていない規則: 0 件'));
  assert.ok(!lines.some((l) => l.startsWith('禁止語の確かめ')));
});

test('最初の照合で指摘が 0 件のときは、3 行だけを出す', () => {
  const w = mk();
  const r = round(w);
  checkAndWrite(w, r, []);
  assert.equal(renderAll(w, r).status, 0);
  const x = run('show-result.mjs', r.tmp);
  assert.equal(x.stdout.trim().split('\n').length, 3);
  assert.match(x.stdout, /^調べ終わりました。範囲の中に、DESIGN.md の規則に合わない箇所はありませんでした。/);
});

test('調べ直しのときは、表示の名前ごとの番号と、新しく出た指摘を 2 つの行に分け(書き換えた行を先に)、残りの件数を出す', () => {
  const w = mk();
  const r1 = round(w);
  checkAndWrite(w, r1, [finding(w, 'Colors-01', 3), finding(w, 'Colors-01', 5)]);
  fs.writeFileSync(path.join(w.results, '直した行.json'), JSON.stringify({ target: r1.listFile, fixed_numbers: [1], files: [{ path: path.join(w.proj, 'a.css'), file: 'a.css', lines: [[12, 12]] }] }));
  const r2 = round(w, { recheck: true });
  checkAndWrite(w, r2, [finding(w, 'Colors-01', 5), finding(w, 'Colors-01', 12), finding(w, 'Colors-01', 15)]);
  assert.equal(renderAll(w, r2).status, 0);
  const lines = run('show-result.mjs', r2.tmp).stdout.trim().split('\n');
  assert.match(lines[0], /^調べ直しました。結果の HTML: .*調べ直しの結果\.html$/);
  assert.ok(lines.includes('直った: 1'));
  assert.ok(lines.includes('直ったに入れなかった: 範囲の外 なし、直さないと決めた なし、規則が消えた なし'));
  assert.ok(lines.includes('新しく出た(直しで書き換えた行): 3. a.css:12 問題 12'));
  assert.ok(lines.includes('新しく出た(書き換えていない行): 4. a.css:15 問題 15'));
  assert.ok(lines.indexOf('新しく出た(直しで書き換えた行): 3. a.css:12 問題 12') < lines.indexOf('新しく出た(書き換えていない行): 4. a.css:15 問題 15'));
  assert.ok(lines.includes('残り: 3 件'));
});

test('書いたあとの確かめが禁止語の確かめを飛ばしたときは、「禁止語の確かめ: 飛ばした(<理由>)」の行を出す', () => {
  const w = mk();
  const r = round(w);
  checkAndWrite(w, r, [finding(w, 'Colors-01', 3)]);
  assert.equal(renderAll(w, r).status, 0);
  fs.writeFileSync(path.join(r.tmp, '書いたあとの確かめ.json'), JSON.stringify({ 禁止語の確かめ: '飛ばした', 理由: 'textlint がない' }));
  assert.ok(run('show-result.mjs', r.tmp).stdout.split('\n').includes('禁止語の確かめ: 飛ばした(textlint がない)'));
  fs.writeFileSync(path.join(r.tmp, '書いたあとの確かめ.json'), JSON.stringify({ 禁止語の確かめ: '合格', 理由: '' }));
  assert.ok(!run('show-result.mjs', r.tmp).stdout.includes('禁止語の確かめ'));
});

test('確定した入力がないときは 2、一覧を読めないときは 1 で、標準エラーに 2 行', () => {
  const w = mk();
  const r = round(w);
  const none = run('show-result.mjs', path.join(w.base, '空'));
  assert.equal(none.status, 2);
  assert.match(none.stderr, TWO_LINES);
  const x = run('show-result.mjs', r.tmp);
  assert.equal(x.status, 1);
  assert.match(x.stderr, TWO_LINES);
});
