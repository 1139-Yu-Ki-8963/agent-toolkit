#!/usr/bin/env node
// 目的: shared/テストケース.sql が、引数の誤りを終了コード 2、読めない JSON と形の外れを終了コード 1 にし、validate が外れの文字列の配列を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の shared/テストケース.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { validate, assignIdentities, check } = createRequire(import.meta.url)('./テストケースの確かめ.js');
const findingRow = (file, quote) => {
  const row = { 番号: 1, 種類: '矛盾', 場所: '注文の章', ファイル: file, 行: 1, 問題: '承認する人が 2 通りに読める。', 直し方の案: '承認する人を 1 つにする。', 確かめる相手: '担当者', 影響: '期待結果が決まらない。', 引用: quote, 指紋: { 'fileQuote/v1': `fileQuote/v1:${'0'.repeat(32)}` } };
  return { ...row, 識別: assignIdentities([row], '指摘')[0] };
};
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'test-cases-rules-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// step 7-5 の 2 つのコマンド。基準のフォルダを渡したときだけ、2 つ目(引用の確かめ)を流す
const run = (json, base) => { const r = check(json); return r.status !== 0 || base === undefined ? r : spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared', '確かめる.mjs'), 'つながり', path.join(here, '..', '..', 'references', 'テストケースの JSON の形.つながり.json'), json, base], { encoding: 'utf8' }); };
const write = (name, text) => { const p = path.join(tmp, name); fs.writeFileSync(p, text); return p; };

test('引数がないときは、終了コード 2 を返す', () => {
  assert.equal(run().status, 2);
});

test('JSON として読めないファイルは、終了コード 1 を返す', () => {
  const r = run(write('壊れた.json', '{ これは JSON ではない'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /JSON として読めない/);
});

test('欄を持たない JSON は、外れの文字列を返し、終了コード 1 を返す', () => {
  assert.ok(validate({}).length > 0);
  assert.ok(validate(null).length > 0);
  const r = run(write('空.json', '{}'));
  assert.equal(r.status, 1);
  assert.notEqual(r.stderr.trim(), '');
});

test('指摘が 1 件以上あり、設計書が絶対パスで基準のフォルダの外にある JSON は 0 で、引用の文が違うと 1', { skip: AJV_SKIP }, () => {
  const far = path.join(tmp, '離れた設計書', '注文.md');
  const base = path.join(tmp, '基準');
  fs.mkdirSync(path.dirname(far), { recursive: true });
  fs.mkdirSync(base);
  fs.writeFileSync(far, '注文は、店長が承認する。\n');
  const data = JSON.parse(fs.readFileSync(path.join(here, 'black-box-samples', 'テストケース-単体.json'), 'utf8'));
  // 見本の指摘の番号は残し(ほかの欄が番号で指すため)、引用の先だけを別のフォルダの設計書にする
  const old = data.節.テストベースへの指摘;
  const cite = (quote) => {
    const rows = (old.length ? old : [findingRow(far, quote)]).map((x) => ({ ...x, ファイル: far, 行: 1, 引用: quote }));
    const ids = assignIdentities(rows, '指摘');
    data.節.テストベースへの指摘 = rows.map((x, i) => ({ ...x, 識別: ids[i] }));
    return run(write('指摘.json', JSON.stringify(data)), base);
  };
  let r = cite('店長が承認する');
  assert.equal(r.status, 0, r.stderr);
  r = cite('店員が承認する');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /引用がない/);
});
