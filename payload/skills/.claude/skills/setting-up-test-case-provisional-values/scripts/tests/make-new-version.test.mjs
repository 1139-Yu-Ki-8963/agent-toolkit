#!/usr/bin/env node
// 目的: make-new-version.mjs が、決めた値で語「仮-<n>」を置き換え、節の決めた仮の行を書き換え、元の JSON を変えずに、新しい版を「テストケース-<工程>-仮を決めた版-<番号>.json」の名前で、書く中身のフォルダと出力先のフォルダに同じ中身で直接書き、前の版と中身が同じときは書かないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の make-new-version.mjs と shared/テストケース.sql、このテストの black-box-samples/ の見本(designing-black-box-test-cases の samples/ の JSON の写し)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { argv } from './呼び方.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'make-new-version.mjs');
const checker = path.join(here, '..', '../../共通/scripts/shared', '書き出す.mjs');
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
const run = (c) => spawnSync(process.execPath, argv(path.dirname(script), 'make-new-version.mjs', [c.json, c.tmp, c.out]), { encoding: 'utf8' });
const NAME = (n) => `テストケース-単体-仮を決めた版-${n}.json`;
const load = (r) => {
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  return { o, data: JSON.parse(fs.readFileSync(o['新しい版のパス'], 'utf8')) };
};

test('決めた仮を使うすべての欄に決めた値が入り、前提条件の仮の番号が外れる', { skip: AJV_SKIP }, () => {
  const c = setup([[1, '/members/new'], [2, '登録ボタンを押す'], [3, '年齢欄の下']], [4]);
  const { o, data } = load(run(c));
  assert.equal(o['新しい版のファイル名'], NAME(1));
  const tc = data['テストケース'][0];
  assert.equal(tc['手順'][1]['手順'], '入力チェックを動かす(操作は登録ボタンを押す(テストのために決めた値))。');
  assert.equal(tc['手順'][1]['期待結果'], '「年齢は 18〜120 で入力してください」が出る(出る場所は年齢欄の下(テストのために決めた値))。');
  assert.deepEqual(tc['前提条件']['開始する画面']['仮の番号'], []);
  assert.equal(tc['前提条件']['開始する画面']['URL'], '/members/new');
  assert.ok(o['置き換えた欄の件数'] >= 5);
});

test('語「仮-1」の置き換えが「仮-10」を壊さない', { skip: AJV_SKIP }, () => {
  const c = setup([[1, '値A']]);
  c.data['テストケース'][0]['手順'][0]['手順'] = '仮-1 と 仮-10 と 仮-12';
  fs.writeFileSync(c.json, JSON.stringify(c.data));
  const { data } = load(run(c));
  assert.equal(data['テストケース'][0]['手順'][0]['手順'], '値A(テストのために決めた値) と 仮-10 と 仮-12');
});

test('今は決めない仮の行と、その仮を使うテストケースの行は、元と 1 字も違わない', { skip: AJV_SKIP }, () => {
  const c = setup([[1, '/members/new'], [2, '押す'], [3, '下']], [4]);
  const { data } = load(run(c));
  assert.deepEqual(data['節']['仮に決めた点'][3], c.data['節']['仮に決めた点'][3]);
  const text = JSON.stringify(data['テストケース'][2]['手順'][1]);
  assert.match(text, /仮-4/);
  assert.equal(data['テストケース'][2]['手順'][1]['期待結果'], c.data['テストケース'][2]['手順'][1]['期待結果']);
});

test('決めない仮だけを使うテストケースの行は、1 字も変わらない', { skip: AJV_SKIP }, () => {
  const c = setup([[2, '押す']]);
  const only = c.data['テストケース'][0];
  only['前提条件']['開始する画面']['仮の番号'] = [1];
  only['手順'] = [{ '手順': '仮-1 を見る。', '期待結果': '' }];
  fs.writeFileSync(c.json, JSON.stringify(c.data));
  const { data } = load(run(c));
  assert.deepEqual(data['テストケース'][0], only);
});

test('節の決めた仮の行が「決めた: <値>(決めた人: …、決めた日: …。テストのために決めた値)」になる', { skip: AJV_SKIP }, () => {
  const c = setup([[2, '押す']]);
  const { data } = load(run(c));
  assert.equal(data['節']['仮に決めた点'][1]['仮に決めた中身'], '決めた: 押す(決めた人: 架空の人、決めた日: 2026-01-02。テストのために決めた値)');
  assert.equal(data['節']['仮に決めた点'][1]['番号'], 2);
});

test('テストベースへの指摘の節は変わらない', { skip: AJV_SKIP }, () => {
  const c = setup([[1, '/members/new'], [2, '押す']]);
  const { data } = load(run(c));
  assert.deepEqual(data['節']['テストベースへの指摘'], c.data['節']['テストベースへの指摘']);
});

test('開始する画面の URL が空で仮の番号が外れるときは、URL が決めた値になる', { skip: AJV_SKIP }, () => {
  const c = setup([[1, '/members/new']]);
  assert.equal(c.data['テストケース'][1]['前提条件']['開始する画面']['URL'], '');
  const { data } = load(run(c));
  assert.equal(data['テストケース'][1]['前提条件']['開始する画面']['URL'], '/members/new');
});

test('元の JSON を書き換えない', { skip: AJV_SKIP }, () => {
  const c = setup([[1, '/members/new'], [2, '押す']]);
  const before = fs.readFileSync(c.json);
  load(run(c));
  assert.ok(fs.readFileSync(c.json).equals(before));
});

test('新しい版は「テストケース-<工程>-仮を決めた版-<番号>.json」。番号は同じ形の名前の最大の次で、なければ 1。ほかの形の名前は数えない', { skip: AJV_SKIP }, () => {
  const c = setup([[1, '値A']]);
  const first = load(run(c)).o;
  assert.equal(first['新しい版のファイル名'], NAME(1));
  assert.equal(first['新しい版の番号'], 1);
  assert.equal(first['新しい版のパス'], `${c.dir}/${NAME(1)}`);
  assert.equal(first['テスト仕様書の HTML のパス'], `${c.dir}/テスト仕様書-単体-仮を決めた版-1.html`);
  // designing-black-box-test-cases が使う名前(番号なし、番号あり、結果入り)は数えない
  fs.writeFileSync(path.join(c.dir, 'テストケース-単体-3.json'), '{}');
  fs.writeFileSync(path.join(c.dir, 'テストケース-結果-単体-9.json'), '{}');
  assert.equal(load(run(c)).o['新しい版のファイル名'], NAME(1), '同じ中身なら前の版のまま');
  fs.writeFileSync(path.join(c.dir, NAME(3)), '{}');
  assert.equal(load(run(c)).o['新しい版のファイル名'], NAME(4));
  const other = path.join(c.root, '別');
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other, NAME(7)), '{}');
  c.out = other;
  const o = load(run(c)).o;
  assert.equal(o['新しい版のファイル名'], NAME(8));
  assert.equal(o['テスト仕様書の HTML のパス'], `${other}/テスト仕様書-単体-仮を決めた版-8.html`);
});

test('新しい版は、書く中身のフォルダと出力先のフォルダに、同じ中身で直接書かれる', { skip: AJV_SKIP }, () => {
  const c = setup([[1, '/members/new'], [2, '押す']]);
  const o = load(run(c)).o;
  assert.equal(o['変更なし'], false);
  const draft = path.join(c.tmp, '書く中身', NAME(1));
  assert.ok(fs.readFileSync(draft).equals(fs.readFileSync(o['新しい版のパス'])));
  assert.ok(!('書く一覧' in o), '実行者が書き写す書く一覧を持たない');
});

test('今回決めた仮が 0 件で、前の版と中身が 1 字も同じなら、書かず、その版を新しい版とする(変更なし)', { skip: AJV_SKIP }, () => {
  const c = setup([[1, '/members/new'], [2, '押す']]);
  const first = load(run(c)).o;
  assert.equal(first['変更なし'], false);
  // 前の版を、新しい入力にする: 決めた仮だけ(決めた値の一覧が空)で流し直すと、中身が同じになる
  fs.copyFileSync(first['新しい版のパス'], path.join(c.dir, 'テストケース-単体.json'));
  fs.writeFileSync(path.join(c.tmp, '決めた値の一覧.json'), JSON.stringify({ '版': '1', '決めた値': [], '今は決めない': [3, 4] }));
  const mtime = fs.statSync(first['新しい版のパス']).mtimeMs;
  fs.rmSync(path.join(c.tmp, '書く中身'), { recursive: true, force: true });
  const second = load(run(c)).o;
  assert.equal(second['変更なし'], true);
  assert.equal(second['新しい版のファイル名'], NAME(1));
  assert.equal(second['新しい版のパス'], first['新しい版のパス']);
  assert.equal(second['新しい版の番号'], 1);
  assert.equal(second['テスト仕様書の HTML のパス'], first['テスト仕様書の HTML のパス']);
  assert.equal(fs.statSync(first['新しい版のパス']).mtimeMs, mtime, '前の版を書き直さない');
  assert.deepEqual(fs.readdirSync(c.dir).filter((n) => /仮を決めた版/.test(n)), [NAME(1)], '次の番号の版を書かない');
  assert.ok(fs.existsSync(path.join(c.tmp, '書く中身')), '書く中身のフォルダは作る(step 7-2 の確かめが読む)');
  // 中身が違えば、次の番号で書く
  fs.writeFileSync(path.join(c.tmp, '決めた値の一覧.json'), JSON.stringify({ '版': '1', '決めた値': [{ '仮の番号': 3, '決めた値': '下', '決めた人': 'a', '決めた日': '2026-01-02', '由来': '今回の答え' }], '今は決めない': [4] }));
  const third = load(run(c)).o;
  assert.equal(third['変更なし'], false);
  assert.equal(third['新しい版のファイル名'], NAME(2));
});

test('前の版が出力先のフォルダでなく JSON があるフォルダにあるときは、中身が同じでも、出力先のフォルダに次の番号で書く', { skip: AJV_SKIP }, () => {
  const c = setup([[1, '/members/new']]);
  const first = load(run(c)).o;
  const other = path.join(c.root, '別の出力先');
  fs.copyFileSync(first['新しい版のパス'], path.join(c.dir, 'テストケース-単体.json'));
  fs.writeFileSync(path.join(c.tmp, '決めた値の一覧.json'), JSON.stringify({ '版': '1', '決めた値': [], '今は決めない': [2, 3, 4] }));
  c.out = other;
  const o = load(run(c)).o;
  assert.equal(o['変更なし'], false);
  assert.equal(o['新しい版のパス'], `${other}/${NAME(2)}`);
});

test('形に外れる決めた値の一覧(中間の JSON)を読む直前に、終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  const c = setup([]);
  fs.writeFileSync(path.join(c.tmp, '決めた値の一覧.json'), JSON.stringify({ '版': '1', '決めた値': [{ '仮の番号': 1 }], '今は決めない': [] }));
  const r = run(c);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: /);
});

test('新しい版が shared/テストケース.sql の終了コード 0 に通る', { skip: AJV_SKIP }, () => {
  const c = setup([[1, '/members/new'], [2, '押す'], [3, '下']], [4]);
  const { o } = load(run(c));
  const r = spawnSync(process.execPath, [checker, 'shared/テストケース.sql', `元=${o['新しい版のパス']}`], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('決めた値が 0 件でも新しい版が作れ(前の版がなければ番号 1)、中身は元と同じになる', { skip: AJV_SKIP }, () => {
  const c = setup([]);
  const { o, data } = load(run(c));
  assert.equal(o['置き換えた欄の件数'], 0);
  assert.deepEqual(data, c.data);
});

test('節にない仮の番号を決めた値が指すときは、終了コード 1 になる', { skip: AJV_SKIP }, () => {
  const c = setup([[99, '値']]);
  const r = run(c);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: /);
});

test('引数が足りないときは、終了コード 2 になる', { skip: AJV_SKIP }, () => {
  assert.equal(spawnSync(process.execPath, argv(path.dirname(script), 'make-new-version.mjs', []), { encoding: 'utf8' }).status, 2);
});
