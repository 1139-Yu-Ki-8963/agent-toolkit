#!/usr/bin/env node
// 目的: make-sample.mjs が書く見本が、samples/ の見本と同じかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../make-sample.mjs、samples/ の見本、.tools/node_modules の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
test('書いた見本が、samples/ の見本と同じ名前と中身である', { skip: AJV_SKIP }, () => {
  const out = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-test-'));
  try {
    const r = spawnSync(process.execPath, [path.join(SKILL, 'scripts', 'make-sample.mjs'), out], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(fs.readdirSync(out).sort(), fs.readdirSync(path.join(SKILL, 'samples')).sort());
    for (const f of fs.readdirSync(out)) assert.equal(fs.readFileSync(path.join(out, f), 'utf8'), fs.readFileSync(path.join(SKILL, 'samples', f), 'utf8'), f);
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});
