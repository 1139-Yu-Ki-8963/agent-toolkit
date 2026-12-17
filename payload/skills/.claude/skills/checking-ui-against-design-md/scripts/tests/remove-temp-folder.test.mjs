#!/usr/bin/env node
// 目的: remove-temp-folder.mjs が、このスキルの一時フォルダ(照合の記録、下書き、写真を含む)を中身ごと消すことと、名前がこのスキルの一時フォルダの名前でないフォルダを消さずに終了コード 2 と標準エラーの 2 行で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の remove-temp-folder.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'remove-temp-folder.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'remove-temp-folder-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('一時フォルダを、写真と下書きと記録を含めて、中身ごと消す', () => {
  const tmp = path.join(base, 'checking-ui-against-design-md-abc');
  fs.mkdirSync(path.join(tmp, '写真'), { recursive: true });
  fs.mkdirSync(path.join(tmp, '照合'));
  fs.writeFileSync(path.join(tmp, '写真', '1-375.png'), 'x');
  fs.writeFileSync(path.join(tmp, '勧める案.json'), 'x');
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(tmp), false);
  assert.equal(r.stdout.trim(), `消した: ${tmp}`);
});

test('このスキルの一時フォルダの名前でないフォルダは消さず、終了コード 2 と標準エラーの 2 行で止まる', () => {
  const other = path.join(base, 'other');
  fs.mkdirSync(other);
  const r = run(other);
  assert.equal(r.status, 2);
  assert.equal(fs.existsSync(other), true);
  const lines = r.stderr.trim().split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('理由: ') && lines[1].startsWith('ユーザーが次にすること: '));
  assert.equal(run().status, 2);
});
