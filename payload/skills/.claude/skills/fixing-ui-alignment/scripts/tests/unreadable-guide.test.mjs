#!/usr/bin/env node
// 目的: 確かめる.mjs の --案内 が、読めない入力の次にすることを出し、渡さないときは出さないことを確かめる
// 引数: なし
// 読むもの: 共通の 確かめる.mjs(実行する)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は合格。0 でないときは不合格がある
// このスキルのテストで使うスクリプト
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '確かめる.mjs');

test('--案内 は、読めない入力の次にすることを標準エラーと問題の直し方に出し、終了コードを変えない', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'guide-'));
  try {
    fs.writeFileSync(path.join(tmp, 'r.sql'), "CREATE TABLE 要る入力(名前 TEXT); CREATE VIEW 問題 AS SELECT '' AS 場所, '' AS 理由, '' AS 直し方, 1 AS 終了 WHERE 0;");
    const run = (...a) => spawnSync(process.execPath, [script, 'r.sql', ...a], { cwd: tmp, encoding: 'utf8' });
    const plain = run('入力=ない.json');
    assert.equal(plain.stderr, '');
    for (const guide of ['step 5-2 からやり直す', '入力=step 5-2 からやり直す']) {
      const r = run('入力=ない.json', '--案内', guide);
      assert.equal(r.status, plain.status);
      assert.equal(r.stderr, '理由: ない.json: JSON として読めない(ENOENT)\nユーザーが次にすること: step 5-2 からやり直す\n');
      assert.equal(JSON.parse(r.stdout).問題[0].直し方, 'step 5-2 からやり直す');
    }
    assert.equal(run('入力=ない.json', '--案内', '別=x').stderr, '');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
