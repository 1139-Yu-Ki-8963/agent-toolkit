#!/usr/bin/env node
// 目的: check-screen-access.mjs の、依頼のすべての画面を 1 回ずつ持つこと、権限のグループが準備情報の名前であること、根拠が候補の行にあること、引用とつながりの行が候補の行のものと同じであることを、外れを 1 で返して確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../check-screen-access.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';
import { problems } from '../check-screen-access.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const materials = { 権限のグループ: [{ 名前: '店員' }, { 名前: '店長' }], 画面ごとの候補の行: [{ 画面のパス: '/a', 候補: [{ ファイル: 'd.md', 行: 3, 引用: '店長は /a を開ける' }] }, { 画面のパス: '/b', 候補: [] }] };
const row = { 画面のパス: '/a', 権限のグループ: '店長', ファイル: 'd.md', 行: 3, 引用: '店長は /a を開ける' };

test('合う結果は外れが 0 件', () => {
  assert.deepEqual(problems({ 判定した画面: [row], 決まらない画面: [{ 画面のパス: '/b', 理由: '候補の行が 0 件' }] }, materials, ['/a', '/b']), []);
});

test('画面の抜けと重なり、依頼にない画面、権限のグループの名前、引用、候補の行にない根拠を外れにする', () => {
  const none = problems({ 判定した画面: [], 決まらない画面: [] }, materials, ['/a']);
  assert.match(none[0], /\/a が、判定した画面にも決まらない画面にもない/);
  const dup = problems({ 判定した画面: [row, row], 決まらない画面: [] }, materials, ['/a']);
  assert.ok(dup.some((p) => /2 回ある/.test(p)));
  assert.ok(problems({ 判定した画面: [row], 決まらない画面: [] }, materials, []).some((p) => /依頼にない画面/.test(p)));
  assert.ok(problems({ 判定した画面: [{ ...row, 権限のグループ: '管理者' }], 決まらない画面: [] }, materials, ['/a']).some((p) => /権限のグループ「管理者」/.test(p)));
  assert.ok(problems({ 判定した画面: [{ ...row, 引用: '店長は開ける' }], 決まらない画面: [] }, materials, ['/a']).some((p) => /候補の行の引用と違う/.test(p)));
  assert.ok(problems({ 判定した画面: [{ ...row, 行: 9 }], 決まらない画面: [] }, materials, ['/a']).some((p) => /候補の行にない/.test(p)));
  assert.ok(problems({ 判定した画面: [{ ...row, 画面のパス: '/b' }], 決まらない画面: [] }, materials, ['/b']).some((p) => /候補の行にない/.test(p)));
});

test('引用は画面のパスを持たなくてよく、つながりの行は候補の行のつながりの行と 3 つとも同じものだけを通す', () => {
  const link = { ファイル: 'e.md', 行: 5, 引用: '| `perm:x` | 店長 |' };
  const m = { 権限のグループ: [{ 名前: '店長' }], 画面ごとの候補の行: [{ 画面のパス: '/a', 候補: [{ ファイル: 'd.md', 行: 3, 引用: '| /a | `perm:x` |', つながりの行: [link] }] }] };
  const r = { ...row, 引用: '| /a | `perm:x` |' };
  const check = (links) => problems({ 判定した画面: [{ ...r, ...(links && { つながりの行: links }) }], 決まらない画面: [] }, m, ['/a']);
  assert.deepEqual(check(), []);
  assert.deepEqual(check([link]), []);
  for (const bad of [{ ...link, ファイル: 'f.md' }, { ...link, 行: 6 }, { ...link, 引用: '| `perm:x` | 店員 |' }]) assert.match(check([link, bad])[0], /つながりの行\/1 が、その候補の行のつながりの行にない/);
});

test('コマンドは、形、引用、候補の行の外れのときに終了コード 1 で標準エラーに出し、合うときは 0、材料がないときと引数が足りないときは 2', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-screen-access-'));
  try {
    const run = (access, ...args) => { fs.writeFileSync(path.join(tmp, '画面の権限.json'), typeof access === 'string' ? access : JSON.stringify(access)); return spawnSync(process.execPath, [path.join(HERE, '..', 'check-screen-access.mjs'), ...args], { encoding: 'utf8' }); };
    fs.writeFileSync(path.join(tmp, 'd.md'), '1\n2\n店長は /a を開ける\n');
    assert.equal(run({ 判定した画面: [row], 決まらない画面: [] }, tmp, tmp, '/a').status, 2, '権限の材料.json がないとき');
    fs.writeFileSync(path.join(tmp, '権限の材料.json'), JSON.stringify({ 権限のグループ: [{ 名前: '店員', 説明: '', 出典: [] }, { 名前: '店長', 説明: '', 出典: [] }], 利用者: [], 画面ごとの候補の行: [{ 画面のパス: '/a', 候補: [{ ファイル: 'd.md', 行: 3, 引用: '店長は /a を開ける', 前後の行: [] }] }] }));
    const good = run({ 判定した画面: [row], 決まらない画面: [] }, tmp, tmp, '/a');
    assert.equal(good.status, 0, good.stderr);
    // 抜け、形の外れ、JSON でない中身、文書の行にない引用の、4 つの外れ
    for (const bad of [{ 判定した画面: [], 決まらない画面: [] }, { 判定した画面: [] }, '{', { 判定した画面: [{ ...row, 行: 1 }], 決まらない画面: [] }]) {
      const r = run(bad, tmp, tmp, '/a');
      assert.equal(r.status, 1, r.stderr);
      assert.match(r.stderr, /直し方/);
      assert.match(r.stderr, /理由: .*\nユーザーが次にすること: /);
    }
    assert.equal(run({ 判定した画面: [row], 決まらない画面: [] }).status, 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
