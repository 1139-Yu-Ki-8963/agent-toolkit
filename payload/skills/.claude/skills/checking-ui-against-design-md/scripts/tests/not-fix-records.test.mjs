#!/usr/bin/env node
// 目的: not-fix-records.mjs が、直さないと決めた箇所の一覧.json を共通の確かめで読み(ないときは 0 件、前の版の配列は外れ)、記録と場所の決まらない記録を 1 つにして fingerprint.mjs の compare に渡せる一時ファイルを書き、今の回に当たらなくなった記録(引用がファイルにない、ファイルがない)を決め、一覧から消せることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の not-fix-records.mjs と fingerprint.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compare, fileQuote } from '../../../共通/scripts/fingerprint.mjs';
import { allRecords, compareInput, emptyRecords, goneRecords, readRecords, withoutFingerprints, writeRecords } from '../list-sarif.mjs';

const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'not-fix-records-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const rec = (quote, extra = {}) => ({ 指摘の番号: 1, 引用: quote, 規則: 'Colors-01', 理由: '理由', 指紋: fileQuote('a.css', quote), 決めた日: '2026-12-01', ...extra });
const located = (quote) => rec(quote, { ファイル: 'a.css', 行: 2 });

test('ファイルがないときと空のときは 0 件で、配列(前の版の形)と欄の足りない中身は、外れの行を持つ Error', { skip: AJV_SKIP }, () => {
  assert.deepEqual(readRecords(path.join(dir, 'ない.json')), emptyRecords());
  fs.writeFileSync(path.join(dir, '空.json'), '  \n');
  assert.deepEqual(readRecords(path.join(dir, '空.json')), emptyRecords());
  fs.writeFileSync(path.join(dir, '配列.json'), '[]');
  assert.throws(() => readRecords(path.join(dir, '配列.json')), (e) => e.lines.length > 0);
  fs.writeFileSync(path.join(dir, '足りない.json'), JSON.stringify({ 記録: [{ 指摘の番号: 1 }], 場所の決まらない記録: [] }));
  assert.throws(() => readRecords(path.join(dir, '足りない.json')), (e) => e.lines.some((l) => l.includes('必須の欄がない')));
});

test('2 種類の記録を 1 つにした一時ファイルは、compare が読め、今の回の指紋に当たらない記録を古い記録に出す', () => {
  const r = { 記録: [located('q1'), located('q2')], 場所の決まらない記録: [rec('http://localhost:3000 の 右上')] };
  const f = compareInput(r, path.join(dir, 'in.json'));
  const sarif = (fps) => ({ version: '2.1.0', runs: [{ results: fps.map((p) => ({ ruleId: 'Colors-01', level: 'error', partialFingerprints: { 'fileQuote/v1': p } })) }] });
  fs.writeFileSync(path.join(dir, 'prev.json'), JSON.stringify(sarif([])));
  fs.writeFileSync(path.join(dir, 'cur.json'), JSON.stringify(sarif([fileQuote('a.css', 'q1')])));
  const out = compare(path.join(dir, 'prev.json'), path.join(dir, 'cur.json'), f);
  assert.deepEqual(out.古い記録.map((x) => x.指紋), [fileQuote('a.css', 'q2'), fileQuote('a.css', 'http://localhost:3000 の 右上')]);
});

test('当たらなくなった記録は、引用がファイルからなくなったか、ファイルがなくなった記録だけで、場所の決まらない記録と、突き合わせていないファイルの記録は残す', () => {
  const r = { 記録: [located('あり'), located('なし'), { ...located('なし'), ファイル: 'b.css' }, { ...located('x'), ファイル: 'gone.css' }], 場所の決まらない記録: [rec('http://localhost:3000 の 右上')] };
  const texts = { [path.join('/p', 'a.css')]: 'ここに  あり がある', [path.join('/p', 'b.css')]: '中身', [path.join('/p', 'gone.css')]: null };
  const readText = (f) => (f in texts ? texts[f] : null);
  const candidates = allRecords(r);
  const gone = goneRecords(r, candidates, { root: '/p', checked: new Set(['a.css']), readText });
  assert.deepEqual(gone.map((x) => `${x.ファイル}:${x.引用}`), ['a.css:なし', 'gone.css:x']);
});

test('一覧から指紋で記録を消して書き、書いたあとの確かめに合う', { skip: AJV_SKIP }, () => {
  const r = { 記録: [located('q1'), located('q2')], 場所の決まらない記録: [rec('http://localhost:3000 の 右上')] };
  const next = withoutFingerprints(r, [fileQuote('a.css', 'q1'), fileQuote('a.css', 'http://localhost:3000 の 右上')]);
  assert.deepEqual(next.記録.map((x) => x.引用), ['q2']);
  assert.deepEqual(next.場所の決まらない記録, []);
  const f = path.join(dir, 'ui-check-results', '一覧.json');
  writeRecords(f, next);
  assert.deepEqual(readRecords(f), next);
});
