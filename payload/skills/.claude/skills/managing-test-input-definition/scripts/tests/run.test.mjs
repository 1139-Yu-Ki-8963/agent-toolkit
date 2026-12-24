#!/usr/bin/env node
// 目的: 合格の条件と、直しの種類ごとの動きを、架空の受注と返品の例で確かめる
// 引数: なし
// 読むもの: テスト対象のスクリプトと assets のファイル
// 書くもの: 一時フォルダだけ
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { run } from '../run.mjs';
import { createDefinition } from '../definition.mjs';
import vm from 'node:vm';
import { F } from '../field-names.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(p, 'utf8');
const voc = JSON.parse(read(path.join(SKILL, 'assets', '言葉の一覧.json')));
const DEF = '入力/入力の定義.json';
const SCREEN = '入力/入力の定義を確かめる.html';

const dirs = [];
const temp = () => { const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'def-')); dirs.push(d); return d; };
after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

function project(change) {
  const dir = temp();
  // 資料は、定義のフォルダ(入力/)の下に置く
  fs.mkdirSync(path.join(dir, '入力', '資料', '返品'), { recursive: true });
  fs.writeFileSync(path.join(dir, '入力', '資料', '返品', '業務フロー.md'), '# 返品\n');
  const def = createDefinition(voc);
  def[F.folders]['業務の資料'] = '資料';
  def[F.mapping]['結合'][0]['資料'].push({ '種類': '業務の資料', 'パス': '{業務}/業務フロー.md' });
  change?.(def);
  fs.writeFileSync(path.join(dir, DEF), JSON.stringify(def));
  return dir;
}
const call = (dir, action, fixes) => run(action, DEF, fixes === undefined ? '' : JSON.stringify(fixes), dir);
const defOf = (dir) => JSON.parse(read(path.join(dir, DEF)));
const unchanged = (dir, fn) => {
  const before = read(path.join(dir, DEF));
  const result = fn();
  assert.equal(read(path.join(dir, DEF)), before);
  assert.equal(fs.existsSync(path.join(dir, SCREEN)), false);
  return result;
};
const text = (r) => r.lines.join('\n');

test('条件 1: 正しい定義を確かめると 0 で、何も書かない', () => {
  const dir = project();
  const r = unchanged(dir, () => call(dir, '確かめる'));
  assert.equal(r.code, 0, text(r));
});

test('条件 2: 情報の名前を 1 字変えると 1 で、名前が出る', () => {
  const dir = project((d) => { d[F.mapping]['結合'][0]['情報'] = '承認や画面遷移の経路x'; });
  const r = unchanged(dir, () => call(dir, '確かめる'));
  assert.equal(r.code, 1);
  assert.match(text(r), /承認や画面遷移の経路x/);
});

test('条件 3: 空の総合の行に資料を足すと、行ができて定義と画面が書かれる', () => {
  const dir = project((d) => { d[F.mapping]['総合'] = []; });
  const r = call(dir, '直す', [{ '直し': '資料を足す', '工程': '総合', '情報': '担い手', '種類': '業務の資料', 'パス': '返品/業務フロー.md', '見出し': '担い手' }]);
  assert.equal(r.code, 0, text(r));
  assert.deepEqual(defOf(dir)[F.mapping]['総合'], [{ '情報': '担い手', '資料': [{ '種類': '業務の資料', 'パス': '返品/業務フロー.md', '見出し': '担い手' }] }]);
  assert.ok(fs.existsSync(path.join(dir, SCREEN)));
});

test('条件 4: 受け付けない種類のフォルダは書けない', () => {
  const dir = project();
  const r = unchanged(dir, () => call(dir, '直す', [{ '直し': 'フォルダを書く', '種類': '画面設計', 'フォルダ': '資料' }]));
  assert.equal(r.code, 1);
  assert.match(text(r), /画面設計/);
});


test('条件 5: 一覧に無い決めごとは 1', () => {
  const dir = project();
  const r = unchanged(dir, () => call(dir, '直す', [{ '直し': '決めを替える', '工程': '結合', '決めごと': '無い決め', '決め': 'x' }]));
  assert.equal(r.code, 1);
});

test('外れは 1 回で全部出し、何も書かない', () => {
  const dir = project((d) => {
    d[F.mapping]['結合'][0]['資料'] = [
      { '種類': '業務の資料', 'パス': '../外.md' },
      { '種類': '業務の資料', 'パス': '返品\\業務フロー.md' },
      { '種類': '業務の資料', 'パス': '{拠点}/a.md' },
      { '種類': '業務の資料', 'パス': '返品/無い.md' },
    ];
    delete d[F.rules];
  });
  const r = unchanged(dir, () => call(dir, '確かめる'));
  for (const word of ['..', '「\\」', '{拠点}', '返品/無い.md', F.rules]) assert.ok(text(r).includes(word), word);
});

test('フォルダの無い種類は「確かめていない」', () => {
  const dir = project((d) => { d[F.mapping]['結合'][1]['資料'].push({ '種類': '詳細設計', 'パス': 'x.md' }); });
  const r = call(dir, '確かめる');
  assert.equal(r.code, 0, text(r));
  assert.match(text(r), /確かめていない/);
});

test('資料と備考とフォルダとパスの中の値の直し', () => {
  const dir = project();
  const row = { '工程': '結合', '情報': '承認や画面遷移の経路' };
  const r = call(dir, '直す', [
    { '直し': '備考を書く', ...row, '備考': 'メモ' },
    { '直し': '資料を消す', ...row, 'パス': '{業務}/業務フロー.md' },
    { '直し': 'パスの中の値を消す', '値': '{業務}' },
    { '直し': 'パスの中の値を足す', '値': '{拠点}', '決まり方': 'フォルダにあるものを全部' },
    { '直し': '種類を消す', '種類': '業務の資料' },
    { '直し': '備考を書く', ...row, '備考': '' },
  ]);
  assert.equal(r.code, 0, text(r));
  const d = defOf(dir);
  assert.deepEqual(d[F.mapping]['結合'][0], { '情報': '承認や画面遷移の経路', '資料': [] });
  assert.deepEqual(d[F.values], [{ '値': '{拠点}', '決まり方': 'フォルダにあるものを全部' }]);
  assert.deepEqual(d[F.folders], {});
});

test('拒む直し', () => {
  const row = { '工程': '結合', '情報': '承認や画面遷移の経路' };
  for (const fix of [
    { '直し': '資料を足す', ...row, '種類': '業務の資料', 'パス': '{業務}/業務フロー.md' },
    { '直し': '資料を消す', ...row, 'パス': '無い.md' },
    { '直し': '種類を消す', '種類': '業務の資料' },
    { '直し': 'パスの中の値を足す', '値': '{業務}', '決まり方': 'チャットで渡す' },
    { '直し': 'パスの中の値を消す', '値': '{業務}' },
    { '直し': '知らない' },
    { '直し': '__proto__' },
  ]) {
    const dir = project();
    const r = unchanged(dir, () => call(dir, '直す', [fix]));
    assert.equal(r.code, 1, JSON.stringify(fix));
  }
});

test('新しく作る: 作れて、2 回目は書き換えない', () => {
  const dir = temp();
  const r = call(dir, '新しく作る');
  assert.equal(r.code, 0, text(r));
  assert.deepEqual(defOf(dir)[F.values], [{ '値': '{業務}', '決まり方': 'チャットで渡す' }]);
  assert.equal(call(dir, '確かめる').code, 0);
  const before = read(path.join(dir, DEF));
  assert.equal(call(dir, '新しく作る').code, 1);
  assert.equal(read(path.join(dir, DEF)), before);
});

test('画面を作り直す: 定義は変えず HTML だけを書く。コマンドとしても動く', () => {
  const dir = project();
  const before = read(path.join(dir, DEF));
  execFileSync('node', [path.join(SKILL, 'scripts', 'run.mjs'), '画面を作り直す', DEF], { cwd: dir });
  assert.equal(read(path.join(dir, DEF)), before);
  const html = read(path.join(dir, SCREEN));
  assert.doesNotMatch(html, /<(link|img|iframe)\b|<script[^>]+src=|@import|url\(|\bfetch\(/);
  for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(code);
  const bad = spawnSync('node', [path.join(SKILL, 'scripts', 'run.mjs'), '消す', DEF], { cwd: dir });
  assert.equal(bad.status, 2);
});



test('ファイル名だけの指定は、0 件、1 件、2 件以上で決まり、新しく作るは探さない', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-resolve-'));
  try {
    const name = '入力の定義.json';
    assert.throws(() => run('確かめる', name, '', tmp), /定義が無い/);
    assert.equal(run('新しく作る', 'a/' + name, '', tmp).code, 0);
    assert.equal(run('確かめる', name, '', tmp).code, 0);
    assert.equal(run('新しく作る', name, '', tmp).code, 0);
    assert.ok(fs.existsSync(path.join(tmp, name)));
    const many = run('確かめる', name, '', tmp);
    assert.equal(many.code, 3);
    assert.deepEqual(many.lines, ['候補: a/' + name, '候補: ' + name]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('資料のフォルダの相対パスは、定義のファイルがあるフォルダから数え、条件の表と新しい 2 つの情報を持つ定義が外れ 0 件になる', () => {
  const dir = temp();
  fs.mkdirSync(path.join(dir, '入力', '資料'), { recursive: true });
  fs.writeFileSync(path.join(dir, '入力', '資料', '返品.md'), '# 返品\n');
  const def = createDefinition(voc);
  def['チャットで渡す情報'] = def['チャットで渡す情報'].filter((c) => c['必須']);
  assert.deepEqual(def['チャットで渡す情報'].map((c) => c['情報']), ['業務の名前', '工程', 'この定義のファイル', '出力先のフォルダ']);
  def[F.folders]['業務の資料'] = '資料';
  for (const phase of ['結合', '総合']) for (const name of ['画面の項目と操作の名前', '状態の値']) def[F.mapping][phase].find((r) => r['情報'] === name)['資料'].push({ '種類': '業務の資料', 'パス': '返品.md' });
  fs.writeFileSync(path.join(dir, DEF), JSON.stringify(def));
  const r = run('確かめる', DEF, '', dir);
  assert.equal(r.code, 0, text(r));
});
