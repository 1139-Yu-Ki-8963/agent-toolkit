#!/usr/bin/env node
// 目的: コマンドとして実行するこのスキルのスクリプトが、スキルのフォルダへのリンクを通ったパスで実行したときも、何もせずに終わらず、引数の誤りを終了コード 2 で返すことを確かめる
// 引数: なし
// 読むもの: ../ のスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { ACTIONS, SCRIPTS } from './pipeline-helper.mjs';
import { tmpDir } from './ledger-fixture.mjs';

test('リンク越しに実行しても、引数の誤りで止まる', () => {
  const tmp = tmpDir('link-path-');
  try {
    const link = path.join(tmp, 'skill');
    fs.symlinkSync(path.join(SCRIPTS, '..'), link, 'dir');
    // 動作の名前を受ける 1 本を、動作ごとに、引数なしで呼ぶ
    for (const action of ACTIONS) {
      const r = spawnSync(process.execPath, [path.join(link, 'scripts', '仕様台帳.mjs'), action], { encoding: 'utf8' });
      assert.equal(r.status, 2, `${action} の終了コード`);
      assert.match(r.stderr, /理由: /, action);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
