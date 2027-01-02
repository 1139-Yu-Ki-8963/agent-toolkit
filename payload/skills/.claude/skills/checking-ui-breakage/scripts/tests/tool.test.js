#!/usr/bin/env node
// 目的: tool.js が、.tools/node_modules のパッケージ(mustache、parse5、es-module-lexer)を読めることと、ないパッケージの名前で「パッケージがない: <名前>(<パス>)」の Error を投げることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: scripts/tool.js、<スキルのフォルダ>/.tools/node_modules のパッケージ
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
// 使い方: node --test scripts/tests/tool.test.js
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { SKILL_DIR, TOOLS_DIR, toolPath, tool, parse5, lexer, launchChromium } = require('../tool.js');

test('パッケージの置き場は、スキルのフォルダの .tools/node_modules とする', () => {
  assert.equal(SKILL_DIR, path.resolve(__dirname, '..', '..'));
  assert.equal(TOOLS_DIR, path.join(SKILL_DIR, '.tools', 'node_modules'));
  assert.equal(toolPath('mustache'), path.join(TOOLS_DIR, 'mustache'));
});

test('tool は、CommonJS のパッケージ(mustache)を同期で読む', () => {
  assert.equal(tool('mustache').render('{{a}}', { a: '値' }), '値');
});

test('tool は、ないパッケージの名前とパスを挙げた Error を投げる', () => {
  assert.throws(() => tool('no-such-tool'), (e) => e instanceof Error && e.message.startsWith('パッケージがない: no-such-tool(' + toolPath('no-such-tool') + ':'));
});

test('ないパッケージの Error は、入れてよいかを聞く step 1-2 へ進むための終了コード 127 を持つ', () => {
  assert.throws(() => tool('no-such-tool'), (e) => e.終了 === 127);
});

// 架空の playwright を置いたツールのフォルダで、起動の失敗の文ごとの Error を見る。text が null のときは、playwright を置かない。
function fakeTools(text) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'tool-test-'));
  if (text === null) return dir;
  const pw = path.join(dir, 'node_modules', 'playwright');
  fs.mkdirSync(pw, { recursive: true });
  fs.writeFileSync(path.join(pw, 'index.js'), 'exports.chromium = { launch: async () => { throw new Error(' + JSON.stringify(text) + '); } };\n');
  return dir;
}
for (const [名, 文, 終了] of [['playwright がない', null, 127], ['Chromium の本体がない', "browserType.launch: Executable doesn't exist at /架空/chrome", 127], ['サンドボックスが起動を止めた', 'browserType.launch: Target page has been closed', undefined]]) {
  test('launchChromium は、' + 名 + 'とき、終了コードの欄を ' + 終了 + ' にする', async () => {
    const dir = fakeTools(文);
    try { await assert.rejects(launchChromium(dir, {}), (e) => e.終了 === 終了 && e.message.startsWith('パッケージがない: ') === (終了 === 127)); }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
}

test('ブラウザを起動するスクリプトは、playwright がないとき、聞く step 1-2 へ進む文を出して 127 で終わる', () => {
  const dir = fakeTools(null);
  try {
    const write = (n, v) => { const p = path.join(dir, n); fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v)); return p; };
    write('values.json', { sets: {} }); write('draft.json', { fixes: [] });
    write('confirmed-input.json', { 作る範囲: 'すべての流れ', 点検の道: 'API' });
    const m = { tools: dir, outDir: dir, values: path.join(dir, 'values.json'), url: 'http://127.0.0.1:9/', api: { path: '/api/x', rows: '' } };
    const run = (s, ...a) => spawnSync(process.execPath, [path.join(__dirname, '..', s), ...a], { encoding: 'utf8' });
    for (const [s, ...a] of [['measure-breaks.js', '--capture', path.join(dir, 'measure.json')], ['measure-breaks.js', path.join(dir, 'measure.json')], ['take-photos.js', path.join(dir, 'measure.json')], ['measure-screen.js', '--tmp', dir, '--from', 'start']]) {
      write('measure.json', m);
      const r = run(s, ...a);
      assert.equal(r.status, 127, s + ' ' + a[0] + '\n' + r.stderr);
      assert.match(r.stderr, /^理由: パッケージがない: playwright/m);
      assert.match(r.stderr, /ユーザーが次にすること: step 1-2 へ進む/);
    }
    write('db-run.json', { cwd: dir, photos: 'node ng.js' });
    write('ng.js', "console.log('Error: パッケージがない: playwright(/架空)'); process.exit(1);\n");
    const r = run('run-db-test.js', '--step', 'photos', '--tmp', dir);
    assert.equal(r.status, 127, r.stderr);
    assert.match(r.stderr, /ユーザーが次にすること: step 1-2 へ進む/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('parse5 は、ESM の parse5 を動的 import で読み、HTML を読める', async () => {
  const p5 = await parse5();
  const doc = p5.parse('<p>架空</p>');
  assert.equal(doc.nodeName, '#document');
});

test('lexer は、init を済ませた es-module-lexer を返し、import の文を読める', async () => {
  const m = await lexer();
  const [imports] = m.parse('import x from "./a.js";');
  assert.equal(imports.length, 1);
  // 2 回目の呼び出しでも、同じく読めることを見るため。
  assert.equal((await lexer()).parse('export const a = 1;')[1].length, 1);
});
