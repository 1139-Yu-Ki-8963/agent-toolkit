#!/usr/bin/env node
// 目的: decide-next.mjs が、終わり方と件数から次に行うことを決め、標準出力の最後の行に JSON を出し、引数の誤りとないファイルで終了コード 2、形の外れで終了コード 1 と 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../decide-next.mjs、./helper.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { decide } from '../decide-next.mjs';
import { checkAndWrite, finding, readJson, round, run, world } from './helper.mjs';

test('終わり方と件数の組ごとに、次に行うことを決める', () => {
  const c = (remaining_count, new_on_fixed_lines = []) => ({ remaining_count, new_on_fixed_lines });
  assert.equal(decide('修正まで', c(1)), '指摘を直す');
  assert.equal(decide('修正まで', c(0)), '終える');
  assert.equal(decide('報告まで', c(3, [1])), '終える');
  assert.equal(decide('直した行の直しまで', c(3, [4])), '直した行を直す');
  assert.equal(decide('直した行の直しまで', c(3)), '終える');
});

test('本物の compare-findings.mjs の結果を読んで決め、形の外れは終了コード 1、呼び出しの誤りは終了コード 2', { skip: AJV_SKIP }, () => {
  const w = world('decide-next');
  try {
    const r = round(w);
    const x = checkAndWrite(w, r, [finding(w, 'Colors-01', 3)]);
    assert.equal(x.status, 0, x.stderr);
    const input = path.join(r.tmp, '確定した入力.json');
    const ask = (end) => { fs.writeFileSync(input, JSON.stringify({ ...readJson(input), 終わり方: end })); return run('decide-next.mjs', r.tmp); };
    assert.deepEqual(JSON.parse(ask('報告まで').stdout), { 次に行うこと: '終える', 直した行の番号: [] });
    assert.deepEqual(JSON.parse(ask('修正まで').stdout), { 次に行うこと: '指摘を直す', 直した行の番号: [] });
    const TWO_LINES = /^理由: .+\nユーザーが次にすること: .+\n$/; // 標準エラーが 2 行だけかを見る
    const bad = ask('途中まで');
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, TWO_LINES);
    for (const args of [[], [path.join(w.base, 'ない')]]) {
      const e = run('decide-next.mjs', ...args);
      assert.equal(e.status, 2);
      assert.match(e.stderr, TWO_LINES);
    }
  } finally { w.cleanup(); }
});
