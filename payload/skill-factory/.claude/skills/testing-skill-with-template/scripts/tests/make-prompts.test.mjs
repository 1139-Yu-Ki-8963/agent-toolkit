#!/usr/bin/env node
// 目的: make-prompts.mjs が、runner で実行の 1 件ごとに実行役への指示文の空欄(実行のフォルダ、写したスキルの SKILL.md のパス、依頼の文、何回目かで選んだ回答の一覧)を埋めて返す書式を続け、judge で判定する組の行を埋め、組が 0 件なら空の配列の返り値を書いて 3 を返し、third で割れた組だけを埋めるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 2 つ上の references/テストの実行の仕方.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeWorkspace, runIn, prepare } from './fixture.mjs';

const withWs = (over, fn) => {
  const w = makeWorkspace(over);
  try { fn(w); } finally { fs.rmSync(w.root, { recursive: true, force: true }); }
};
const record = '## 通った step\n1-1、2-1\n\n## チャットへの表示\nなし\n\n## 書いたファイル\nなし\n\n## 中止した step\nなし\n\n## step ごとの記述\nstep 1-1: 読んだ。\n';

test('runner は実行ごとに空欄を埋め、何回目かの回答を選び、返す書式を続ける', () => withWs({
  scenarios: [
    '| S1 | 1 | 流す | なし | 3、4 | 1、2 | 最終出力まで | なし | メモを作って。 | 1 回目: 書く、はい。2 回目: 答え方: すべて「いいえ」と答える | 2 |',
  ],
}, (w) => {
  const run = prepare(w);
  const r = runIn(w, 'make-prompts.mjs', 'runner', w.tmp);
  assert.equal(r.status, 0, r.stderr);
  const one = fs.readFileSync(path.join(w.tmp, '実行役への指示文/S1-1.md'), 'utf8');
  assert.match(one, new RegExp(`作業フォルダは ${run}/S1/ です`));
  assert.match(one, new RegExp(`${run}/S1/skills/memo/SKILL\\.md を、ファイルを読むツールで全文読み`));
  assert.ok(one.includes(`相対パスは、${fs.realpathSync(w.root)} からのパスです`), '相対パスの基準のフォルダを絶対パスで書く');
  assert.match(one, /\n {3}メモを作って。\n/);
  assert.match(one, /\n {3}書く\n {3}はい\n/, '回答は読点で区切って 1 行に 1 つ並べ、空欄の行の字下げをそろえる');
  assert.match(one, /上限を超えた\(step <その時点の step の番号>\)/, '値のない山かっこは残す');
  assert.match(one, /サブエージェントが返す書式:\n\n```text\n## 通った step\n/, '返す書式を続ける');
  const two = fs.readFileSync(path.join(w.tmp, '実行役への指示文/S1-2.md'), 'utf8');
  assert.match(two, /\n {3}答え方: すべて「いいえ」と答える\n/, '「答え方:」の回答は 1 行のまま使う');
}));

test('runner は実行の一覧が 0 件なら 3、judge は組が 0 件なら空の返り値を書いて 3', () => withWs({}, (w) => {
  prepare(w);
  const l = JSON.parse(fs.readFileSync(path.join(w.tmp, '実行の一覧.json'), 'utf8'));
  fs.writeFileSync(path.join(w.tmp, '実行の一覧.json'), JSON.stringify({ ...l, 実行の一覧: [] }));
  assert.equal(runIn(w, 'make-prompts.mjs', 'runner', w.tmp).status, 3);
  const r = runIn(w, 'make-prompts.mjs', 'judge', w.tmp);
  assert.equal(r.status, 3, r.stderr);
  for (const n of [1, 2]) assert.equal(fs.readFileSync(path.join(w.tmp, `判定者の返り値-${n}.json`), 'utf8'), '[]\n');
  assert.equal(fs.existsSync(path.join(w.tmp, '判定者への指示文.md')), false);
}));

test('judge は判定する組の行を埋め、third は割れた組だけを埋める', () => withWs({}, (w) => {
  const run = prepare(w);
  fs.mkdirSync(path.join(w.root, run, 'S1'), { recursive: true });
  fs.writeFileSync(path.join(w.root, run, 'S1-1-実行の記録.md'), record);
  fs.writeFileSync(path.join(w.root, run, 'S2-1-実行の記録.md'), record);
  assert.equal(runIn(w, 'make-prompts.mjs', 'judge', w.tmp).status, 0);
  const j = fs.readFileSync(path.join(w.tmp, '判定者への指示文.md'), 'utf8');
  assert.ok(j.includes(`実行日時のフォルダは ${path.join(fs.realpathSync(w.root), run)} です`), '実行日時のフォルダを絶対パスで書く');
  assert.match(j, /\n {3}ケースの番号: 4、シナリオの番号: S1、何回目か: 1、/);
  assert.match(j, /\n {3}ケースの番号: 5、シナリオの番号: S2、何回目か: 1、/);
  fs.writeFileSync(path.join(w.tmp, '判定の結果.json'), JSON.stringify({ 判定: [], 割れた組: ['5:S2-1'] }));
  assert.equal(runIn(w, 'make-prompts.mjs', 'third', w.tmp).status, 0);
  const t = fs.readFileSync(path.join(w.tmp, '3 体目の判定者への指示文.md'), 'utf8');
  assert.doesNotMatch(t, /ケースの番号: 4、/);
  assert.match(t, /ケースの番号: 5、シナリオの番号: S2、/);
  assert.equal(runIn(w, 'make-prompts.mjs', 'other', w.tmp).status, 2, '知らない形は 2');
}));
