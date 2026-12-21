#!/usr/bin/env node
// 目的: sentences.mjs の tidy、plain、nl、join と、checkSentence の規則 S01 から S11 が、外れる文を指し、合う文を通すことと、check-sentences.mjs の終了コード 0、1、2 と標準エラーの行を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tidy, plain, nl, join, checkSentence } from '../sentences.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-sentences.mjs');
const nos = (s, sc) => checkSentence(s, sc).map((v) => v.番号);
const OK_SOUGOU = '締め日の前のとき、かつ在庫があるとき、未出荷の受注がある状態で、受注担当者が出荷を指示すると、出荷が完了になる。また、当月の請求に計上される。';
const SC_SOUGOU = { 名前: '受注の出荷', 条件: [{ 名前: '締め日', 値: '前' }, { 名前: '在庫', 値: 'あり' }] };
const SC_NAIBU = { 名前: '受注の引き渡し', 区分: '内部結合' };

test('tidy、plain、nl、join は、日本語の文字の隣の空白と括弧を整える', () => {
  assert.equal(tidy('2 か月'), '2か月');
  assert.equal(tidy('WF を 開く'), 'WFを開く');
  assert.equal(plain('受注（確認）を 登録(再送)する'), '受注を登録する');
  assert.equal(nl(['受注 を', '出荷']), '受注を・出荷');
  assert.equal(join(['受注 を', '出荷']), '受注を、出荷');
});

test('合う文は、1 件も外れない', () => {
  assert.deepEqual(nos(OK_SOUGOU, SC_SOUGOU), []);
  assert.deepEqual(nos('受注画面から出荷指示画面へ進むと、受注番号と数量が出荷指示の画面に表示される。【仮-a】', SC_NAIBU), []);
  assert.deepEqual(nos('定期実行になると、受注の件数が会計システムで登録される。', { 名前: '受注の連携', 区分: '外部結合' }), []);
  assert.deepEqual(nos('申請が課長、部長の順に進み、最終承認で受注が登録される。', SC_NAIBU), []);
});

test('S01 は、コロンを持つ文を指す', () => {
  assert.ok(nos('支払方法:カードのとき、受注が登録される。', {}).includes('S01'));
  assert.ok(nos('支払方法：カードのとき、受注が登録される。', {}).includes('S01'));
  assert.ok(!nos('支払方法がカードのとき、受注が登録される。', {}).includes('S01'));
});

test('S02 は、条件の数より「とき」が少ない文を指し、値が「なし」の条件を数えない', () => {
  assert.ok(nos('在庫があるとき、出荷が完了になる。', SC_SOUGOU).includes('S02'));
  assert.ok(!nos(OK_SOUGOU, SC_SOUGOU).includes('S02'));
  const sc = { 名前: '受注', 条件: [{ 名前: '在庫', 値: 'あり' }, { 名前: '割引', 値: 'なし' }] };
  assert.ok(!nos('在庫があるとき、出荷が完了になる。', sc).includes('S02'));
});

test('S03 は、「。」で終わらない文、禁止の語尾、許さない語尾、終止形のあとの読点を指す', () => {
  assert.ok(nos('出荷が完了になる', {}).includes('S03'));
  assert.ok(nos('在庫を確認する。', {}).includes('S03'));
  assert.ok(nos('在庫を引き当てる。', {}).includes('S03'));
  assert.ok(nos('出荷が完了になる、通知が届く。', {}).includes('S03'));
  assert.ok(!nos('出荷が完了になる。また、通知が届く。', {}).includes('S03'));
  assert.ok(!nos('出荷が完了になり、通知が届く。', {}).includes('S03'));
});

test('S04 は、120 字を超える文と、読点が 8 個以上の文を指す', () => {
  assert.ok(nos(`${'あ'.repeat(30)}${'い'.repeat(30)}${'う'.repeat(30)}${'え'.repeat(31)}出荷が完了になる。`, {}).includes('S04'));
  assert.ok(nos('受注が、出荷が、請求が、入金が、在庫が、配送が、返品が、集計が、完了になる。', {}).includes('S04'));
  assert.ok(!nos('受注が、出荷が、請求が、完了になる。', {}).includes('S04'));
});

test('S05 は、2 組の括弧、入れ子、内部の記号を指し、文末の【…】を数えない', () => {
  assert.ok(nos('受注（新規）と出荷（再送）が登録される。', {}).includes('S05'));
  assert.ok(nos('受注（新規（再送））が登録される。', {}).includes('S05'));
  assert.ok(nos('受注の SC-001 が登録される。', {}).includes('S05'));
  assert.ok(nos('受注の一覧.xlsx が登録される。', {}).includes('S05'));
  assert.ok(!nos('受注（新規）が登録される。【仮-a】【仮-b】', {}).includes('S05'));
});

test('S06 は、同じ 6 字を 2 回持つ文を指す', () => {
  assert.ok(nos('出荷指示の画面で出荷指示の画面が表示される。', {}).includes('S06'));
  assert.ok(!nos('出荷指示の画面で受注番号が表示される。', {}).includes('S06'));
});

test('S07 は、日本語の文字の隣の空白を指す', () => {
  assert.ok(nos('2 か月後に受注が登録される。', {}).includes('S07'));
  assert.ok(nos('WF を通ると、受注が登録される。', {}).includes('S07'));
  assert.ok(!nos('2か月後に受注が登録される。', {}).includes('S07'));
});

test('S08 は、禁止の並びを指す', () => {
  assert.ok(nos('受注の状態の状態が変わる。', {}).includes('S08'));
  assert.ok(nos('受注のの一覧に表示される。', {}).includes('S08'));
  assert.ok(nos('空になるをきっかけに受注が登録される。', {}).includes('S08'));
  assert.ok(!nos('受注の状態が変わる。', {}).includes('S08'));
});

test('S09 は、名前が「削除」か「停止」を持つシナリオの文末を確かめる', () => {
  assert.ok(nos('受注が消える。', { 名前: '受注の削除' }).includes('S09'));
  assert.ok(!nos('受注が削除される。', { 名前: '受注の削除' }).includes('S09'));
  assert.ok(nos('配信が止まる。', { 名前: '配信の停止' }).includes('S09'));
  assert.ok(!nos('配信が停止される。', { 名前: '配信の停止' }).includes('S09'));
});

test('S10 は、外部結合の最初の句が「と」か「とき」で終わらない文を指す', () => {
  const sc = { 名前: '受注の連携', 区分: '外部結合' };
  assert.ok(nos('定期実行に、受注の件数が会計システムで登録される。', sc).includes('S10'));
  assert.ok(!nos('定期実行になると、受注の件数が会計システムで登録される。', sc).includes('S10'));
  assert.ok(!nos('定期実行に、受注の件数が会計システムで登録される。', SC_NAIBU).includes('S10'));
});

test('S11 は、承認を通らない経路の始まりと終わりの段の名前が動詞の終わりで終わる文を指す', () => {
  const sc = { 名前: '金額の修正', 区分: '内部結合', 経路の種類: '承認を通らない経路', 流れ: [{ 名前: '金額を直す' }, { 名前: '再申請' }] };
  assert.ok(nos('申請者が金額を直すと、申請が終わる。', sc).includes('S11'));
  const ok = { ...sc, 流れ: [{ 名前: '金額の修正' }, { 名前: '再申請' }] };
  assert.ok(!nos('申請者が金額を直すと、申請が終わる。', ok).includes('S11'));
  const other = { ...sc, 経路の種類: '承認の順' };
  assert.ok(!nos('申請者が金額を直すと、申請が終わる。', other).includes('S11'));
});

test('check-sentences.mjs は、合格で 0、外れで 1、引数なしと読めないファイルで 2 を返し、外れの行がシナリオの名前と規則の番号を持つ', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-sentences-'));
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  const w = (name, v) => { const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(v)); return p; };
  try {
    const good = w('合う.json', { シナリオ: [{ ...SC_SOUGOU, シナリオ文: OK_SOUGOU }] });
    const r0 = run(good);
    assert.equal(r0.status, 0);
    assert.match(r0.stdout, /合った/);
    const bad = w('外れ.json', { シナリオ: [{ 名前: '受注の出荷', シナリオ文: '支払方法: カード。' }] });
    const r1 = run(bad);
    assert.equal(r1.status, 1);
    assert.match(r1.stderr, /シナリオ「受注の出荷」: 規則 S01: .*。直し方: /);
    assert.equal(run().status, 2);
    assert.equal(run(path.join(tmp, 'ない.json')).status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
