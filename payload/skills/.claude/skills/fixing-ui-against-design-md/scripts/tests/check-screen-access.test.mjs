#!/usr/bin/env node
// 目的: check-screen-access.mjs の、依頼のすべての画面を 1 回ずつ持つこと、権限のグループが準備情報の名前であること、引用が画面のパスを持つ 1 行であること、根拠が候補の行にあることを、外れを 1 で返して確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../check-screen-access.mjs、../../references/権限の材料.schema.json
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
  // 外れの文に、判定のない画面のパスが出ることを確かめるため
  assert.match(none[0], /\/a が、判定した画面にも決まらない画面にもない/);
  const dup = problems({ 判定した画面: [row, row], 決まらない画面: [] }, materials, ['/a']);
  // 外れの文の、違いを示す部分だけを見る。
  assert.ok(dup.some((p) => /2 回ある/.test(p)));
  // 外れの文の、違いを示す部分だけを見る。
  assert.ok(problems({ 判定した画面: [row], 決まらない画面: [] }, materials, []).some((p) => /依頼にない画面/.test(p)));
  // 外れの文の、違いを示す部分だけを見る。
  assert.ok(problems({ 判定した画面: [{ ...row, 権限のグループ: '管理者' }], 決まらない画面: [] }, materials, ['/a']).some((p) => /権限のグループ「管理者」/.test(p)));
  // 外れの文の、違いを示す部分だけを見る。
  assert.ok(problems({ 判定した画面: [{ ...row, 引用: '店長は開ける' }], 決まらない画面: [] }, materials, ['/a']).some((p) => /画面のパス \/a を持たない/.test(p)));
  // 外れの文の、違いを示す部分だけを見る。
  assert.ok(problems({ 判定した画面: [{ ...row, 行: 9 }], 決まらない画面: [] }, materials, ['/a']).some((p) => /候補の行にない/.test(p)));
});

test('コマンドは、外れのときに終了コード 1 で標準エラーに出し、引数が足りないときは 2', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-screen-access-'));
  try {
    fs.writeFileSync(path.join(tmp, 'a.json'), JSON.stringify({ 判定した画面: [], 決まらない画面: [] }));
    fs.writeFileSync(path.join(tmp, 'm.json'), JSON.stringify({ 権限のグループ: [{ 名前: '店員', 説明: '', 出典: [] }, { 名前: '店長', 説明: '', 出典: [] }], 利用者: [], 画面ごとの候補の行: [{ 画面のパス: '/a', 候補: [{ ファイル: 'd.md', 行: 3, 引用: '店長は /a を開ける', 前後の行: [] }] }] }));
    const r = spawnSync(process.execPath, [path.join(HERE, '..', 'check-screen-access.mjs'), path.join(tmp, 'a.json'), path.join(tmp, 'm.json'), '/a'], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
    assert.match(r.stderr, /直し方/);
    // 終了コード 2 のときは、2 行だけを出し、スキルによって違う step の番号を書かない
    const run = (...a) => spawnSync(process.execPath, [path.join(HERE, '..', 'check-screen-access.mjs'), ...a], { encoding: 'utf8' });
    fs.writeFileSync(path.join(tmp, 'bad.json'), JSON.stringify({ 権限のグループ: [] }));
    fs.writeFileSync(path.join(tmp, 'half.json'), '{}');
    for (const [args, word] of [[[], '引数が足りない'], [[path.join(tmp, 'a.json'), path.join(tmp, 'bad.json'), '/a'], '権限の材料.schema.json に合わない'], [[path.join(tmp, 'none.json'), path.join(tmp, 'm.json'), '/a'], '読めない'], [[path.join(tmp, 'half.json'), path.join(tmp, 'm.json'), '/a'], '思わぬ誤り']]) {
      const x = run(...args);
      assert.equal(x.status, 2, x.stderr);
      // 標準エラーが、理由と次にすることの行を持つことを確かめるため
      assert.match(x.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
      assert.ok(x.stderr.includes(word), x.stderr);
      // スキルによって違う step の番号が、文に出ていないかを見る。
      assert.ok(!/step \d/.test(x.stderr), x.stderr);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
