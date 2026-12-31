#!/usr/bin/env node
// 目的: 決まり/候補になりうる場所.sql が、スクリプトの中で HTML の文字を組み立てている行、2 か所以上で同じクラスの組み合わせを持つのに部品に集まっていない要素、種類の属性を実行のときに組み立てている要素を、ファイルと行と理由と、実行者が読む行の範囲(前後 10 行。1 行目より前は読まない)つきで挙げ、部品に集まった行と対象外の拡張子を挙げないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の collect-inventory.mjs、決まり/候補になりうる場所.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { collect, findPlaces } from '../collect-inventory.mjs';

const REASON_BUILD = 'スクリプトの中で HTML の文字を組み立てている行';
const REASON_COMBO = '2 か所以上で同じクラスの組み合わせを持つのに、部品に集まっていない要素';
const REASON_TYPE = '種類の属性を実行のときに組み立てている要素';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const lines = (t) => t.split('\n');
const inv = (parts = []) => ({ 部品: parts });

test('スクリプトの中で要素と HTML の文字を組み立てている行を挙げる', { skip: AJV_SKIP }, () => {
  const r = findPlaces(inv(), new Map([['a.js', lines("const el = document.createElement('div');\nel.className = 'x y';\nbox.innerHTML = '<b>a</b>';\nconst n = 1;")]]));
  assert.deepEqual(r.場所.filter((p) => p.そうみた理由 === REASON_BUILD).map((p) => p.行), [1, 2, 3]);
});

test('2 か所以上で同じクラスの組み合わせを持つ行だけを、クラスつきの理由で挙げる(1 か所だけ、クラス 1 つだけは挙げない)', { skip: AJV_SKIP }, () => {
  const r = findPlaces(inv(), new Map([
    ['a.js', lines("a.className = 'card card-wide';\nb.className = 'solo one';\nc.className = 'single';")],
    ['b.js', lines("x.classList.add('card-wide', 'card');\ny.className = 'single';")],
  ]));
  const combo = r.場所.filter((p) => p.そうみた理由.startsWith(REASON_COMBO));
  assert.deepEqual(combo.map((p) => `${p.ファイル}:${p.行}`), ['a.js:1', 'b.js:1']);
  assert.ok(combo[0].そうみた理由.includes('card card-wide'));
});

test('種類の属性を組み立てる書き方と、渡された組み立てる要素の場所を挙げる', { skip: AJV_SKIP }, () => {
  const r = findPlaces(inv(), new Map([['a.js', lines("el.setAttribute('type', kind);\nel.setAttribute('type', 'text');")]]), [{ ファイル: 'b.erb', 行: 4 }]);
  assert.deepEqual(r.場所.filter((p) => p.そうみた理由 === REASON_TYPE).map((p) => `${p.ファイル}:${p.行}`), ['a.js:1', 'b.erb:4']);
});

test('部品に集まった行と、対象外の拡張子(css)は挙げず、場所はファイルと行の順に並ぶ', { skip: AJV_SKIP }, () => {
  const parts = [{ 出現: [{ ファイル: 'a.js', 行: 1, 引用: 'x' }] }];
  const r = findPlaces(inv(parts), new Map([['a.js', lines("el.className = 'p q';\nel.className = 'p q';")], ['z.css', lines('.a{}\nel.className = "p q";')], ['b.js', lines("el.className = 'p q';")]]));
  assert.deepEqual([...new Set(r.場所.map((p) => `${p.ファイル}:${p.行}`))], ['a.js:2', 'b.js:1']);
});

test('設定の JSON の拡張子の分類(マークアップ、部品、スクリプト、テンプレート)のファイルは、.html と同じに挙げ、スタイルのファイルは挙げない', { skip: AJV_SKIP }, () => {
  const line = "box.innerHTML = '<b>a</b>';";
  const r = findPlaces(inv(), new Map(['a.html', 'b.xhtml', 'c.njk', 'd.astro', 'e.cjs', 'f.less'].map((f) => [f, lines(line)])));
  assert.deepEqual(r.場所.map((p) => p.ファイル), ['a.html', 'b.xhtml', 'c.njk', 'd.astro', 'e.cjs']);
});

test('読む開始の行と読む行数は、行の前後 10 行を表し、1 行目より前を含まない', { skip: AJV_SKIP }, () => {
  const text = Array.from({ length: 30 }, (_, i) => ([2, 19].includes(i) ? "el.innerHTML = '<b>a</b>';" : 'x'));
  const r = findPlaces(inv(), new Map([['a.js', text]]));
  assert.deepEqual(r.場所.map((p) => [p.行, p.読む開始の行, p.読む行数]), [[3, 1, 13], [20, 10, 21]]);
});

test('集めた架空のプロジェクトの toast.js の行を挙げる', { skip: AJV_SKIP }, () => {
  const d = path.join(tmp, 'p');
  fs.mkdirSync(path.join(d, 'src'), { recursive: true });
  fs.writeFileSync(path.join(d, 'src/toast.js'), "export function t() {\n  const el = document.createElement('div');\n  el.className = 'toast toast-info';\n  return el;\n}\n");
  const r = collect(d, '2026-01-15T09:00');
  assert.deepEqual(r.候補になりうる場所.場所.map((p) => p.行), [2, 3]);
});
