#!/usr/bin/env node
// 目的: check-result.mjs が、step 2-8 の種別の表と step 3-1 の直しの案の見本を通し、「いいえ」と「決まらない」で中止の 2 行と終了コード 5 を、形の外れ、根拠の引用の外れ、パスの外れ、一覧の抜けで、欄の場所と直し方の行と終了コード 1 を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のスクリプトと scripts/tests/見本/。スクリプトが読む references/ の形のファイルとつながりの一覧と、.tools/ の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { prepared, run, readTmp, writeTmp, cleanup } from './fixture.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
after(cleanup);

const check = (c, step) => run(c, 'check-result.mjs', step, c.tmp);
const edit = (c, f) => { const v = readTmp(c, '直しの案.json'); f(v); writeTmp(c, '直しの案.json', v); };

test('見本の種別の表と直しの案は終了コード 0', { skip: AJV_SKIP }, () => {
  const c = prepared();
  assert.equal(check(c, '2-8').status, 0, check(c, '2-8').stderr);
  const r = check(c, '3-1');
  assert.equal(r.status, 0, r.stderr);
});

test('種別の表の有無が「いいえ」のときは、規約集が読み込まれていない理由で中止する', { skip: AJV_SKIP }, () => {
  const c = prepared();
  writeTmp(c, '種別の表.json', { 種別の表の有無: 'いいえ', 種別の表: [] });
  const r = check(c, '2-8');
  assert.equal(r.status, 5);
  assert.match(r.stderr, /^理由: 規約集 skill-template-rule の規則「テストケースは種別を 1 つ持つ」の表が、文脈にあると決められない/);
  writeTmp(c, '種別の表.json', { 種別の表の有無: 'はい', 種別の表: [] });
  assert.match(check(c, '2-8').stderr, /^\/種別の表: .*行が 0 件。直し方: /);
});

test('判断が「決まらない」のときは中止する', { skip: AJV_SKIP }, () => {
  const c = prepared();
  edit(c, (v) => { v['ケース'][1]['判断']['追加する対象'] = '決まらない'; });
  const r = check(c, '3-1');
  assert.equal(r.status, 5);
  assert.match(r.stderr, /^理由: 直しの案に、決まらないものがある\(ケース 3 の「追加する対象」\)。/);
  edit(c, (v) => { v['ケース'][1]['期待する結果'] = { 直すか: '決まらない' }; v['ユーザーに見せる一覧'][0]['直せない項目'] = '決まらない'; });
  const both = check(c, '3-1');
  assert.equal(both.status, 5, both.stderr);
  assert.match(both.stderr, /ケース 1 の「直せない項目」.*ケース 3 の期待する結果の「直すか」/);
});

test('外れた直しの案は、外れた箇所と直し方の行を出す', { skip: AJV_SKIP }, () => {
  // 外れの行は、欄の場所を頭に持ち、値が文の途中に入るので、確かめる語の前後を決めずに、語の並びだけを比べる
  const bad = [
    [(v) => { v['ケース'][1]['期待する結果']['後の文'] = 'エラーの件数が 1 件である'; }, /合う判定が「AI が読んで判定する」で、行の「判定」の値「値を比べる」と違うのに/],
    [(v) => { v['ユーザーに見せる一覧'].push({ ケースの番号: '3', 直せない項目: '判定', 理由: 'x' }); }, /行の「判定」の値と同じなのに、「判定」の行がある/],
    [(v) => { v['ケース'].pop(); }, /直すケース 5 が、1 件ずつない/],
    [(v) => { v['ケース'][1]['期待する結果']['後の文'] = '<パス> を読めない'; }, /<> で囲んだ語句を持つ/],
    [(v) => { v['期待の根拠'][0]['行'] = 3; }, /\/期待の根拠\/0\/引用: .*SKILL.md の 3 行に引用がない/],
    [(v) => { v['ケース'][1]['追加するファイル'][0]['パス'] = 'other/x.json'; }, /パス other\/x.json が、実行の記録の中止の理由の文が書くパスか、その下のパスでない/],
    [(v) => { v['ユーザーに見せる一覧'] = []; }, /ケース 1 は確かめ方が「スクリプトで確かめる」なのに/],
    [(v) => { v['ケース'][0]['追加するファイル'] = [{ パス: 'a.txt', 既にある: 'いいえ', 中身: '' }]; }, /ケース 1 は追加する対象でないのに、件がある/],
    [(v) => { v['ケース'][1]['追加するファイル'][0] = { パス: 'config/levels.json', 既にある: 'はい', 元のファイル: '/abs', 変える箇所: [] }; }, /\/ケース\/1\/追加するファイル\/0\/元のファイル: 値が正規表現 \^~ に合わない/],
    [(v) => { v['ケース'][2]['判断']['追加する対象'] = 'はい'; v['ケース'][2]['判断']['中止の理由にパスがある'] = 'いいえ'; }, /ケース 5 は中止の理由にパスがないのに/],
    [(v) => { v['期待の根拠'].shift(); }, /「直す」のケース 3 の根拠が 1 件でない/],
    [(v) => { v['期待の根拠'][0]['ファイル'] = fileURLToPath(import.meta.url); v['期待の根拠'][0]['行'] = 2; v['期待の根拠'][0]['引用'] = '目的'; }, /が、テスト対象のスキルのフォルダの下にない/],
    [(v) => { delete v['ケース'][1]['追加するファイル'][0]['中身']; }, /欄「中身」を足す/],
    [(v) => { v['ケース'][1]['ケースの番号'] = '9'; }, /値 9 が 読んだ判定の記録.json の \/直すケースの番号\/\* にない/],
  ];
  for (const [f, re] of bad) {
    const c = prepared();
    edit(c, f);
    const r = check(c, '3-1');
    assert.equal(r.status, 1, String(re));
    assert.match(r.stderr, re);
    assert.match(r.stderr, /直し方: /);
  }
});

test('根拠が種別の表のときは、欄「種別の表の根拠」の性質が種別の表にあるかを確かめる', { skip: AJV_SKIP }, () => {
  const c = prepared();
  edit(c, (v) => { v['期待の根拠'].shift(); v['種別の表の根拠'] = [{ ケースの番号: '3', 性質: '保守性' }]; });
  assert.equal(check(c, '3-1').status, 0);
  edit(c, (v) => { v['種別の表の根拠'][0]['性質'] = 'ない性質'; });
  assert.match(check(c, '3-1').stderr, /値 ない性質 が 種別の表.json/);
  assert.equal(run(c, 'check-result.mjs', '9-9', c.tmp).status, 2);
});
