#!/usr/bin/env node
// 目的: 共有の入口が、シンボリックリンク越しに実行しても、直接実行したときと同じ終了コードと出力になること
// 引数: なし(node --test で実行する)  読むもの: 1 つ上の共有のファイル  書くもの: 一時フォルダ(終わる前に消す)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SHARED = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'shared-direct-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const empty = path.join(tmp, '空');
fs.mkdirSync(empty);
for (const mode of [[], ['前提ツール'], ['形'], ['つながり']]) {
  const name = '確かめる.mjs';
  test(`${name} ${mode.join('')} は、シンボリックリンク越しに実行しても動く`, () => {
    const link = path.join(tmp, `${mode.join('')}${name}`);
    fs.symlinkSync(path.join(SHARED, name), link);
    const run = (file) => { const r = spawnSync(process.execPath, [file, ...mode], { encoding: 'utf8', cwd: empty }); return { status: r.status, stderr: r.stderr, stdout: r.stdout }; };
    const direct = run(path.join(SHARED, name));
    assert.notEqual(direct.status, 0);
    assert.notEqual(direct.stderr, '');
    assert.deepEqual(run(link), direct);
    assert.deepEqual(fs.readdirSync(empty), []);
  });
}
