#!/usr/bin/env node
// 目的: place-preconditions.mjs が、「- 中身:」のファイルと、「- 元のファイル:」を読んで変える前の文を置き換えたファイルと、「- 状態: ある」の空のファイルを書き、状態のパスとコマンドを前提の状況.json に分け、元のファイルを読めないときと、変える前の文が 1 回だけ出ないときに中止の 2 行と終了コード 1 を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeWorkspace, runIn, readJson, prepare } from './fixture.mjs';

const withWs = (over, fn) => {
  const w = makeWorkspace(over);
  try { fn(w); } finally { fs.rmSync(w.root, { recursive: true, force: true }); }
};

test('置くファイルを書き、状態のパスとコマンドを分ける', () => withWs({}, (w) => {
  const run = prepare(w);
  const r = runIn(w, 'place-preconditions.mjs', w.tmp);
  assert.equal(r.status, 0, r.stderr);
  const s1 = path.join(w.root, run, 'S1');
  assert.equal(fs.readFileSync(path.join(s1, '入力/a.md'), 'utf8'), '# a\n```\n中の囲み\n```\n');
  assert.equal(fs.readFileSync(path.join(s1, '入力/b.json'), 'utf8'), '{ "x": 2 }\n', '変える前の文を変えた後の文に置き換える');
  assert.equal(fs.readFileSync(path.join(s1, '空.txt'), 'utf8'), '', '「- 状態: ある」のパスは、空の中身で書く');
  const p = readJson(w, '前提の状況.json');
  assert.deepEqual(p.写さないファイルのパスの一覧, [`${run}/S1/skills/memo/references/b.md`]);
  assert.deepEqual(p.空のフォルダを置くパスの一覧, [`${run}/S1/skills/memo/references/c.md`]);
  assert.deepEqual(p.作るコマンドの一覧, [{ 実行のフォルダ: `${run}/S1/`, コマンド: 'node 準備.mjs' }]);
  assert.equal(fs.existsSync(path.join(w.root, run, 'S2')), false, '前提の状況が「なし」の実行には置かない');
}));

test('元のファイルを読めないときと、変える前の文が 1 回だけ出ないときは中止する', () => {
  withWs({}, (w) => {
    prepare(w);
    fs.rmSync(path.join(w.root, '元/b.json'));
    const r = runIn(w, 'place-preconditions.mjs', w.tmp);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^理由: 元\/b\.json を読めない。$/m);
    assert.match(r.stderr, /^ユーザーが次にすること: テスト計画書の前提の状況の「- 元のファイル:」の行のパスを確かめてから/m);
  });
  withWs({}, (w) => {
    prepare(w);
    fs.writeFileSync(path.join(w.root, '元/b.json'), '{ "x": 1, "x": 1 }\n');
    const r = runIn(w, 'place-preconditions.mjs', w.tmp);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^理由: 変える前の文「"x": 1」が、元のファイルに 1 回だけ出ない。$/m);
  });
  withWs({}, (w) => assert.equal(runIn(w, 'place-preconditions.mjs').status, 2, '引数が足りないときは 2'));
});
