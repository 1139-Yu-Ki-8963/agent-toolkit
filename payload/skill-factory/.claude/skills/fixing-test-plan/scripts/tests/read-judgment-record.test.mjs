#!/usr/bin/env node
// 目的: read-judgment-record.mjs が、判定の記録の直すケースの行とテスト計画書のパスを取り出すことと、番号の形が違うとき、判定の記録を読めないとき、表にない番号のとき、雛形を読めないときに、中止の 2 行と終了コード 1 で止まることを確かめる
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

test('依頼にテスト計画書のパスがないときは、判定の記録の行の値を使い、直すケースの行を取り出す', { skip: AJV_SKIP }, () => {
  const c = setup();
  const r = run(c, 'read-judgment-record.mjs', c.tmp, RECORD, '3、5、3', 'ユーザーのチャット入力にない');
  assert.equal(r.status, 0, r.stderr);
  const v = readTmp(c, '読んだ判定の記録.json');
  assert.equal(v['テスト計画書のパス'], PLAN);
  assert.equal(v['テスト計画書の絶対パス'], path.join(c.work, PLAN));
  assert.equal(v['テスト対象のスキルのフォルダの絶対パス'], path.join(c.work, 'skills/summarizing-logs'));
  assert.equal(v['出力先のフォルダ'], 'skills/summarizing-logs/tests');
  assert.deepEqual(v['直すケースの番号'], ['3', '5']);
  assert.equal(v['ケースごとの判定'][0]['合否'], '合格');
  assert.equal(JSON.parse(r.stdout)['テスト計画書のパス'], PLAN);
  const docs = (...names) => [path.join(c.work, PLAN), ...names.map((x) => path.join(c.skill, x))];
  assert.deepEqual(JSON.parse(r.stdout)['読むファイルの一覧'], docs('SKILL.md', 'references/全スキル共通の決まり.md'));
  fs.mkdirSync(path.join(c.skill, 'assets'));
  fs.writeFileSync(path.join(c.skill, 'assets', '合格の条件.md'), '# 合格の条件\n');
  const again = run(c, 'read-judgment-record.mjs', c.tmp, RECORD, '3', 'ユーザーのチャット入力にない');
  assert.deepEqual(JSON.parse(again.stdout)['読むファイルの一覧'], docs('SKILL.md', 'references/全スキル共通の決まり.md', 'assets/合格の条件.md'));
});

test('依頼にテスト計画書のパスがあるときは、その値を使う', { skip: AJV_SKIP }, () => {
  const c = setup();
  const r = run(c, 'read-judgment-record.mjs', c.tmp, RECORD, '3', 'x/テスト計画書.md');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readTmp(c, '読んだ判定の記録.json')['テスト計画書のパス'], 'x/テスト計画書.md');
});

test('中止する 4 つの形で、中止の 2 行を出して終了コード 1', { skip: AJV_SKIP }, () => {
  const c = setup();
  // 中止の表示に写せるのは「理由: 」から始まる行なので、行の頭から比べる
  const cases = [
    [[RECORD, '3,5', 'ユーザーのチャット入力にない'], /^理由: 直すケースの番号 3,5 が、読点で区切った整数の並びでない。/],
    [['ない/判定の記録.md', '3', 'ユーザーのチャット入力にない'], /^理由: ない\/判定の記録.md を読めない。/],
    [[RECORD, '3、99', 'ユーザーのチャット入力にない'], /^理由: ケース 99 が、判定の記録のケースごとの判定の表にない。/],
  ];
  for (const [args, re] of cases) {
    const r = run(c, 'read-judgment-record.mjs', c.tmp, ...args);
    assert.equal(r.status, 1);
    assert.match(r.stderr, re);
    assert.match(r.stderr, /\nユーザーが次にすること: /);
  }
  const r = run({ ...c, env: { FIXING_TEST_PLAN_SKILL_DIR: path.join(c.base, 'ないスキル') } }, 'read-judgment-record.mjs', c.tmp, RECORD, '3', 'ユーザーのチャット入力にない');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /テストの実行の仕方.md を読めない。/);
});

test('引数が足りないときは終了コード 2', { skip: AJV_SKIP }, () => {
  const c = setup();
  assert.equal(run(c, 'read-judgment-record.mjs', c.tmp).status, 2);
});
