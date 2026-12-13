#!/usr/bin/env node
// 目的: prepare-requirements.mjs が、下書きのファイルの中身をそのまま一時フォルダの書く中身/要件定義書.md に写し、組の一覧を出し、出力先のフォルダの要件定義書.md を書かないかと、出力先のフォルダがないときと引数の誤りで止まるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の prepare-requirements.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'prepare-requirements.mjs');
const withTmp = (fn) => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'prepare-requirements-'));
  try { fn(tmp); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
};

test('下書きの中身をそのまま書く中身/要件定義書.md に写し、組の一覧を出し、出力先には書かない', () => withTmp((tmp) => {
  const out = path.join(tmp, 'out');
  fs.mkdirSync(out);
  const work = path.join(tmp, 'work');
  fs.mkdirSync(path.join(work, '書く中身'), { recursive: true });
  fs.writeFileSync(path.join(work, '書く中身', '聞き取りの記録.md'), '前の step の中身\n');
  fs.writeFileSync(path.join(work, 'd.md'), '# 要件定義書\n');
  const r = spawnSync(process.execPath, [script, path.join(work, 'd.md'), `${out}/`, work], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const inTmp = `${work}/書く中身/要件定義書.md`;
  assert.deepEqual(JSON.parse(r.stdout), [{ 書くパス: `${out}/要件定義書.md`, 一時フォルダの中のパス: inTmp, 末尾の改行: 'あり' }]);
  assert.equal(fs.readFileSync(inTmp, 'utf8'), '# 要件定義書\n');
  assert.deepEqual(fs.readdirSync(path.join(work, '書く中身')), ['要件定義書.md']);
  assert.deepEqual(fs.readdirSync(out), []);
}));

test('末尾に改行のない下書きは、欄「末尾の改行」を「なし」にする', () => withTmp((tmp) => {
  fs.writeFileSync(path.join(tmp, 'd.md'), '# 要件定義書');
  const r = spawnSync(process.execPath, [script, path.join(tmp, 'd.md'), tmp, path.join(tmp, 'work')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)[0]['末尾の改行'], 'なし');
}));

test('出力先のフォルダがないときは終了コード 1 と 2 行の理由', () => withTmp((tmp) => {
  fs.writeFileSync(path.join(tmp, 'd.md'), '# 要件定義書\n');
  const r = spawnSync(process.execPath, [script, path.join(tmp, 'd.md'), path.join(tmp, 'ない', 'フォルダ'), tmp], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*要件定義書\.md を書けない。\nユーザーが次にすること: フォルダの権限を確かめてから、もう一度実行する。\n$/);
  assert.equal(fs.existsSync(path.join(tmp, '書く中身')), false);
}));

test('引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
