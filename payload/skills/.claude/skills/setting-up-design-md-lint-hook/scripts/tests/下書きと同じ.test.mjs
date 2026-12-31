#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/下書きと同じ.sql が、下書きが 0 件のとき 5 で終わることを確かめる(表は空のフォルダを作れないので、ここで作る)
// 引数: なし(node --test で実行する)
// 読むもの: scripts/決まり/まとめ.sql/下書きと同じ.sql、../共通/scripts/shared/確かめる.mjs
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const S = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('下書きが 0 件のとき、終了コード 5 で終わる', (t) => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'draft-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const r = spawnSync(process.execPath, [path.join(S, '../../共通/scripts/shared', '確かめる.mjs'), path.join(S, '決まり/まとめ.sql/下書きと同じ.sql'), `下書き:=${d}`, `先:=${d}`], { encoding: 'utf8' });
  assert.equal(r.status, 5, r.stdout + r.stderr);
});
