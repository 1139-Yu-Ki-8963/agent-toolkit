#!/usr/bin/env node
// 目的: check-mapping-result.mjs が、規則の仕分けの JSON の形と、候補の抜けと、答えと写し先の食い違いを確かめることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/check-mapping-result.mjs、.tools の Ajv(ないときは形とつながりの確かめを飛ばす)
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { consistency } from '../check-mapping-result.mjs';
import { extract } from '../extract-design-tokens.mjs';
import { SAMPLE_DESIGN } from '../make-sample.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-mapping-result.mjs');
const tokens = extract(SAMPLE_DESIGN);
const c = tokens.規則[0];
const row = (over = {}) => ({ 規則の番号: c.番号, ファイル: 'DESIGN.md', 行: c.行, 引用: c.見出し, 答え: 'はい', 写し先: 'color', 根拠: '色の値を限る', ...over });

test('候補の規則が 1 件ずつあり、答えと写し先が合うとき、食い違いがない', () => {
  assert.deepEqual(consistency({ 規則: [row()] }, tokens), []);
});

test('候補の抜け、候補でない規則、重複、答えと写し先の食い違いを指す', () => {
  assert.match(consistency({ 規則: [] }, tokens)[0], /Colors-01 の行がない/);
  assert.match(consistency({ 規則: [row(), row({ 規則の番号: 'Layout-01' })] }, tokens).join('\n'), /Layout-01 は候補でない/);
  assert.match(consistency({ 規則: [row(), row()] }, tokens).join('\n'), /2 件ある/);
  assert.match(consistency({ 規則: [row({ 写し先: 'なし' })] }, tokens)[0], /写し先を選ぶ/);
  assert.match(consistency({ 規則: [row({ 答え: 'いいえ' })] }, tokens)[0], /「なし」にする/);
});

const project = (t) => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'cm-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.writeFileSync(path.join(d, 'DESIGN.md'), SAMPLE_DESIGN);
  fs.writeFileSync(path.join(d, 't.json'), JSON.stringify(tokens));
  return d;
};

test('正しい JSON は終了コード 0、引用が DESIGN.md の行と違う JSON は 1', { skip: AJV_SKIP }, (t) => {
  const d = project(t);
  const run = (r) => { fs.writeFileSync(path.join(d, 'r.json'), JSON.stringify({ 規則: [r] })); return spawnSync(process.execPath, [SCRIPT, path.join(d, 'r.json'), path.join(d, 't.json'), d], { encoding: 'utf8' }); };
  assert.equal(run(row()).status, 0);
  const bad = run(row({ 引用: '### Colors-01: 別の文' }));
  assert.equal(bad.status, 1);
  assert.ok(bad.stderr.length > 0);
});

test('欄が抜けた JSON は終了コード 1', { skip: AJV_SKIP }, (t) => {
  const d = project(t);
  const r = row();
  delete r.根拠;
  fs.writeFileSync(path.join(d, 'r.json'), JSON.stringify({ 規則: [r] }));
  assert.equal(spawnSync(process.execPath, [SCRIPT, path.join(d, 'r.json'), path.join(d, 't.json'), d], { encoding: 'utf8' }).status, 1);
});

test('答えが「決まらない」の JSON は終了コード 3 で、中止の理由を標準エラーに出す', { skip: AJV_SKIP }, (t) => {
  const d = project(t);
  fs.writeFileSync(path.join(d, 'r.json'), JSON.stringify({ 規則: [row({ 答え: '決まらない', 写し先: 'なし' })] }));
  const r = spawnSync(process.execPath, [SCRIPT, path.join(d, 'r.json'), path.join(d, 't.json'), d], { encoding: 'utf8' });
  assert.equal(r.status, 3);
  assert.match(r.stderr, /^理由: /);
});
