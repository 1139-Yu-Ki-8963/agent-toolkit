#!/usr/bin/env node
// 目的: check-scenarios.js の takeBusiness が、決まりの表のとおりに、業務を「<名前>の業務フロー」の見出しから、ドメインを「<名前>ドメイン」の見出しか共通のフォルダより下のフォルダの名前から取り、取れないときは取れた=false を返すことを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../check-scenarios.js、受注の見本/業務の資料/、販売と在庫の見本/業務の資料/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { takeBusiness } = require('./シナリオの決まりの呼び方.js');

const skill = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'take-business-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (rel, text) => { const f = path.join(tmp, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return rel; };

test('「1 受注の流れ」の見出しでも、「2 取消の流れ」の見出しでも、業務は上の見出し「受注の業務フロー」から取った「受注」', () => {
  const f = 'scripts/tests/販売と在庫の見本/業務の資料/販売/受注の業務フロー.md';
  const all = [f, 'scripts/tests/販売と在庫の見本/業務の資料/在庫/棚卸の業務フロー.md'];
  assert.deepEqual(takeBusiness(skill, { ファイル: f, 見出し: '1 受注の流れ', 行の範囲: '5-7' }, all), { 業務: '受注', ドメイン: '販売', 取れた: true });
  assert.deepEqual(takeBusiness(skill, { ファイル: f, 見出し: '2 取消の流れ', 行の範囲: '11' }, all), { 業務: '受注', ドメイン: '販売', 取れた: true });
});

test('状態の資料は、最初の深さ 1 の見出し「受注の状態の移り変わり」から末尾を除いた「受注」を業務にし、同じフォルダの資料だけのときのドメインは空', () => {
  const dir = 'scripts/tests/受注の見本/業務の資料/';
  const all = [dir + '受注の業務フロー.md', dir + '受注の状態の移り変わり.md'];
  assert.deepEqual(takeBusiness(skill, { ファイル: dir + '受注の状態の移り変わり.md', 見出し: '2 移り変わりの表', 行の範囲: '9-15' }, all), { 業務: '受注', ドメイン: '', 取れた: true });
});

test('「<名前>ドメイン」の見出しがあれば、フォルダより先に、その名前をドメインにする。1 つのファイルに 2 つの業務の見出しがあれば、近い見出しの業務を取る', () => {
  const f = put('資料/まとめ.md', '# 販売ドメイン\n\n## 受注の業務フロー\n\n### 1 登録\n\n登録する。\n\n## 返品の業務フロー\n\n### 1 受入\n\n受け入れる。\n');
  assert.deepEqual(takeBusiness(tmp, { ファイル: f, 見出し: '1 登録', 行の範囲: '7' }, [f]), { 業務: '受注', ドメイン: '販売', 取れた: true });
  assert.deepEqual(takeBusiness(tmp, { ファイル: f, 見出し: '1 受入', 行の範囲: '12' }, [f]), { 業務: '返品', ドメイン: '販売', 取れた: true });
});

test('共通のフォルダの直下のファイルのドメインは空で、その下のフォルダにあるファイルのドメインは、最初のフォルダの名前', () => {
  const a = put('r/受注の業務フロー.md', '# 受注の業務フロー\n\n## 1 流れ\n\n登録する。\n');
  const b = put('r/在庫/棚卸の業務フロー.md', '# 棚卸の業務フロー\n\n## 1 流れ\n\n数える。\n');
  const c = put('r/在庫/管理/移動の業務フロー.md', '# 移動の業務フロー\n\n## 1 流れ\n\n動かす。\n');
  const all = [a, b, c];
  assert.equal(takeBusiness(tmp, { ファイル: a, 見出し: '1 流れ', 行の範囲: '5' }, all).ドメイン, '');
  assert.equal(takeBusiness(tmp, { ファイル: b, 見出し: '1 流れ', 行の範囲: '5' }, all).ドメイン, '在庫');
  assert.equal(takeBusiness(tmp, { ファイル: c, 見出し: '1 流れ', 行の範囲: '5' }, all).ドメイン, '在庫');
});

test('見出しがないファイルは、ファイル名から拡張子を除いた名前を業務にし、取れた=false を返す', () => {
  const f = put('s/見出しなし.md', '担当者が登録する。\n');
  assert.deepEqual(takeBusiness(tmp, { ファイル: f, 見出し: '(見出しの前)', 行の範囲: '1' }, [f]), { 業務: '見出しなし', ドメイン: '', 取れた: false });
});
