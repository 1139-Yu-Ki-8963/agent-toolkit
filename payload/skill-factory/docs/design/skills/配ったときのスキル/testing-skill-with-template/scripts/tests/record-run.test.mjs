#!/usr/bin/env node
// 目的: record-run.mjs が、5 つの見出しを持つ返り値から実行の記録の書く中身を一時フォルダに作って書く一覧を出し、実行日時のフォルダには書かず、上限を超えた実行を未実施にし、中断する step の番号で止まった実行のあとの残りを未実施にして 3 と欄「中断の基準に当たった」を返し、実行の記録が既にあるときと形の違う返り値では書く中身を作らずに中止の 2 行と 1 を返すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeWorkspace, runIn, readJson, prepare } from './fixture.mjs';

const answer = (stop) => `## 通った step\n1-1\n\n## チャットへの表示\nなし\n\n## 書いたファイル\nなし\n\n## 中止した step\n${stop}\n\n## step ごとの記述\nstep 1-1: 読んだ。\n`;
const withWs = (fn) => {
  const w = makeWorkspace();
  try { fn(w, prepare(w)); } finally { fs.rmSync(w.root, { recursive: true, force: true }); }
};
const give = (w, text) => fs.writeFileSync(path.join(w.tmp, '実行役の返り値.md'), text);

test('返り値から実行の記録の書く中身を作り、実行日時のフォルダには書かずに、書く一覧を出す', () => withWs((w, run) => {
  give(w, answer('なし'));
  const r = runIn(w, 'record-run.mjs', w.tmp, 'S1-1');
  assert.equal(r.status, 0, r.stderr);
  const target = path.join(w.root, run, 'S1-1-実行の記録.md');
  assert.equal(fs.existsSync(target), false, '実行の記録の置き場には書かない');
  const staged = path.join(w.tmp, '書く中身', 'S1-1-実行の記録.md');
  assert.equal(fs.readFileSync(staged, 'utf8'), answer('なし'), '書く中身は返り値の文字のまま');
  const out = JSON.parse(r.stdout);
  assert.deepEqual(out, { 書く一覧: [{ 書くパス: target, 一時フォルダの中のパス: staged }], 中断の基準に当たった: false });
  assert.deepEqual(readJson(w, '書く一覧.json'), out, '書く一覧.json に、標準出力と同じ JSON を書く');
  assert.deepEqual(readJson(w, '実行の一覧.json').未実施の実行の一覧, []);
  // 実行者がファイルを書くツールで書いたあとに、同じ実行をもう一度渡す
  fs.copyFileSync(staged, target);
  const again = runIn(w, 'record-run.mjs', w.tmp, 'S1-1');
  assert.equal(again.status, 1, '同じ実行の記録が既にあるときは書く中身を作らずに 1');
  assert.match(again.stderr, /^理由: .*S1-1-実行の記録\.md が既にある。$/m);
}));

test('上限を超えた実行は、書く中身を作って未実施にし、流し直さずに次へ進む', () => withWs((w) => {
  give(w, answer('上限を超えた(step 3-2)'));
  assert.equal(runIn(w, 'record-run.mjs', w.tmp, 'S1-1').status, 0);
  assert.deepEqual(readJson(w, '実行の一覧.json').未実施の実行の一覧, [{ シナリオ: 'S1', 何回目: 1, 理由: '実行役がツールの呼び出しの上限を超えた' }]);
}));

test('中断する step で止まったら残りを未実施にし、欄「中断の基準に当たった」を true にして 3', () => withWs((w, run) => {
  give(w, answer('4-2'));
  const r = runIn(w, 'record-run.mjs', w.tmp, 'S1-1');
  assert.equal(r.status, 3);
  assert.equal(JSON.parse(r.stdout).中断の基準に当たった, true);
  assert.equal(readJson(w, '書く一覧.json').中断の基準に当たった, true);
  assert.equal(fs.existsSync(path.join(w.root, run, 'S1-1-実行の記録.md')), false, '中断のときも、実行の記録の置き場には書かない');
  assert.deepEqual(readJson(w, '実行の一覧.json').未実施の実行の一覧, [{ シナリオ: 'S2', 何回目: 1, 理由: '中断の基準に当たった' }]);
}));

test('形の違う返り値は書く中身を作らずに中止し、知らない実行と引数の誤りは 2', () => withWs((w, run) => {
  give(w, 'できませんでした。\n');
  const r = runIn(w, 'record-run.mjs', w.tmp, 'S1-1');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 実行役の返り値が決めた形と違う\(できませんでした。\)。$/m);
  assert.match(r.stderr, /^ユーザーが次にすること: サブエージェントを起動するツールが最終の報告を返すかを確かめてから/m);
  assert.equal(fs.existsSync(path.join(w.root, run, 'S1-1-実行の記録.md')), false);
  assert.equal(fs.existsSync(path.join(w.tmp, '書く中身', 'S1-1-実行の記録.md')), false);
  assert.equal(runIn(w, 'record-run.mjs', w.tmp, 'S9-1').status, 2);
  assert.equal(runIn(w, 'record-run.mjs', w.tmp).status, 2);
}));
