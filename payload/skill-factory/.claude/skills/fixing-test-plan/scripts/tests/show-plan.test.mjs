#!/usr/bin/env node
// 目的: show-plan.mjs が、直す箇所を持つケースの塊とユーザーに見せる一覧の塊を、型(assets/手順の進め方/直しの案の表示.md)のとおりに出すことと、直す箇所が 0 件のときに「直す箇所はありません。」を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のスクリプトと scripts/tests/見本/。スクリプトが読む references/ の形のファイルとつながりの一覧と、.tools/ の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepared, run, readTmp, writeTmp, cleanup } from './fixture.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
after(cleanup);

test('直す箇所を持つケースと、ユーザーに見せる一覧を出す', { skip: AJV_SKIP }, () => {
  const c = prepared();
  const r = run(c, 'show-plan.mjs', c.tmp);
  assert.equal(r.status, 0, r.stderr);
  const t = r.stdout;
  assert.ok(!t.includes('**ケース 1**'), '直す箇所のないケースは出さない');
  assert.match(t, /^\*\*ケース 3\*\*\n- 期待する結果の前: 比べる\{見出し:中止した step; 一致; なし\} 比べる\{見出し:チャットへの表示; 含む; エラーの件数: 1 件\}\n- 期待する結果の後: .*警告の件数: 0 件\}\n- 前提の状況: ログファイルがある → ログファイルがあるに levels.json を追加したもの\n- 追加するファイル: config\/levels.json\n- パス: config\/levels.json\n- 中身:/);
  assert.match(t, /\*\*ケース 5\*\*\n- 期待する結果の前: .*\n- 期待する結果の後: .*\n- 前提の状況: 直さない\n- 追加するファイル: なし\n/);
  assert.match(t, /\*\*ユーザーに見せる一覧: ケース 1\*\*\n- 直せない項目: 期待する結果\n- 理由: スクリプトで確かめるケースの期待する結果は、このスキルの範囲の外\n$/);
});

test('直す箇所が 0 件で一覧も 0 件のときは、2 行だけを出す', { skip: AJV_SKIP }, () => {
  const c = prepared();
  const v = readTmp(c, '直しの案.json');
  for (const k of v['ケース']) { k['期待する結果'] = { 直すか: '直さない' }; k['追加するファイル'] = []; }
  v['ユーザーに見せる一覧'] = [];
  writeTmp(c, '直しの案.json', v);
  assert.equal(run(c, 'show-plan.mjs', c.tmp).stdout, '直す箇所はありません。\n\nユーザーに見せる一覧: なし\n');
  assert.equal(run(c, 'show-plan.mjs').status, 2);
});
