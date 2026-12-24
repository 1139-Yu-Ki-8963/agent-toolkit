#!/usr/bin/env node
// 目的: plan.mjs が、検証計画書を読み、題材の外を指すパスを止め、前の版の状態を今の形に直し、段階の合否を決めるかを確かめる
// 引数: なし
// 読むもの: ../../references/ の、試すスクリプトが読む形のファイルとつながりの一覧と指示文
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { put, setup } from './fixture.mjs';
import { answerList, assertPlain, firstMessage, itemList, loadState, parsePlan, runRecords, snapshot, splitRow, stageResult } from '../plan.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('plan.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('plan');
  try {
    const plan = parsePlan(fs.readFileSync(p.plan, 'utf8'));
    assert.equal(plan.段階.length, 1);
    assert.equal(firstMessage(plan.段階[0]), '一覧を作って\n質問されたら、次のとおり答える。\n読む人は誰ですか: 新しい職員です\n');
    assert.equal(firstMessage({ 依頼の文: '作って', 回答: [] }), '作って\n');
    assert.deepEqual(splitRow('| a | b \\| c |'), ['a', 'b | c']);
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.throws(() => assertPlain(p.subject, '../origin'), /外を指す/);
    fs.symlinkSync(p.origin, path.join(p.subject, 'link'));
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.throws(() => assertPlain(p.subject, 'link/SKILL.md'), /シンボリックリンク/);
    assert.deepEqual(Object.keys(snapshot(p.subject)), ['app.txt']);
    // 識別を持たない前の版の状態は、識別と番号を加えて読む
    put(path.join(p.verification, '状態.json'), JSON.stringify({ 回: [{ 番号: 1, キー: 'k', 段階: '1', skill: ['a'], 範囲: 'x', 有効: false, 結果: { 条件: { 1: 'いいえ' }, 止まりの外れ: [] }, 外れ: [{ 番号: '1', 内容: 'x' }], 手順と違う動き: ['y'], 根拠: { 1: 'z' } }], 直し: [{ 回: 1, 原因: [{ 番号: '1', 原因: 'skill' }], 直し: [{ ファイル: 'a/SKILL.md', 前の文: 'b', 後の文: 'c', 理由: 'd' }] }], 止めた理由: null, 残った流す担当: [], 決まりの直しの案: [] }));
    const at = { 検証用のフォルダ: p.verification, 題材: p.subject };
    put(path.join(p.verification, 'runs', '1', '出力の一覧.json'), JSON.stringify({ 書いたか変えたファイル: ['a.md'], 消えたファイル: [] }));
    const old = loadState(at);
    assert.equal(JSON.parse(fs.readFileSync(path.join(p.verification, 'runs', '1', '出力の一覧.json'), 'utf8')).書いたか変えたファイル[0].パス, 'a.md', '前の版の出力の一覧も移す');
    assert.deepEqual(runRecords(at, old)[1], { 根拠: { 1: 'z' }, 手順と違う動き: ['y'], 写しの確かめ: null });
    assert.equal(old.直し[0].直し[0].行, null);
    assert.equal(itemList('文', ['a'])[0].識別, itemList('文', ['b', 'a'])[1].識別, '並びが変わっても識別は同じ');
    assert.equal(old.直し[0].番号, 1);
    assert.equal(old.直し[0].原因[0].外れの識別, old.回[0].外れ[0].識別, '直しの原因は、外れを識別で指す');
    assert.ok(old.回[0].識別 && old.回[0].外れ[0].識別);
    const conditions = [{ 番号: '1', キー: 'k', 決まり方: 'AI の判断', 流す回数: 3, はいの回数: 2 }];
    const run = (a) => ({ キー: 'k', 有効: true, 結果: { 条件: answerList(1, { 1: a }), 止まりの外れ: [] } });
    const result = (answers) => stageResult({ 条件: conditions }, { 回: answers.map(run) }, { キー: 'k' });
    assert.equal(result(['いいえ']), '未了');
    assert.equal(result(['いいえ', 'いいえ']), '外れ');
    assert.equal(result(['はい', 'いいえ', 'はい']), '合格');
  } finally {
    p.remove();
  }
});
