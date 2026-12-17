#!/usr/bin/env node
// 目的: choice-lib.mjs が、ユーザーの答えの文から候補の番号を読み(「1 件も入れない」の 1 を番号にしない)、承認を追記だけで書き、版(一覧のバイトの sha256)が今の一覧と合う最後の承認を使い、合わない承認だけのときと番号が候補にない承認のときに止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の choice-lib.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { appendApproval, ChoiceError, listVersion, parseAnswer, readApproval, readChecked, SELECTION_NAME } from '../choice-lib.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const cand = (n) => ({ 番号: n, 名前: `div.c${n}`, ファイル: 'a.js', 行: n, 引用: `x${n}`, 部品と見た理由: '理由' });
const write = (name, count) => {
  fs.mkdirSync(path.join(tmp, name), { recursive: true });
  const f = path.join(tmp, name, '確かめた部品の候補.json');
  fs.writeFileSync(f, JSON.stringify({ 候補: Array.from({ length: count }, (_, i) => cand(i + 1)), 外した候補: [] }, null, 2) + '\n');
  return f;
};

test('答えの文から番号を読む。入れない、すべて、番号の順に見る', () => {
  assert.deepEqual(parseAnswer('1 件も入れない', 5), []);
  assert.deepEqual(parseAnswer('候補をすべて入れる(推奨)', 3), [1, 2, 3]);
  assert.deepEqual(parseAnswer('1,3', 5), [1, 3]);
  assert.deepEqual(parseAnswer('３、１、1', 5), [1, 3]);
  assert.deepEqual(parseAnswer('10件目と2', 12), [2, 10]);
  assert.equal(parseAnswer('一部だけ入れる', 5), null);
  assert.equal(parseAnswer('7', 5), null);
  assert.equal(parseAnswer('0', 5), null);
});

test('版は、一覧のバイトの sha256(16 進 64 桁)', { skip: AJV_SKIP }, () => {
  const f = write('a.json', 2);
  assert.equal(listVersion(fs.readFileSync(f)), crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'));
  assert.match(readChecked(f).version, /^[0-9a-f]{64}$/);
});

test('承認は追記だけで残し、版が合う最後の承認を使う', { skip: AJV_SKIP }, () => {
  const f = write('b.json', 4);
  const dir = path.join(tmp, 'r1');
  fs.mkdirSync(dir);
  const checked = readChecked(f);
  appendApproval(dir, checked, [1], '2026-01-15');
  appendApproval(dir, checked, [2, 4], '2026-01-16');
  const data = JSON.parse(fs.readFileSync(path.join(dir, SELECTION_NAME), 'utf8'));
  assert.equal(data.承認.length, 2);
  assert.deepEqual(data.承認[0].入れる, [{ 番号: 1, 名前: 'div.c1' }]);
  assert.deepEqual(readApproval(dir, f), [2, 4]);
});

test('一覧が変わると、前の版の承認は使わず止まる。新しい版の承認があれば、それを使う', { skip: AJV_SKIP }, () => {
  const f = write('c.json', 3);
  const dir = path.join(tmp, 'r2');
  fs.mkdirSync(dir);
  appendApproval(dir, readChecked(f), [1]);
  write('c.json', 4);
  assert.throws(() => readApproval(dir, f), (e) => e instanceof ChoiceError && e.code === 1 && e.reason.includes('1 件も合わない'));
  appendApproval(dir, readChecked(f), [4]);
  assert.deepEqual(readApproval(dir, f), [4]);
});

test('選択のファイルがないとき、形に合わないとき、候補にない番号のときは、終了コード 1 の理由で止まる', { skip: AJV_SKIP }, () => {
  const f = write('d.json', 2);
  const dir = path.join(tmp, 'r3');
  fs.mkdirSync(dir);
  assert.throws(() => readApproval(dir, f), (e) => e.code === 1 && e.reason.includes('がない'));
  fs.writeFileSync(path.join(dir, SELECTION_NAME), JSON.stringify({ 承認: [{ 一覧の版: 'x' }] }));
  assert.throws(() => readApproval(dir, f), (e) => e.code === 1 && e.reason.includes('形のファイルに合わない'));
  const v = readChecked(f).version;
  fs.writeFileSync(path.join(dir, SELECTION_NAME), JSON.stringify({ 承認: [{ 一覧: '確かめた部品の候補.json', 一覧の版: v, 承認した日: '2026-01-15', 入れる: [{ 番号: 9, 名前: 'div.c9' }] }] }));
  assert.throws(() => readApproval(dir, f), (e) => e.code === 1 && e.reason.includes('番号'));
});

test('確かめた部品の候補.json が形に合わないときは、終了コード 2 の理由で止まる', () => {
  const f = path.join(tmp, 'e-bad.json');
  fs.writeFileSync(f, JSON.stringify({ 候補: [{ 番号: 0 }] }));
  assert.throws(() => readChecked(f), (e) => e.code === 2);
  assert.throws(() => readChecked(path.join(tmp, 'ない.json')), (e) => e.code === 2);
});
