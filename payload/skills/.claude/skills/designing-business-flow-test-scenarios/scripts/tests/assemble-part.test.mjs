#!/usr/bin/env node
// 目的: 決まり/assemble-part.sql が、置き場から部分 1 を、行の表から束の部分を、シナリオの案と覆うべきものと指摘からまとめの部分を作り、覆うべきものの key にない key を終了コード 1 で止めることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/assemble-part.sql、../shared/書き出す.mjs、受注の見本/部分-結合.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const shared = path.join(here, '..', 'shared');
const schema = path.join(here, '..', '..', 'references', '部分の形.schema.json');
const part = JSON.parse(fs.readFileSync(path.join(here, '受注の見本', '部分-結合.json'), 'utf8'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'assemble-part-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (name, obj) => fs.writeFileSync(path.join(tmp, name), JSON.stringify(obj));
const node = (...a) => spawnSync(process.execPath, a, { encoding: 'utf8' });
// SKILL.md の step と同じく、書いたあとに形を確かめる
const run = (n) => {
  const r = node(path.join(shared, '書き出す.mjs'), '決まり/assemble-part.sql', `一時:=${tmp}`, `番号:=${n}`);
  if (r.status !== 0) return r;
  const c = node(path.join(shared, '確かめる.mjs'), '形', schema, r.stdout.trim());
  return c.status === 0 ? r : { status: c.status, stdout: r.stdout, stderr: c.stdout + c.stderr };
};

const places = { 入力の定義: part['入力の定義'], パスの中の値: part['パスの中の値'], 確定した置き場: part['確定した置き場'], テストの決めごと: part['テストの決めごと'], 見つからない資料: [], 読んだファイル: part['読んだ範囲']['ファイル'], 情報の項目の対応: [], 情報の項目の指摘: [] };
test('部分 1 は、置き場.json の欄と、確定した置き場の見出しを範囲にした見出しの分け方を持つ', { skip: AJV_SKIP }, () => {
  put('置き場.json', places);
  const r = run(1);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(fs.readFileSync(r.stdout.trim(), 'utf8'));
  assert.deepEqual(out['確定した置き場'], part['確定した置き場']);
  assert.deepEqual(out['読んだ範囲']['ファイル'], part['読んだ範囲']['ファイル']);
  assert.ok(out['見出しの分け方'].every((x) => x['分け方'] === '範囲' && x['見出し'] === '(見出しの前)'));
});
const counted = () => ({ 確かめる範囲: part['確かめる範囲'], 数えた流れ: part['数えた流れ'].map((f) => ({ ...f, 出どころ: '業務の資料', シナリオ: '' })), 指摘: [] });
const drafts = () => part['シナリオ'].map(({ 種類, 区分, 出典の区分, ...rest }) => rest);
const putSummary = (scenarios, cov, findings, flows = counted()) => {
  put('数えた流れ.json', flows);
  put('シナリオの案.json', { シナリオ: scenarios, 仮に決めた点: part['仮に決めた点'] });
  put('覆うべきもの.json', cov);
  fs.rmSync(path.join(tmp, '指摘.json'), { force: true });
  if (findings) put('指摘.json', { 指摘: findings });
};
const cov = () => ({ 覆うべきもの: part['覆うべきもの'], 足りない箇所: part['足りない箇所'] });
test('束の部分は、行の下書きのファイルと、行の表の 4 つの欄を持つ', { skip: AJV_SKIP }, () => {
  put('束-2-行の下書き.json', { ファイル: part['読んだ範囲']['ファイル'], 行: [] });
  put('束-2-行の表.json', { 行: [{ ファイル: 'a.md', 行番号: 3, 原文: '- 返品できる', 分類: ['結果'], 結果: { 名前: '返品' } }] });
  const r = run(2);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(fs.readFileSync(r.stdout.trim(), 'utf8'));
  assert.deepEqual(out['読んだ範囲']['行の表'], [{ ファイル: 'a.md', 行番号: 3, 原文: '- 返品できる', 分類: ['結果'] }]);
});
test('まとめの部分は、種類、区分、出典の区分を数えた流れから入れ、覆うべきものの key がそろわないとき終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  putSummary(drafts(), cov(), [{ key: '指-1', 種類: '欠落', 場所: '返品', ファイル: 'a.md', 行: 1, 問題: '処理の名前がない。', 直し方の案: '名前を書く。', 確かめる相手: '担当者', 影響: '確かめられない。' }]);
  const r = run(3);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(fs.readFileSync(r.stdout.trim(), 'utf8'));
  assert.deepEqual(out['シナリオ'].map((x) => [x['種類'], x['区分'], x['出典の区分']]), part['数えた流れ'].filter((f) => f['数える']).map((f) => [f['種類'], f['区分'], '業務の資料']));
  assert.equal(out['指摘'].length, 1);
  assert.equal(out['確かめる範囲'], part['確かめる範囲']);
  putSummary(drafts(), { 覆うべきもの: [], 足りない箇所: [] });
  const bad = run(3);
  assert.equal(bad.status, 1);
  assert.ok(bad.stderr.includes('key'));
});
test('シナリオの案が数える流れと 1 対 1 で合わないとき、外れを全部出して終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  const flows = counted();
  flows['数えた流れ'][0] = { ...flows['数えた流れ'][0], 数える: false, 理由: '見本の理由' };
  const list = drafts();
  const dropped = list.pop();
  putSummary([...list, { ...list[1], 名前: '二重' }], cov(), null, flows);
  const r = run(3);
  assert.equal(r.status, 1);
  for (const word of ['数えない流れ 1', '2 件以上ある', `数える流れ ${dropped['流れの番号']}`]) assert.ok(r.stderr.includes(word), `${word}: ${r.stderr}`);
});
test('結果のファイルがないとき終了コード 1、引数の誤りは終了コード 2', { skip: AJV_SKIP }, () => {
  assert.equal(run(9).status, 1);
  assert.equal(node(path.join(shared, '書き出す.mjs'), '決まり/assemble-part.sql').status, 2);
});

test('部分の JSON が形のファイルに合わないとき(担い手が空)、終了コード 1 と欄の場所を返す', { skip: AJV_SKIP }, () => {
  const bad = drafts();
  bad[0]['担い手'] = '';
  putSummary(bad, cov());
  const r = run(3);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('/シナリオ/0/担い手'), r.stderr);
});
