#!/usr/bin/env node
// 目的: make-temp-path.mjs の 消す が、出力先のフォルダごとの中間成果物だけを消し、別の出力先のものと関係のないファイルを残し、引数の誤りで終了コード 2 になるかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../make-temp-path.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmpRoot = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'remove-temp-'));
after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));
// 一時フォルダを tmpRoot にして実行するため、環境変数 TMPDIR を渡す
const env = { ...process.env, TMPDIR: tmpRoot };
const node = (script, ...a) => spawnSync(process.execPath, [path.join(here, '..', script), ...a], { encoding: 'utf8', env });
const make = (dir, ...a) => node('make-temp-path.mjs', dir, ...a).stdout.trim();

test('出力先のフォルダごとの中間成果物だけを消す', () => {
  const mine = [make('/x/y/docs', '空欄', '5-3-工程'), make('/x/y/docs', '指摘の材料'), make('/x/y/docs', '部分', '1')];
  const image = make('/x/y/docs', '画像');
  const other = make('/x/z/docs', '指摘の材料');
  const unrelated = path.join(tmpRoot, '関係のないファイル.json');
  for (const f of [...mine, other, unrelated]) fs.writeFileSync(f, '{}');
  fs.mkdirSync(image);
  fs.writeFileSync(path.join(image, 'a.png'), 'x');
  const r = node('make-temp-path.mjs', '/x/y/docs', '消す');
  assert.equal(r.status, 0, r.stderr);
  for (const f of [...mine, image]) assert.ok(!fs.existsSync(f), f + ' が残った');
  assert.ok(fs.existsSync(other), '別の出力先のファイルを消した');
  assert.ok(fs.existsSync(unrelated), '関係のないファイルを消した');
});
test('消すものがなくても終了コード 0', () => {
  assert.equal(node('make-temp-path.mjs', '/x/y/nothing', '消す').status, 0);
});
test('引数がないときは終了コード 2', () => {
  assert.equal(node('make-temp-path.mjs', '消す').status, 2);
});
