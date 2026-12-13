#!/usr/bin/env node
// 目的: make-sample.mjs が、リファレンスの state.json の雛形と同じキーを同じ順に持つ state.json の見本だけを書き、流すたびに同じ中身を書くことと、引数がないときに終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のスクリプトと、../references/画面の状態のファイルの形.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(scripts, 'make-sample.mjs');
const ref = fs.readFileSync(path.join(scripts, '..', 'references', '画面の状態のファイルの形.md'), 'utf8');

test('雛形と同じキーの見本を書き、2 回流して同じ中身になる', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const out = path.join(tmp, '見本');
    const go = () => spawnSync(process.execPath, [script, out], { encoding: 'utf8' });
    assert.equal(go().status, 0);
    const p = path.join(out, 'output', '2026-12-09-1030', 'ui', 'state.json');
    const first = fs.readFileSync(p, 'utf8');
    // 雛形のコードブロックの、字下げが空白 2 つの行のキーを、並ぶ順に取る。
    const block = (ref.match(/^````json\n([\s\S]*?)\n````$/m) || ['', ''])[1];
    const keys = [...block.matchAll(/^ {2}"(\w+)":/gm)].map((m) => m[1]);
    assert.ok(keys.length > 16);
    assert.deepEqual(Object.keys(JSON.parse(first)), keys);
    assert.deepEqual(fs.readdirSync(out, { recursive: true }).sort(), ['output', path.join('output', '2026-12-09-1030'), path.join('output', '2026-12-09-1030', 'ui'), path.join('output', '2026-12-09-1030', 'ui', 'state.json')].sort());
    assert.equal(go().status, 0);
    assert.equal(fs.readFileSync(p, 'utf8'), first);
    assert.equal(spawnSync(process.execPath, [script]).status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
