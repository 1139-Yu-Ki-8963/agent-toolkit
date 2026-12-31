#!/usr/bin/env node
// 目的: コマンドのスクリプトが、スキルのフォルダをリンクのパスで指して実行したときも、実体のパスで実行したときと同じく動くことを確かめる(リンクのパスで何もせずに終了コード 0 で終わる誤りを見つける)
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の scripts/ の直下の、部品 直接か で見分けるスクリプトと、全部のスキルのスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { 全部のスキル, 直接動くスクリプト, 自分で比べるスクリプト } from '../../../共通/scripts/tests/直接の実行.mjs';

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-through-link-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const LINK = path.join(D, 'skill');
fs.symlinkSync(SKILL, LINK, 'junction');
const names = 直接動くスクリプト(path.join(SKILL, 'scripts'));
const run = (root, name) => spawnSync(process.execPath, [path.join(root, 'scripts', name)], { cwd: D, encoding: 'utf8' });

test('どのスキルのスクリプトにも、直接動かしたかを process.argv[1] で自分で比べる物(部品 直接か を使わない前の書き方)がない', () => {
  assert.deepEqual(自分で比べるスクリプト(全部のスキル), []);
});

test('リンクのパスで引数なしで実行した結果が、実体のパスで実行した結果と同じで、何かを出力する', () => {
  assert.ok(names.length > 0);
  for (const name of names) {
    const real = run(SKILL, name);
    const link = run(LINK, name);
    assert.deepEqual([link.status, link.stdout, link.stderr], [real.status, real.stdout, real.stderr], name);
    assert.notEqual(link.stdout + link.stderr, '', `${name} がリンクのパスで何もしない`);
  }
});
