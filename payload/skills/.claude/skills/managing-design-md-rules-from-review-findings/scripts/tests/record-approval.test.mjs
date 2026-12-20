#!/usr/bin/env node
// 目的: record-approval.mjs が、答えの文から案ごとの承認と却下を読み、読めない行と存在しない案を止め、同じ答えを 2 回書かないかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAnswers, record } from '../record-approval.mjs';

const plan = { 作った日時: '2026-12-20T10:00', 案: ['P001', 'P002', 'P003'].map((n, i) => ({ 識別: `plan-${String(i).repeat(16)}`, 番号: n, 内容のハッシュ: String(i + 1).repeat(64) })) };
const nums = plan.案.map((p) => p.番号);

test('承認と却下の行、範囲、すべての言い方を読む', () => {
  const r = parseAnswers('承認: 1、P002\n却下：3\n', nums);
  assert.deepEqual([...r.answers], [['P001', '承認'], ['P002', '承認'], ['P003', '却下']]);
  assert.deepEqual([...parseAnswers('すべて承認。', nums).answers].map((x) => x[1]), ['承認', '承認', '承認']);
  assert.deepEqual([...parseAnswers('承認: 1-3', nums).answers].map((x) => x[0]), ['P001', 'P002', 'P003']);
});

test('読めない行は unreadable に集める', () => {
  assert.deepEqual(parseAnswers('たぶん全部いいです', nums).unreadable, ['たぶん全部いいです']);
  assert.deepEqual(parseAnswers('承認: あ', nums).unreadable, ['承認: あ']);
});

test('record は、答えのなかった案の番号を返し、同じ答えを 2 回書かない', () => {
  const approvals = { 承認: [] };
  const first = record({ plan, approvals, text: '承認: 1\n却下: 2', day: '2026-12-20' });
  assert.equal(first.記録した件数, 2);
  assert.deepEqual(first.答えのなかった案, ['P003']);
  assert.equal(approvals.承認[0].案の識別, plan.案[0].識別);
  assert.equal(approvals.承認[0].内容のハッシュ, plan.案[0].内容のハッシュ);
  assert.equal(record({ plan, approvals, text: '承認: 1', day: '2026-12-20' }).記録した件数, 0);
});

test('読めない行か存在しない案があるときは、止まる', () => {
  assert.throws(() => record({ plan, approvals: { 承認: [] }, text: '承認: 1\nよろしく', day: '2026-12-20' }), /答えの文を読めない/);
  assert.throws(() => record({ plan, approvals: { 承認: [] }, text: '承認: 9', day: '2026-12-20' }), /案 P009 はない/);
});

test('答えの文のファイルが 2 つ以上のときは、「すべて承認」が、その組の案だけに当たる', () => {
  const big = { 作った日時: '2026-12-20T10:00', 案: Array.from({ length: 12 }, (_, i) => ({ 識別: `plan-${String(i).padStart(16, '0')}`, 番号: `P${String(i + 1).padStart(3, '0')}`, 内容のハッシュ: String(i % 10).repeat(64) })) };
  const approvals = { 承認: [] };
  const r = record({ plan: big, approvals, texts: ['却下: 3\n承認: 1、2', 'すべて承認'], day: '2026-12-20' });
  const answerOf = (n) => approvals.承認.find((a) => a.案の識別 === big.案[n - 1].識別)?.答え;
  assert.equal(answerOf(3), '却下');
  assert.equal(answerOf(11), '承認');
  assert.equal(answerOf(12), '承認');
  assert.equal(answerOf(4), undefined);
  assert.deepEqual(r.答えのなかった案, ['P004', 'P005', 'P006', 'P007', 'P008', 'P009', 'P010']);
});
