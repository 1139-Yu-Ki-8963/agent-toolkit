#!/usr/bin/env node
// 目的: prepare-test-samples.mjs が、一覧の 1 件ごとに一時フォルダの書く中身/テストの見本/<ファイルの名前> に全文を作り、組の一覧を出し、出力先のフォルダに何も書かないかと、0 件のときに空の一覧を出すかと、形の違う一覧と引数の誤りで止まるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の prepare-test-samples.mjs と references/書くテストの見本の一覧.schema.jsonと、ajv-skip.mjs が読む Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'prepare-test-samples.mjs');
const run = (tmp, list) => {
  fs.writeFileSync(path.join(tmp, 'l.json'), JSON.stringify(list));
  return spawnSync(process.execPath, [script, path.join(tmp, 'l.json'), path.join(tmp, 'out'), path.join(tmp, 'work')], { encoding: 'utf8' });
};
const withTmp = (fn) => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'prepare-test-samples-'));
  try { fn(tmp); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
};

test('1 件ごとに書く中身/テストの見本/<ファイルの名前> に全文を作り、組の一覧を出し、出力先には書かない', { skip: AJV_SKIP }, () => withTmp((tmp) => {
  fs.mkdirSync(path.join(tmp, 'work', '書く中身'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'work', '書く中身', '要件定義書.md'), '前の step の中身\n');
  const r = run(tmp, [{ ファイルの名前: 'a.csv', 全文: 'x,y\n' }, { ファイルの名前: 'b.md', 全文: '# b' }]);
  assert.equal(r.status, 0, r.stderr);
  const w = `${tmp}/work/書く中身/テストの見本`;
  assert.deepEqual(JSON.parse(r.stdout), [
    { 書くパス: `${tmp}/out/テストの見本/a.csv`, 一時フォルダの中のパス: `${w}/a.csv`, 末尾の改行: 'あり' },
    { 書くパス: `${tmp}/out/テストの見本/b.md`, 一時フォルダの中のパス: `${w}/b.md`, 末尾の改行: 'なし' },
  ]);
  assert.equal(fs.readFileSync(`${w}/a.csv`, 'utf8'), 'x,y\n');
  assert.equal(fs.readFileSync(`${w}/b.md`, 'utf8'), '# b');
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'work', '書く中身')), ['テストの見本']);
  assert.equal(fs.existsSync(path.join(tmp, 'out')), false);
}));

test('0 件のときは空の一覧と空の書く中身/ だけで終了コード 0', { skip: AJV_SKIP }, () => withTmp((tmp) => {
  const r = run(tmp, []);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), []);
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'work', '書く中身')), []);
  assert.equal(fs.existsSync(path.join(tmp, 'out')), false);
}));

test('形の違う一覧と、テストの見本/ の外を指す名前は終了コード 1、段の下と「..」で始まるだけの名前は通す', { skip: AJV_SKIP }, () => withTmp((tmp) => {
  const r = run(tmp, [{ 名前: 'a' }]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
  for (const name of ['../a.md', 'a/../../b.md', '/a.md', '\\a.md', 'C:\\a.md', 'a\\..\\b.md', '..']) {
    assert.equal(run(tmp, [{ ファイルの名前: name, 全文: 'x\n' }]).status, 1, name);
  }
  assert.equal(run(tmp, [{ ファイルの名前: 'a/b.md', 全文: 'x\n' }, { ファイルの名前: '..a.md', 全文: 'x\n' }]).status, 0);
}));

test('引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
