#!/usr/bin/env node
// 目的: read-test-plan.mjs が、テスト計画書の直すケースの行、前提の状況の見出しと使うケース、シナリオテストの表の行を取り出し、全文の写しを置くことと、読めないとき、表にない番号のとき、要る章か列がないときに終了コード 1 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のスクリプトと scripts/tests/見本/。スクリプトが読む references/ の形のファイルとつながりの一覧と、.tools/ の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup, run, readTmp, cleanup, RECORD, PLAN } from './fixture.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
after(cleanup);

const read = (c, numbers = '3、5') => run(c, 'read-judgment-record.mjs', c.tmp, RECORD, numbers, 'ユーザーのチャット入力にない');

test('直すケースの行と、前提の状況と、シナリオテストの表を取り出す', { skip: AJV_SKIP }, () => {
  const c = setup();
  read(c);
  const r = run(c, 'read-test-plan.mjs', c.tmp);
  assert.equal(r.status, 0, r.stderr);
  const v = readTmp(c, '読んだテスト計画書.json');
  assert.deepEqual(v['直すケース'].map((x) => x['番号']), ['3', '5']);
  assert.equal(v['直すケース'][0]['前提の状況'], 'ログファイルがある');
  assert.deepEqual(v['前提の状況'].map((x) => [x['名前'], x['ケース']]), [['ログファイルがある', ['3', '4', '6', '7']], ['ログファイルが読めない', ['5']]]);
  assert.match(v['前提の状況'][1]['全文'], /^### ログファイルが読めない\n\n- 状態: 読めない: logs\/app.log$/);
  assert.equal(v['シナリオテストの表'][2]['含むケース'], '5');
  assert.equal(fs.readFileSync(path.join(c.tmp, '読んだテスト計画書.md'), 'utf8'), fs.readFileSync(path.join(c.work, PLAN), 'utf8'));
});

test('シナリオテストの表がないときは「なし」', { skip: AJV_SKIP }, () => {
  const c = setup();
  const p = path.join(c.work, PLAN);
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('## シナリオテストの表')[0]);
  read(c);
  assert.equal(run(c, 'read-test-plan.mjs', c.tmp).status, 0);
  assert.equal(readTmp(c, '読んだテスト計画書.json')['シナリオテストの表'], 'なし');
});

test('読めないとき、表にない番号のとき、要る章か列がないときは終了コード 1', { skip: AJV_SKIP }, () => {
  const c = setup();
  read(c);
  const p = path.join(c.work, PLAN);
  const text = fs.readFileSync(p, 'utf8');
  fs.rmSync(p);
  let r = run(c, 'read-test-plan.mjs', c.tmp);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: skills\/summarizing-logs\/tests\/テスト計画書.md を読めない。/);
  // 直すケースの行だけがない計画書で止まることを確かめるため、見本の 1 か所だけを壊す
  fs.writeFileSync(p, text.replace('| 5 | V-5 |', '| 55 | V-5 |'));
  r = run(c, 'read-test-plan.mjs', c.tmp);
  assert.match(r.stderr, /^理由: ケース 5 が、テスト計画書のテストケースの一覧の表にない。/);
  // 要る章がない計画書で止まることを確かめるため、見本の 1 か所だけを壊す
  fs.writeFileSync(p, text.replace('## 前提の状況として置くファイルとコマンド', '## 前提'));
  r = run(c, 'read-test-plan.mjs', c.tmp);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /章 前提の状況として置くファイルとコマンド がない/);
  // テストケースの一覧の表に要る列がない計画書で止まることを確かめるため、見本の 1 か所だけを壊す
  fs.writeFileSync(p, text.replace('| 期待の根拠 |', '| 根拠 |'));
  r = run(c, 'read-test-plan.mjs', c.tmp);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /章「テストケースの一覧」の表に、列 期待の根拠 がない/);
  // シナリオテストの表に要る列がない計画書で止まることを確かめるため、見本の 1 か所だけを壊す
  fs.writeFileSync(p, text.replace('| 含むケース |', '| ケース |'));
  r = run(c, 'read-test-plan.mjs', c.tmp);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /章「シナリオテストの表」の表に、列 含むケース がない/);
  assert.equal(run(c, 'read-test-plan.mjs').status, 2);
});
