#!/usr/bin/env node
// 目的: read-test-plan.mjs が、6 つの章と流す行(流す順の並びと、流すシナリオの番号の一覧での絞り込み)と前提の状況とスクリプトで確かめるケースのコマンドを取り出し、読めない計画書、流す行にない番号、ない章、SKILL.md のないフォルダ、形の違うコマンドで、中止の 2 行と終了コード 1 を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeWorkspace, runIn, readJson, SCRIPTS } from './fixture.mjs';
import { expandHome, unquote } from '../read-test-plan.mjs';

const withWs = (over, fn) => {
  const w = makeWorkspace(over);
  try { fn(w); } finally { fs.rmSync(w.root, { recursive: true, force: true }); }
};

test('章と流す行と前提の状況とスクリプトで確かめるケースを取り出す', () => withWs({}, (w) => {
  const r = runIn(w, 'read-test-plan.mjs', w.plan, '流すとしたすべての行', w.tmp);
  assert.equal(r.status, 0, r.stderr);
  const c = readJson(w, 'テスト計画書の内容.json');
  assert.equal(c.テスト対象のスキルのフォルダ, 'skills/memo');
  assert.equal(c.テスト対象のスキルの名前, 'memo');
  assert.deepEqual(c.流す行.map((x) => x['シナリオの番号']), ['S1', 'S2'], '「流す」の行だけを、流す順に並べる');
  assert.equal(c.シナリオテストの表.length, 3, 'シナリオテストの表のすべての行も持つ');
  assert.deepEqual(c['中断する step の番号'], ['3-1', '4-2']);
  assert.deepEqual(c.スクリプトで確かめるケース, [
    { ケース: '1', コマンド: 'node "skills/memo/scripts/tests/a.test.mjs"', 根拠: null },
    { ケース: '2', コマンド: 'node check.mjs skills/memo/SKILL.md', 根拠: null },
  ]);
  const s = c.前提の状況['置く回'];
  assert.deepEqual(s.状態.map((x) => x.状態), ['ない', '読めない', 'ある']);
  assert.deepEqual(s.コマンド, ['node 準備.mjs'], 'コマンドの前後の逆引用符を外す');
  assert.equal(s.ファイル[0].中身, '# a\n```\n中の囲み\n```', '囲みの中の短い逆引用符の行も中身とする');
  assert.equal(s.ファイル[1].元のファイル, '元/b.json');
  assert.deepEqual(s.ファイル[1].置き換え, [{ 前: '"x": 1', 後: '"x": 2' }]);
}));

test('流すシナリオの番号の一覧で絞り、流す行にない番号は中止する', () => withWs({}, (w) => {
  assert.equal(runIn(w, 'read-test-plan.mjs', w.plan, 'S2', w.tmp).status, 0);
  assert.deepEqual(readJson(w, 'テスト計画書の内容.json').流す行.map((x) => x['シナリオの番号']), ['S2']);
  const r = runIn(w, 'read-test-plan.mjs', w.plan, 'S2、S3', w.tmp);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 流すシナリオの番号 S3 が、テスト計画書のシナリオテストの表の「流す」の行にない。$/m);
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
}));

test('読めない計画書、ない章、流す行が 0 行、SKILL.md のないフォルダは中止する', () => {
  withWs({}, (w) => {
    const r = runIn(w, 'read-test-plan.mjs', 'ない.md', '流すとしたすべての行', w.tmp);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^理由: ない\.md を読めない。/m);
  });
  withWs({ stop: '' }, (w) => {
    const plan = path.join(w.root, w.plan);
    fs.writeFileSync(plan, fs.readFileSync(plan, 'utf8').replace('## 合否と中断の基準', '## 合否'));
    const r = runIn(w, 'read-test-plan.mjs', w.plan, '流すとしたすべての行', w.tmp);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /章 合否と中断の基準 がないか/);
  });
  withWs({ scenarios: ['| S3 | 2 | 流さない | 範囲の外 | 5 | 1 | 中止 | なし | メモ。 | なし | 1 |'] }, (w) => {
    const r = runIn(w, 'read-test-plan.mjs', w.plan, '流すとしたすべての行', w.tmp);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /流すシナリオが 0 行である/);
  });
  withWs({ target: '- テスト対象のスキルのフォルダ: skills/ない' }, (w) => {
    const r = runIn(w, 'read-test-plan.mjs', w.plan, '流すとしたすべての行', w.tmp);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^理由: skills\/ない\/SKILL\.md がない。/m);
  });
});

test('形の違うコマンドは中止し、テストのファイルがない行は判定できないとする', () => {
  withWs({ cases: ['| 7 | V-1 | スクリプトで確かめる | 保守性 | なし | なし | check.mjs を流す | なし | 1 | 終了コード 0 | a | 値を比べる | なし |'] }, (w) => {
    const r = runIn(w, 'read-test-plan.mjs', w.plan, '流すとしたすべての行', w.tmp);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /行 7 の依頼の文が/);
    assert.match(r.stderr, /^ユーザーが次にすること: designing-skill-test-cases でテスト計画書を作り直してから/m);
  });
  withWs({ cases: ['| 1 | V-1 | スクリプトで確かめる | 保守性 | なし | なし | scripts/tests/ない.test.mjs | なし | 1 | 終了コード 0 | a | 値を比べる | なし |'] }, (w) => {
    assert.equal(runIn(w, 'read-test-plan.mjs', w.plan, '流すとしたすべての行', w.tmp).status, 0);
    assert.deepEqual(readJson(w, 'テスト計画書の内容.json').スクリプトで確かめるケース, [{ ケース: '1', コマンド: null, 根拠: 'テストのファイルがない' }]);
  });
});

test('先頭の「~」をホームのフォルダにし、前後の逆引用符を外し、引数の誤りは 2', () => {
  assert.equal(expandHome('~'), os.homedir());
  assert.equal(expandHome(`~${path.sep}a`), path.join(os.homedir(), 'a'));
  assert.equal(expandHome('a/~'), 'a/~');
  assert.equal(unquote('`node a.mjs`'), 'node a.mjs');
  withWs({}, (w) => assert.equal(runIn(w, 'read-test-plan.mjs', w.plan).status, 2));
});

test('「~」で始まるテスト計画書のパスを、ホームのフォルダにして読み、展開したパスを書く', () => withWs({}, (w) => {
  const TILDE = '~';
  // ホームのフォルダを作業フォルダの根にして、「~」で始まるパスを渡す
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, 'read-test-plan.mjs'), `${TILDE}/${w.plan}`, '流すとしたすべての行', w.tmp], { encoding: 'utf8', cwd: w.root, env: { ...process.env, HOME: w.root } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readJson(w, 'テスト計画書の内容.json').テスト計画書のパス, path.join(w.root, w.plan));
}));
