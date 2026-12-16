#!/usr/bin/env node
// 目的: screen-user.js のテスト。役割の一覧を上から順に問うた答えから初めの値を決めること、かぎかっこの中が役割の呼び名と全部同じときだけ名指しに当てること、利用者の優先(名指し、前の実行、初めの値)、開く役割.json の書き出しを確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/screen-user.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node screen-user.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const S = require('../screen-user.js');

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'screen-user-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + String(e.message).split('\n')[0] + ')\n'); } }
const w = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const ROLES = ['店員', '店長', '本部'];
const kitWith = roles => {
  const dir = fs.mkdtempSync(path.join(tmp, 'kit-'));
  w(path.join(dir, 'info', '準備情報.json'), JSON.stringify({ categories: { アカウント: { roles: roles.map((name, i) => ({ id: 'role-' + (i + 1), name, canDo: 'x', evidence: [] })) } } }));
  return dir;
};
const ans = (...pairs) => pairs.map(([role, answer]) => (answer === 'はい' ? { role, answer, evidence: { file: 'a', line: 1, quote: 'abcd' } } : { role, answer }));

t('役割の名前は、準備情報の categories.アカウント.roles の順に読み、準備情報がないときは空', () => {
  assert.deepStrictEqual(S.rolesOf(kitWith(ROLES)), ROLES);
  assert.deepStrictEqual(S.rolesOf(path.join(tmp, 'ない')), []);
});
t('初めの値: 上から順に見て、最初の「はい」の役割にし、それより下の答えは見ない', () => {
  const d = S.decideInitial(ROLES, ans(['店員', 'いいえ'], ['店長', 'はい']));
  assert.deepStrictEqual([d.kind, d.role, S.valueOf(d)], ['役割', '店長', '店長']);
  const e = S.decideInitial(ROLES, ans(['店員', 'はい'], ['店長', '決まらない']));
  assert.strictEqual(S.valueOf(e), '店員');
});
t('初めの値: 「はい」より前に「決まらない」があれば決まらない。全部「いいえ」と役割の一覧が空は最初の利用者', () => {
  assert.strictEqual(S.decideInitial(ROLES, ans(['店員', 'いいえ'], ['店長', '決まらない'])).kind, '決まらない');
  assert.strictEqual(S.valueOf(S.decideInitial(ROLES, ans(['店員', 'いいえ'], ['店長', 'いいえ'], ['本部', 'いいえ']))), S.FIRST_USER);
  assert.strictEqual(S.valueOf(S.decideInitial([], [])), S.FIRST_USER);
});
t('初めの値: 答えの順か役割の名前が準備情報と違うとき、答えが足りないときは外れ', () => {
  assert.strictEqual(S.decideInitial(ROLES, ans(['店長', 'はい'])).kind, '外れ');
  assert.strictEqual(S.decideInitial(ROLES, ans(['店員', 'いいえ'])).index, 1);
  assert.strictEqual(S.decideInitial(ROLES, [{ role: '店員', answer: 'たぶん' }]).kind, '外れ');
});
t('名指しは、かぎかっこの中の字が役割の呼び名と全部同じときだけ当てる(「店」は「店長」にも「店員」にも当てない)', () => {
  assert.strictEqual(S.namedRole('「店長」で開いてください', ROLES), '店長');
  assert.strictEqual(S.namedRole('「店」で開いてください', ROLES), null);
  assert.strictEqual(S.namedRole('店長で開いてください', ROLES), null);
  assert.strictEqual(S.namedRole('「営業」ではなく「本部」で', ROLES), '本部');
  assert.strictEqual(S.namedRole(undefined, ROLES), null);
});
t('利用者の優先は、名指し、前の実行の開く役割.json、初めの値の順', () => {
  const kit = kitWith(ROLES);
  const A = { value: '店員' };
  assert.deepStrictEqual(S.decideUser({ kitDir: kit, screen: '注文', authState: A, named: null }), { role: '店員', source: '初めの値' });
  w(path.join(kit, 'screens', '注文', '開く役割.json'), JSON.stringify({ screen: '注文', role: '店長', evidence: 'x' }));
  assert.strictEqual(S.decideUser({ kitDir: kit, screen: '注文', authState: A, named: null }).role, '店長');
  assert.strictEqual(S.decideUser({ kitDir: kit, screen: '注文', authState: A, named: '「本部」にして' }).role, '本部');
  assert.strictEqual(S.decideUser({ kitDir: kit, screen: '注文', authState: A, named: '「店」にして' }).role, '店長');
  assert.strictEqual(S.decideUser({ kitDir: kit, screen: '会員', authState: A, named: null }).role, '店員');
});
t('CLI: --tmp の screen-user.json に決めた役割を書き、--named が役割に当たらないときは終了コード 2、--save は一時フォルダに 開く役割.json を作り、準備の一式には書かない', () => {
  const kit = kitWith(ROLES), d = fs.mkdtempSync(path.join(tmp, 'tmp-'));
  w(path.join(d, 'kit.json'), JSON.stringify({ authState: { value: '店員', evidence: { file: 'a', line: 1, quote: 'abcd' }, roleAnswers: ans(['店員', 'はい']) } }));
  w(path.join(d, 'target.json'), JSON.stringify({ componentName: '注文' }));
  const run = args => spawnSync(process.execPath, [path.join(__dirname, '..', 'screen-user.js'), ...args], { encoding: 'utf8' });
  const r = run(['--kit', kit, '--tmp', d]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(d, 'screen-user.json'), 'utf8')), { role: '店員', source: '初めの値' });
  const bad = run(['--kit', kit, '--tmp', d, '--named', '「店」で']);
  assert.strictEqual(bad.status, 2); assert.ok(/^理由: /m.test(bad.stderr) && /^ユーザーが次にすること: /m.test(bad.stderr), bad.stderr);
  assert.strictEqual(run(['--kit', kit, '--tmp', d, '--named', '「店長」で']).status, 0);
  const s = run(['--save', '--kit', kit, '--tmp', d]);
  assert.strictEqual(s.status, 0, s.stderr);
  const saved = JSON.parse(fs.readFileSync(path.join(d, '開く役割.json'), 'utf8'));
  assert.deepStrictEqual([saved.role, saved.screen], ['店長', '注文']);
  assert.ok(!fs.existsSync(path.join(kit, 'screens', '注文', '開く役割.json')));
});
t('開く役割.json は、利用者が役割の名前のときだけ一時フォルダに作る。「最初の利用者」のときは作らず「対象外」', () => {
  const kit = kitWith(ROLES), d = fs.mkdtempSync(path.join(tmp, 'tmp-'));
  w(path.join(d, 'kit.json'), JSON.stringify({ authState: { value: S.FIRST_USER, evidence: { file: 'a', line: 1, quote: 'abcd' } } }));
  w(path.join(d, 'target.json'), JSON.stringify({ componentName: '注文' }));
  assert.strictEqual(S.save(kit, d), null);
  assert.ok(!fs.existsSync(path.join(d, '開く役割.json')));
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'screen-user.js'), '--save', '--kit', kit, '--tmp', d], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr); assert.match(r.stdout, /^対象外: /);
});
t('previousRole は、前の実行の 開く役割.json の役割が、準備情報の役割の呼び名か「最初の利用者」のときだけ返す', () => {
  const kit = kitWith(ROLES), d = fs.mkdtempSync(path.join(tmp, 'tmp-'));
  w(path.join(d, 'target.json'), JSON.stringify({ componentName: '注文' }));
  assert.strictEqual(S.previousRole(kit, d), null);
  w(path.join(kit, 'screens', '注文', '開く役割.json'), JSON.stringify({ screen: '注文', role: '店長' }));
  assert.strictEqual(S.previousRole(kit, d), '店長');
  w(path.join(kit, 'screens', '注文', '開く役割.json'), JSON.stringify({ screen: '注文', role: '消えた役割' }));
  assert.strictEqual(S.previousRole(kit, d), null);
});

t('fixedRole は、最初に決めた役割を screen-user.json に控え、あとで kit.json の authState が変わっても、控えた役割を返す', () => {
  const kit = kitWith(ROLES), d = fs.mkdtempSync(path.join(tmp, 'tmp-'));
  w(path.join(d, 'target.json'), JSON.stringify({ componentName: '注文' }));
  assert.strictEqual(S.fixedRole(d, kit, { authState: { value: '店長' } }), '店長');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(d, 'screen-user.json'), 'utf8')).role, '店長');
  assert.strictEqual(S.fixedRole(d, kit, { authState: { value: '店員' } }), '店長');
});

fs.rmSync(tmp, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
