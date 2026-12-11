#!/usr/bin/env node
// 目的: assets/fill-users-env.mjs が node:util の parseEnv を読み込まずに、自前の parseEnvText で .env の形を読むことと、parseEnvText が、雛形とパスワードのファイルの書き方(引用符なし、' と " と ` で囲む値、# の注記、export、\r\n)を、parseEnv と同じ値に読むことを確かめる(parseEnv との比べは、テストを流す Node.js が parseEnv を持つときだけ行う)
// 引数: なし
// 読むもの: 1 つ上の 1 つ上の assets/fill-users-env.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import util from 'node:util';
import { fileURLToPath } from 'node:url';
import { parseEnvText } from '../../assets/fill-users-env.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, '..', '..', 'assets', 'fill-users-env.mjs'), 'utf8');
assert.ok(!/from 'node:util'|parseEnv\s*\(/.test(source.replace(/parseEnvText/g, '')), 'fill-users-env.mjs は node:util の parseEnv を使わない(Node.js 20.12.0 より前の版でも動かすため)');

const text = [
  '# 注記の行',
  'E2E_USER_A_ID=kita-clerk',
  'E2E_USER_A_ROLE=北店のclerk',
  "E2E_USER_A_PASSWORD='a b#c'",
  'E2E_USER_B_ID="o\'k"',
  'E2E_USER_B_PASSWORD=`x"y\'z`',
  'export E2E_USER_C_ID=plain # 後ろの注記',
  'E2E_USER_C_PASSWORD=',
  'E2E_USER_D_ID=crlf\r',
  '',
].join('\n');
const got = parseEnvText(text);
assert.deepEqual(got, {
  E2E_USER_A_ID: 'kita-clerk',
  E2E_USER_A_ROLE: '北店のclerk',
  E2E_USER_A_PASSWORD: 'a b#c',
  E2E_USER_B_ID: "o'k",
  E2E_USER_B_PASSWORD: 'x"y\'z',
  E2E_USER_C_ID: 'plain',
  E2E_USER_C_PASSWORD: '',
  E2E_USER_D_ID: 'crlf',
}, '書き方ごとの値を読む');
if (typeof util.parseEnv === 'function') {
  const want = util.parseEnv(text);
  for (const k of Object.keys(got)) assert.equal(got[k], want[k], `${k} を parseEnv と同じ値に読む`);
}
console.log('fill-users-env-parse.test.mjs: すべて合格');
