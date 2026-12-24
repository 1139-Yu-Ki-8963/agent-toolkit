#!/usr/bin/env node
// 目的: temp-json.mjs が、形に合う JSON を読み書きし、読めない、形に合わない、Ajv を読めないの 3 つで、違う「ユーザーが次にすること」を持つ TempError を投げることと、つながりの一覧の引用がファイルの行にあるかを見分けることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の temp-json.mjs、references/ の 元の結果の指紋、権限の材料、画面の権限、測定の一覧、測定の生の結果の、形のファイルとつながりの一覧
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';
import { quoteProblems, readTemp, RETRY, TempError, writeTemp } from '../temp-json.mjs';

const PART = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'temp-json.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'temp-json-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const NAME = '元の結果の指紋';
const file = path.join(D, `${NAME}.json`);
const good = { json: 'a'.repeat(64), html: null, フォルダ: '/p/design-inventory-results/2026-01-01-0000' };

test('形に合う JSON は、書いた中身のまま読める', { skip: AJV_SKIP }, () => {
  writeTemp(NAME, file, good);
  assert.deepEqual(readTemp(NAME, file), good);
});

test('形に合わない JSON は、書いた直後にも、外れの行を持つ TempError になる', { skip: AJV_SKIP }, () => {
  assert.throws(() => writeTemp(NAME, file, { ...good, json: 'x' }), (e) => e instanceof TempError && e.kind === 'shape' && e.lines.length > 0 && e.next === RETRY);
});

test('ないファイルと JSON でないファイルは、読めない TempError になる', () => {
  assert.throws(() => readTemp(NAME, path.join(D, 'ない.json')), (e) => e.kind === 'read' && /ない\.json を読めない/.test(e.reason));
  const bad = path.join(D, 'bad.json');
  fs.writeFileSync(bad, '{');
  assert.throws(() => readTemp(NAME, bad), (e) => e.kind === 'read');
});

test('Ajv を読めないときは、確かめを飛ばさずに、前提ツールの案内で止まる', () => {
  fs.writeFileSync(file, JSON.stringify(good));
  const code = `import { readTemp } from ${JSON.stringify(`file://${PART}`)}; try { readTemp(${JSON.stringify(NAME)}, ${JSON.stringify(file)}); } catch (e) { console.log(e.kind + ' ' + e.next); }`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: path.join(D, 'ない') } });
  assert.match(r.stdout, /^tool スキルの前提ツールのインストール/);
});

test('つながりの一覧の引用は、配列の中の配列も 1 件のオブジェクトも確かめ、外れの行は元の JSON の場所を持つ。欄がないところと null は飛ばす', () => {
  fs.writeFileSync(path.join(D, 'd.md'), '1 行目\n2 行目\n');
  const ok = { ファイル: 'd.md', 行: 2, 引用: '2 行目' };
  const bad = { ファイル: 'd.md', 行: 1, 引用: '2 行目' };
  const access = (links) => ({ 判定した画面: [{ ...ok, 画面のパス: '/a', 権限のグループ: 'x', ...links }], 決まらない画面: [] });
  assert.deepEqual(quoteProblems('画面の権限', access({}), D), []);
  assert.match(quoteProblems('画面の権限', access({ つながりの行: [ok, bad] }), D).join('\n'), /^\/判定した画面\/0\/つながりの行\/1\/引用: /);
  const list = { 測った画面: [{ 利用者: { 根拠: null } }, { 利用者: { 根拠: bad } }], 測れなかった画面: [] };
  assert.match(quoteProblems('測定の一覧', list, D).join('\n'), /^\/測った画面\/1\/利用者\/根拠\/引用: /);
  assert.equal(quoteProblems('権限の材料', { 画面ごとの候補の行: [{ 候補: [{ ...ok, つながりの行: [bad] }] }] }, D).length, 1);
});

test('アプリのリポジトリを渡して書いたときは、引用が行にない JSON を TempError にする', { skip: AJV_SKIP }, () => {
  const f = path.join(D, '権限の材料.json');
  const data = (引用) => ({ 権限のグループ: [], 利用者: [], 画面ごとの候補の行: [{ 画面のパス: '/a', 候補: [{ ファイル: 'd.md', 行: 2, 引用, 前後の行: [] }] }] });
  writeTemp('権限の材料', f, data('2 行目'), D);
  assert.throws(() => writeTemp('権限の材料', f, data('ない文'), D), (e) => e.kind === 'link' && /引用が、アプリのリポジトリ/.test(e.reason));
});

test('一時のテストの生の結果は、途中で止まった形も、測らずに開いただけの形も通し、欄の名前が違うものを外れにする', { skip: AJV_SKIP }, () => {
  const f = path.join(D, 'x.raw');
  fs.writeFileSync(f, JSON.stringify({ 開いたか: false, 例外: '時間切れ' }));
  assert.equal(readTemp('測定の生の結果', f).例外, '時間切れ');
  fs.writeFileSync(f, JSON.stringify({ 開いたか: true, 状態: { origin: 'http://127.0.0.1:1', 最終のパス: '/', 応答の状態: 200, パスワード欄あり: false, 見出し: '' }, 写真: null }));
  assert.equal(readTemp('測定の生の結果', f).写真, null);
  fs.writeFileSync(f, JSON.stringify({ 開いた: true }));
  assert.throws(() => readTemp('測定の生の結果', f), (e) => e.kind === 'shape');
});
