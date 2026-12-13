#!/usr/bin/env node
// 目的: save-check-record.mjs が、一時フォルダの中身(フォルダを含む)を照合の記録に写してから一時フォルダを消すことと、一時フォルダがないときに終了コード 2 と標準エラーの 2 行で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の save-check-record.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'save-check-record.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'save-check-record-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('中身を照合の記録に写して、一時フォルダを消す', () => {
  const tmp = path.join(base, 't');
  fs.mkdirSync(path.join(tmp, '照合'), { recursive: true });
  fs.writeFileSync(path.join(tmp, '照合', '1-1.json'), '[]');
  fs.writeFileSync(path.join(tmp, 'まとめた指摘.json'), '[]');
  const dest = path.join(base, 'r', '照合の記録');
  assert.equal(run(tmp, dest).status, 0);
  assert.ok(fs.existsSync(path.join(dest, '照合', '1-1.json')));
  assert.ok(fs.existsSync(path.join(dest, 'まとめた指摘.json')));
  assert.equal(fs.existsSync(tmp), false);
});

test('一時フォルダがないときは、終了コード 2 と標準エラーの 2 行', () => {
  const r = run(path.join(base, 'ない'), path.join(base, 'd'));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});
