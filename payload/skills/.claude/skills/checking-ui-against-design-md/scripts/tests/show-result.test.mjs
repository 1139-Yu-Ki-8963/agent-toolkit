#!/usr/bin/env node
// 目的: references/調べ終わりの文.sql(書き出す.mjs で実行)が、一覧の JSON(SARIF)から、調べ終わりの文(最初の突き合わせの指摘が 1 件以上と 0 件、調べ直し)を作り、確定した入力がないときと一覧を読めないときに標準エラーの 2 行で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: references/調べ終わりの文.sql、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SCRIPTS, world, round, finding, checkAndWrite, renderAll, run } from './helper.mjs';

const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
const mk = () => { const w = world('show-result'); worlds.push(w); return w; };
// 標準エラーが、理由と次にすることの 2 行だけであることを確かめるため
const SQL = '../references/調べ終わりの文.sql';
const show = (tmp) => run('../../共通/scripts/shared/書き出す.mjs', SQL, `一時:=${tmp}`);
const TWO_LINES = /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/;

test('最初の突き合わせで指摘が 1 件以上のときは、重さごとの行と決めてもらうことと件数を出す', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  assert.equal(checkAndWrite(w, r, [finding(w, 'Colors-01', 3), finding(w, 'Colors-02', 5, { decision_needed: true, fix_after: ['案 1 の文', '案 2 の文'] })]).status, 0);
  assert.equal(renderAll(w, r).status, 0);
  const x = show(r.tmp);
  assert.equal(x.status, 0, x.stderr);
  const lines = x.stdout.trim().split('\n');
  // 1 行目が、件数と一覧のファイルのパスを持つことを確かめるため
  assert.match(lines[0], /^調べ終わりました。指摘は 2 件です。一覧のファイル: .*指摘の一覧\.html$/);
  assert.ok(lines.includes('直す(1 件)') && lines.includes('できれば直す(1 件)'));
  assert.ok(lines.includes('1. a.css:3 問題 3'));
  // 決めてもらうことの行が、案とおすすめを 1 行に持つことを確かめるため
  assert.ok(lines.some((l) => /^2\. 案 1: `案 1 の文`。案 2: `案 2 の文`。おすすめ: 案 1\(/.test(l)));
  assert.ok(lines.includes('画面で確かめていない規則: 0 件'));
  assert.ok(lines.some((l) => l.startsWith('2. 案 1:')) && lines.some((l) => l.includes('おすすめ: 案 1(')));
});

test('最初の突き合わせで指摘が 0 件のときは、3 行だけを出す', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  checkAndWrite(w, r, []);
  assert.equal(renderAll(w, r).status, 0);
  const x = show(r.tmp);
  assert.equal(x.stdout.trim().split('\n').length, 3);
  // 指摘が 0 件のときの 1 行目を確かめるため
  assert.match(x.stdout, /^調べ終わりました。範囲の中に、DESIGN.md の規則に合わない箇所はありませんでした。/);
});

test('調べ直しのときは、表示の名前ごとの番号と、新しく出た指摘を 2 つの行に分け(書き換えた行を先に)、残りの件数を出す', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r1 = round(w);
  checkAndWrite(w, r1, [finding(w, 'Colors-01', 3), finding(w, 'Colors-01', 5)]);
  fs.writeFileSync(path.join(w.results, '直した行.json'), JSON.stringify({ target: r1.listFile, fixed_numbers: [1], files: [{ path: path.join(w.proj, 'a.css'), file: 'a.css', lines: [[12, 12]] }] }));
  const r2 = round(w, { recheck: true });
  checkAndWrite(w, r2, [finding(w, 'Colors-01', 5), finding(w, 'Colors-01', 12), finding(w, 'Colors-01', 15)]);
  assert.equal(renderAll(w, r2).status, 0);
  const lines = show(r2.tmp).stdout.trim().split('\n');
  // 調べ直しの 1 行目が、結果の HTML のパスを持つことを確かめるため
  assert.match(lines[0], /^調べ直しました。結果の HTML: .*調べ直しの結果\.html$/);
  assert.ok(lines.includes('直った: 1'));
  assert.ok(lines.includes('直ったに入れなかった: 範囲の外 なし、直さないと決めた なし、規則が消えた なし'));
  assert.ok(lines.includes('新しく出た(直しで書き換えた行): 3. a.css:12 問題 12'));
  assert.ok(lines.includes('新しく出た(書き換えていない行): 4. a.css:15 問題 15'));
  assert.ok(lines.indexOf('新しく出た(直しで書き換えた行): 3. a.css:12 問題 12') < lines.indexOf('新しく出た(書き換えていない行): 4. a.css:15 問題 15'));
  assert.ok(lines.includes('残り: 3 件'));
});

test('確定した入力がないときは 2、一覧を読めないときは 1 で、標準エラーに 2 行', () => {
  const w = mk();
  const r = round(w);
  const none = show(path.join(w.base, '空'));
  assert.equal(none.status, 2);
  assert.match(none.stderr, TWO_LINES);
  const x = show(r.tmp);
  assert.equal(x.status, 1);
  assert.match(x.stderr, TWO_LINES);
});

test('答え方の案内は、「チャットに貼る文をコピー」でできた文を貼ることを書き、保存を頼まない。シンボリックリンク越しに実行しても同じ文を出す', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  assert.equal(checkAndWrite(w, r, [finding(w, 'Colors-01', 3)]).status, 0);
  assert.equal(renderAll(w, r).status, 0);
  const x = show(r.tmp);
  assert.equal(x.status, 0, x.stderr);
  assert.ok(x.stdout.includes('「チャットに貼る文をコピー」でできた文をチャットに貼る') && !x.stdout.includes('保存'), x.stdout);
  const link = path.join(w.base, 'リンク');
  // スキルのフォルダへのリンクから ../../共通 をたどると、字の計算でリンクの隣になるので、スキルの置き場ごとリンクする
  fs.symlinkSync(path.join(SCRIPTS, '..', '..'), link, 'dir');
  const y = spawnSync(process.execPath, [path.join(link, 'checking-ui-against-design-md', 'scripts', '../../共通/scripts/shared', '書き出す.mjs'), SQL, `一時:=${r.tmp}`], { encoding: 'utf8' });
  assert.equal(y.status, 0, y.stderr);
  assert.equal(y.stdout, x.stdout);
});

test('想定外の誤り(確定した入力.json が null)は、終了コード 2 と標準エラーの 2 行で終わる', () => {
  const w = mk();
  fs.writeFileSync(path.join(w.base, '確定した入力.json'), 'null');
  const x = show(w.base);
  assert.equal(x.status, 2, x.stderr);
  assert.match(x.stderr, TWO_LINES);
});
