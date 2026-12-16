#!/usr/bin/env node
// 目的: check-role-evidence.js のテスト。根拠の file が serverScripts かメニューの定義のファイルであること、伏せて読んだ行に引用が字のままあること、引用が伏せた字を含まないことの、当たりと外れを確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/check-role-evidence.js、scripts/read-masked.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node check-role-evidence.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { quoteReason, roleEvidenceReason } = require('../check-role-evidence.js');

const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-role-evidence-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + String(e.message).split('\n')[0] + ')\n'); } }
const w = (rel, text) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };

const kitDir = path.join(root, 'e2e'), tmp = path.join(root, 'tmp');
fs.mkdirSync(kitDir, { recursive: true });
w('server/members.js', '\n'.repeat(11) + "if (!user.hasRole('店長')) throw new Forbidden();\nconst password = \"Kakuu-9x\";\n");
w('menu/nav.json', '{ "role": "店長" }\n');
w('other.js', "user.hasRole('店長')\n");
w('tmp/target.json', JSON.stringify({ serverScripts: ['server/members.js'] }));
const ev = (file, line, quote) => ({ file, line, quote });
const check = (evidence, menuFiles) => roleEvidenceReason(evidence, { base: root, tmp, kitDir, menuFiles });

try {
  t('serverScripts のファイルの、その行に字のままある引用は通る', () => {
    assert.strictEqual(check(ev('../server/members.js', 12, "user.hasRole('店長')")), null);
  });
  t('違う行の引用と、行にない引用は外れ', () => {
    assert.match(check(ev('../server/members.js', 13, "user.hasRole('店長')")), /字のままない/);
    assert.match(check(ev('../server/members.js', 12, 'user.isAdmin')), /字のままない/);
  });
  t('serverScripts にもメニューの定義にもないファイルは外れ。メニューの定義のファイルは通る', () => {
    assert.match(check(ev('../other.js', 1, "user.hasRole('店長')")), /serverScripts にも/);
    assert.match(check(ev('../menu/nav.json', 1, '"role": "店長"')), /serverScripts にも/);
    assert.strictEqual(check(ev('../menu/nav.json', 1, '"role": "店長"'), ['menu/nav.json']), null);
  });
  t('パスワードの字は伏せて読むので、その字の引用は外れ。伏せた字を含む引用も外れ', () => {
    assert.match(check(ev('../server/members.js', 13, 'Kakuu-9x')), /字のままない/);
    assert.match(quoteReason(ev('../server/members.js', 13, '<パスワードの字>'), kitDir), /伏せた字/);
  });
  t('読めないファイルは外れ', () => {
    assert.match(quoteReason(ev('../server/none.js', 1, 'abcd'), kitDir), /読めない/);
  });
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
