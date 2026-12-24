#!/usr/bin/env node
// 目的: write-test-plan.mjs が、テスト計画書のパスに書かずに、直すケースの行の 2 つのセルだけを置き換え、前提の状況の行を追加し、章「シナリオテストの表」を変えない書く中身を一時フォルダに作り、書く一覧と上書きするパスを終了コード 4 で出すことと、中身が同じときに書く中身を作らずに終了コード 3 と「変更なし」を出すことと、一時フォルダに書けないときと、step 2-5 のあとにテスト計画書が変わったときに終了コード 1 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上のスクリプトと scripts/tests/見本/。スクリプトが読む references/ の形のファイルとつながりの一覧と、.tools/ の Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { prepared, run, readTmp, writeTmp, cleanup, PLAN } from './fixture.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
after(cleanup);

test('直しの案を写した書く中身を一時フォルダに作り、テスト計画書のパスには書かない', { skip: AJV_SKIP }, () => {
  const c = prepared();
  const p = path.join(c.work, PLAN);
  const before = fs.readFileSync(p);
  const r = run(c, 'write-test-plan.mjs', c.tmp);
  assert.equal(r.status, 4, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out['書き換えの有無'], '書く');
  assert.deepEqual(out['上書き'], [p]);
  // テスト計画書のパスは、バイトの並びで前と同じ(最終出力の置き場に書かない)
  assert.ok(fs.readFileSync(p).equals(before));
  const staged = path.join(c.tmp, '書く中身', 'テスト計画書.md');
  assert.deepEqual(out['書く一覧'], [{ 書くパス: p, 一時フォルダの中のパス: staged }]);
  assert.deepEqual(out['変更なし'], []);
  assert.deepEqual(readTmp(c, '書く一覧.json'), out);
  const text = before.toString('utf8');
  const after = fs.readFileSync(staged, 'utf8');
  const a = text.split('\n'); const b = after.split('\n');
  // 表の行の頭の番号だけを見て、変わった行がどのケースの行かを決める
  const changed = a.filter((l, i) => b[i] !== l && !b.includes(l));
  assert.deepEqual(changed.map((l) => l.split(' | ')[0]), ['| 3', '| 5']);
  assert.equal(after.split('## シナリオテストの表')[1], text.split('## シナリオテストの表')[1]);
  assert.match(after, /\n### ログファイルがあるに levels.json を追加したもの\n\n- パス: logs\/app.log\n/);
});

test('直す箇所がないときは書く中身を作らずに、終了コード 3 と「変更なし」', { skip: AJV_SKIP }, () => {
  const c = prepared();
  const v = readTmp(c, '直しの案.json');
  for (const k of v['ケース']) { k['期待する結果'] = { 直すか: '直さない' }; k['追加するファイル'] = []; }
  writeTmp(c, '直しの案.json', v);
  const p = path.join(c.work, PLAN);
  const t = fs.statSync(p).mtimeMs;
  const r = run(c, 'write-test-plan.mjs', c.tmp);
  assert.equal(r.status, 3, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out['書き換えの有無'], '変更なし');
  assert.deepEqual(out['書く一覧'], []);
  assert.deepEqual(out['変更なし'], [p]);
  assert.equal(fs.existsSync(path.join(c.tmp, '書く中身')), false);
  assert.equal(fs.statSync(p).mtimeMs, t);
});

test('step 2-5 で読んだあとにテスト計画書が変わったときは、書く中身を作らずに終了コード 1', { skip: AJV_SKIP }, () => {
  const c = prepared();
  fs.appendFileSync(path.join(c.work, PLAN), '追記\n');
  const r = run(c, 'write-test-plan.mjs', c.tmp);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*の中身が、step 2-5 で読んだあとに変わった。/);
  assert.equal(fs.existsSync(path.join(c.tmp, '書く中身')), false);
});

test('一時フォルダに書く中身を作れないときは終了コード 1、引数がないときは 2', { skip: AJV_SKIP }, () => {
  const c = prepared();
  // 書く中身のフォルダの名前でファイルを置き、フォルダを作れなくする
  fs.writeFileSync(path.join(c.tmp, '書く中身'), '');
  const before = fs.readFileSync(path.join(c.work, PLAN));
  const r = run(c, 'write-test-plan.mjs', c.tmp);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .* に書く中身を作れない。\nユーザーが次にすること: /);
  assert.ok(fs.readFileSync(path.join(c.work, PLAN)).equals(before));
  assert.equal(run(c, 'write-test-plan.mjs').status, 2);
});
