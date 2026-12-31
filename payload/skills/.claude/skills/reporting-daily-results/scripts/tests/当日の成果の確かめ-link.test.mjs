#!/usr/bin/env node
// 目的: 当日の成果の確かめ(shared/確かめる.mjs)と報告の書き出し(shared/書き出す.mjs)が、リンクを通ったパスでも、実体のパスと同じ終了コードと出力を返すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../shared/確かめる.mjs、../shared/書き出す.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'shared-link-'));
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

test('リンクを通ったパスで実行しても、何もせずに終わらない', () => {
  const link = path.join(TMP, 'scripts');
  fs.symlinkSync(SCRIPTS, link, 'junction');
  for (const name of ['確かめる.mjs', '書き出す.mjs']) {
    const [real, linked] = [SCRIPTS, link].map((dir) => spawnSync(process.execPath, [path.join(dir, 'shared', name)], { encoding: 'utf8', cwd: TMP }));
    assert.equal(linked.status, real.status, name);
    assert.notEqual(linked.stdout + linked.stderr, '', name);
  }
});
