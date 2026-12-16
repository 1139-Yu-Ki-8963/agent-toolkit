#!/usr/bin/env node
// 目的: show-password-places.mjs の openCommand が、環境ごとの開くコマンドと、' を持つパスの囲み方を作るかと、引数がないときに 2 で終わるかを確かめる。
// 引数: なし
// 読むもの: 1 つ上の scripts/show-password-places.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openCommand } from '../show-password-places.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-password-places.mjs');
assert.equal(openCommand('mac', '/work/a.env'), "open '/work/a.env'", 'macOS は open');
assert.equal(openCommand('linux-gui', '/work/a.env'), "xdg-open '/work/a.env'", '画面のある Linux は xdg-open');
assert.equal(openCommand('mac', "/a/b'c"), "open '/a/b'\\''c'", "' を持つパスは '\\'' にする");
assert.equal(openCommand('wsl', '/work/b.env', () => { throw new Error('wslpath がない'); }), "explorer.exe '/work/b.env'", 'wslpath がないときは、パスをそのまま使う');
assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2, '引数がないときは 2');
console.log('show-password-places.test.mjs: すべて合格');
