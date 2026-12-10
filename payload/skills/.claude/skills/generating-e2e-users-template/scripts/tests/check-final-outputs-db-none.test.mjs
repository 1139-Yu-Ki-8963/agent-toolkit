#!/usr/bin/env node
// 目的: DB の接続の方法が「なし」でツールのフォルダを作らない流れで、step 7-1 の check-final-outputs.mjs を、このスキルの SKILL.md と、step 7-1 が並べる 2 つの名前(出力先のフォルダ、ツールのフォルダのパス)で流すと、終了コード 0 になることと、ツールのフォルダがあって表にないファイルを持つときは 1 になることを確かめる。
// 引数: なし
// 読むもの: 1 つ上の make-sample.mjs と check-final-outputs.mjs、スキルのフォルダの SKILL.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(見本の出力先のフォルダ。終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skillMd = path.join(here, '..', '..', 'SKILL.md');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-final-outputs-db-none-test-'));
const node = (script, ...args) => spawnSync(process.execPath, [path.join(here, '..', script), ...args], { encoding: 'utf8' });
try {
  assert.equal(node('make-sample.mjs', path.join(tmp, 'app')).status, 0, '見本の 3 つのファイルを書く');
  const tools = path.join(tmp, 'skill', '.tools');
  const r = node('check-final-outputs.mjs', skillMd, tmp, '出力先のフォルダ=app/e2e', `ツールのフォルダのパス=${tools}`);
  assert.equal(r.status, 0, `ツールのフォルダがないときも、step 7-1 の確かめは 0(${r.stderr})`);
  assert.ok(!fs.existsSync(tools), 'ツールのフォルダを作らない');
  assert.equal(node('check-final-outputs.mjs', skillMd, tmp, '出力先のフォルダ=app/e2e').status, 2, 'step 7-1 の名前が足りないときは 2');
  fs.mkdirSync(tools, { recursive: true });
  fs.writeFileSync(path.join(tools, 'メモ.txt'), 'x\n');
  assert.equal(node('check-final-outputs.mjs', skillMd, tmp, '出力先のフォルダ=app/e2e', `ツールのフォルダのパス=${tools}`).status, 1, 'ツールのフォルダが表にないファイルを持つときは 1');
  console.log('check-final-outputs-db-none.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
