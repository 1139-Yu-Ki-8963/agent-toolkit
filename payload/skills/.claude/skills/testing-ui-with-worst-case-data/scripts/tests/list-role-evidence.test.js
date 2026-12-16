#!/usr/bin/env node
// 目的: list-role-evidence.js のテスト。サーバー側のスクリプトとメニューの定義から、権限の判定の行を、ファイルと行と引用と理由の組で出すこと、候補にしない行(コメント、読み込み、定義、伏せた字かパスワードの語を持つ行、4 文字に足りない行)を出さないこと、秘密のファイルを読まないこと、一時フォルダと標準出力に同じ JSON を出すことを確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/list-role-evidence.js、scripts/read-masked.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node list-role-evidence.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const F = require('../list-role-evidence.js');

const SCRIPT = path.join(__dirname, '..', 'list-role-evidence.js');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'list-role-evidence-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + String(e.message).split('\n')[0] + ')\n'); } }
const w = (rel, text) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
w('server/orders.js', [
  '// if (user.role === "ADMIN") はコメント',            // 1
  "import { hasRole } from './auth.js';",                 // 2
  'function hasRole(user, role) {',                        // 3
  'const a = 1;',                                          // 4
  'if (user.kind === "STAFF") {',                          // 5
  '  return list();',                                      // 6
  '}',                                                     // 7
  'if (!hasRole(user, "manager")) return res.status(403).end();', // 8
  'if (req.user.password === "Kakuu-9x" && user.role === "x") ok();', // 9 パスワードの語を持つ
  'const label = shop_keeper_name;',                       // 10 役割の名前(店長 でなく shop_keeper)
  'router.get("/orders", requireLogin, list);',            // 11 権限の語と確かめの語を 1 つの名前に持つ
  'if (x) {',                                              // 12 4 文字に足りないのでなく、権限の語もない
  'if (a)',                                                // 13 4 文字に足りない
  '',
].join('\n'));
w('server/menu.py', '@login_required\ndef orders(request):\n    if request.user.is_staff:\n        pass\n');
w('menu/nav.json', '{ "items": [ { "label": "売上", "roles": ["shop_keeper"] } ] }\n');
w('secrets/users.env', 'if (user.role === "X")\n');
w('server/.env.local', 'if (user.role === "Y")\n');
const kit = path.join(root, 'e2e');
w('e2e/info/準備情報.json', JSON.stringify({ categories: { 'アカウント': { roles: [{ name: 'shop_keeper' }, { name: '店員' }] } } }));

t('条件の行で権限の語を持つ行、役割の名前を字のまま持つ行、権限の語と確かめの語を 1 つの名前に持つ行を、ファイルの名前の順、行の順に、理由つきで出す', () => {
  const r = F.selectCandidates({ base: root, files: ['server/orders.js', 'server/menu.py'], roles: ['shop_keeper', '店員'], kitDir: kit });
  assert.deepStrictEqual(r.candidates.map(x => x.file + ':' + x.line), ['server/menu.py:1', 'server/menu.py:3', 'server/orders.js:5', 'server/orders.js:8', 'server/orders.js:10', 'server/orders.js:11']);
  const c = r.candidates.find(x => x.file === 'server/orders.js' && x.line === 5);
  assert.strictEqual(c.quote, 'if (user.kind === "STAFF") {');
  assert.strictEqual(c.evidenceFile, 'server/orders.js');
  assert.match(c.reason, /条件の行に権限の語/);
  assert.match(r.candidates.find(x => x.line === 10).reason, /役割の名前「shop_keeper」/);
  assert.match(r.candidates.find(x => x.line === 11).reason, /requireLogin/);
  assert.match(r.candidates.find(x => x.file === 'server/menu.py' && x.line === 1).reason, /login_required/);
});
t('候補にしない行: コメント、読み込み、定義、パスワードの語を持つ行、4 文字に足りない行', () => {
  const r = F.selectCandidates({ base: root, files: ['server/orders.js'], roles: ['shop_keeper'], kitDir: kit });
  const lines = r.candidates.map(x => x.line);
  for (const n of [1, 2, 3, 9, 12, 13]) assert.ok(!lines.includes(n), n + ' 行目は候補にしない');
  assert.ok(!r.candidates.some(x => /password/i.test(x.quote) || x.quote.includes('<パスワードの字>')));
});
t('秘密のファイル(secrets/ の下、.env のファイル)は読まず、files にも入れない', () => {
  const r = F.selectCandidates({ base: root, files: ['secrets/users.env', 'server/.env.local', 'server/menu.py'], roles: [], kitDir: kit });
  assert.deepStrictEqual(r.files, ['server/menu.py']);
  assert.ok(r.candidates.every(x => x.file === 'server/menu.py'));
});
t('CLI: target.json の serverScripts と --menu のファイルを読み、一時フォルダの role-evidence.json と標準出力に同じ JSON(base、files、candidates)を書き、ないファイルは飛ばす', () => {
  const tmp = path.join(root, 'tmp'); fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(tmp, 'target.json'), JSON.stringify({ serverScripts: ['server/orders.js', 'ない.js'], kitDir: 'e2e' }));
  const r = spawnSync(process.execPath, [SCRIPT, '--tmp', tmp, '--root', root, '--menu', 'menu/nav.json'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.deepStrictEqual(Object.keys(out), ['base', 'files', 'candidates']);
  assert.deepStrictEqual(out.files, ['menu/nav.json', 'server/orders.js']);
  assert.ok(out.candidates.some(x => x.file === 'menu/nav.json' && /shop_keeper/.test(x.reason)), 'メニューの定義の、役割の名前の行');
  assert.ok(out.candidates.every(x => ['file', 'line', 'quote', 'evidenceFile', 'reason'].every(k => k in x)));
  const a = fs.readFileSync(path.join(tmp, 'role-evidence.json'), 'utf8');
  assert.strictEqual(a, r.stdout);
  spawnSync(process.execPath, [SCRIPT, '--tmp', tmp, '--root', root, '--menu', 'menu/nav.json'], { encoding: 'utf8' });
  assert.strictEqual(fs.readFileSync(path.join(tmp, 'role-evidence.json'), 'utf8'), a);
});
t('呼び出しの誤り(--tmp がない、target.json を読めない)は、標準エラーの 2 行と終了コード 2', () => {
  const r1 = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.strictEqual(r1.status, 2); assert.match(r1.stderr, /^理由: /m);
  const empty = path.join(root, 'empty'); fs.mkdirSync(empty);
  const r2 = spawnSync(process.execPath, [SCRIPT, '--tmp', empty], { encoding: 'utf8' });
  assert.strictEqual(r2.status, 2); assert.match(r2.stderr, /^ユーザーが次にすること: /m);
});

fs.rmSync(root, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
