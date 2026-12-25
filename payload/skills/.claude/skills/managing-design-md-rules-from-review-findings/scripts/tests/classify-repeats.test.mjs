#!/usr/bin/env node
// 目的: classify-repeats.mjs が、回数と書き戻しの記録から、書き戻す、機械へ移す、剪定する、1 回だけ、変更なしの状態を決めるかを確かめる
// 引数: なし
// 読むもの: なし(見本の DESIGN.md を make-sample.mjs から読む)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { DESIGN_MD } from '../make-sample.mjs';
import { classify } from '../classify-repeats.mjs';
import { parseDesignMd } from '../common.mjs';

const design = parseDesignMd(DESIGN_MD);
const UI = 'checking-ui-against-design-md';
const finding = (unit, extra = {}) => ({ 識別: 'fileQuote/v1:' + 'a'.repeat(32), 番号: 'F001', 単位: unit, 規則の文: unit, 重さ: '直す', ファイル: 'src/a.css', 行: 2, 引用: 'color: #333333;', 画面の指摘: false, 文: '文', ...extra });
const run = (id, date, source, findings) => ({ 回の識別: id, 出どころ: source, 日時: date, 元のファイル: null, 指摘: findings });
const logOf = (unit, kind, date, extra = {}) => ({ 記録: [{ 識別: 'rec-' + 'b'.repeat(16), 番号: 'W001', 単位: unit, 種類: kind, 回の識別: 'ui-1', 回の日時: date, 規則の番号: unit, 写し先: 'color', 移した先: 'lint', 決めた日: '2026-12-20', ...extra }] });
const stateOf = (r, unit) => r.単位.find((u) => u.単位 === unit).状態;

test('記録のない単位は、別の回 2 回で書き戻す、1 回で 1 回だけになる', () => {
  const runs = [run('ui-1', '2026-12-18T10:00', UI, [finding('Colors-01')]), run('ui-2', '2026-12-19T10:00', UI, [finding('Colors-01'), finding('Colors-01', { 識別: 'fileQuote/v1:' + 'c'.repeat(32) })]), run('axe-1', '2026-12-19T11:00', 'axe-core', [finding('color-contrast')])];
  const r = classify({ runs, log: { 記録: [] }, design });
  assert.equal(stateOf(r, 'Colors-01'), '書き戻す');
  assert.equal(r.単位.find((u) => u.単位 === 'Colors-01').回数, 2);
  assert.equal(r.単位.find((u) => u.単位 === 'Colors-01').箇所数, 2);
  assert.equal(stateOf(r, 'color-contrast'), '1 回だけ');
  assert.equal(classify({ runs, log: { 記録: [] }, design, repeat: 3 }).単位.find((u) => u.単位 === 'Colors-01').状態, '1 回だけ');
});

test('同じ回の中の同じ単位の指摘は、回数を増やさない', () => {
  const runs = [run('ui-1', '2026-12-18T10:00', UI, [finding('Colors-01'), finding('Colors-01', { 識別: 'fileQuote/v1:' + 'c'.repeat(32) })])];
  assert.equal(classify({ runs, log: { 記録: [] }, design }).単位[0].回数, 1);
});

test('書き戻したあとの回に出た単位は、DESIGN.md の規則があれば機械へ移す、axe-core の単位は変更なしになる', () => {
  const runs = [run('ui-1', '2026-12-18T10:00', UI, [finding('Colors-01')]), run('ui-3', '2026-12-19T15:00', UI, [finding('Colors-01')]), run('axe-1', '2026-12-18T11:00', 'axe-core', [finding('color-contrast')]), run('axe-2', '2026-12-19T16:00', 'axe-core', [finding('color-contrast')])];
  const log = { 記録: [...logOf('Colors-01', '書き戻した', '2026-12-19T11:00').記録, ...logOf('color-contrast', '書き戻した', '2026-12-19T11:00', { 規則の番号: 'Accessibility-01' }).記録] };
  const r = classify({ runs, log, design });
  assert.equal(stateOf(r, 'Colors-01'), '機械へ移す');
  assert.equal(stateOf(r, 'color-contrast'), '変更なし');
});

test('移したあとの回が 3 回以上で、その単位が出ていなければ剪定する。inline-style と 2 回までは変更なし', () => {
  const later = (n) => Array.from({ length: n }, (_, i) => run(`ui-${i + 4}`, `2026-12-20T0${i}:00`, UI, []));
  const base = [run('ui-1', '2026-12-18T10:00', UI, [finding('Colors-01')])];
  const log = logOf('Colors-01', '移した', '2026-12-19T15:00');
  assert.equal(stateOf(classify({ runs: [...base, ...later(3)], log, design }), 'Colors-01'), '剪定する');
  assert.equal(stateOf(classify({ runs: [...base, ...later(2)], log, design }), 'Colors-01'), '変更なし');
  assert.equal(stateOf(classify({ runs: [...base, ...later(3)], log: logOf('Colors-01', '移した', '2026-12-19T15:00', { 写し先: 'inline-style' }), design }), 'Colors-01'), '変更なし');
  const again = [...base, ...later(3), run('ui-9', '2026-12-20T09:00', UI, [finding('Colors-01')])];
  assert.equal(stateOf(classify({ runs: again, log, design }), 'Colors-01'), '変更なし');
});

test('剪定したあとにまた出た単位は、書き戻すに戻る。剪定済みの規則を指す単位でも止まらない', () => {
  const designPruned = parseDesignMd(DESIGN_MD.replace(/### Colors-01:.*\n(- .*\n)+/, '### Colors-01: (消した規則)\n'));
  const runs = [run('ui-1', '2026-12-18T10:00', UI, [finding('Colors-01')]), run('ui-8', '2026-12-20T12:00', UI, [finding('Colors-01')])];
  assert.equal(stateOf(classify({ runs, log: logOf('Colors-01', '剪定した', '2026-12-20T11:00'), design: designPruned }), 'Colors-01'), '書き戻す');
});

test('規則の番号の形の単位で、DESIGN.md に生きた規則がなければ止まる', () => {
  assert.throws(() => classify({ runs: [run('ui-1', '2026-12-18T10:00', UI, [finding('Colors-09')])], log: { 記録: [] }, design }), /DESIGN.md に生きた規則がない/);
});

test('引数が足りないときは、終了コード 2 で標準エラーに直し方を出す', () => {
  const r = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'classify-repeats.mjs'), 'x'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /ユーザーが次にすること:/);
});
