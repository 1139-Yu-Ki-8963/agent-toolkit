#!/usr/bin/env node
// 目的: measure-screens.mjs の readTemp と writeList(共通の 決まり/受け渡し.sql と、決まり/測定の一覧の引用の確かめ.sql)が、形に合う JSON を読み書きし、読めない、形に合わない、Ajv を読めないの 3 つと、引用がファイルの行にないときに、理由と「ユーザーが次にすること」を持つ TempError で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の measure-screens.mjs と 決まり/測定の一覧の引用の確かめ.sql、共通の 決まり/受け渡し.sql、references/ の 元の結果の指紋、測定の一覧、測定の生の結果の形のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { readTemp, TempError, writeList } from '../measure-screens.mjs';

const RETRY = 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す。';
const writeTemp = (name, f, data) => { fs.writeFileSync(f, JSON.stringify(data)); readTemp(name, f); };

const PART = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'measure-screens.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), '受け渡し-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const NAME = '元の結果の指紋';
const file = path.join(D, `${NAME}.json`);
const good = { json: 'a'.repeat(64), html: null, フォルダ: '/p/design-inventory-results/2026-01-01-0000' };

test('形に合う JSON は、書いた中身のまま読める', { skip: AJV_SKIP }, () => {
  writeTemp(NAME, file, good);
  assert.deepEqual(readTemp(NAME, file), good);
});

test('形に合わない JSON は、書いた直後にも、外れの行を持つ TempError になる', { skip: AJV_SKIP }, () => {
  assert.throws(() => writeTemp(NAME, file, { ...good, json: 'x' }), (e) => e instanceof TempError && /形のファイル .+ に合わない\(\/json: /.test(e.reason) && e.next === RETRY);
});

test('ないファイルと JSON でないファイルは、読めない TempError になる', () => {
  assert.throws(() => readTemp(NAME, path.join(D, 'ない.json')), (e) => e instanceof TempError && /ない\.json を読めない/.test(e.reason));
  const bad = path.join(D, 'bad.json');
  fs.writeFileSync(bad, '{');
  assert.throws(() => readTemp(NAME, bad), (e) => /bad\.json を読めない/.test(e.reason));
});

test('Ajv を読めないときは、確かめを飛ばさずに、前提ツールの案内で止まる', () => {
  fs.writeFileSync(file, JSON.stringify(good));
  const code = `import { readTemp } from ${JSON.stringify(`file://${PART}`)}; try { readTemp(${JSON.stringify(NAME)}, ${JSON.stringify(file)}); } catch (e) { console.log(e.next); }`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: path.join(D, 'ない') } });
  assert.match(r.stdout, /^中止せずに.*入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて/);
});

test('測定の一覧の利用者の根拠の引用は、外れの行が元の JSON の場所を持つ。根拠が null の画面は飛ばす', { skip: AJV_SKIP }, () => {
  fs.writeFileSync(path.join(D, 'd.md'), '1 行目\n2 行目\n');
  const f = path.join(D, '測定の一覧.json');
  const shot = (根拠) => ({ 画面のパス: '/a', 利用者: { 名前: 'u', 権限のグループ: 根拠 && 'x', 根拠 }, 最終のパス: '/a', 幅: 1280, 高さ: 800, 測った要素の数: 1, 結果ファイル: '測定/001-u.json', 写真ファイル: '測定/001-u.png' });
  const write = (行) => writeList(f, { 測った画面: [shot(null), shot({ ファイル: 'd.md', 行, 引用: '2 行目' })], 測れなかった画面: [] }, D);
  write(2);
  assert.throws(() => write(1), (e) => e instanceof TempError && /引用が、アプリのリポジトリのファイルの行と合わない\(\/測った画面\/1\/利用者\/根拠\/引用: /.test(e.reason) && /アプリのリポジトリの文書/.test(e.next));
});

test('一時のテストの生の結果は、途中で止まった形も、測らずに開いただけの形も通し、欄の名前が違うものを外れにする', { skip: AJV_SKIP }, () => {
  const f = path.join(D, 'x.raw');
  fs.writeFileSync(f, JSON.stringify({ 開いたか: false, 例外: '時間切れ' }));
  assert.equal(readTemp('測定の生の結果', f).例外, '時間切れ');
  fs.writeFileSync(f, JSON.stringify({ 開いたか: true, 状態: { origin: 'http://127.0.0.1:1', 最終のパス: '/', 応答の状態: 200, パスワード欄あり: false, 見出し: '' }, 写真: null }));
  assert.equal(readTemp('測定の生の結果', f).写真, null);
  fs.writeFileSync(f, JSON.stringify({ 開いた: true }));
  assert.throws(() => readTemp('測定の生の結果', f), (e) => /形のファイル .+ に合わない/.test(e.reason));
});
