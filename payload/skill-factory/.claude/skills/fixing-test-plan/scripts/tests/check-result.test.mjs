#!/usr/bin/env node
// 目的: check-result.mjs が、step 2-8 の種別の表と step 3-1 の直しの案の見本を通し、「ない」と「決まらない」、形の外れ、根拠の引用の外れ、パスの外れ、一覧の抜けで中止の 2 行と終了コード 1 を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のスクリプトと scripts/tests/見本/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepared, run, readTmp, writeTmp, cleanup } from './fixture.mjs';
after(cleanup);

const check = (c, step) => run(c, 'check-result.mjs', step, c.tmp);
const edit = (c, f) => { const v = readTmp(c, '直しの案.json'); f(v); writeTmp(c, '直しの案.json', v); };

test('見本の種別の表と直しの案は終了コード 0', () => {
  const c = prepared();
  assert.equal(check(c, '2-8').status, 0, check(c, '2-8').stderr);
  const r = check(c, '3-1');
  assert.equal(r.status, 0, r.stderr);
});

test('種別の表が「ない」ときは、規約集が読み込まれていない理由で中止する', () => {
  const c = prepared();
  writeTmp(c, '種別の表.json', { 種別の表の有無: 'ない', 種別の表: [] });
  const r = check(c, '2-8');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 規約集 skill-template-rule の規則「テストケースは種別を 1 つ持つ」が読み込まれていない。/);
  writeTmp(c, '種別の表.json', { 種別の表の有無: 'ある', 種別の表: [] });
  assert.match(check(c, '2-8').stderr, /欄「種別の表」が、1 件以上の配列でない。/);
});

test('判断が「決まらない」のときは中止する', () => {
  const c = prepared();
  edit(c, (v) => { v['ケース'][1]['判断']['判定が同じ'] = '決まらない'; });
  const r = check(c, '3-1');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 直しの案に、「決まらない」の判断がある\(ケース 3 の「判定が同じ」\)。/);
});

test('外れた直しの案は、外れた箇所と中止の 2 行を出す', () => {
  const bad = [
    [(v) => { v['ケース'].pop(); }, /直すケース 5 が、欄「ケース」に 1 件ずつない/],
    [(v) => { v['ケース'][1]['期待する結果']['後の文'] = '<パス> を読めない'; }, /<> で囲んだ語句を持つ/],
    [(v) => { v['ケース'][1]['期待する結果']['根拠']['行'] = 3; }, /根拠の引用が、SKILL.md の 3 行目にない/],
    [(v) => { v['ケース'][1]['追加するファイル'][0]['パス'] = 'other/x.json'; }, /パス other\/x.json が、実行の記録の中止の理由の文が書くパスか、その下のパスでない/],
    [(v) => { v['ユーザーに見せる一覧'] = []; }, /ケース 1 は確かめ方が「スクリプトで確かめる」なので/],
    [(v) => { v['ケース'][0]['追加するファイル'] = [{ パス: 'a.txt', 既にある: 'いいえ', 中身: '' }]; }, /ケース 1 は追加する対象でないので、追加するファイルを持たない/],
    [(v) => { v['ケース'][1]['追加するファイル'][0] = { パス: 'config/levels.json', 既にある: 'はい', 元のファイル: '/abs', 変える箇所: [] }; }, /元のファイルが、~ から始まるパスでない/],
    [(v) => { v['ケース'][2]['判断']['追加する対象'] = 'はい'; v['ケース'][2]['判断']['中止の理由にパスがある'] = 'いいえ'; }, /ケース 5 は中止の理由にパスがないので/],
  ];
  for (const [f, re] of bad) {
    const c = prepared();
    edit(c, f);
    const r = check(c, '3-1');
    assert.equal(r.status, 1, String(re));
    assert.match(r.stderr, re);
    assert.match(r.stderr, /理由: step 3-1 の結果が、章「結果の JSON の形」の形と合わない/);
  }
});

test('根拠が種別の表のときは、種別の表の「スキルでの期待」で確かめる', () => {
  const c = prepared();
  edit(c, (v) => { v['ケース'][1]['期待する結果']['根拠'] = { ファイル: '種別の表', 行: null, 引用: '照合のスクリプトの終了コードが、すべて 0 である' }; });
  assert.equal(check(c, '3-1').status, 0);
  assert.equal(run(c, 'check-result.mjs', '9-9', c.tmp).status, 2);
});
