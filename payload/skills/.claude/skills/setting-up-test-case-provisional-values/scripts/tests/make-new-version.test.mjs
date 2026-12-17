#!/usr/bin/env node
// 目的: make-new-version.mjs が、決めた値で語「仮-<n>」を置き換え、節の決めた仮の行を書き換え、元の JSON を変えずに新しい版を作ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の make-new-version.mjs と check-test-cases-json.js、このテストの black-box-samples/ の見本(designing-black-box-test-cases の samples/ の JSON の写し)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'make-new-version.mjs');
const checker = path.join(here, '..', 'check-test-cases-json.js');
const sample = path.join(here, 'black-box-samples', 'テストケース-単体.json');
const tmpRoot = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-new-version-'));
after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

let seq = 0;
// 見本の JSON を元に、仮の番号 1〜4 を持つ架空のテストケースの JSON を一時フォルダに書く。
const setup = (values, skip = []) => {
  const root = path.join(tmpRoot, `c${seq++}`);
  const dir = path.join(root, '元');
  const tmp = path.join(root, 'tmp');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(tmp, { recursive: true });
  const data = JSON.parse(fs.readFileSync(sample, 'utf8'));
  const json = path.join(dir, 'テストケース-単体.json');
  fs.writeFileSync(json, `${JSON.stringify(data, null, 2)}\n`);
  fs.writeFileSync(path.join(tmp, '決めた値の一覧.json'), JSON.stringify({
    '版': '1',
    '決めた値': values.map(([n, v]) => ({ '仮の番号': n, '決めた値': v, '決めた人': '架空の人', '決めた日': '2026-01-02', '由来': '今回の答え' })),
    '今は決めない': skip,
  }));
  return { root, dir, tmp, json, data, out: dir };
};
const run = (c) => spawnSync(process.execPath, [script, c.json, c.tmp, c.out], { encoding: 'utf8' });
const load = (r) => {
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  return { o, data: JSON.parse(fs.readFileSync(o['書く一覧'][0]['一時フォルダの中のパス'], 'utf8')) };
};

test('決めた仮を使うすべての欄に決めた値が入り、前提条件の仮の番号が外れる', () => {
  const c = setup([[1, '/members/new'], [2, '登録ボタンを押す'], [3, '年齢欄の下']], [4]);
  const { o, data } = load(run(c));
  assert.equal(o['新しい版のファイル名'], 'テストケース-単体-2.json');
  const tc = data['テストケース'][0];
  assert.equal(tc['手順'][1]['手順'], '入力チェックを動かす(操作は登録ボタンを押す(テストのために決めた値))。');
  assert.equal(tc['手順'][1]['期待結果'], '「年齢は 18〜120 で入力してください」が出る(出る場所は年齢欄の下(テストのために決めた値))。');
  assert.deepEqual(tc['前提条件']['開始する画面']['仮の番号'], []);
  assert.equal(tc['前提条件']['開始する画面']['URL'], '/members/new');
  assert.ok(o['置き換えた欄の件数'] >= 5);
});

test('語「仮-1」の置き換えが「仮-10」を壊さない', () => {
  const c = setup([[1, '値A']]);
  c.data['テストケース'][0]['手順'][0]['手順'] = '仮-1 と 仮-10 と 仮-12';
  fs.writeFileSync(c.json, JSON.stringify(c.data));
  const { data } = load(run(c));
  assert.equal(data['テストケース'][0]['手順'][0]['手順'], '値A(テストのために決めた値) と 仮-10 と 仮-12');
});

test('今は決めない仮の行と、その仮を使うテストケースの行は、元と 1 字も違わない', () => {
  const c = setup([[1, '/members/new'], [2, '押す'], [3, '下']], [4]);
  const { data } = load(run(c));
  assert.deepEqual(data['節']['仮に決めた点'][3], c.data['節']['仮に決めた点'][3]);
  const text = JSON.stringify(data['テストケース'][2]['手順'][1]);
  assert.match(text, /仮-4/);
  assert.equal(data['テストケース'][2]['手順'][1]['期待結果'], c.data['テストケース'][2]['手順'][1]['期待結果']);
});

test('決めない仮だけを使うテストケースの行は、1 字も変わらない', () => {
  const c = setup([[2, '押す']]);
  const only = c.data['テストケース'][0];
  only['前提条件']['開始する画面']['仮の番号'] = [1];
  only['手順'] = [{ '手順': '仮-1 を見る。', '期待結果': '' }];
  fs.writeFileSync(c.json, JSON.stringify(c.data));
  const { data } = load(run(c));
  assert.deepEqual(data['テストケース'][0], only);
});

test('節の決めた仮の行が「決めた: <値>(決めた人: …、決めた日: …。テストのために決めた値)」になる', () => {
  const c = setup([[2, '押す']]);
  const { data } = load(run(c));
  assert.equal(data['節']['仮に決めた点'][1]['仮に決めた中身'], '決めた: 押す(決めた人: 架空の人、決めた日: 2026-01-02。テストのために決めた値)');
  assert.equal(data['節']['仮に決めた点'][1]['番号'], 2);
});

test('テストベースへの指摘の節は変わらない', () => {
  const c = setup([[1, '/members/new'], [2, '押す']]);
  const { data } = load(run(c));
  assert.deepEqual(data['節']['テストベースへの指摘'], c.data['節']['テストベースへの指摘']);
});

test('開始する画面の URL が空で仮の番号が外れるときは、URL が決めた値になる', () => {
  const c = setup([[1, '/members/new']]);
  assert.equal(c.data['テストケース'][1]['前提条件']['開始する画面']['URL'], '');
  const { data } = load(run(c));
  assert.equal(data['テストケース'][1]['前提条件']['開始する画面']['URL'], '/members/new');
});

test('元の JSON を書き換えない', () => {
  const c = setup([[1, '/members/new'], [2, '押す']]);
  const before = fs.readFileSync(c.json);
  load(run(c));
  assert.ok(fs.readFileSync(c.json).equals(before));
});

test('新しい版のファイル名の番号は、番号なしを 1 として最大の次になり、結果入りは数えない', () => {
  const c = setup([]);
  assert.equal(load(run(c)).o['新しい版のファイル名'], 'テストケース-単体-2.json');
  fs.writeFileSync(path.join(c.dir, 'テストケース-単体-3.json'), '{}');
  fs.writeFileSync(path.join(c.dir, 'テストケース-結果-単体-9.json'), '{}');
  assert.equal(load(run(c)).o['新しい版のファイル名'], 'テストケース-単体-4.json');
  const other = path.join(c.root, '別');
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other, 'テストケース-単体-7.json'), '{}');
  c.out = other;
  assert.equal(load(run(c)).o['新しい版のファイル名'], 'テストケース-単体-8.json');
});

test('新しい版が check-test-cases-json.js の終了コード 0 に通る', () => {
  const c = setup([[1, '/members/new'], [2, '押す'], [3, '下']], [4]);
  const { o } = load(run(c));
  const r = spawnSync(process.execPath, [checker, o['書く一覧'][0]['一時フォルダの中のパス']], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('決めた値が 0 件でも新しい版が作れ、中身は元と同じになる', () => {
  const c = setup([]);
  const { o, data } = load(run(c));
  assert.equal(o['置き換えた欄の件数'], 0);
  assert.deepEqual(data, c.data);
});

test('節にない仮の番号を決めた値が指すときは、終了コード 1 になる', () => {
  const c = setup([[99, '値']]);
  const r = run(c);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: /);
});

test('引数が足りないときは、終了コード 2 になる', () => {
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});
