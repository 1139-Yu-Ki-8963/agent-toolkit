#!/usr/bin/env node
// 目的: check-result.mjs が、step 3-2、3-6、4-2、5-1 の結果の形に合うときは終了コード 0(3-2 と 3-6 は直す指摘の数を出す)で、番号の抜け、閉じた選択肢にない種類、欄「古い指摘」の値との食い違い、2 体の判定の結果から許されない種類の変更、1 か所だけに当たらない前の文、値「決まらない」があるときに中止の 2 行で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-result.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-result.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-result-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const dir = (files) => { const d = fs.mkdtempSync(path.join(tmp, 'w-')); for (const [k, v] of Object.entries(files)) fs.writeFileSync(path.join(d, k), JSON.stringify(v)); return d; };
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const item = (no, kind, more = {}) => ({ 番号: no, 合否: 'なし', 種類: kind, 起きたこと: 'x', 直す理由: 'y', 変わる動き: 'なし', 添える値: 'なし', ...more });

test('step 3-2: 形に合えば直す指摘の数を出し、抜けと古い指摘の食い違いと「決まらない」で中止する', () => {
  const found = { 出どころの種類: '突き合わせの指摘の一覧', 指摘: [{ 番号: 1, 古い指摘: false }, { 番号: 3, 古い指摘: true }] };
  const ok = dir({ '探した指摘の一覧.json': found, '仕分けの結果.json': { 出どころの種類: '突き合わせの指摘の一覧', 指摘: [item('1', '機械的な不一致'), item('3', '古い指摘')] } });
  const r = run('3-2', path.join(ok, '仕分けの結果.json'));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '直す指摘の数: 1\n');
  const bad = dir({ '探した指摘の一覧.json': found, '仕分けの結果.json': { 出どころの種類: '突き合わせの指摘の一覧', 指摘: [item('1', '決まらない')] } });
  const b = run('3-2', path.join(bad, '仕分けの結果.json'));
  assert.equal(b.status, 1);
  assert.match(b.stderr, /^理由: step 3-2 の結果 .* が、決めた形と違う\(.*値「決まらない」を持つ.*番号 3 の行が 1 つでない.*\)。\nユーザーが次にすること: /);
  const old = dir({ '探した指摘の一覧.json': found, '仕分けの結果.json': { 出どころの種類: '突き合わせの指摘の一覧', 指摘: [item('1', '機械的な不一致'), item('3', '誤検知')] } });
  assert.equal(run('3-2', path.join(old, '仕分けの結果.json')).status, 1);
});

test('step 3-6: スキルの誤りから規約か雛形が原因への移しだけを許し、種類ごとの起きたことを求める', () => {
  const two = { ケース: [{ ケースの番号: '2', 合否: '不合格', 種類: 'スキルの誤り', 添える値: 's' }, { ケースの番号: '3', 合否: '判定できない', 種類: 'テストの期待の誤り', 添える値: 'e' }] };
  const result = (k2, k3, more = {}) => ({ 出どころの種類: '判定の記録', 指摘: [item('2', k2, { 合否: '不合格', 添える値: '規則「中止の文の形」', 変わる動き: '2 中止の条件' }), item('3', k3, { 合否: '判定できない' })], 種類ごとの起きたこと: { スキルの誤り: 'a', 規約か雛形が原因: 'b', テストの期待の誤り: 'c' }, 原因の文: 'r', 規約か雛形の直す案: 'p', ...more });
  const ok = dir({ '2 体の判定の結果.json': two, '仕分けの結果.json': result('規約か雛形が原因', 'テストの期待の誤り') });
  const r = run('3-6', path.join(ok, '仕分けの結果.json'));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '直す指摘の数: 0\n');
  const bad = dir({ '2 体の判定の結果.json': two, '仕分けの結果.json': result('スキルの誤り', '実行者の揺れ') });
  assert.equal(run('3-6', path.join(bad, '仕分けの結果.json')).status, 1);
});

test('step 4-2: 前の文が 1 か所だけに当たり、直す指摘のすべてに対があり、並びが決めた順', () => {
  const skill = path.join(tmp, 'skill');
  fs.mkdirSync(skill, { recursive: true });
  fs.writeFileSync(path.join(skill, 'SKILL.md'), '# メモ\nA\nB\nA\n');
  const sorted = { 指摘: [item('1', 'ユーザーの依頼', { 変わる動き: 'なし' }), item('2', '保留')] };
  const pair = (before, after) => ({ 指摘の番号: '1', ファイル: 'SKILL.md', 前の文: before, 後の文: after, '直した step の番号': '2-1', 'step の変更': 'なし' });
  const ok = dir({ '仕分けの結果.json': sorted, '直しの記録.json': { 直し: [pair('B', 'C'), pair('# メモ', '# メモの要約')] } });
  assert.equal(run('4-2', path.join(ok, '直しの記録.json'), skill).status, 0);
  const order = dir({ '仕分けの結果.json': sorted, '直しの記録.json': { 直し: [pair('# メモ', '# メモの要約'), pair('B', 'C')] } });
  assert.equal(run('4-2', path.join(order, '直しの記録.json'), skill).status, 1);
  const twice = dir({ '仕分けの結果.json': sorted, '直しの記録.json': { 直し: [pair('A', 'C')] } });
  assert.match(run('4-2', path.join(twice, '直しの記録.json'), skill).stderr, /1 か所だけに当たらない/);
  assert.equal(run('4-2', path.join(twice, '直しの記録.json')).status, 2);
});

test('step 5-1: 名指しするケースの番号がテストケースの一覧にある', () => {
  const src = { テストの材料: { テストケースの一覧: [{ 番号: '1' }, { 番号: '2' }] } };
  assert.equal(run('5-1', path.join(dir({ '出どころの内容.json': src, '回帰の名指し.json': { 名指しするケースの番号: ['2'] } }), '回帰の名指し.json')).status, 0);
  assert.equal(run('5-1', path.join(dir({ '出どころの内容.json': src, '回帰の名指し.json': { 名指しするケースの番号: ['9'] } }), '回帰の名指し.json')).status, 1);
});
