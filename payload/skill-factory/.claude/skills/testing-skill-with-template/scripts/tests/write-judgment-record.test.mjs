#!/usr/bin/env node
// 目的: write-judgment-record.mjs が、雛形の章と表の列のまま、ケースを番号の順に並べ、スクリプトで確かめるケースの行の値、実行の並べ方、AI が読んで判定するケースの 1 回目から 3 回目、合否の決め方、未実施の理由の 3 種類、未実施の実行の表、合計、網羅の証明(0 行なら「なし」)、ホームのフォルダの部分の「~」への置き換えのとおりに判定の記録の書く中身を一時フォルダに作り、書く一覧を出し、実行日時のフォルダには書かず、判定の記録が既にあるときは 1 を返すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 2 つ上の references/テストの実行の仕方.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeWorkspace, runIn, prepare } from './fixture.mjs';

const CASES = [
  '| 10 | V-1 | スクリプトで確かめる | 保守性 | SC-1 | なし | node a.mjs | なし | 1 | 終了コード 0 | a | 値を比べる | なし |',
  '| 2 | V-1 | スクリプトで確かめる | 保守性 | なし | なし | node b.mjs | なし | 1 | 終了コード 0 | b | 値を比べる | なし |',
  '| 3 | V-2 | スキルを流して確かめる | 正常 | IN-1 | なし | メモ。 | なし | 2 | 比べる{見出し:中止した step; 一致; なし} | c | 値を比べる | 2 |',
  '| 4 | V-2 | スキルを流して確かめる | 正常 | IN-1 | なし | メモ。 | なし | 2 | 通った step が 2-1 を持つ | d | AI が読んで判定する | 2 |',
  '| 5 | V-3 | スキルを流して確かめる | 異常 | IN-2 | ない回 | メモ。 | なし | 1 | 中止する | e | AI が読んで判定する | 2 |',
  '| 6 | V-3 | スキルを流して確かめる | 異常 | IN-2 | なし | メモ。 | なし | 1 | 中止する | f | AI が読んで判定する | 2 |',
];
const SCENARIOS = [
  '| S10 | 1 | 流す | なし | 3、4 | 1、2 | 最終出力まで | なし | メモ。 | なし | 2 |',
  '| S2 | 2 | 流す | なし | 5 | 1、2 | 中止 | ない回 | メモ。 | なし | 1 |',
  '| S3 | 3 | 流さない | 範囲の外 | 6 | 1 | 中止 | なし | メモ。 | なし | 1 |',
];
const put = (w, name, v) => fs.writeFileSync(path.join(w.tmp, name), JSON.stringify(v));
const withWs = (fn) => {
  const w = makeWorkspace({ cases: CASES, scenarios: SCENARIOS });
  try { fn(w, path.join(w.root, prepare(w))); } finally { fs.rmSync(w.root, { recursive: true, force: true }); }
};
const TILDE = '~';
// write-judgment-record.mjs が判定の記録の書く中身を作る、一時フォルダの中のパス
const staged = (w) => path.join(w.tmp, '書く中身', '判定の記録.md');
const rowOf = (text, id) => text.split('\n').find((l) => l.startsWith(`| ${id} |`));

test('雛形の形で、ケースごとの判定と合計と網羅の証明と未実施の実行を書く', () => withWs((w, run) => {
  put(w, 'スクリプトで確かめるテストの合否.json', [{ ケース: '2', 合否: '合格', 根拠: '終了コード 0' }, { ケース: '10', 合否: '合格', 根拠: '終了コード 0' }]);
  put(w, '値を比べたケースの合否.json', [
    { ケース: '3', シナリオ: 'S10', 何回目: 2, 合否: '合格', 根拠: '二' },
    { ケース: '3', シナリオ: 'S10', 何回目: 1, 合否: '不合格', 根拠: '一' },
  ]);
  put(w, '判定の結果.json', { 判定: [{ ケース: '4', シナリオ: 'S10', 何回目: 1, 合否: '合格', 各回: ['不合格', '合格', '合格'], 根拠: ['x', `${os.homedir()}/y`, 'z'] }], 割れた組: [] });
  const r = runIn(w, 'write-judgment-record.mjs', w.tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(path.join(run, '判定の記録.md')), false, '判定の記録の置き場には書かない');
  assert.deepEqual(JSON.parse(r.stdout), { 書く一覧: [{ 書くパス: path.join(run, '判定の記録.md'), 一時フォルダの中のパス: staged(w) }] });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(w.tmp, '書く一覧.json'), 'utf8')), JSON.parse(r.stdout), '書く一覧.json に、標準出力と同じ JSON を書く');
  const text = fs.readFileSync(staged(w), 'utf8');
  // 雛形のコードブロックの、山かっこを持たない行(章の見出しと表の見出しの行)を、すべて持つ
  const tpl = fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'references', 'テストの実行の仕方.md'), 'utf8');
  const block = /````markdown\n([\s\S]*?)\n````/.exec(tpl)[1];
  for (const h of block.split('\n').filter((l) => l !== '' && !l.includes('<'))) assert.ok(text.includes(`${h}\n`), `雛形の行「${h}」を持つ`);
  assert.match(text, /^# 判定の記録: memo$/m);
  assert.match(text, /^- 実行日時: 2026-12-09-1030$/m);
  assert.match(text, /^- スキルの中身のハッシュ値: [0-9a-f]{12}$/m);
  const cases = text.split('## ケースごとの判定')[1].split('## 合計')[0];
  const order = cases.split('\n').filter((l) => /^\| \d+ \|/.test(l)).map((l) => l.split('|')[1].trim());
  assert.deepEqual(order, ['2', '3', '4', '5', '6', '10'], 'ケースを番号の小さい順に並べる');
  assert.equal(rowOf(text, '10'), '| 10 | 値を比べる | 実施した | スクリプト: 合格 |  |  |  | 合格 | 終了コード 0 |', 'スクリプトで確かめるケースの行');
  assert.equal(rowOf(text, '3'), '| 3 | 値を比べる | 実施した | S10-1: 不合格、S10-2: 合格 |  |  |  | 不合格 | S10-1: 一、S10-2: 二 |', '実行を何回目かの順に並べ、1 つでも不合格なら不合格');
  assert.equal(rowOf(text, '4'), `| 4 | AI が読んで判定する | 実施した | S10-1: 合格 | S10-1: 不合格 | S10-1: 合格 | S10-1: 合格 | 合格 | S10-1: ${TILDE}/y |`, '1 回目から 3 回目の判定と、多数と同じ最初の根拠。ホームのフォルダの部分は「~」');
  assert.match(rowOf(text, '5'), /\| 未実施 \|.*\| 前提の状況の中身がテスト計画書にない \|$/, '未実施の実行の理由');
  assert.match(rowOf(text, '6'), /\| 未実施 \|.*\| 流さないシナリオに属する \|$/, '流さないシナリオに属するケース');
  assert.match(text, /\| 合格 \| 不合格 \| 判定できない \| 未実施 \|\n\|---\|---\|---\|---\|\n\| 3 \| 1 \| 0 \| 2 \|/, '合計');
  assert.match(text, /^- 合格のケースを持つテストの対象: 1 \/ 3$/m);
  assert.match(text, /^\| IN-1 \| 4 \| 持つ \|$/m, '網羅の証明は、確かめるケースの番号のうち合格のケース');
  assert.match(text, /^\| IN-2 \| なし \| 持たない \|$/m);
  assert.match(text, /^\| S2 \| 1 \| 前提の状況の中身がテスト計画書にない \|$/m, '未実施の実行の表');
  // 実行者がファイルを書くツールで書いたあとに、もう一度流す
  fs.copyFileSync(staged(w), path.join(run, '判定の記録.md'));
  const again = runIn(w, 'write-judgment-record.mjs', w.tmp);
  assert.equal(again.status, 1, '判定の記録が既にあるときは書く中身を作らずに 1');
  assert.match(again.stderr, /^理由: .*判定の記録\.md が既にある。$/m);
}));

test('スクリプトで確かめるテストが合格でないときは、すべての実行を未実施にし、未実施が 0 件なら「なし」', () => withWs((w, run) => {
  put(w, 'スクリプトで確かめるテストの合否.json', [{ ケース: '2', 合否: '不合格', 根拠: '終了コード 1' }, { ケース: '10', 合否: '判定できない', 根拠: 'テストのファイルがない' }]);
  assert.equal(runIn(w, 'write-judgment-record.mjs', w.tmp).status, 0);
  assert.equal(fs.existsSync(path.join(run, '判定の記録.md')), false, '判定の記録の置き場には書かない');
  const text = fs.readFileSync(staged(w), 'utf8');
  assert.match(rowOf(text, '3'), /\| スクリプトで確かめるテストが合格でない \|$/);
  assert.match(text, /^\| S10 \| 1 \| スクリプトで確かめるテストが合格でない \|$/m);
  assert.match(text, /^\| S10 \| 2 \| スクリプトで確かめるテストが合格でない \|$/m);
  assert.match(text, /\n\| 0 \| 1 \| 1 \| 4 \|/);
  const l = JSON.parse(fs.readFileSync(path.join(w.tmp, '実行の一覧.json'), 'utf8'));
  fs.writeFileSync(path.join(w.tmp, '実行の一覧.json'), JSON.stringify({ ...l, 実行の一覧: [], 未実施の実行の一覧: [] }));
  put(w, 'スクリプトで確かめるテストの合否.json', []);
  const c = JSON.parse(fs.readFileSync(path.join(w.tmp, 'テスト計画書の内容.json'), 'utf8'));
  fs.writeFileSync(path.join(w.tmp, 'テスト計画書の内容.json'), JSON.stringify({ ...c, テストの対象の一覧: [] }));
  assert.equal(runIn(w, 'write-judgment-record.mjs', w.tmp).status, 0);
  const empty = fs.readFileSync(staged(w), 'utf8');
  assert.match(empty, /## 未実施の実行\n\nなし\n/, '未実施の実行が 0 件なら、表の代わりに「なし」');
  assert.match(empty, /- 合格のケースを持つテストの対象: 0 \/ 0\n\nなし\n/, 'テストの対象が 0 行なら、表の代わりに「なし」');
  assert.equal(runIn(w, 'write-judgment-record.mjs').status, 2, '引数が足りないときは 2');
}));
