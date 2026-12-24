#!/usr/bin/env node
// 目的: make-run-list.mjs が、テスト計画書のフォルダの下に実行日時のフォルダを作り、流す行の実行の回数の数だけ実行の組を作り、前提の状況の中身がない組を未実施にし、同じ名前のフォルダがあるときに中止の 2 行と終了コード 1 を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { contentHash } from '../content-hash.mjs';
import { makeWorkspace, runIn, readJson, SCRIPTS } from './fixture.mjs';

test('実行日時のフォルダと実行の一覧を作り、同じ名前のフォルダがあるときは中止する', () => {
  const w = makeWorkspace({
    scenarios: [
      '| S1 | 1 | 流す | なし | 3、4 | 1、2 | 最終出力まで | 置く回 | メモを作って。 | 1 回目: 書く。2 回目: はい | 2 |',
      '| S2 | 2 | 流す | なし | 5 | 1、2 | 中止 | ない回 | メモ。 | なし | 1 |',
    ],
  });
  try {
    assert.equal(runIn(w, 'read-test-plan.mjs', w.plan, '流すとしたすべての行', w.tmp).status, 0);
    const r = runIn(w, 'make-run-list.mjs', w.tmp, 'テスト計画書のフォルダ', '2026-12-09-1030');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'skills/memo/tests/2026-12-09-1030', '出力先がテスト計画書のフォルダのときは、計画書のフォルダの下に作る');
    assert.ok(fs.statSync(path.join(w.root, 'skills/memo/tests/2026-12-09-1030')).isDirectory());
    const l = readJson(w, '実行の一覧.json');
    assert.equal(l.スキルの中身のハッシュ値, contentHash(path.join(w.root, 'skills/memo')), 'テストを始めたときのスキルの中身のハッシュ値を書く');
    assert.equal(fs.readFileSync(path.join(w.root, 'skills/memo/tests/2026-12-09-1030/テスト計画書.md'), 'utf8'), fs.readFileSync(path.resolve(w.root, w.plan), 'utf8'), 'テスト計画書を写す');
    assert.deepEqual(l.実行の一覧.map((x) => [x.シナリオ, x.何回目, x.実行のフォルダ]), [
      ['S1', 1, 'skills/memo/tests/2026-12-09-1030/S1/'],
      ['S1', 2, 'skills/memo/tests/2026-12-09-1030/S1/'],
    ], '2 回目は 1 回目と同じ実行のフォルダを使う');
    assert.deepEqual(l.未実施の実行の一覧, [{ シナリオ: 'S2', 何回目: 1, 理由: '前提の状況の中身がテスト計画書にない' }]);
    const again = runIn(w, 'make-run-list.mjs', w.tmp, 'テスト計画書のフォルダ', '2026-12-09-1030');
    assert.equal(again.status, 1);
    assert.match(again.stderr, /^理由: 実行日時のフォルダを作れない\(/m);
    assert.match(again.stderr, /^ユーザーが次にすること: 出力先のフォルダと権限を確かめ、同じフォルダが既にあるときは 1 分待ってから/m);
    const named = runIn(w, 'make-run-list.mjs', w.tmp, 'out');
    assert.equal(named.status, 1, '出力先のフォルダがないときは作らずに中止する');
    fs.mkdirSync(path.join(w.root, 'out'));
    const ok = runIn(w, 'make-run-list.mjs', w.tmp, 'out');
    assert.equal(ok.status, 0);
    assert.match(ok.stdout.trim(), /^out\/\d{4}-\d{2}-\d{2}-\d{4}$/, '実行日時を渡さないときは、今の日時の名前にする');
    const TILDE = '~';
    const home = spawnSync(process.execPath, [path.join(SCRIPTS, 'make-run-list.mjs'), w.tmp, `${TILDE}/out`, '2026-12-09-1031'], { encoding: 'utf8', cwd: w.root, env: { ...process.env, HOME: w.root } });
    assert.equal(home.stdout.trim(), path.join(w.root, 'out', '2026-12-09-1031'), '「~」で始まる出力先のフォルダは、ホームのフォルダにする');
    assert.equal(runIn(w, 'make-run-list.mjs', w.tmp).status, 2, '引数が足りないときは 2');
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});
