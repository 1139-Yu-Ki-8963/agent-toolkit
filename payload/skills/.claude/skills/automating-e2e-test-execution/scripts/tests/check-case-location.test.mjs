#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/テストケースの場所.sql が、別のフォルダの設計書を引く指摘を持つ JSON を通し、引用の文が違うと外すかを確かめる。指摘の識別は設計書の絶対パスから作るので、テストの表に書けない
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の shared/確かめる.mjs、決まり/まとめ.sql/テストケースの場所.sql、e2e-facts.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { caseJsonFromRows, writePlace } from './case-fixture.mjs';

const { assignIdentities } = createRequire(import.meta.url)('./テストケースの確かめ.js');
const findingRow = (file, quote) => {
  const row = { 番号: 1, 種類: '矛盾', 場所: '注文の章', ファイル: file, 行: 1, 問題: '承認する人が 2 通りに読める。', 直し方の案: '承認する人を 1 つにする。', 確かめる相手: '担当者', 影響: '期待結果が決まらない。', 引用: quote, 指紋: { 'fileQuote/v1': `fileQuote/v1:${'0'.repeat(32)}` } };
  return { ...row, 識別: assignIdentities([row], '指摘')[0] };
};
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-case-location-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const e2e = path.join(tmp, 'app', 'e2e');
const json = path.join(tmp, 'docs', 'テストケース-結合.json');
const placeFile = path.join(e2e, 'cases', '結合', 'テストケースの場所.json');
fs.mkdirSync(path.dirname(json), { recursive: true });
const ROW = '| TC-001 | 対象 | 観点 | こと | 技法 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 値 | 1. 押す。 | 1. 出る。 |  |  |  |  |  |';
const write = (obj = caseJsonFromRows([ROW], '結合')) => fs.writeFileSync(json, JSON.stringify(obj, null, 2));
const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (e2e, stage, json) => spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/shared', '確かめる.mjs'), path.join(scripts, '決まり/まとめ.sql/テストケースの場所.sql'), `e2e:=${e2e}`, `工程:=${stage}`, `テストケース:=${json}`, '--事実', path.join(scripts, 'e2e-facts.mjs'), '--読めない終了', '2'], { encoding: 'utf8', cwd: tmp });
// 中止の出力が、理由とユーザーが次にすることの 2 行を持つことを確かめるため

test('指摘が 1 件あり、設計書が絶対パスで別のフォルダにある JSON は 0 で、引用の文が違うと 1', () => {
  const far = path.join(tmp, '離れた設計書', '注文.md');
  fs.mkdirSync(path.dirname(far), { recursive: true });
  fs.writeFileSync(far, '注文は、店長が承認する。\n');
  const obj = caseJsonFromRows([ROW], '結合');
  obj.節.テストベースへの指摘 = [findingRow(far, '店長が承認する')];
  write(obj);
  writePlace(e2e, '結合', json);
  let r = run(e2e, '結合', json);
  assert.equal(r.status, 0, r.stdout);
  obj.節.テストベースへの指摘 = [findingRow(far, '店員が承認する')];
  write(obj);
  r = run(e2e, '結合', json);
  assert.equal(r.status, 1);
  // 引用のない JSON は、引用がないと出すことを確かめるため
  assert.match(r.stdout, /引用がない/);
});
