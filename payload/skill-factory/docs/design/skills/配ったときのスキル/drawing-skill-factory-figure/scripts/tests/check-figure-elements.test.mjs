#!/usr/bin/env node
// 目的: check-figure-elements.mjs が、形のとおりの図の要素で終了コード 0、根拠の引用がその行と違うとき、セルを写した欄が引用の中にないとき、閉じた選択肢の外の値、ない step を指す行き先、なかった章か行、「決まらない」で 1 と中止の 2 行、引数の誤りと読めないファイルで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-figure-elements.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-figure-elements.mjs');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-figure-elements-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

const src = path.join(root, '判定の記録.md');
const lines = [
  '# 判定の記録', '', '## ケースごとの判定', '',
  '| ケースの番号 | 実施したか | 実行ごとの合否 | 合否 | 根拠か未実施の理由 |', '|---|---|---|---|---|',
  '| TC-01 | 実施した | S-01-1: 合格 | 合格 | 一致した |',
  '| TC-02 | 未実施 | | | 流さない |', '', '## 合計', '', '| 合格 | 不合格 | 判定できない | 未実施 |', '|---|---|---|---|', '| 1 | 0 | 0 | 1 |', '',
];
fs.writeFileSync(src, lines.join('\n'));
const at = (n) => ({ パス: src, 行: n, 引用: lines[n - 1] });
const tmp = path.join(root, 'tmp');
fs.mkdirSync(tmp);
fs.writeFileSync(path.join(tmp, '図の描き方.json'), JSON.stringify({ 図の種類: '判定の結果の図', 雛形の章: '判定の結果の図の雛形', 元の成果物のパス: src, 添える成果物: [] }));
const good = () => ({
  図の種類: '判定の結果の図',
  なかった章: [],
  なかった行: [],
  合計: ['合格', '不合格', '判定できない', '未実施'].map((名前, i) => ({ 名前, 値: ['1', '0', '0', '1'][i], 根拠: at(14) })),
  ケース: [
    { 番号: 'TC-01', 実施したか: '実施した', 合否: '合格', 実行ごとの合否: 'S-01-1: 合格', 根拠か未実施の理由: '一致した', 根拠: at(7) },
    { 番号: 'TC-02', 実施したか: '未実施', 合否: '', 実行ごとの合否: '', 根拠か未実施の理由: '流さない', 根拠: at(8) },
  ],
});
const check = (el) => {
  const f = path.join(tmp, '図の要素.json');
  fs.writeFileSync(f, JSON.stringify(el));
  return run(f);
};

test('形のとおりの図の要素は 0', () => {
  const r = check(good());
  assert.equal(r.status, 0, r.stderr);
});

test('引用がその行と違うとき、欄が引用の中にないとき、選択肢の外の名前は 1', () => {
  const a = good();
  a.ケース[0].根拠 = { ...at(7), 行: 8 };
  assert.match(check(a).stderr, /^理由: .*8 行目と違う.*\nユーザーが次にすること: /s);
  const b = good();
  b.ケース[0].合否 = '不合格';
  assert.match(check(b).stderr, /欄「合否」の「不合格」が、根拠の引用の中にない/);
  const c = good();
  c.合計[3].名前 = '保留';
  assert.equal(check(c).status, 1);
});

test('なかった章、なかった行、「決まらない」は 1 で、理由に名前を出す', () => {
  const a = good();
  a.なかった章 = ['合計'];
  const ra = check(a);
  assert.equal(ra.status, 1);
  assert.match(ra.stderr, /元の成果物に、図の要素の章がない\(合計\)/);
  const b = good();
  b.なかった行 = ['ケースの行'];
  assert.match(check(b).stderr, /元の成果物に、図の要素の行がない\(ケースの行\)/);
  const c = good();
  c.ケース[0].合否 = '決まらない';
  assert.match(check(c).stderr, /「決まらない」を持つ/);
});

test('流れ図の行き先が、ない step を指すときは 1', () => {
  const flow = path.join(root, '構成の案.md');
  const fl = ['| 1 | 読み込み |', '| 1-1 | 読む | 直列 | なし | 続けるなら step 1-2 |'];
  fs.writeFileSync(flow, fl.join('\n'));
  const t2 = path.join(root, 'tmp2');
  fs.mkdirSync(t2);
  fs.writeFileSync(path.join(t2, '図の描き方.json'), JSON.stringify({ 図の種類: 'phase と step の流れ図', 雛形の章: 'phase と step の流れ図の雛形', 元の成果物のパス: flow, 添える成果物: [] }));
  const el = {
    図の種類: 'phase と step の流れ図', なかった章: [], なかった行: [],
    phase: [{ 番号: '1', 名前: '読み込み', 根拠: { パス: flow, 行: 1, 引用: fl[0] } }],
    step: [{ 番号: '1-1', 名前: '読む', 流れのパターン: '直列', 中止の条件: 'なし', 行き先: [{ 選択肢: '続ける', 行き先: 'step 1-2' }], 根拠: { パス: flow, 行: 2, 引用: fl[1] } }],
  };
  const f = path.join(t2, '図の要素.json');
  fs.writeFileSync(f, JSON.stringify(el));
  const r = run(f);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /行き先「step 1-2」が/);
  el.step[0].行き先 = [];
  fs.writeFileSync(f, JSON.stringify(el));
  assert.equal(run(f).status, 0, run(f).stderr);
});

test('引数がないときと、図の要素を読めないときは 2', () => {
  assert.equal(run().status, 2);
  assert.equal(run(path.join(tmp, 'ない.json')).status, 2);
});
