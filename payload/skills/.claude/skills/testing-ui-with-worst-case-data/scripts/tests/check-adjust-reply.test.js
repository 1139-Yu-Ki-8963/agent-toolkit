#!/usr/bin/env node
// 目的: check-adjust-reply.js が、返り値の形の外れと、記録の 2 回続いた外れで中止し、記録の 1 回目の外れで「記録の外れ」と次に伝えることを残し、合格の返り値を止まった段ごとの道にし、不合格の返り値を同じ失敗が続いた回数で「続け方を聞く」か「やり直す」にし、判断の材料を作るかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../check-adjust-reply.js、../adjust.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'check-adjust-reply.js');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-adjust-reply-test-'));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
let n = 0;
const put = (d, name, v) => fs.writeFileSync(path.join(d, name), typeof v === 'string' ? v : JSON.stringify(v));
const NOTES = { failure: '行が出ない', probe: 'なし', checks: [], hooks: [{ name: 'afterOpen', what: '開いたあと 1.5 秒待つ', why: '一覧が初めの表示に戻る' }], attempts: ['行が出ない'] };
function tmp(reply, notes) {
  const d = path.join(root, 'w' + (n++)); fs.mkdirSync(d);
  put(d, 'adjust-reply.txt', reply);
  put(d, 'adapter-notes.json', notes || NOTES);
  return d;
}
const run = (d, called) => spawnSync(process.execPath, [SCRIPT, '--tmp', d].concat(called ? ['--called', called] : []), { encoding: 'utf8' });
const json = r => { assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
const PASS = '結果: 合格\n変えた差し込み口: afterOpen\n調べたこと: 開いて 1 秒後に戻る\n';
const PRE_PASS = '結果: 合格\n書き直した記入: kit-db.json の login\n調べたこと: ログインの列が違った\n';

test('合格の返り値は、測る段では「合格」、測る前の段では止まった段ごとの道になり、呼んだ回を記録する', () => {
  const d = tmp(PASS);
  assert.deepEqual(json(run(d)), { result: '合格', count: 1 });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, 'adjust-rounds.json'), 'utf8')).rounds, [{ called: null, result: '合格' }]);
  const fill = Object.assign({}, NOTES, { hooks: [], fills: [{ file: 'kit-db.json', path: 'login', what: '列を直した', why: 'server.js:3' }] });
  assert.equal(json(run(tmp(PRE_PASS, fill), '3-2')).result, '点検の道を決め直す');
  assert.equal(json(run(tmp(PRE_PASS, fill), '4-9')).result, '点検のテストを書き直す');
});

test('不合格の返り値は、同じ失敗が 3 回以上続いたら「続け方を聞く」、少なければ「やり直す」で、判断の材料を持つ', () => {
  const fail = '結果: 不合格\n変えた差し込み口: なし\n調べたこと: 分からない\n測るテストの失敗の 1 行目: 行が出ない\n';
  const few = json(run(tmp(fail)));
  assert.equal(few.result, 'やり直す'); assert.equal(few.failure, '行が出ない'); assert.equal(few.count, 1);
  const many = json(run(tmp(fail, Object.assign({}, NOTES, { checks: [], attempts: ['行が出ない', '行が出ない', '行が出ない'] }))));
  assert.deepEqual(many, { result: '続け方を聞く', count: 3, happening: '行が出ない', failure: '行が出ない', tried: 'afterOpen: 開いたあと 1.5 秒待つ', found: 'なし' });
});

test('記録の 1 回目の外れは「記録の外れ」と次に伝えることを残し、2 回続けて外れたら中止する', () => {
  const d = tmp(PASS, Object.assign({}, NOTES, { hooks: [] }));
  assert.deepEqual(json(run(d)), { result: '記録の外れ' });
  const s = JSON.parse(fs.readFileSync(path.join(d, 'adjust-rounds.json'), 'utf8'));
  assert.equal(s.notesMissed, true); assert.match(s.pendingTell, /^記録の外れ: 外れ: hooks: /);
  const r = run(d);
  assert.equal(r.status, 2); assert.match(r.stderr, /^理由: 調べて合わせた記録が 2 回続けて確かめに外れた\(外れ: hooks: .*\)\nユーザーが次にすること: /);
});

test('返り値が決めた形でないときと、呼び出しの誤りは、終了コード 2 と中止の 2 行', () => {
  const r = run(tmp('うまくいきました\n'));
  assert.equal(r.status, 2); assert.match(r.stderr, /^理由: 調べて合わせるサブエージェントの返り値が決めた形と違う\(うまくいきました\)\n/);
  const pre = run(tmp(PASS), '4-2');
  assert.equal(pre.status, 2, '測る前の段の返り値は「書き直した記入:」の行を持つ');
  const bad = spawnSync(process.execPath, [SCRIPT, '--bad', 'x'], { encoding: 'utf8' });
  assert.equal(bad.status, 2); assert.match(bad.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
});

test('返り値が「変えたい利用者:」の行を持つときと、調べ役が答え無しに利用者を変えたときは、同じ失敗の回数によらず「続け方を聞く」を返す', () => {
  const want = '結果: 合格\n変えた差し込み口: なし\n調べたこと: 店員では開けない\n変えたい利用者: 店長\n';
  const a = json(run(tmp(want)));
  assert.equal(a.result, '続け方を聞く'); assert.equal(a.count, 1); assert.match(a.happening, /「店長」に変えたい/);
  const b = tmp(PASS);
  put(b, 'kit.json', { authState: { value: '店長' } });
  put(b, 'adjust-rounds.json', { rounds: [], notesMissed: false, pendingTell: null, kitUser: '店員' });
  const r = json(run(b));
  assert.equal(r.result, '続け方を聞く'); assert.match(r.happening, /答え無しに/);
  const c = tmp(PASS);
  put(c, 'kit.json', { authState: { value: '店員' } });
  put(c, 'adjust-rounds.json', { rounds: [], notesMissed: false, pendingTell: null, kitUser: '店員' });
  assert.deepEqual(json(run(c)), { result: '合格', count: 1 });
});

test('使う人の答えで利用者を変えた直後は、1 回だけ「点検のテストを書き直す」を返す', () => {
  const d = tmp(PASS);
  put(d, 'screen-user.json', { role: '店長', source: 'ユーザーの指定' });
  assert.deepEqual(json(run(d)), { result: '点検のテストを書き直す', count: 1 });
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, 'adjust-rounds.json'), 'utf8')).appliedUser, '店長');
  put(d, 'adjust-reply.txt', PASS);
  assert.equal(json(run(d)).result, '合格');
});

test('「続け方を聞く」は、準備情報に役割があるときだけ、使う人が選べる役割の呼び名の一覧を欄 roles に持つ', () => {
  const want = '結果: 合格\n変えた差し込み口: なし\n調べたこと: 店員では開けない\n変えたい利用者: 店長\n';
  const d = tmp(want);
  const kit = path.join(root, 'kit' + (n++));
  fs.mkdirSync(path.join(kit, 'info'), { recursive: true });
  put(path.join(kit, 'info'), '準備情報.json', { categories: { アカウント: { roles: ['店員', '店長'].map((name, i) => ({ id: 'role-' + (i + 1), name, canDo: 'x', evidence: [] })) } } });
  put(d, 'target.json', { kitDir: kit });
  assert.deepEqual(json(run(d)).roles, ['店員', '店長']);
  assert.equal('roles' in json(run(tmp(want))), false);
});
