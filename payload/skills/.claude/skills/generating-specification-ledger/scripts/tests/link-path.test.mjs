#!/usr/bin/env node
// 目的: コマンドとして実行するこのスキルのスクリプトが、スキルのフォルダへのリンクを通ったパスで実行したときも、何もせずに終わらず、引数の誤りを終了コード 2 で返すことを確かめる
// 引数: なし
// 読むもの: ../ のスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { SCRIPTS } from './pipeline-helper.mjs';
import { tmpDir } from './ledger-fixture.mjs';

test('リンク越しに実行しても、引数の誤りで止まる', () => {
  const tmp = tmpDir('link-path-');
  try {
    const link = path.join(tmp, 'skill');
    fs.symlinkSync(path.join(SCRIPTS, '..'), link, 'dir');
    // 部品は、直接実行しても何もせず、素通りとの違いを確かめられないため、main を持つスクリプト(末尾の行が guard(main) のもの)だけを選ぶ
    const names = fs.readdirSync(SCRIPTS).filter((f) => f.endsWith('.mjs') && /if \(isMain\(import\.meta\.url\)\) guard\(main\);/.test(fs.readFileSync(path.join(SCRIPTS, f), 'utf8')));
    assert.ok(names.includes('write-ledger.mjs') && names.includes('check-written-ledger.mjs'));
    for (const name of names) {
      const r = spawnSync(process.execPath, [path.join(link, 'scripts', name)], { encoding: 'utf8' });
      assert.equal(r.status, 2, `${name} の終了コード`);
      assert.match(r.stderr, /理由: /, name);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
