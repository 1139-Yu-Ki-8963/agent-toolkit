#!/usr/bin/env node
// 目的: decide-sorting.mjs が、判定できないのケースをテストの期待の誤りにし、2 体の種類が一致すればその種類、スキルの誤りで筋書きの step か変わる動きが違えば実行者の揺れ、種類が違えば実行者の揺れ(前の判定の記録で同じ根拠で不合格ならスキルの誤り)にし、返り値の形が違うときに中止するかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の decide-sorting.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decide } from '../decide-sorting.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'decide-sorting.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'decide-sorting-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const skillErr = (step, motion) => ({ 種類: 'スキルの誤り', 添える値: `筋書き: 期待の文「x」が、SKILL.md の step ${step} の「y」のとおりに実行すると成り立たない。変わる動き: ${motion} 中止の条件` });
const c = (before) => ({ 根拠か未実施の理由: 'step 3-1 で止まらない', 前の判定の記録の同じケース: before });

test('2 体の種類からの決め方', () => {
  assert.equal(decide(c('なし'), skillErr('3-1', 2), skillErr('3-1', 2)).種類, 'スキルの誤り');
  assert.equal(decide(c('なし'), skillErr('3-1', 2), skillErr('3-2', 2)).種類, '実行者の揺れ');
  assert.equal(decide(c('なし'), skillErr('3-1', 2), skillErr('3-1', 3)).種類, '実行者の揺れ');
  assert.equal(decide(c('なし'), skillErr('3-1', 2), { 種類: '実行者の揺れ', 添える値: 'なし' }).種類, '実行者の揺れ');
  const before = { 合否: '不合格', 根拠か未実施の理由: '前の回も step 3-1 で止まらない' };
  const d = decide(c(before), { 種類: 'テストの期待の誤り', 添える値: 'z' }, skillErr('3-1', 2));
  assert.equal(d.種類, 'スキルの誤り');
  assert.match(d.添える値, /step 3-1/);
  assert.equal(decide(c({ 合否: '不合格', 根拠か未実施の理由: 'step 4-1 で' }), { 種類: 'テストの期待の誤り', 添える値: 'z' }, skillErr('3-1', 2)).種類, '実行者の揺れ');
});

test('ファイルから読み、判定できないのケースを決めて番号の順に書き、形の違う返り値で中止する', () => {
  const d = fs.mkdtempSync(path.join(tmp, 'w-'));
  const cases = [{ ケースの番号: '10', 合否: '不合格', ...c('なし') }, { ケースの番号: '3', 合否: '判定できない', '1 回目': '合格', '2 回目': '不合格', テストケース: { 期待する結果: '中止する' }, 前の判定の記録の同じケース: 'なし' }];
  fs.writeFileSync(path.join(d, '出どころの内容.json'), JSON.stringify({ 直す対象のケース: cases }));
  const table = (kind) => `| ケースの番号 | 種類 | 添える値 |\n|---|---|---|\n| 10 | ${kind} | 足りない |\n`;
  fs.writeFileSync(path.join(d, '仕分けの判定者の返り値-1.md'), table('判定の材料の不足'));
  fs.writeFileSync(path.join(d, '仕分けの判定者の返り値-2.md'), table('判定の材料の不足'));
  const r = spawnSync(process.execPath, [script, d], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(fs.readFileSync(path.join(d, '2 体の判定の結果.json'), 'utf8')).ケース;
  assert.deepEqual(out.map((x) => [x.ケースの番号, x.種類]), [['3', 'テストの期待の誤り'], ['10', '判定の材料の不足']]);
  assert.equal(out[0].添える値, '2 体の判定が一致しない(1 回目: 合格、2 回目: 不合格)。期待の文「中止する」が 2 つに読める');
  fs.writeFileSync(path.join(d, '仕分けの判定者の返り値-2.md'), '表を返せなかった\n');
  const bad = spawnSync(process.execPath, [script, d], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /^理由: 判定者の返り値が決めた形と違う\(表を返せなかった\)。\nユーザーが次にすること: もう一度実行する。/);
});
