#!/usr/bin/env node
// 目的: read-route.js のテスト。confirmed-input.json の点検の道を 1 行で出すこと、点検の道が 3 つのどれでもないときと読めないときに、終了コード 2 と標準エラーの「理由:」「ユーザーが次にすること:」の 2 行で止まること、引数の誤りで「使い方:」を出すことを確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'read-route.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'read-route-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: 'utf8' });
const input = v => fs.writeFileSync(path.join(tmp, 'confirmed-input.json'), JSON.stringify({ '点検の道': v, '対象のパス': '架空/一覧.html' }));

try {
  for (const route of ['ブラウザ側', 'DB', 'API']) {
    t('点検の道「' + route + '」を 1 行で出し、終了コード 0 で終える', () => { input(route); const r = run('--tmp', tmp); assert.strictEqual(r.status, 0, r.stderr); assert.strictEqual(r.stdout, route + '\n'); });
  }
  t('点検の道が 3 つのどれでもないときは、終了コード 2 と理由の 2 行で止まる', () => {
    input('ほか');
    const r = run('--tmp', tmp);
    assert.strictEqual(r.status, 2);
    assert.match(r.stderr, /^理由: 点検の道を読めない\(.*どれでもない.*\)。\nユーザーが次にすること: .+\n$/);
  });
  t('confirmed-input.json がないときは、終了コード 2 と理由の 2 行で止まる', () => {
    fs.rmSync(path.join(tmp, 'confirmed-input.json'));
    const r = run('--tmp', tmp);
    assert.strictEqual(r.status, 2);
    assert.match(r.stderr, /^理由: 点検の道を読めない\(.*confirmed-input\.json を読めない/);
  });
  t('引数の誤りは、終了コード 2 と「使い方:」で止まる', () => { const r = run(); assert.strictEqual(r.status, 2); assert.match(r.stderr, /^使い方:/); });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
