#!/usr/bin/env node
// 目的: next-run.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: ../../references/ の、試すスクリプトが読む形のファイルとつながりの一覧と指示文
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { put, readPlan, setup } from './fixture.mjs';
import { answerList, runId } from '../plan.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('next-run.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('next-run');
  try {
    readPlan(p);
    assert.equal(p.run('next-run', p.tmp).status, 0);
    assert.equal(p.json('回.json').番号, 1);
    const runs = (n) => Array.from({ length: n }, (_, i) => ({ ...runId({ ...p.json('回.json'), 番号: i + 1 }), 有効: true, 外れ: [], 結果: { 条件: answerList(i + 1, { 1: 'はい', 2: 'はい', 3: 'はい' }), 止まりの外れ: [] } }));
    // 状態の条件の識別は 採点.json を指すので、回ごとに置く
    const record = (r) => put(path.join(p.verification, 'runs', String(r.番号), '採点.json'), JSON.stringify({ 回の識別: r.識別, 条件: r.結果.条件.map(({ 識別, 番号, 答え }) => ({ 識別, 番号, 合否: 答え, 根拠: 'x' })), 外れ: [], 手順と違う動き: [] }));
    runs(4).forEach(record);
    const save = (state) => put(path.join(p.verification, '状態.json'), JSON.stringify({ 直し: [], 止めた理由: null, 残った流す担当: [], 残ったコピー: [], 決まりの直しの案: [], 直したコピーの確かめ: null, 完了: false, ...state }));
    save({ 回: runs(1) });
    assert.equal(p.run('next-run', p.tmp).status, 5, '全段階が合格なら 5');
    const broken = runs(4).map((r) => ({ ...r, 有効: false }));
    save({ 回: broken });
    assert.equal(p.run('next-run', p.tmp).status, 5, '流す回数の上限で 5');
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(p.state().止めた理由, /上限 4/);
    assert.equal(p.run('next-run', p.root).status, 2);
  } finally {
    p.remove();
  }
});
