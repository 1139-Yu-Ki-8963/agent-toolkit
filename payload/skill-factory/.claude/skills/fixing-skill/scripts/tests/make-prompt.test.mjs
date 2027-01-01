#!/usr/bin/env node
// 目的: make-prompt.mjs が、本物のリファレンスの「仕分けの指示文」と「戻す直しの指示文」の章から、空欄を埋めた指示文の後ろに決めた節と章と返す書式を続けて書き、渡すものが 0 件のときは書かずに終了コード 3 で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-prompt.mjs と、2 つ上の references/スキルの修正の決まり.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-prompt.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-prompt-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const dir = (files) => { const d = fs.mkdtempSync(path.join(tmp, 'w-')); for (const [k, v] of Object.entries(files)) fs.writeFileSync(path.join(d, k), JSON.stringify(v)); return d; };
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const kase = (no, verdict) => ({ ケースの番号: no, 合否: verdict, '1 回目': '', '2 回目': '', 根拠か未実施の理由: 'step 3-1 で止まらない', テストケース: { phase: '3', 対象の番号: 'P3-1', 期待する結果: '中止する' }, シナリオの番号: ['S1'], 実行の記録のパス: ['/w/S1-1-実行の記録.md'], 前の判定の記録の同じケース: 'なし' });

test('sort は、不合格のケースだけを材料の行にし、不合格のケースの節と動きの変更の基準と返す書式を続ける', () => {
  const d = dir({ '出どころの内容.json': { 直す対象のケース: [kase('2', '不合格'), kase('3', '判定できない')] } });
  const r = run('sort', d, 'skills/memo');
  assert.equal(r.status, 0, r.stderr);
  const t = fs.readFileSync(path.join(d, '仕分けの指示文.md'), 'utf8');
  assert.match(t, /テスト対象のスキルのフォルダは skills\/memo です。/);
  assert.match(t, /^ {3}- ケースの番号: 2 \/ phase: 3 \/ 対象の番号: P3-1/m);
  assert.doesNotMatch(t, /ケースの番号: 3 /);
  assert.match(t, /^### 不合格のケース$/m);
  assert.match(t, /^## 動きの変更の基準$/m);
  assert.match(t, /\| ケースの番号 \| 種類 \| 添える値 \|/);
  assert.doesNotMatch(t, /<不合格のケースの材料>|<テスト対象のスキルのフォルダ>/);
});

test('sort は、不合格のケースが 0 件のときは書かずに終了コード 3', () => {
  const d = dir({ '出どころの内容.json': { 直す対象のケース: [kase('3', '判定できない')] } });
  assert.equal(run('sort', d, 'skills/memo').status, 3);
  assert.equal(fs.existsSync(path.join(d, '仕分けの指示文.md')), false);
});

test('revert は、直しの記録と判定する差分の空欄を埋め、判定する差分が 0 件なら終了コード 3', () => {
  const fix = { 指摘の番号: '1', ファイル: 'SKILL.md', 前の文: 'a\nb', 後の文: 'c', '直した step の番号': '2-1', 'step の変更': 'なし' };
  const d = dir({
    '差分の分け方.json': { 判定する差分の一覧: [{ 番号: 1, ファイル: 'SKILL.md', 消えた行: ['a'], 追加した行: ['c'], 直しの番号: 0, 指摘の番号: '1' }], 直しの記録にない差分: [] },
    '承認した直しの記録.json': { 直し: [fix] },
    '仕分けの結果.json': { 指摘: [{ 番号: '1', 直す理由: '題名を直す', 変わる動き: 'なし' }] },
  });
  const r = run('revert', d, 'skills/memo');
  assert.equal(r.status, 0, r.stderr);
  const t = fs.readFileSync(path.join(d, '戻す直しの判定の指示文.md'), 'utf8');
  assert.match(t, /直す前のスキルのフォルダは .*直す前の写し、直した後のスキルのフォルダは skills\/memo です。/);
  assert.match(t, /^ {3}- 指摘の番号: 1 \/ 直す理由: 題名を直す \/ 変わる動き: なし \/ ファイルのパス: SKILL.md \/ 前の文: "a\\nb"/m);
  assert.match(t, /^ {3}- 差分の番号: 1 \/ ファイルのパス: SKILL.md \/ 消えた行: \["- a"\] \/ 追加した行: \["\+ c"\]/m);
  assert.match(t, /\| ファイルのパス \| 差分の番号 \| 判定 \| 理由 \|/);
  assert.doesNotMatch(t, /<承認した直しの記録>|<判定する差分の一覧>|<直す前の写しのフォルダのパス>/);
  const e = dir({ '差分の分け方.json': { 判定する差分の一覧: [], 直しの記録にない差分: [] } });
  assert.equal(run('revert', e, 'skills/memo').status, 3);
  assert.equal(run('other', e, 'x').status, 2);
});

test('revert は、言い回しだけの直しで語が変わった差分にだけ、見つけた違いを添える', () => {
  const pair = (no, before, after, step = 'なし') => ({ 指摘の番号: no, ファイル: 'SKILL.md', 前の文: before, 後の文: after, '直した step の番号': '2-1', 'step の変更': step });
  const fixes = [pair('1', '必ず 3 回読む。', '3 回読む。'), pair('2', '必ず読む。', '読む。'), pair('3', '全ての行を読む。', 'すべての行を読む。'), pair('1', '必ず書く。', '書く。', '2-1 を消す'), pair('4', '必ず見る。', '見る。')];
  const d = dir({
    '差分の分け方.json': { 判定する差分の一覧: fixes.map((f, i) => ({ 番号: i + 1, ファイル: f.ファイル, 消えた行: [f.前の文], 追加した行: [f.後の文], 直しの番号: i, 指摘の番号: f.指摘の番号 })), 直しの記録にない差分: [] },
    '承認した直しの記録.json': { 直し: fixes },
    '仕分けの結果.json': { 指摘: [{ 番号: '1', 直す理由: '短くする', 変わる動き: 'なし' }, { 番号: '2', 直す理由: '条件を変える', 変わる動き: '2 中止の条件' }, { 番号: '3', 直す理由: 'ひらがなにする', 変わる動き: 'なし' }, { 番号: '4', 直す理由: '短くする' }] },
  });
  const r = run('revert', d, 'skills/memo');
  assert.equal(r.status, 0, r.stderr);
  const lines = fs.readFileSync(path.join(d, '戻す直しの判定の指示文.md'), 'utf8').split('\n').filter((l) => l.startsWith('   - 差分の番号:'));
  assert.equal(lines.length, 5);
  // 欄「変わる動き」がない指摘も、ほかのスクリプトと同じく「なし」として比べる
  for (const l of [lines[0], lines[4]]) assert.match(l, / \/ 言い回しの検査で見つけた違い: 義務と限定\(消えた: 必ず\)$/);
  for (const l of lines.slice(1, 4)) assert.doesNotMatch(l, /言い回しの検査/);
});
