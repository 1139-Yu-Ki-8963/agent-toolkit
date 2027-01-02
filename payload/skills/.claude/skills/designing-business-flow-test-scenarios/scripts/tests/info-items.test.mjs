#!/usr/bin/env node
// 目的: 情報の項目の定義(references/シナリオに要る情報の項目.md と assets/シナリオに要る情報の項目.json)が、同じ項目名、無いときの扱い、出どころの区分を持つことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../../references/シナリオに要る情報の項目.md と assets/シナリオに要る情報の項目.json
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const defs = JSON.parse(fs.readFileSync(path.join(skill, 'assets', 'シナリオに要る情報の項目.json'), 'utf8'));

// ---------- 【1】定義の md と json が合う ----------
test('【1】シナリオに要る情報の項目の md と json は、工程ごとに、同じ項目名と、同じ無いときの扱いと、同じ出どころの区分を持つ', () => {
  const md = fs.readFileSync(path.join(skill, 'references', 'シナリオに要る情報の項目.md'), 'utf8');
  for (const stage of ['結合', '総合']) {
    const start = md.indexOf(`\n## ${stage}\n`);
    assert.ok(start >= 0, `${stage} の節がない`);
    // ほかの章の表を読まないように、次の章の見出しの前で切る
    const body = md.slice(start + 1).split(/\n## /)[0];
    // 表の列の名前の行と区切りの行は、項目ではないので除く
    const rows = body.split('\n').filter((l) => l.startsWith('| ') && !/^\| (項目|---)/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim().replace(/^`(.+)`$/, '$1')));
    assert.deepEqual(rows.map((r) => [r[0], r[3], r[4]]), defs[stage]['項目'].map((d) => [d['項目'], d['無いときの扱い'], d['出どころの区分']]), `${stage} の項目名、無いときの扱い、区分が、md と json で合わない`);
    for (const d of defs[stage]['項目']) assert.ok(['止める', '仮に決めた点', '足りない箇所'].includes(d['無いときの扱い']) && ['業務の資料', '詳細設計'].includes(d['出どころの区分']));
  }
  assert.ok(md.includes(defs['結合']['止める条件']));
  assert.deepEqual(defs['使い方の決まり'].map((r) => md.includes(r)), [true, true, true, true]);
  assert.deepEqual(defs['結合']['項目'].map((d) => d['項目']), ['承認や画面遷移の経路', '各段で登録・更新・表示されるデータ', '処理対象者の決まり', '外部 I/F とバッチの一覧', '失敗したときの扱い', '画面の項目と操作の名前', '状態の値']);
  assert.deepEqual(defs['総合']['項目'].map((d) => [d['項目'], d['無いときの扱い']]), [['業務の一覧と業務の結果', '止める'], ['業務の結果を変える条件', '足りない箇所'], ['後に続く業務', '足りない箇所'], ['担い手', '仮に決めた点'], ['画面の項目と操作の名前', '足りない箇所'], ['状態の値', '足りない箇所']]);
});

