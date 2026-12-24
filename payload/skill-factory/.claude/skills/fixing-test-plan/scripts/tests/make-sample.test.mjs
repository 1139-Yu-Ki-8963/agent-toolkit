#!/usr/bin/env node
// 目的: make-sample.mjs が、直したテスト計画書の見本だけを残し、流すたびに同じ中身を書くことと、引数がないときに終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のスクリプトと scripts/tests/見本/。スクリプトが読む references/ の形のファイルとつながりの一覧と、.tools/ の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { scripts, setup, cleanup } from './fixture.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
after(cleanup);

test('見本を書き、2 回流して同じ中身になる', { skip: AJV_SKIP }, () => {
  const c = setup();
  const out = path.join(c.base, '見本');
  const go = () => spawnSync(process.execPath, [path.join(scripts, 'make-sample.mjs'), out], { encoding: 'utf8' });
  assert.equal(go().status, 0);
  const p = path.join(out, 'skills/summarizing-logs/tests/テスト計画書.md');
  const first = fs.readFileSync(p, 'utf8');
  assert.match(first, /ログファイルがあるに levels.json を追加したもの/);
  assert.deepEqual(fs.readdirSync(path.dirname(p)), ['テスト計画書.md']);
  assert.equal(go().status, 0);
  assert.equal(fs.readFileSync(p, 'utf8'), first);
  assert.equal(spawnSync(process.execPath, [path.join(scripts, 'make-sample.mjs')]).status, 2);
});
