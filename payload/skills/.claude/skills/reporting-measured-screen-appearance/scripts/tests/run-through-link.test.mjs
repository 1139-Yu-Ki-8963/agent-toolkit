#!/usr/bin/env node
// 目的: コマンドのスクリプトが、スキルのフォルダをリンクのパスで指して実行したときも、実体のパスで実行したときと同じく動くことを確かめる(リンクのパスで何もせずに終了コード 0 で終わる誤りを見つける)
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の scripts/ の直下の、直接の実行を見分ける行を持つスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-through-link-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const LINK = path.join(D, 'skill');
fs.symlinkSync(SKILL, LINK, 'junction');
// テストのフォルダとデータのファイルを除き、直接の実行を見分ける行を持つ .js と .mjs のスクリプトだけを選ぶ
const names = fs.readdirSync(path.join(SKILL, 'scripts')).filter((n) => /\.m?js$/.test(n) && fs.readFileSync(path.join(SKILL, 'scripts', n), 'utf8').includes('fs.existsSync(process.argv[1])'));
const run = (root, name) => spawnSync(process.execPath, [path.join(root, 'scripts', name)], { cwd: D, encoding: 'utf8' });

test('リンクのパスで引数なしで実行した結果が、実体のパスで実行した結果と同じで、何かを出力する', () => {
  assert.ok(names.length > 0);
  for (const name of names) {
    const real = run(SKILL, name);
    const link = run(LINK, name);
    assert.deepEqual([link.status, link.stdout, link.stderr], [real.status, real.stdout, real.stderr], name);
    assert.notEqual(link.stdout + link.stderr, '', `${name} がリンクのパスで何もしない`);
  }
});
