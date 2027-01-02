#!/usr/bin/env node
// 目的: 幅を測る.mjs が、正しい入力では画面の幅ごとの事実を返し、ブラウザのパッケージがない入力と読めないファイルの入力では、止まった事実か空を返すことを確かめる
// 引数: なし
// 読むもの: ../幅を測る.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '幅を測る.mjs');
// ツールのフォルダは読み込みのときに決まるので、別のプロセスで呼ぶ
function run(tools, input) {
  const code = `import(${JSON.stringify(pathToFileURL(script).href)}).then(async (m) => console.log(JSON.stringify(await m.default(${JSON.stringify(input)}))))`;
  // NODE_PATH を引き継ぐと、ツールのフォルダに playwright がなくても、PC に入っている playwright が読まれるので、外す
  const { NODE_PATH, ...env } = process.env;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env: { ...env, SKILL_DATA_CHECK_TOOLS: tools } });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('幅を測る', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'width-'));
  try {
    const page = path.join(tmp, '説明.html');
    fs.writeFileSync(page, '<div class="page" id="a">a</div>');
    // 実物のブラウザの代わりに、呼ばれた幅を返す playwright を置く
    const fake = path.join(tmp, 'tools');
    const mod = path.join(fake, 'node_modules', 'playwright');
    fs.mkdirSync(mod, { recursive: true });
    fs.writeFileSync(path.join(mod, 'index.js'), `exports.chromium = { launch: async () => ({ newPage: async () => ({ goto: async () => {}, evaluate: async (f, width) => [{ 幅: width }], close: async () => {} }), close: async () => {} }) };`);
    assert.deepEqual(run(fake, { ページ: page, 一式: tmp }), { 幅: { 測った: [{ 幅: 375 }, { 幅: 1280 }] } });
    // ツールのフォルダに playwright がないときは、止まった所が「ない」になる
    const empty = path.join(tmp, 'empty');
    fs.mkdirSync(empty);
    assert.equal(run(empty, { ページ: page, 一式: tmp }).幅.止まった, 'ない');
    // ページがないときは、何も返さない
    assert.deepEqual(run(fake, { ページ: path.join(tmp, 'ない.html'), 一式: tmp }), {});
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
