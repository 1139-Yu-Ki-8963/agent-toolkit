#!/usr/bin/env node
// 目的: tool-facts.mjs が、正しいパッケージからは仕様の版と出力の sha256 を読み、ないパッケージと壊れたパッケージからは値なしか誤りを返すことを確かめる
// 引数: なし
// 読むもの: ../tool-facts.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import facts from '../tool-facts.mjs';

function makeTools(root, name, packageJson, bin) {
  const pkg = path.join(root, name, 'node_modules', '@google', 'design.md');
  fs.mkdirSync(path.join(pkg, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(pkg, 'package.json'), packageJson);
  fs.writeFileSync(path.join(pkg, 'dist', 'index.js'), bin);
  return path.join(root, name);
}

test('仕様の版の事実', async () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'tool-facts-'));
  try {
    const good = makeTools(tmp, 'good', '{"version":"0.4.0"}', "process.stdout.write('spec');");
    assert.deepEqual((await facts({ form: '1', tools: good })).仕様, { 版: '0.4.0', sha256: crypto.createHash('sha256').update('spec').digest('hex'), 誤り: null });
    const broken = makeTools(tmp, 'broken', '{}',"process.stderr.write('壊れた\\n'); process.exit(1);");
    assert.deepEqual((await facts({ form: '1', tools: broken })).仕様, { 版: null, sha256: null, 誤り: '壊れた' });
    assert.deepEqual((await facts({ form: '1', tools: path.join(tmp, 'ない') })).仕様, { 版: null, sha256: null, 誤り: null });
    // 値の入力がそろわないときは、何も読まない
    assert.deepEqual(await facts({}), {});
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
