#!/usr/bin/env node
// 目的: match-entries.mjs が、今回の記載と前の回の仕様を、文の識別コードが同じなら同じ番号、文書の番号が同じで文の重なりが 0.5 以上なら引き継ぎ、決まらない形は同じ仕様かの問い合わせ、残りは新しい記載と消えた仕様に結び付けることを確かめる。問い合わせの文は、60 字を超える文で後ろだけが違うときに、違いの少し前から出すことも確かめる
// 引数: なし
// 読むもの: ../match-entries.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { fingerprint } from '../../../共通/scripts/台帳の部品.mjs';
import { FORM, MOVE_LIMIT, OVERLAP, inquiryOf, matchEntries } from '../../../共通/scripts/台帳の部品.mjs';

const prev = (no, text, o = {}) => ({ spec_no: no, doc: o.doc ?? 'd.md', line: o.line ?? 1, heading: o.heading ?? 'h', text, fp: fingerprint(text), doc_no: o.doc_no ?? null });
let id = 0;
const cur = (text, o = {}) => ({ entry_id: ++id, doc: o.doc ?? 'd.md', line: o.line ?? 1, heading: o.heading ?? 'h', text, fp: fingerprint(text), doc_no: o.doc_no ?? null });
const nos = (xs) => xs.map((x) => x.spec_no ?? x.entry_id);

// 文の指紋が同じ 1 件と 1 件は、同じ番号を引き継ぐ
{
  const p = prev('REQ-0001', '会員は 本を借りられる');
  const c = cur('会員は  本を借りられる');
  const r = matchEntries([p], [c]);
  assert.equal(r.carries.length, 1);
  assert.equal(r.carries[0].prev.spec_no, 'REQ-0001');
  assert.equal(r.inquiries.length + r.fresh.length + r.gone.length, 0);
}
// 文の指紋が同じ記載が 2 件以上あるときは、問い合わせる
{
  const r = matchEntries([prev('REQ-0001', '同じ文'), prev('REQ-0002', '同じ文')], [cur('同じ文')]);
  assert.equal(r.carries.length, 0);
  assert.equal(r.inquiries[0].form, FORM.同じ文);
  assert.deepEqual(nos(r.inquiries[0].prevs), ['REQ-0001', 'REQ-0002']);
}
// 文書の番号が同じで、文の重なりが下限以上なら引き継ぎ、未満なら、文書の番号を振り直した形として問い合わせる
{
  assert.equal(OVERLAP, 0.5);
  const p = prev('BD-0001', '貸出期限は、貸出日から 14 日後の日付とする', { doc_no: 'B-02' });
  const near = cur('貸出期限は、貸出日から 15 日後の日付とする', { doc_no: 'B-02' });
  const a = matchEntries([p], [near]);
  assert.equal(a.carries.length, 1, '少し変わった文は、同じ番号を引き継ぐ');
  const far = cur('まったく別の文章がここに入る', { doc_no: 'B-02' });
  const b = matchEntries([p], [far]);
  assert.equal(b.carries.length, 0);
  assert.equal(b.inquiries[0].form, FORM.番号の振り直し);
  const c = matchEntries([p, prev('BD-0002', '別の文', { doc_no: 'B-02' })], [near]);
  assert.equal(c.inquiries[0].form, FORM.同じ文書の番号);
}
// 同じ見出しの中の残りは、件数の組み合わせごとに形を決めて問い合わせる
{
  const p1 = prev('DD-00001', '前の文章 あいうえお かきくけこ', { heading: 'X' });
  const form = (ps, cs) => matchEntries(ps, cs).inquiries[0].form;
  assert.equal(form([p1], [cur('今の文章 さしすせそ たちつてと', { heading: 'X' })]), FORM.同じ見出し);
  assert.equal(form([p1], [cur('今の文章 さしすせそ', { heading: 'X' }), cur('もう 1 件 なにぬねの', { heading: 'X' })]), FORM.分かれた);
  assert.equal(form([p1, prev('DD-00002', '前の 2 件目 はひふへほ', { heading: 'X' })], [cur('今の 1 件 まみむめも', { heading: 'X' })]), FORM.まとまった);
  assert.equal(form([p1, prev('DD-00002', '前の 2 件目 はひふへほ', { heading: 'X' })], [cur('今の 1 件 まみむめも', { heading: 'X' }), cur('今の 2 件 やゆよ らりるれろ', { heading: 'X' })]), FORM.入れ替わった);
}
// 別の見出しへ移った形は、文の重なりが下限以上の組だけを問い合わせ、残りは新しい記載と消えた仕様にする
{
  const p = prev('REQ-0001', '貸出の履歴を、会員が自分で見られる', { heading: 'A' });
  const moved = cur('貸出の履歴を、会員が自分で見られるようにする', { heading: 'B' });
  const other = cur('返却は閉館時間外でも受け付ける', { heading: 'B' });
  const gone = prev('REQ-0002', '完全に消えた仕様の文', { heading: 'C' });
  const r = matchEntries([p, gone], [moved, other]);
  assert.equal(r.inquiries.length, 1);
  assert.equal(r.inquiries[0].form, FORM.移った);
  assert.deepEqual(nos(r.fresh), [other.entry_id]);
  assert.deepEqual(nos(r.gone), ['REQ-0002']);
  assert.ok(MOVE_LIMIT >= 4_000_000);
}
// 問い合わせの文は、前の回の番号と文と場所、今回の文と場所を持つ
{
  const q = inquiryOf('基本設計', FORM.同じ見出し, [prev('BD-0001', '前の文', { doc: 'a.md', line: 3 })], [cur('今の文', { doc: 'a.md', line: 4 })]);
  assert.ok(q.question.includes('BD-0001') && q.question.includes('前の文') && q.question.includes('今の文') && q.question.includes('a.md 4 行') && q.question.includes(FORM.同じ見出し));
  assert.equal(q.detail.layer, '基本設計');
  assert.equal(q.detail.prev[0].spec_no, 'BD-0001');
  assert.equal(q.detail.cur[0].doc, 'a.md');
}
// 60 字を超える文で後ろだけが違うときは、違いの少し前から出し、前の文と今の文が違って見える。前を省いた文は「...」で始まる
{
  const head = '返却日は、貸出日から数えて14日以内の日付を入力する。'.repeat(3);
  const before = `${head}延滞のときは、窓口で手続きする`;
  const after = `${head}延滞のときは、Web で手続きする`;
  // 問いの文は、前の中身と今の中身を「」で囲んで出すので、囲みの中を取り出す
  const shown = (p, c) => [...inquiryOf('基本設計', FORM.同じ見出し, [prev('BD-0001', p)], [cur(c)]).question.matchAll(/「(.*?)」/g)].map((m) => m[1]);
  const [a, b] = shown(before, after);
  assert.notEqual(a, b);
  assert.ok(a.startsWith('...') && a.includes('延滞のときは、窓口'), a);
  assert.ok(b.startsWith('...') && b.includes('延滞のときは、Web'), b);
  // 片方がもう片方の先頭の部分である長い文も、違って見える
  const [c, d] = shown(head, `${head}ただし休館日を除く`);
  assert.notEqual(c, d);
  assert.ok(d.includes('ただし休館日を除く'), d);
  // 違いが始まる所が前にあるときは、先頭から 60 字
  const [e] = shown(`窓口${head}`, `Web${head}`);
  assert.equal(e, `${`窓口${head}`.slice(0, 60)}…`);
}
// 同じ入力なら、同じ結果になる
{
  const ps = [prev('REQ-0001', 'あ い う'), prev('REQ-0002', 'え お か')];
  const cs = [cur('あ い う'), cur('き く け')];
  assert.deepEqual(JSON.stringify(matchEntries(ps, cs)), JSON.stringify(matchEntries(ps, cs)));
}
console.log('match-entries.test.mjs: すべて合格');
