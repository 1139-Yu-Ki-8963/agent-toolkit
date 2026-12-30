#!/usr/bin/env node
// 目的: find-filename-variants.mjs が、5 種類の書き方の違いを組にし、推奨の表記を決め、違わない名前を組にせず、調べるフォルダを変えず、samples/ の見本と同じ報告を出し、誤った引数で決まった終了コードになるかを確かめる
// 引数: なし
// 読むもの: scripts/find-filename-variants.mjs、samples/表記ゆれの報告.txt、samples/表記ゆれの報告 0 組.txt
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'find-filename-variants.mjs');
const sample = (name) => fs.readFileSync(path.join(here, '..', '..', 'samples', name), 'utf8');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-filename-variants-'));
const run = (args, env = {}) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
let count = 0;
const make = (files) => {
  count += 1;
  const dir = path.join(tmp, `f${count}`);
  fs.mkdirSync(dir);
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), f);
  }
  return dir;
};
// 報告を、組ごとの 範囲、推奨、種類、表記とパス に読み直す
const read = (files) => {
  const r = run([make(files)]);
  assert.equal(r.status, 0, r.stderr);
  const [head, ...groups] = r.stdout.trim().split('\n\n');
  return {
    text: r.stdout,
    files: Number(head.match(/調べたファイル: (\d+) 件/)[1]),
    groups: groups.filter((g) => g.includes('組目')).map((g) => ({
      scope: g.match(/組目\((.+)\)/)[1],
      best: g.match(/推奨の表記: 「(.+)」/)[1],
      kinds: g.match(/ゆれの種類: (.*)/)[1],
      paths: [...g.matchAll(/^ {4}- (.+)$/gm)].map((m) => m[1]),
    })),
  };
};
const one = (files, best, kinds, scope = 'ファイル名の全体') => {
  const { groups } = read(files);
  assert.deepEqual(groups.map((g) => [g.scope, g.best, g.kinds]), [[scope, best, kinds]], files.join(' / '));
  return groups[0];
};

try {
  // 見本と同じ報告になる
  const demo = ['議事録_2026.md', '議事録-2026.md', 'サーバー設計.md', 'サーバー手順.md', '古い資料/サーバ一覧.md', 'README.md', '古い資料/readme.md', '写真Ａ.txt', '写真A.txt', '予定.md'];
  const dir = make(demo);
  const before = demo.map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
  const first = run([dir]);
  assert.equal(first.stdout, sample('表記ゆれの報告.txt'), '見本と 1 字も違わない');
  assert.equal(run([dir]).stdout, first.stdout, '同じフォルダなら同じ報告になる');
  assert.deepEqual(fs.readdirSync(dir, { recursive: true }).sort(), [...demo.map((f) => path.normalize(f)), '古い資料'].sort(), '名前が変わらない');
  assert.deepEqual(demo.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')), before, '中身が変わらない');
  assert.equal(run([make(['設計.md', '手順.md'])]).stdout, sample('表記ゆれの報告 0 組.txt'), '0 組の見本と 1 字も違わない');

  // 5 種類を 1 つずつ
  one(['a/Memo.txt', 'b/memo.txt'], 'Memo.txt', '大文字と小文字');
  one(['a/図１.png', 'b/図1.png'], '図1.png', '全角と半角');
  one(['a/ﾃﾞｰﾀ.csv', 'b/データ.csv'], 'データ.csv', '全角と半角');
  one(['見積 書.md', '見積_書.md', '見積-書.md', '見積書.md'], '見積 書.md', '区切り文字');
  one(['a/ガイド.md'.normalize('NFC'), 'b/ガイド.md'.normalize('NFD')], 'ガイド.md'.normalize('NFD'), '濁点の文字の持ち方');
  one(['ユーザー.md', 'ユーザ.md'], 'ユーザ.md', '語の末尾の長音');

  // 区切り文字と長音の、全角と半角だけが違う
  one(['設計-書.md', '設計－書.md'], '設計-書.md', '全角と半角');
  one(['設計 書.md', '設計　書.md'], '設計 書.md', '全角と半角');
  one(['設計_書.md', '設計＿書.md'], '設計_書.md', '全角と半角');
  one(['設計－書.md', '設計書.md'], '設計書.md', '区切り文字');
  one(['サーバー.md', 'サーバｰ.md'], 'サーバー.md', '全角と半角');

  // 2 種類が同時に違う
  one(['Design_Doc.md', 'designdoc.md'], 'Design_Doc.md', '大文字と小文字、区切り文字');
  one(['サーバー_一覧.md', 'サーバ一覧.md'], 'サーバー_一覧.md', '区切り文字、語の末尾の長音');
  // 区切り文字がない側では語の末尾が分からなくても、組にする
  one(['サーバー_テスト.md', 'サーバーテスト.md'], 'サーバー_テスト.md', '区切り文字');

  // 件数の多い表記を推奨にし、語の組は、含むすべてのパスを持つ
  const word = one(['サーバ設計.md', 'サーバー手順.md', 'サーバー一覧.md'], 'サーバー', '語の末尾の長音', '名前の中の語');
  assert.deepEqual(word.paths, ['サーバー一覧.md', 'サーバー手順.md', 'サーバ設計.md']);
  // 1 つのファイルの名前の中だけの語のゆれも出す
  one(['ユーザとユーザー.md'], 'ユーザ', '語の末尾の長音', '名前の中の語');

  // 組にしないもの
  for (const files of [
    ['会議録.md', '議事録.md'], ['a/予定.md', 'b/予定.md'], ['コーヒ店.md', 'コピー店.md'], ['案1.md', '案2.md'], ['コード.md', 'コド.md'], ['表①.md', '表1.md'], [],
  ]) assert.deepEqual(read(files).groups, [], files.join(' / '));

  // 調べない範囲と、数える範囲
  const skip = read(['.memo.txt', 'Memo.txt', '.git/memo.txt', 'x/node_modules/memo.txt', 'MEMO/設計.md', 'memo2/手順.md']);
  assert.equal(skip.files, 3, '隠しファイルと .git と node_modules の中を数えない');
  assert.deepEqual(skip.groups, [], 'フォルダの名前は比べない');

  // 種類が空の組を出さない(書き方の違いを混ぜた名前の総当たり)
  const parts = [['ガイド', 'ガイド'.normalize('NFD'), 'ｶﾞｲﾄﾞ'], ['', '_', ' ', '　', '-', '－'], ['サーバー', 'サーバ', 'ｻｰﾊﾞｰ'], ['', '_'], ['Doc', 'doc', 'Ｄｏｃ'], ['', '書']];
  const mixed = parts.reduce((acc, p) => acc.flatMap((a) => p.map((b) => a + b)), ['']);
  const many = read(mixed.map((m, i) => `${i}/${m}.md`));
  assert.equal(many.files, mixed.length);
  assert.ok(many.groups.every((g) => g.kinds !== ''), '種類が空の組がない');
  assert.equal(many.groups.filter((g) => g.scope === 'ファイル名の全体').length, 2, '「書」の有無で 2 組に分かれる');

  // 改行と ``` を持つ名前(Windows は、改行を名前に使えない)
  if (process.platform !== 'win32') {
    const odd = read(['a\nb.md', 'A\nb.md', '```.md']);
    assert.ok(odd.text.includes('a\\u000ab.md') && odd.text.startsWith('```text\n'), '改行を見える形で出す');
    assert.ok(read(['a```B.md', 'A```b.md']).text.startsWith('````text\n'), '囲みの記号を長くする');
    const link = make(['Memo.txt']);
    fs.symlinkSync(path.join(link, 'Memo.txt'), path.join(link, 'memo_.txt'));
    assert.ok(run([link]).stdout.includes('調べたファイル: 1 件'), 'シンボリックリンクを数えない');
  }

  // 止まる形
  const home = make(['docs/設計.md']);
  assert.equal(run([path.join('~', 'docs')], { HOME: home, USERPROFILE: home }).status, 0, '先頭の ~ をホームのフォルダに置き換える');
  for (const [args, code] of [[[], 2], [[''], 2], [['a', 'b'], 2], [[path.join(tmp, 'ない')], 5], [[path.join(home, 'docs', '設計.md')], 5]]) {
    const r = run(args);
    assert.equal(r.status, code, args.join(' '));
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
    assert.equal(r.stdout, '', '止まるときは報告を出さない');
  }
  console.log('find-filename-variants.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
