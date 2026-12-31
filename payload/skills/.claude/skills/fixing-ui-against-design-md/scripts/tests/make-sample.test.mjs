#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに直した画面のファイル、直さないと決めた箇所の一覧、直した行の記録、直しの報告を、流すたびに同じ中身で書くことと、引数の誤りで終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-sample.mjs と apply-fixes.js と 直しを書く.mjs(報告)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fileQuote } from '../../../共通/scripts/fingerprint.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const read = (d) => ['src/pages/login.css', 'ui-check-results/直さないと決めた箇所の一覧.json', 'ui-check-results/直した行.json', '直しの報告.txt'].map((f) => fs.readFileSync(path.join(d, f), 'utf8'));

test('直した画面のファイル、直さないと決めた箇所の一覧、直した行の記録、直しの報告を、2 回とも同じ中身で書く', { skip: AJV_SKIP }, () => {
  const a = path.join(base, 'a');
  const b = path.join(base, 'b');
  assert.equal(spawnSync(process.execPath, [script, a], { encoding: 'utf8' }).status, 0);
  assert.equal(spawnSync(process.execPath, [script, b], { encoding: 'utf8' }).status, 0);
  const [css, list, lines, report] = read(a);
  assert.match(css, /color: #1A1A1C;/);
  assert.match(css, /border-radius: 8px;/);
  assert.deepEqual(JSON.parse(list), { 記録: [{ 指摘の番号: 4, ファイル: 'src/pages/login.css', 行: 6, 引用: 'outline: none;', 規則: 'Accessibility-03', 理由: '独自のフォーカスの表示を box-shadow で持つため', 指紋: fileQuote('src/pages/login.css', 'outline: none;'), 決めた日: '2026-12-17' }], 場所の決まらない記録: [] });
  assert.deepEqual(JSON.parse(lines).fixed_numbers, [1, 2]);
  assert.deepEqual(JSON.parse(lines).files[0].lines, [[2, 3]]);
  assert.match(report, /^1、2 を直しました\(写真で確かめていない\)。\n1\. src\/pages\/login\.css:2 .+\n2\. src\/pages\/login\.css:3 /);
  // 共通の確かめ(形)に合う
  for (const name of ['直さないと決めた箇所の一覧', '直した行']) {
    const p = path.join(a, 'ui-check-results', `${name}.json`);
    assert.equal(spawnSync(process.execPath, [path.join(path.dirname(script), '../../共通/scripts/shared', '確かめる.mjs'), '形', path.join(path.dirname(script), '..', 'references', `${name}.schema.json`), p], { encoding: 'utf8' }).status, 0, name);
  }
  assert.deepEqual(read(a), read(b));
});

test('引数がないときは、終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});
