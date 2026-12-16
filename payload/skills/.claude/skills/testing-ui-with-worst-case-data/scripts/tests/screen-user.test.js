#!/usr/bin/env node
// 目的: screen-user.js のテスト。役割の一覧を上から順に問うた答えから初めの値を決めること、かぎかっこの中が役割の呼び名と全部同じときだけ名指しの利用者を書くこと(applyNamed)、開く役割.json の中身を返しファイルは書かないこと(roleRecord)、コマンドの引数を持たないこと、最初に決めた利用者を screen-user.json に控えること。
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
t('applyNamed は、かぎかっこの中の字が役割の呼び名と全部同じときだけ screen-user.json に役割を書き、当たらないときは何も書かず null を返す', () => {
  const kit = kitWith(ROLES), d = fs.mkdtempSync(path.join(tmp, 'tmp-'));
  assert.strictEqual(S.applyNamed(kit, d, '「店」で'), null);
  assert.ok(!fs.existsSync(path.join(d, 'screen-user.json')));
  assert.strictEqual(S.applyNamed(kit, d, 'かぎかっこがない文'), null);
  assert.deepStrictEqual(S.applyNamed(kit, d, '「店長」で'), { role: '店長', source: 'ユーザーの指定' });
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(d, 'screen-user.json'), 'utf8')), { role: '店長', source: 'ユーザーの指定' });
});
t('roleRecord は、開く役割.json の中身を返し、ファイルは書かない。名指しの利用者のときは、使う人が指定した根拠を持つ', () => {
  const kit = kitWith(ROLES), d = fs.mkdtempSync(path.join(tmp, 'tmp-'));
  w(path.join(d, 'kit.json'), JSON.stringify({ authState: { value: '店員', evidence: { file: 'a', line: 1, quote: 'abcd' }, roleAnswers: ans(['店員', 'はい']) } }));
  w(path.join(d, 'target.json'), JSON.stringify({ componentName: '注文' }));
  assert.deepStrictEqual(S.roleRecord(kit, d), { screen: '注文', role: '店員', evidence: { file: 'a', line: 1, quote: 'abcd' } });
  S.applyNamed(kit, d, '「店長」で');
  const named = S.roleRecord(kit, d);
  assert.deepStrictEqual([named.role, named.screen, named.evidence.source], ['店長', '注文', 'ユーザーが step 6-8 で指定した利用者']);
  assert.ok(!fs.existsSync(path.join(d, '開く役割.json')) && !fs.existsSync(path.join(kit, 'screens', '注文', '開く役割.json')));
});
t('roleRecord は、利用者が「最初の利用者」のときは null を返し、target.json か kit.json を読めないときは Error を投げる', () => {
  const kit = kitWith(ROLES), d = fs.mkdtempSync(path.join(tmp, 'tmp-'));
  assert.throws(() => S.roleRecord(kit, d), /target\.json の componentName を読めない/);
  w(path.join(d, 'target.json'), JSON.stringify({ componentName: '注文' }));
  assert.throws(() => S.roleRecord(kit, d), /kit\.json の authState を読めない/);
  w(path.join(d, 'kit.json'), JSON.stringify({ authState: { value: S.FIRST_USER, evidence: { file: 'a', line: 1, quote: 'abcd' } } }));
  assert.strictEqual(S.roleRecord(kit, d), null);
});
t('screen-user.js は、コマンドの引数を持たず、実行しても何も出さず何も書かない(ほかのスクリプトが読み込む関数だけ)', () => {
  const kit = kitWith(ROLES), d = fs.mkdtempSync(path.join(tmp, 'tmp-'));
  for (const args of [['--list', '--kit', kit], ['--kit', kit, '--tmp', d, '--named', '「店長」で'], ['--save', '--kit', kit, '--tmp', d]]) {
    const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'screen-user.js'), ...args], { encoding: 'utf8' });
    assert.deepStrictEqual([r.status, r.stdout, r.stderr], [0, '', '']);
  }
  assert.deepStrictEqual(fs.readdirSync(d), []);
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
