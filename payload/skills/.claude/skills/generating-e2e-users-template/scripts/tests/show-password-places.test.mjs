#!/usr/bin/env node
// 目的: show-password-places.mjs の openCommand が、環境ごとの開くコマンドと、' を持つパスの囲み方を作るかと、onPath が PATH のフォルダにあるコマンドだけを見つけるかと、引数がないときに 2 で終わるかを確かめる。
// 引数: なし
// 読むもの: 1 つ上の scripts/show-password-places.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openCommand, onPath } from '../show-password-places.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-password-places.mjs');
assert.equal(openCommand('mac', '/work/a.env'), "open '/work/a.env'", 'macOS は open');
assert.equal(openCommand('linux-gui', '/work/a.env'), "xdg-open '/work/a.env'", '画面のある Linux は xdg-open');
assert.equal(openCommand('mac', "/a/b'c"), "open '/a/b'\\''c'", "' を持つパスは '\\'' にする");
assert.equal(openCommand('wsl', '/work/b.env', () => { throw new Error('wslpath がない'); }), "explorer.exe '/work/b.env'", 'wslpath がないときは、パスをそのまま使う');
const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'places-test-'));
try {
  fs.writeFileSync(path.join(dir, 'xdg-open'), '');
  assert.equal(onPath('xdg-open', ['/ない', dir].join(path.delimiter)), true, 'PATH のフォルダにあるコマンドを見つける');
  assert.equal(onPath('xdg-open', '/ない'), false, 'PATH のフォルダにないコマンドは、ないとする');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2, '引数がないときは 2');
console.log('show-password-places.test.mjs: すべて合格');
