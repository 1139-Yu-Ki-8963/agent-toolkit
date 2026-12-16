#!/usr/bin/env node
// 目的: find-auth-lines.js のテスト。サーバー側のスクリプトの権限の判定の行を、ファイルと行と引用の組で出すこと、秘密のファイルと秘密の値の行を出さないこと、同じ入力から同じ出力を書くことを確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/find-auth-lines.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node find-auth-lines.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { authLines } = require('../find-auth-lines.js');

const SCRIPT = path.join(__dirname, '..', 'find-auth-lines.js');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'find-auth-lines-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + String(e.message).split('\n')[0] + ')\n'); } }
const w = (rel, text) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
w('server/orders.js', 'const a = 1;\nif (user.kind === "STAFF") {\n  return list();\n}\nif (!hasRole(user, "manager")) return res.status(403).end();\nconst password = "架空の値";\n');
w('server/menu.py', '@login_required\ndef orders(request):\n    if request.user.is_staff:\n        pass\n');
w('secrets/users.env', 'if (user.kind === "X")\n');
w('server/.env.local', 'if (user.kind === "Y")\n');

t('権限の判定の行を、ファイルの名前の順、行の順に、ファイルと行と引用の組で出す', () => {
  const r = authLines(root, ['server/orders.js', 'server/menu.py']);
  assert.deepStrictEqual(r.map(x => x.file + ':' + x.line), ['server/menu.py:1', 'server/menu.py:3', 'server/orders.js:2', 'server/orders.js:5']);
  assert.strictEqual(r.find(x => x.file === 'server/orders.js' && x.line === 2).quote, 'if (user.kind === "STAFF") {');
});
t('秘密のファイル(secrets/ の下、.env のファイル)は開かず、パスワードの値の行は出さない', () => {
  const r = authLines(root, ['secrets/users.env', 'server/.env.local', 'server/orders.js']);
  assert.ok(r.every(x => x.file === 'server/orders.js'));
  assert.ok(!r.some(x => /password/i.test(x.quote)));
});
t('CLI: target.json の serverCode から auth-lines.json を書き、同じ入力から同じバイト列を書く。ないファイルは飛ばす', () => {
  const tmp = path.join(root, 'tmp'); fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(tmp, 'target.json'), JSON.stringify({ serverCode: ['server/orders.js', 'ない.js'] }));
  const r = spawnSync(process.execPath, [SCRIPT, '--tmp', tmp, '--root', root], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /^根拠の候補: server\/orders\.js:2: if \(user\.kind === "STAFF"\) \{$/m);
  const a = fs.readFileSync(path.join(tmp, 'auth-lines.json'), 'utf8');
  spawnSync(process.execPath, [SCRIPT, '--tmp', tmp, '--root', root], { encoding: 'utf8' });
  assert.strictEqual(fs.readFileSync(path.join(tmp, 'auth-lines.json'), 'utf8'), a);
  assert.strictEqual(spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }).status, 2);
});

fs.rmSync(root, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
