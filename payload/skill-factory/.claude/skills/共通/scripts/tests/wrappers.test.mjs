#!/usr/bin/env node
// 目的: 共通の決まり 決まり/まとめ.sql/囲みの差.sql が、同じ class の囲みが入れ子になる直しと、囲みが増える直しと、囲みと class のほかを変えない直しを見分けることと、2 つのスキルが読む 決まり/まとめ.sql/囲みの差.sql が同じ中身であることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 共通/scripts/決まり/まとめ.sql/囲みの差.sql と、もう片方のスキル(checking-ui-against-design-md か fixing-ui-against-design-md)が読む 決まり/まとめ.sql/囲みの差.sql(あるときだけ)
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import スキル from '../スキル.js';
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';
const SKILLS = path.join(path.dirname(fs.realpathSync(fileURLToPath(import.meta.url))), '..', '..', '..');
const compare = (b, a) => judgeSync({ rules: path.join(SKILLS, '共通', 'scripts', '決まり/まとめ.sql/囲みの差.sql'), inputs: { 対: { 中身: [{ b, a }] } } }).出す物.結果[0];
const nestedWrappers = (b, a) => compare(b, a).入れ子;
const addedClasses = (b, a) => compare(b, a).足;
const onlyWrappers = (b, a) => compare(b, a).だけ;

test('同じ class の囲みを 2 回足すと入れ子として返す', () => {
  const before = '<form><input></form>';
  const after = '<div class="box"><div class="box"><form><input></form></div></div>';
  assert.deepEqual(nestedWrappers(before, after), ['box']);
  assert.deepEqual(addedClasses(before, after), ['box']);
});

test('間に別の要素があっても返す', () => {
  const after = '<div class="box"><p><section class="box">x</section></p></div>';
  assert.deepEqual(nestedWrappers('<p>x</p>', after), ['box']);
});

test('並んだ囲み、元からある入れ子、余白の class は返さない', () => {
  assert.deepEqual(nestedWrappers('', '<div class="box">a</div><div class="box">b</div>'), []);
  const nested = '<div class="box"><div class="box">a</div></div>';
  assert.deepEqual(nestedWrappers(nested, nested), []);
  assert.deepEqual(nestedWrappers('', '<div class="mt-10"><div class="mt-10">a</div></div>'), []);
  assert.deepEqual(addedClasses('', '<div class="px-4 mb-2">a</div>'), []);
});

test('JSX の className と、属性の中の式と、コメントの中のタグを扱う', () => {
  assert.deepEqual(nestedWrappers('', '<div className="k"><div className={"k"}>a</div></div>'), ['k']);
  assert.deepEqual(nestedWrappers('', '<div class="k" title="a>b" onClick={() => 1 > 0}><DIV class=k/></div>'), ['k']);
  assert.deepEqual(nestedWrappers('', '<div class="k"><!-- <div class="k"> -->{/* <div class="k"> */}</div>'), []);
});

test('onlyWrappers は囲みと class のほかを変えないときだけ true', () => {
  const before = '<form id="f"> <input> </form>';
  assert.equal(onlyWrappers(before, '<div class="w">' + before + '</div>'), true);
  assert.equal(onlyWrappers('<div class="a">x</div>', '<div class="a b">x</div>'), true);
  assert.equal(onlyWrappers(before, '<div class="w" id="z">' + before + '</div>'), false);
  assert.equal(onlyWrappers(before, before.replace('<input>', '<input required>')), false);
});

test('class が 2 つ以上ある囲みは、class ごとに数える', () => {
  assert.deepEqual(nestedWrappers('<p>x</p>', '<div class="box wide"><div class="box"><p>x</p></div></div>'), ['box']);
  assert.deepEqual(addedClasses('<div class="a">x</div>', '<div class="a b">x</div>'), ['b']);
  assert.deepEqual(nestedWrappers('<div class="a"><div class="b">x</div></div>', '<div class="a b"><div class="b">x</div></div>'), ['b']);
});

test('引用符の中の > と、文字列を持つ { } と、改行の違いで数を間違えない', () => {
  assert.deepEqual(nestedWrappers('', '<div className="k" data-x={"}"}><div className="k">a</div></div>'), ['k']);
  assert.deepEqual(nestedWrappers('', "<div class='k' title='<div class=\"k\">'>a</div>"), []);
  assert.deepEqual(nestedWrappers('', '<div className="k" title={`a${"b"}>`}>a</div><div className="k">b</div>'), []);
  assert.equal(onlyWrappers('<p>a</p>\r\n', '<div class="k">\n<p>a</p>\n</div>\n'), true);
});

test('空白のない比較と、{ } の中のコメントのアポストロフィで、囲みを見落とさない', () => {
  const twice = '<div className="k"><div className="k">a</div></div>';
  assert.deepEqual(nestedWrappers('', 'for (let i = 0; i<n; i++) x();\n' + twice), ['k']);
  assert.deepEqual(nestedWrappers('', '<div className="k" onClick={() => { /* don\'t */ go(); }}><div className="k">a</div></div>'), ['k']);
  assert.deepEqual(nestedWrappers('', '<div className="k" onClick={() => { // don\'t\n go(); }}><div className="k">a</div></div>'), ['k']);
});

// 部品は 2 つのスキルに同じ中身で置く。片方のスキルだけを配った環境では、比べる相手がないので飛ばす
const pair = ['checking', 'fixing'].map((n) => path.join(SKILLS, `${n}-ui-against-design-md`, 'scripts', '../../共通/scripts/決まり/まとめ.sql/囲みの差.sql'));
test('突き合わせのスキルと直すスキルが読む 決まり/まとめ.sql/囲みの差.sql は、同じ中身である', { skip: pair.every((p) => スキル.exists(p)) ? false : 'もう片方のスキルがない' }, () => assert.equal(スキル.read(pair[0], 'utf8'), スキル.read(pair[1], 'utf8')));

test('{ } の中の、逆斜線の付いた引用符と、正規表現の中の引用符で、後ろのタグを見落とさない', () => {
  for (const attr of ["title={'don\\'t'}", 'pattern={/[\'"/]/}']) {
    const before = `<div className="k" ${attr}><div>a</div></div>`;
    assert.deepEqual(nestedWrappers(before, before.replace('<div>', '<div className="k">')), ['k'], attr);
  }
});

test('文字列をつなぐ式の className は、記号を class として数えない', () => {
  assert.deepEqual(addedClasses('<p>a</p>', '<div className={"a" + x + "b"}><p>a</p></div>'), []);
});
