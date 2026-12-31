#!/usr/bin/env node
// 目的: write-outputs.mjs のテスト。書く、同じなので書かない、上書きの確認が要る、の 3 つの終わり方を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../write-outputs.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { read, runScript, sampleRoot, write } from './fixture.mjs';

test('仕込んだ 4 件のずれを一覧に書き、同じ中身なら 3、中身が違えば 4、上書きの答えのあとは 0 で終わる', { skip: AJV_SKIP }, async (t) => {
  const { tmp, project } = await sampleRoot(t);
  assert.equal(runScript('write-outputs.mjs', '--tmp', tmp).code, 0);
  const file = path.join(project, 'e2e/reports/orders.整列の指摘の一覧.json');
  const run = read(file).runs[0];
  assert.equal(run.results.filter((r) => r.ruleId === 'ずれ').length, 4);
  assert.doesNotMatch(JSON.stringify(run), new RegExp(project));
  assert.equal(runScript('write-outputs.mjs', '--tmp', tmp).code, 3);
  fs.writeFileSync(file, '使う人の中身');
  const r = runScript('write-outputs.mjs', '--tmp', tmp);
  assert.deepEqual([r.code, r.out.trim(), fs.readFileSync(file, 'utf8')], [4, file, '使う人の中身']);
  assert.equal(runScript('write-outputs.mjs', '--tmp', tmp, '--overwrite', 'yes').code, 0);
});
test('直さないと決めたずれは、選べる指摘に数えない', { skip: AJV_SKIP }, async (t) => {
  const { tmp, project, found } = await sampleRoot(t);
  fs.mkdirSync(path.join(project, 'ui-check-results'));
  write(path.join(project, 'ui-check-results', '直さないと決めたずれの一覧.json'), { 記録: [{ 番号: 'A001', 識別: found.候補[0].指紋, 画面のパス: '/orders', 指紋: found.候補[0].指紋, 呼び名: 'x', 理由: '意図した字下げ', 決めた日: '2026-01-05' }] });
  assert.equal(runScript('write-outputs.mjs', '--tmp', tmp).code, 0);
  assert.equal(read(path.join(tmp, '書いたファイルの記録.json')).画面[0].選べる指摘, 4);
});
test('今回の計測で見つからなくなった「直さない」の記録だけを、レポートに出して、一覧から消す', { skip: AJV_SKIP }, async (t) => {
  const { tmp, project, found, measured } = await sampleRoot(t);
  const file = path.join(project, 'ui-check-results', '直さないと決めたずれの一覧.json');
  fs.mkdirSync(path.dirname(file));
  const row = (n, print, screen) => ({ 番号: `A00${n}`, 識別: String(n).repeat(64), 画面のパス: screen, 指紋: print, 呼び名: `記録 ${n}`, 理由: '意図した字下げ', 決めた日: '2026-01-05' });
  const rows = [row(1, found.候補[0].指紋, '/orders'), row(2, 'a'.repeat(64), '/orders'), row(3, 'a'.repeat(64), '/other')];
  write(file, { 記録: rows });
  // 開けなかった部品がある画面では、見つからない理由が決まらないので消さない
  assert.equal(runScript('write-outputs.mjs', '--tmp', tmp).code, 0);
  assert.deepEqual(read(file).記録, rows);
  measured.画面[0].開けなかった部品 = [];
  write(path.join(tmp, '計測の結果.json'), measured);
  assert.equal(runScript('write-outputs.mjs', '--tmp', tmp, '--overwrite', 'yes').code, 0);
  assert.deepEqual(read(file).記録.map((x) => x.番号), ['A001', 'A003']);
  assert.match(fs.readFileSync(path.join(project, 'e2e/reports/orders.整列のレポート.html'), 'utf8'), /消した「直さない」の記録[\s\S]*記録 2/);
});
