#!/usr/bin/env node
// 目的: check-list-json.mjs が、一覧の JSON を共通の確かめ(形と、規則の番号が DESIGN.md にあること)と引用の確かめ(そのファイルのその行にあること)で確かめ、これまで手で確かめていた外れ(必須の欄がない、書いていない欄がある、規則の番号が DESIGN.md にない、引用が行にない、一覧の版が違う)が、同じく終了コード 1 の外れになることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-list-json.mjs、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { world, round, finding, checkAndWrite, run, readJson } from './helper.mjs';

const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
function written() {
  const w = world('check-list-json');
  worlds.push(w);
  const r = round(w);
  assert.equal(checkAndWrite(w, r, [finding(w, 'Colors-01', 3), finding(w, 'Layout-01', 7)]).status, 0);
  return { w, r, file: r.listFile };
}
const edit = (file, fn) => { const j = readJson(file); fn(j); fs.writeFileSync(file, JSON.stringify(j)); };
const check = (c, ...flags) => run('check-list-json.mjs', c.file, c.w.design, c.w.proj, ...flags);

test('書いた一覧は合格(終了コード 0)', { skip: AJV_SKIP }, () => assert.equal(check(written()).status, 0));

test('必須の欄がない、書いていない欄がある、値の型が違う、番号の書式が違うときは、終了コード 1 で欄の場所を出す', { skip: AJV_SKIP }, () => {
  const c = written();
  edit(c.file, (j) => { delete j.runs[0].results[0].message; });
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(check(c).stderr, /\/runs\/0\/results\/0\/message: 必須の欄がない/);
  const d = written();
  edit(d.file, (j) => { j.runs[0].results[0].properties.余分 = 1; });
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(check(d).stderr, /形にない欄がある/);
  const e = written();
  edit(e.file, (j) => { j.runs[0].results[0].properties.number = '1'; });
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(check(e).stderr, /properties\/number: 値の型が integer でない/);
  const f = written();
  edit(f.file, (j) => { j.runs[0].results[0].partialFingerprints['fileQuote/v1'] = 'abc'; });
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(check(f).stderr, /正規表現/);
  assert.equal(check(f).status, 1);
});

test('規則の番号が DESIGN.md にないと、終了コード 1 で、ruleId の場所を出す。--no-links なら合格', { skip: AJV_SKIP }, () => {
  const c = written();
  edit(c.file, (j) => { j.runs[0].results[0].ruleId = 'Colors-99'; j.runs[0].tool.driver.rules[0].id = 'Colors-99'; });
  const x = check(c);
  assert.equal(x.status, 1);
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(x.stderr, /\/runs\/0\/results\/0\/ruleId: 値 Colors-99 が DESIGN.md に語としてない/);
  assert.equal(check(c, '--no-links').status, 0);
});

test('引用が指摘の行にないと、終了コード 1 で場所を出す。--no-quotes なら合格。複数行の引用と範囲の行の引用は合格', { skip: AJV_SKIP }, () => {
  const c = written();
  edit(c.file, (j) => { j.runs[0].results[0].locations[0].physicalLocation.region.snippet.text = 'ない引用'; });
  const x = check(c);
  assert.equal(x.status, 1);
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(x.stderr, /locations\/0\/physicalLocation\/region\/snippet\/text: a\.css の 3 行から 3 行に引用がない/);
  assert.equal(check(c, '--no-quotes').status, 0);
  const d = written();
  edit(d.file, (j) => { const r = j.runs[0].results[0].locations[0].physicalLocation.region; r.endLine = 4; r.snippet.text = 'x3: v3;\nx4: v4;'; });
  assert.equal(check(d).status, 0);
});

test('規則が消えた結果は番号の確かめから、前の回の写し(なくなった)は引用の確かめから外す', { skip: AJV_SKIP }, () => {
  const c = written();
  edit(c.file, (j) => {
    const res = j.runs[0].results[0];
    res.ruleId = 'Colors-99';
    j.runs[0].tool.driver.rules[0].id = 'Colors-99';
    res.properties.規則が消えた = true;
    res.properties['前の回との比較'] = 'なくなった';
    res.locations[0].physicalLocation.region.snippet.text = '直されて、もうない引用';
  });
  assert.equal(check(c).status, 0);
});

test('一覧が読めないときと引数が違うときは、終了コード 2 か 1 で、標準エラーに理由を出す', { skip: AJV_SKIP }, () => {
  const c = written();
  assert.equal(run('check-list-json.mjs', c.file).status, 2);
  const x = run('check-list-json.mjs', path.join(c.w.base, 'ない.json'), c.w.design, c.w.proj);
  assert.equal(x.status, 2);
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(x.stderr, /を読めない/);
});
