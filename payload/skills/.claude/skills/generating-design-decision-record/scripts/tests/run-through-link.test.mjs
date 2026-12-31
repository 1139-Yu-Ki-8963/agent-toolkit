#!/usr/bin/env node
// 目的: コマンドのスクリプトが、スキルのフォルダをリンクのパスで指して実行したときも、実体のパスで実行したときと同じく動くことを確かめる(リンクのパスで何もせずに終了コード 0 で終わる誤りを見つける)
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の scripts/ の直下の、部品 直接か で見分けるスクリプトと、下の全部のスクリプト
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
import { 直接動くスクリプト, 自分で比べるスクリプト } from '../../../共通/scripts/tests/直接の実行.mjs';

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-through-link-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
// スキルのフォルダへのリンクから ../../共通 をたどると、字の計算でリンクの隣になるので、スキルの置き場ごとリンクする
fs.symlinkSync(path.dirname(SKILL), path.join(D, 'スキル'), 'junction');
const LINK = path.join(D, 'スキル', path.basename(SKILL));
const names = 直接動くスクリプト(path.join(SKILL, 'scripts'));
const run = (root, name) => spawnSync(process.execPath, [path.join(root, 'scripts', name)], { cwd: D, encoding: 'utf8' });

test('このスキルのスクリプトにも、直接動かしたかを process.argv[1] で自分で比べる物(部品 直接か を使わない前の書き方)がない', () => {
  assert.deepEqual(自分で比べるスクリプト(path.join(SKILL, 'scripts')), []);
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

test('リンクのパスの 書き出す.mjs で引数なしの 決まり/まとめ.sql/decide-rule-source.sql を流すと、実体のパスと同じ終了コード 2 と中止の 2 行', () => {
  const at = (root) => spawnSync(process.execPath, [path.join(root, 'scripts', '../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/decide-rule-source.sql'], { cwd: D, encoding: 'utf8' });
  const real = at(SKILL);
  const link = at(LINK);
  assert.deepEqual([link.status, link.stdout, link.stderr], [real.status, real.stdout, real.stderr]);
  assert.equal(link.status, 2);
  assert.match(link.stderr, /^理由: .*\nユーザーが次にすること: /);
});
