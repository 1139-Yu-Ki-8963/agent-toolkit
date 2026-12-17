#!/usr/bin/env node
// 目的: load-ajv.mjs が、Ajv 一式を読めるときに 3 つの部品を返し、.tools がないときに理由とユーザーが次にすることを持つ Error を投げるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const mod = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'load-ajv.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'load-ajv-'));
try {
  const { loadAjv } = await import(mod);
  delete process.env.SKILL_DATA_CHECK_TOOLS;
  const r = loadAjv();
  assert.equal(typeof r.Ajv, 'function', 'Ajv が関数');
  assert.equal(typeof r.addFormats, 'function', 'ajv-formats が関数');
  assert.equal(typeof r.ajvKeywords, 'function', 'ajv-keywords が関数');
  assert.equal(new r.Ajv({ strict: true }).validate({ type: 'string' }, 'a'), true, 'Ajv が動く');

  process.env.SKILL_DATA_CHECK_TOOLS = path.join(tmp, 'ない');
  assert.throws(() => loadAjv(), (e) => e instanceof Error && e.message.includes('理由') && e.message.includes('ユーザーが次にすること') && e.message.includes('前提ツールのインストール'), '.tools がないとき');

  fs.mkdirSync(path.join(tmp, 'から', 'node_modules'), { recursive: true });
  process.env.SKILL_DATA_CHECK_TOOLS = path.join(tmp, 'から');
  assert.throws(() => loadAjv(), (e) => e.message.includes('理由') && e.message.includes('ユーザーが次にすること'), 'node_modules が空のとき');
  console.log('load-ajv.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
